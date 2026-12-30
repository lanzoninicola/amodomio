import { beforeEach, describe, expect, it, vi } from "vitest";
const { loadSnapshot } = vi.hoisted(() => ({ loadSnapshot: vi.fn() }));
vi.mock("./weekly-cost-report-snapshot.server", () => ({
  loadLatestWeeklyCostReport: loadSnapshot,
}));
import { loadMenuProfitabilityRadar } from "./menu-profitability-radar.server";

beforeEach(() => {
  vi.clearAllMocks();
});
describe("saved menu profitability radar", () => {
  it("preserves missing-report state", async () => {
    loadSnapshot.mockResolvedValue(null);
    expect(
      await loadMenuProfitabilityRadar("cardapio", ["pizza"])
    ).toMatchObject({ state: "empty", byItem: {} });
  });
  it("keeps report date, partial recalculation and period information with channel-filtered links", async () => {
    loadSnapshot.mockResolvedValue({
      id: "report:1",
      savedAt: "2026-12-28T12:00:00Z",
      isCurrentPeriod: false,
      recalculation: { failures: [{ step: "sheet" }] },
      report: {
        items: [
          {
            itemId: "nutella",
            name: "Nutella",
            changePercent: 12,
            affectedPrices: [
              { itemId: "pizza", channelKey: "cardapio" },
              { itemId: "other", channelKey: "ifood" },
            ],
          },
        ],
      },
    });
    expect(
      await loadMenuProfitabilityRadar("cardapio", ["pizza", "other"])
    ).toEqual({
      state: "available",
      reportId: "report:1",
      savedAt: "2026-12-28T12:00:00Z",
      current: false,
      partial: true,
      byItem: {
        pizza: [
          {
            id: "nutella",
            name: "Nutella",
            changePercent: 12,
            comparison: "week",
          },
        ],
      },
    });
    expect(loadSnapshot).toHaveBeenCalledTimes(1);
  });
  it("isolates radar failures from the profitability screen", async () => {
    loadSnapshot.mockRejectedValue(new Error("snapshot unavailable"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(
        await loadMenuProfitabilityRadar("cardapio", ["pizza"])
      ).toMatchObject({ state: "error", byItem: {} });
    } finally {
      log.mockRestore();
    }
  });
});
