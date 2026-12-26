import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ snapshot: vi.fn() }));
vi.mock("~/domain/costs/weekly-cost-report-snapshot.server", () => ({
  loadLatestWeeklyCostReport: m.snapshot,
}));
import { action } from "./api.reports.weekly-cost-review";
const args = (authorization = "Bearer test-secret") => ({
  request: new Request("http://localhost/api/reports/weekly-cost-review", {
    method: "POST",
    headers: { authorization },
  }),
  params: {},
  context: {},
});
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("WEEKLY_COST_REVIEW_SECRET", "test-secret");
});
it("authenticates before reading a saved result", async () => {
  expect((await action(args("Bearer wrong"))).status).toBe(401);
  expect(m.snapshot).not.toHaveBeenCalled();
});
it("returns 404 instead of calculating if the job has no saved report", async () => {
  m.snapshot.mockResolvedValue(null);
  expect((await action(args())).status).toBe(404);
});
it("returns the saved report timestamp and delivery state", async () => {
  m.snapshot.mockResolvedValue({
    savedAt: "2026-12-26T12:00:00Z",
    isCurrentPeriod: false,
    delivery: { status: "disabled" },
    report: {
      generatedAt: "2026-12-26T11:00:00Z",
      period: {},
      summary: {},
      thresholdPercent: 5,
      excludedSamples: 0,
      items: [],
    },
  });
  const response = await action(args());
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    savedAt: "2026-12-26T12:00:00Z",
    isCurrentPeriod: false,
    delivery: { status: "disabled" },
    highlights: [],
  });
});
