import { beforeEach, describe, expect, it, vi } from 'vitest';
import { invoiceKey, nfeXml } from './__fixtures__/nfe';
const mocks = vi.hoisted(() => ({ download: vi.fn(), find: vi.fn(), known: vi.fn(), many: vi.fn(), created: vi.fn(), line: vi.fn(), updateLine: vi.fn(), create: vi.fn() }));
vi.mock('./gmail.server', () => ({ downloadGmailInvoice: mocks.download }));
vi.mock('./gmail-settings.server', () => ({ getGmailSettings: async () => ({ accountEmail: 'invoices@example.com' }) }));
vi.mock('~/lib/prisma/client.server', () => ({ default: {
  stockMovementImportBatch: { findUnique: mocks.find, findFirst: mocks.known, findMany: mocks.many, findUniqueOrThrow: mocks.created },
  stockMovementImportBatchLine: { findFirst: mocks.line, updateMany: mocks.updateLine },
} }));
vi.mock('./stock-movement-import.server', () => ({ createStockMovementImportBatchFromVisionPayload: mocks.create }));
import { annotateGmailInvoices, createBatchFromGmailInvoice, gmailAttachmentRef, gmailInvoiceBatchId } from './gmail-import.server';

const batch = (overrides = {}) => ({ id: 'existing', name: 'NF-e 42', status: 'draft', importStatus: 'idle', _count: { StockMovements: 0 }, ...overrides });
beforeEach(() => {
  vi.resetAllMocks();
  mocks.download.mockResolvedValue({ fileName: 'nota.xml', buffer: Buffer.from(nfeXml) });
  mocks.find.mockResolvedValue(null);
  mocks.known.mockResolvedValue(null);
  mocks.created.mockResolvedValue(batch({ id: gmailInvoiceBatchId(invoiceKey) }));
  mocks.line.mockResolvedValue({ id: 'line', rawData: { productCode: '001' } });
  mocks.updateLine.mockResolvedValue({ count: 1 });
  mocks.create.mockResolvedValue({ batchId: gmailInvoiceBatchId(invoiceKey) });
  mocks.many.mockResolvedValue([]);
});
describe('Gmail invoice batches', () => {
  it('creates a draft in the review flow without applying stock', async () => {
    const result = await createBatchFromGmailInvoice('abc', '1', 'admin@example.com');
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ batchId: gmailInvoiceBatchId(invoiceKey), initialStatus: 'draft', sourceAttachmentRef: expect.any(String), sourceSystem: 'gmail', sourceType: 'gmail_xml', worksheetName: 'gmail-nfe', uploadedBy: 'admin@example.com', invoiceNumber: '42', freightAmount: 3.5, lines: expect.arrayContaining([expect.objectContaining({ qtyEntry: 10, costAmount: 4.5 })]) }));
    expect(result).toMatchObject({ alreadyExists: false, batch: { status: 'draft', movementCount: 0 } });
  });
  it('returns the linked batch without calling Google again', async () => {
    mocks.known.mockResolvedValue(batch({ status: 'imported', _count: { StockMovements: 2 } }));
    const result = await createBatchFromGmailInvoice('abc', '1', 'admin');
    expect(result).toMatchObject({ batchId: 'existing', alreadyExists: true, batch: { status: 'imported', movementCount: 2 } });
    expect(mocks.download).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it('remembers a second message carrying the same fiscal key without downgrading status', async () => {
    mocks.find.mockResolvedValue(batch({ status: 'imported', _count: { StockMovements: 1 } }));
    const result = await createBatchFromGmailInvoice('other-message', '2', 'admin');
    expect(result).toMatchObject({ batchId: 'existing', alreadyExists: true, batch: { status: 'imported' } });
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.updateLine).toHaveBeenCalledWith(expect.objectContaining({ data: { rawData: { productCode: '001', gmailAttachmentRefs: [gmailAttachmentRef('invoices@example.com', { messageId: 'other-message', partId: '2' })] } } }));
  });
  it('handles simultaneous creation through the database primary key', async () => {
    mocks.find.mockResolvedValueOnce(null).mockResolvedValueOnce(batch({ id: 'winner' }));
    mocks.create.mockRejectedValue({ code: 'P2002' });
    expect(await createBatchFromGmailInvoice('abc', '1', 'admin')).toMatchObject({ batchId: 'winner', alreadyExists: true });
  });
  it('does not create batches for invalid XML', async () => {
    mocks.download.mockResolvedValue({ fileName: 'nota.xml', buffer: Buffer.from('<not-an-invoice/>') });
    await expect(createBatchFromGmailInvoice('abc', '1', 'admin')).rejects.toThrow();
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it('retries reference updates if another request modifies the line concurrently', async () => {
    mocks.find.mockResolvedValue(batch());
    mocks.updateLine.mockResolvedValueOnce({ count: 0 }).mockResolvedValueOnce({ count: 1 });
    await createBatchFromGmailInvoice('abc', '1', 'admin');
    expect(mocks.updateLine).toHaveBeenCalledTimes(2);
  });
  it('keeps mailbox and MIME-part references distinct', () => {
    const a = { messageId: 'abc', partId: '1' };
    expect(gmailAttachmentRef('invoices@example.com', a)).not.toBe(gmailAttachmentRef('other@example.com', a));
    expect(gmailAttachmentRef('invoices@example.com', a)).not.toBe(gmailAttachmentRef('invoices@example.com', { ...a, partId: '2' }));
  });
});

describe('saved batch annotations without Google API calls', () => {
  const invoice = { messageId: 'abc', partId: '1', fileName: 'nota.xml' };
  it('matches a stored reference and reports active stock movements', async () => {
    mocks.many.mockResolvedValue([{ ...batch({ status: 'imported', _count: { StockMovements: 3 } }), Lines: [{ rawData: { gmailAttachmentRefs: [gmailAttachmentRef('invoices@example.com', invoice)] } }] }]);
    expect(await annotateGmailInvoices([invoice])).toEqual([expect.objectContaining({ batch: expect.objectContaining({ status: 'imported', movementCount: 3 }) })]);
    expect(mocks.download).not.toHaveBeenCalled();
  });
  it('recognizes previously created Gmail batches by the exact message and filename', async () => {
    mocks.many.mockResolvedValue([{ ...batch(), originalFileName: 'nota.xml', notes: 'Mensagem: abc.', Lines: [{ rawData: {} }] }]);
    expect((await annotateGmailInvoices([invoice]))[0].batch?.id).toBe('existing');
  });
  it('does not guess the batch for ambiguous legacy filenames', async () => {
    mocks.many.mockResolvedValue([{ ...batch(), originalFileName: 'nota.xml', notes: 'Mensagem: abc.', Lines: [{ rawData: {} }] }]);
    const result = await annotateGmailInvoices([invoice, { ...invoice, partId: '2' }]);
    expect(result.every(item => item.batch === null)).toBe(true);
  });
  it('shows attachments without a persisted batch as not processed', async () => {
    expect((await annotateGmailInvoices([invoice]))[0].batch).toBeNull();
    expect(mocks.download).not.toHaveBeenCalled();
  });
});
