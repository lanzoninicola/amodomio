import { afterEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  auth: vi.fn(), scan: vi.fn(), sheets: vi.fn(), channels: vi.fn(),
}));
vi.mock("~/domain/auth/google.server", () => ({ authenticator: { isAuthenticated: mocks.auth } }));
vi.mock("~/domain/costs/item-cost-sheet-bulk-recalculate.server", () => ({ scanItemCostSheetsForBulkRecalculation: mocks.scan }));
vi.mock("~/lib/prisma/client.server", () => ({ default: {
  itemCostSheet: { findMany: mocks.sheets },
  itemSellingChannel: { findMany: mocks.channels },
} }));
import { loader } from "./admin.recalculate-item-cost-sheets.data";
const args = () => ({ request: new Request("http://localhost/admin/recalculate-item-cost-sheets/data?page=2"), params: {}, context: {} });
afterEach(() => { vi.useRealTimers(); vi.resetAllMocks(); });
describe("recalculation data resource", () => {
  it("requires authentication before querying costs", async () => {
    mocks.auth.mockResolvedValue(null);
    await expect(loader(args())).rejects.toMatchObject({ status: 401 });
    expect(mocks.channels).not.toHaveBeenCalled();
    expect(mocks.scan).not.toHaveBeenCalled();
  });
  it("returns complete JSON even when verification exceeds the SSR deadline", async () => {
    vi.useFakeTimers();
    mocks.auth.mockResolvedValue({ id: "admin" });
    mocks.channels.mockResolvedValue([{ id: "channel", key: "cardapio", name: "Cardápio" }]);
    mocks.sheets.mockResolvedValue([]);
    mocks.scan.mockImplementation(() => new Promise(resolve => setTimeout(() => resolve({ sheets: [] }), 6000)));
    const pending = loader(args());
    await vi.advanceTimersByTimeAsync(6001);
    const response = await pending;
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toMatchObject({ payload: { scan: { sheets: [] }, filters: { channelId: "channel" } } });
    expect(mocks.scan).toHaveBeenCalledWith(expect.objectContaining({ page: 2, channelId: "channel" }));
  });
});
