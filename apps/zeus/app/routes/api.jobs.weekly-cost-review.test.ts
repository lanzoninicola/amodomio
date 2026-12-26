import { beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({
  recalc: vi.fn(),
  report: vi.fn(),
  delivery: vi.fn(),
}));
vi.mock("~/domain/costs/weekly-cost-recalculation.server", () => ({
  recalculateWeeklyCostSheets: m.recalc,
}));
vi.mock("~/domain/costs/weekly-cost-review.server", () => ({
  loadWeeklyCostReview: m.report,
}));
vi.mock("~/domain/costs/weekly-cost-delivery.server", () => ({
  deliverWeeklyCostReview: m.delivery,
}));
import { action, loader } from "./api.jobs.weekly-cost-review";
const args = (authorization = "Bearer test-secret") => ({
  request: new Request("https://example.test/api/jobs/weekly-cost-review", {
    method: "POST",
    headers: { authorization },
  }),
  params: {},
  context: {},
});
describe("weekly scheduled endpoint", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("WEEKLY_COST_REVIEW_SECRET", "test-secret");
  });
  it("requires POST and authentication before work", async () => {
    expect(loader({} as never).status).toBe(405);
    expect((await action(args("Bearer wrong"))).status).toBe(401);
    expect(m.recalc).not.toHaveBeenCalled();
    vi.stubEnv("WEEKLY_COST_REVIEW_SECRET", "");
    expect((await action(args())).status).toBe(503);
  });
  it("finishes recalculation before reporting and delivery", async () => {
    const order: string[] = [];
    m.recalc.mockImplementation(async () => {
      order.push("recalc");
      return { updatedSheets: 5, failures: [] };
    });
    m.report.mockImplementation(async () => {
      order.push("report");
      return { period: {}, summary: {} };
    });
    m.delivery.mockImplementation(async () => {
      order.push("delivery");
      return { status: "accepted" };
    });
    const response = await action(args());
    expect(response.status).toBe(200);
    expect(order).toEqual(["recalc", "report", "delivery"]);
    expect(m.delivery).toHaveBeenCalledWith(expect.anything(), 5, []);
  });
  it("does not send a success summary after recalculation failure", async () => {
    m.recalc.mockRejectedValue(new Error("database error with secret"));
    const response = await action(args());
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("with secret");
    expect(m.delivery).not.toHaveBeenCalled();
  });
});
