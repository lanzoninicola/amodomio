import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import prisma from '~/lib/prisma/client.server';
import { downloadGmailInvoice } from './gmail.server';
import { getGmailSettings } from './gmail-settings.server';
import { parseNfeXml } from './nfe-xml.server';
import { createStockMovementImportBatchFromVisionPayload } from './stock-movement-import.server';

// The database primary key makes repeated clicks and concurrent requests idempotent.
export function gmailInvoiceBatchId(invoiceKey: string) {
  const hex = createHash('sha256').update(`gmail-nfe:${invoiceKey}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export type GmailAttachment = { messageId: string; partId: string; fileName: string };
export type GmailBatch = { id: string; name: string; status: string; importStatus: string; movementCount: number };
const batchSelect = {
  id: true, name: true, status: true, importStatus: true,
  _count: { select: { StockMovements: { where: { deletedAt: null } } } },
} as const;
function batchView(batch: { id: string; name: string; status: string; importStatus: string; _count: { StockMovements: number } }): GmailBatch {
  return { id: batch.id, name: batch.name, status: batch.status, importStatus: batch.importStatus, movementCount: batch._count.StockMovements };
}
export function gmailAttachmentRef(accountEmail: string, attachment: Pick<GmailAttachment, 'messageId' | 'partId'>) {
  return createHash('sha256').update(JSON.stringify([accountEmail.toLowerCase(), attachment.messageId, attachment.partId])).digest('hex');
}

function sourceWhere(accountEmail: string, attachment: Pick<GmailAttachment, 'messageId' | 'partId'>) {
  return { sourceSystem: 'gmail', Lines: { some: { rawData: { path: ['gmailAttachmentRefs'], array_contains: [gmailAttachmentRef(accountEmail, attachment)] } } } };
}

// Remember additional messages carrying the same fiscal key without altering batch status.
async function rememberAttachment(batchId: string, reference: string) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const line = await prisma.stockMovementImportBatchLine.findFirst({ where: { batchId }, orderBy: { rowNumber: 'asc' }, select: { id: true, rawData: true } });
    if (!line) return;
    const data = line.rawData && typeof line.rawData === 'object' && !Array.isArray(line.rawData) ? line.rawData : {};
    const references = Array.isArray(data.gmailAttachmentRefs) ? data.gmailAttachmentRefs.filter((value): value is string => typeof value === 'string') : [];
    if (references.includes(reference)) return;
    const updated = await prisma.stockMovementImportBatchLine.updateMany({
      where: { id: line.id, rawData: { equals: line.rawData ?? Prisma.DbNull } },
      data: { rawData: { ...data, gmailAttachmentRefs: [...references, reference] } },
    });
    if (updated.count) return;
  }
  throw new Error('O lote foi salvo, mas o vínculo do anexo está sendo atualizado. Atualize a situação dos lotes e tente novamente.');
}

export async function annotateGmailInvoices<T extends GmailAttachment>(invoices: T[], accountEmail?: string) {
  if (!invoices.length) return invoices.map(invoice => ({ ...invoice, batch: null as GmailBatch | null }));
  const email = accountEmail || (await getGmailSettings()).accountEmail;
  const batches = await prisma.stockMovementImportBatch.findMany({
    where: { sourceSystem: 'gmail', OR: invoices.flatMap(invoice => [
      sourceWhere(email, invoice),
      { originalFileName: invoice.fileName, notes: { contains: `Mensagem: ${invoice.messageId}.` } },
    ]) },
    select: { ...batchSelect, originalFileName: true, notes: true, Lines: { take: 1, orderBy: { rowNumber: 'asc' }, select: { rawData: true } } },
  });
  return invoices.map(invoice => {
    const reference = gmailAttachmentRef(email, invoice);
    const exact = batches.find(batch => batch.Lines.some(line => {
      const raw = line.rawData as { gmailAttachmentRefs?: unknown } | null;
      return Array.isArray(raw?.gmailAttachmentRefs) && raw.gmailAttachmentRefs.includes(reference);
    }));
    // Compatibility with batches created before attachment references were stored.
    const legacy = batches.filter(batch => batch.originalFileName === invoice.fileName && batch.notes?.includes(`Mensagem: ${invoice.messageId}.`));
    const unambiguousName = invoices.filter(other => other.messageId === invoice.messageId && other.fileName === invoice.fileName).length === 1;
    const batch = exact || (unambiguousName && legacy.length === 1 ? legacy[0] : null);
    return { ...invoice, batch: batch ? batchView(batch) : null };
  });
}

export async function createBatchFromGmailInvoice(messageId: string, partId: string, uploadedBy: string) {
  const { accountEmail } = await getGmailSettings();
  const attachment = { messageId, partId };
  const known = await prisma.stockMovementImportBatch.findFirst({ where: sourceWhere(accountEmail, attachment), select: batchSelect });
  if (known) return { batchId: known.id, batch: batchView(known), alreadyExists: true };
  const file = await downloadGmailInvoice(messageId, partId);
  const { invoiceKey, ...invoice } = parseNfeXml(file.buffer);
  const batchId = gmailInvoiceBatchId(invoiceKey);
  const reference = gmailAttachmentRef(accountEmail, attachment);
  const existing = await prisma.stockMovementImportBatch.findUnique({ where: { id: batchId }, select: batchSelect });
  if (existing) {
    await rememberAttachment(existing.id, reference);
    return { batchId: existing.id, batch: batchView(existing), alreadyExists: true };
  }
  try {
    await createStockMovementImportBatchFromVisionPayload({
      ...invoice, batchId, initialStatus: 'draft', sourceAttachmentRef: reference, sourceSystem: 'gmail', sourceType: 'gmail_xml', uploadedBy,
      lines: invoice.lines.map(line => ({ ...line, rawData: { ...line.rawData, gmailAttachmentRefs: [reference] } })),
      batchName: `NF-e ${invoice.invoiceNumber} • ${invoice.supplierName}`,
      originalFileName: file.fileName, worksheetName: 'gmail-nfe',
      notes: `NF-e recebida pelo Gmail. Chave: ${invoiceKey}. Mensagem: ${messageId}. Revise produtos, unidades, descontos, frete e tributos antes de lançar no estoque.`,
    });
  } catch (error) {
    if ((error as { code?: string }).code === 'P2002') {
      const concurrent = await prisma.stockMovementImportBatch.findUnique({ where: { id: batchId }, select: batchSelect });
      if (concurrent) {
        await rememberAttachment(concurrent.id, reference);
        return { batchId: concurrent.id, batch: batchView(concurrent), alreadyExists: true };
      }
    }
    throw error;
  }
  const created = await prisma.stockMovementImportBatch.findUniqueOrThrow({ where: { id: batchId }, select: batchSelect });
  return { batchId: created.id, batch: batchView(created), alreadyExists: false };
}
