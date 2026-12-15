import { describe, expect, it } from "vitest";
import { MULTI_RECEIPT_WORKSHEET, preservesLineDates, resolveBatchImportDate } from "./stock-import-date-policy";
import { buildMultiStockPhotoPrompt, groupLinesByReceipt, parseVisionResponse } from "./stock-photo-chatgpt";

const multi = { sourceType: "photo_vision", worksheetName: MULTI_RECEIPT_WORKSHEET };
describe("multi-receipt date policy", () => {
  it("ignores global dates only for the new origin", () => {
    expect(resolveBatchImportDate(multi, new Date())).toBeNull();
    expect(resolveBatchImportDate(multi)).toBeNull();
  });
  it.each([{}, { sourceType: "photo_vision", worksheetName: "chatgpt-vision-multi" }, { sourceType: "api", worksheetName: MULTI_RECEIPT_WORKSHEET }])("preserves existing import confirmation for %j", (batch) => {
    const date = new Date("2026-12-01T12:00:00Z");
    expect(preservesLineDates(batch)).toBe(false);
    expect(resolveBatchImportDate(batch, date)).toBe(date);
    expect(() => resolveBatchImportDate(batch)).toThrow("Informe a data");
  });
  it("does not copy first-document values into other receipts", () => {
    const json = JSON.stringify({ document: { movementAt: "2026-01-01", supplierName: "Primeiro", invoiceNumber: "1" }, lines: [{ ingredientName: "Farinha" }] });
    expect(parseVisionResponse(json).lines[0].movementAt).toBe("2026-01-01");
    expect(parseVisionResponse(json, { multipleReceipts: true }).lines[0]).toMatchObject({ movementAt: null, invoiceNumber: null, supplierName: null });
  });
  it("separates receipts of the same supplier on the same day without invoice numbers", () => {
    const { lines } = parseVisionResponse(JSON.stringify({ lines: [
      { receiptId: "a", ingredientName: "Farinha", supplierName: "Loja", movementAt: "2026-12-01" },
      { receiptId: "b", ingredientName: "Sal", supplierName: "Loja", movementAt: "2026-12-01" },
      { receiptId: "a", ingredientName: "Açúcar", supplierName: "Loja", movementAt: "2026-12-01" },
    ] }), { multipleReceipts: true });
    expect(groupLinesByReceipt(lines).map((g) => g.lines.length)).toEqual([2, 1]);
  });
  it("adds the per-line contract even with a saved custom prompt", () => {
    expect(buildMultiStockPhotoPrompt({ promptTemplate: "Meu prompt" })).toContain("receiptId");
  });
});
