import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("~/domain/costs/weekly-cost-run.server", () => ({
  getWeeklyCostJob: m.get,
  weeklyCostJobLinks: () => ({
    trackingUrl: "https://admin.example.test/track",
  }),
}));
import { loader } from "./api.jobs.weekly-cost-review_.$jobId";
const args = (authorization = "Bearer test-secret") => ({
  request: new Request(
    "https://admin.example.test/api/jobs/weekly-cost-review/run",
    { headers: { authorization } }
  ),
  params: { jobId: "run" },
  context: {},
});
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("WEEKLY_COST_REVIEW_SECRET", "test-secret");
});
it("protects job details with the scheduler credential", async () => {
  expect((await loader(args("Bearer wrong"))).status).toBe(401);
  expect(m.get).not.toHaveBeenCalled();
});
it("returns persisted progress and does not trigger work", async () => {
  m.get.mockResolvedValue({
    id: "run",
    status: "running",
    progress: { completed: 12, total: 66 },
  });
  const response = await loader(args());
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(await response.json()).toMatchObject({
    jobId: "run",
    status: "running",
    progress: { completed: 12, total: 66 },
  });
});
it("returns 404 for an unknown job", async () => {
  m.get.mockResolvedValue(null);
  await expect(loader(args())).rejects.toMatchObject({ status: 404 });
});
