// Structured sources preserve the document dates supplied by each line.
export const MULTI_RECEIPT_WORKSHEET = "chatgpt-vision-multi-v2";

export function preservesLineDates(batch: { sourceType?: unknown; worksheetName?: unknown } | null | undefined): boolean {
  return (batch?.sourceType === "photo_vision" && batch?.worksheetName === MULTI_RECEIPT_WORKSHEET)
    || (batch?.sourceType === "gmail_xml" && batch?.worksheetName === "gmail-nfe");
}

export function resolveBatchImportDate(batch: Parameters<typeof preservesLineDates>[0], date?: Date | null): Date | null {
  if (preservesLineDates(batch)) return null;
  if (!date || Number.isNaN(date.getTime())) throw new Error("Informe a data do documento");
  return date;
}
