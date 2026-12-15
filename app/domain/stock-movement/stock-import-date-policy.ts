// Versioned origin: only new multi-receipt photo batches preserve individual dates.
export const MULTI_RECEIPT_WORKSHEET = "chatgpt-vision-multi-v2";

export function preservesLineDates(batch: { sourceType?: unknown; worksheetName?: unknown } | null | undefined): boolean {
  return batch?.sourceType === "photo_vision" && batch?.worksheetName === MULTI_RECEIPT_WORKSHEET;
}

export function resolveBatchImportDate(batch: Parameters<typeof preservesLineDates>[0], date?: Date | null): Date | null {
  if (preservesLineDates(batch)) return null;
  if (!date || Number.isNaN(date.getTime())) throw new Error("Informe a data do documento");
  return date;
}
