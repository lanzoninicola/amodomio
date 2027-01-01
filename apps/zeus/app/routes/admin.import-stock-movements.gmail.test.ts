import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ auth: vi.fn(), connection: vi.fn(), search: vi.fn(), create: vi.fn(), annotate: vi.fn() }));
vi.mock('~/domain/stock-movement/gmail.server', () => ({
  requireGmailAdmin: mocks.auth, gmailConnectionStatus: mocks.connection, searchGmailInvoices: mocks.search,
  beginGmailOAuth: vi.fn(), disconnectGmail: vi.fn(), DEFAULT_GMAIL_QUERY: 'newer_than:90d has:attachment filename:xml',
}));
vi.mock('~/domain/stock-movement/gmail-import.server', () => ({ createBatchFromGmailInvoice: mocks.create, annotateGmailInvoices: mocks.annotate }));
import { action, gmailBatchLabel, loader, shouldRevalidate } from './admin.import-stock-movements.gmail';

const pageUrl = 'http://localhost:3001/admin/import-stock-movements/gmail?search=1&q=filename%3Axml';
const invoice = { messageId: 'abc', partId: '1', fileName: 'nota.xml' };
const batch = { id: 'batch', name: 'NF-e 42', status: 'draft', importStatus: 'idle', movementCount: 0 };
const submit = (values: Record<string, string>) => action({ request: new Request(pageUrl, { method: 'POST', headers: { Origin: 'http://localhost:3001' }, body: new URLSearchParams({ invoices: JSON.stringify([invoice]), ...values }) }), params: {}, context: {} });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockResolvedValue({ email: 'admin@example.com' });
  mocks.connection.mockResolvedValue({ connected: true, email: 'invoices@example.com' });
  mocks.search.mockResolvedValue({ invoices: [invoice], nextPageToken: '' });
  mocks.create.mockResolvedValue({ batchId: 'batch', batch, alreadyExists: false });
  mocks.annotate.mockResolvedValue([{ ...invoice, batch }]);
});

describe('Gmail search stays in place after creating a draft', () => {
  it('returns JSON and batch statuses instead of redirecting or searching Gmail', async () => {
    const result = await submit({ _action: 'import', messageId: 'abc', partId: '1' });
    expect(result.status).toBe(200);
    expect(result.headers.get('Location')).toBeNull();
    expect(await result.json()).toMatchObject({ intent: 'gmail-import', batches: [{ ...invoice, batch }] });
    expect(mocks.create).toHaveBeenCalledWith('abc', '1', 'admin@example.com');
    expect(mocks.search).not.toHaveBeenCalled();
  });
  it('does not revalidate the Gmail loader after creation or database-only refresh', () => {
    for (const intent of ['gmail-import', 'gmail-status']) {
      expect(shouldRevalidate({ currentUrl: new URL(pageUrl), nextUrl: new URL(pageUrl), actionResult: { intent }, defaultShouldRevalidate: true } as Parameters<typeof shouldRevalidate>[0])).toBe(false);
    }
  });
  it('still searches when the query, page or connection changes', () => {
    for (const values of [
      { nextUrl: new URL(`${pageUrl}&pageToken=next`), actionResult: { intent: 'gmail-import' } },
      { nextUrl: new URL(pageUrl), actionResult: { intent: 'connection' } },
      { nextUrl: new URL(pageUrl), actionResult: undefined },
    ]) expect(shouldRevalidate({ currentUrl: new URL(pageUrl), defaultShouldRevalidate: true, ...values } as Parameters<typeof shouldRevalidate>[0])).toBe(true);
  });
  it('updates saved batch status without using Google', async () => {
    const result = await submit({ _action: 'status' });
    expect(await result.json()).toMatchObject({ intent: 'gmail-status', batches: [{ ...invoice, batch }] });
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.search).not.toHaveBeenCalled();
  });
  it('keeps saved annotations even when another XML fails', async () => {
    mocks.create.mockRejectedValue(new Error('XML inválido'));
    const result = await submit({ _action: 'import', messageId: 'abc', partId: '1' });
    expect(result.status).toBe(400);
    expect(await result.json()).toMatchObject({ intent: 'gmail-import', error: 'XML inválido', batches: [{ ...invoice, batch }] });
    expect(mocks.search).not.toHaveBeenCalled();
  });
  it('adds persisted statuses to initial search results', async () => {
    const result = await loader({ request: new Request(pageUrl), params: {}, context: {} });
    expect(await result.data.results).toMatchObject({ invoices: [{ ...invoice, batch }], error: null });
    expect(mocks.search).toHaveBeenCalledTimes(1);
    expect(mocks.annotate).toHaveBeenCalledWith([invoice], 'invoices@example.com');
  });
  it('distinguishes a draft from actual active stock movements', () => {
    expect(gmailBatchLabel(null)).toBe('Sem lote');
    expect(gmailBatchLabel(batch)).toBe('Rascunho');
    expect(gmailBatchLabel({ ...batch, status: 'imported', movementCount: 2 })).toBe('Importado no estoque');
    expect(gmailBatchLabel({ ...batch, status: 'partial', movementCount: 1 })).toBe('Parcialmente importado');
    expect(gmailBatchLabel({ ...batch, status: 'imported', movementCount: 0 })).toBe('Lote criado · sem movimentos');
    expect(gmailBatchLabel({ ...batch, status: 'rolled_back' })).toBe('Estornado');
  });
});
