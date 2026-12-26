import { beforeEach, expect, it, vi } from "vitest";
const { create } = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("~/domain/auth/google.server", () => ({ authenticator: { isAuthenticated: vi.fn().mockResolvedValue({ email: "test" }) } }));
vi.mock("~/lib/prisma/client.server", () => ({ default: {} }));
vi.mock("~/domain/stock-movement/stock-movement-import.server", () => ({ createStockMovementImportBatchFromVisionPayload: create }));
import { action } from "./admin.mobile.entrada-estoque-foto.multipla";
import { MULTI_RECEIPT_WORKSHEET } from "~/domain/stock-movement/stock-import-date-policy";
const send = (lines: unknown[], date = "", mode = "stock-photo-import") => {
  const body = new FormData();
  body.set("_action", mode);
  body.set("chatGptResponse", JSON.stringify({ lines }));
  body.set("manualMovementAt", date);
  return action({ request: new Request("https://test/admin/mobile/entrada-estoque-foto/multipla", { method: "POST", body }), params: {}, context: {} });
};
beforeEach(() => { create.mockReset(); create.mockResolvedValue({ batchId: "batch" }); });
it("creates one batch with independent dates, suppliers and invoice numbers", async () => {
  await send([
    { receiptId: "a", ingredientName: "Farinha", movementAt: "2026-11-01", supplierName: "A", invoiceNumber: "11" },
    { receiptId: "b", ingredientName: "Sal", movementAt: "2026-12-02", supplierName: "B", invoiceNumber: "22" },
  ], "2026-12-10");
  expect(create).toHaveBeenCalledTimes(1);
  const batch = create.mock.calls[0][0];
  expect(batch.worksheetName).toBe(MULTI_RECEIPT_WORKSHEET);
  expect(batch.lines[0]).toMatchObject({ supplierName: "A", invoiceNumber: "11" });
  expect(batch.lines[1]).toMatchObject({ supplierName: "B", invoiceNumber: "22" });
  expect(batch.lines.map((l: any) => l.movementAt.getDate())).toEqual([1, 2]);
});
it("fills only missing dates and generates separate document references", async () => {
  await send([
    { receiptId: "a", ingredientName: "Farinha", supplierName: "A", movementAt: "2026-11-01" },
    { receiptId: "b", ingredientName: "Sal", supplierName: "A" },
  ], "2026-12-10");
  const lines = create.mock.calls[0][0].lines;
  expect(lines.map((l: any) => l.movementAt.getDate())).toEqual([1, 10]);
  expect(lines[0].invoiceNumber).not.toBe(lines[1].invoiceNumber);
});
it("refuses creating a batch when dates remain missing", async () => {
  await send([{ ingredientName: "Sal" }]);
  expect(create).not.toHaveBeenCalled();
});
it("previews receipts separately without creating batches", async () => {
  const response = await send([
    { receiptId: "a", ingredientName: "Farinha", supplierName: "A", movementAt: "2026-11-01" },
    { receiptId: "b", ingredientName: "Sal", supplierName: "A", movementAt: "2026-12-02" },
  ], "", "stock-photo-preview");
  const json = await response.json();
  expect(json.payload.groupCount).toBe(2);
  expect(create).not.toHaveBeenCalled();
});
