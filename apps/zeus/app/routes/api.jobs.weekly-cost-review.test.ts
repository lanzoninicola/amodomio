import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ enqueue: vi.fn() }));
vi.mock("~/lib/prisma/client.server", () => ({ default: {} }));
vi.mock("~/domain/costs/weekly-cost-run.server", async () => {
  const actual = await vi.importActual<
    typeof import("~/domain/costs/weekly-cost-run.server")
  >("~/domain/costs/weekly-cost-run.server");
  return { ...actual, enqueueWeeklyCostJob: m.enqueue };
});
import { action, loader } from "./api.jobs.weekly-cost-review";
const args = (authorization = "Bearer test-secret") => ({
  request: new Request(
    "https://admin.example.test/api/jobs/weekly-cost-review",
    { method: "POST", headers: { authorization } }
  ),
  params: {},
  context: {},
});
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("WEEKLY_COST_REVIEW_SECRET", "test-secret");
});
it("requires POST and authenticates before enqueuing", async () => {
  expect(loader({} as never).status).toBe(405);
  expect((await action(args("Bearer wrong"))).status).toBe(401);
  expect(m.enqueue).not.toHaveBeenCalled();
  vi.stubEnv("WEEKLY_COST_REVIEW_SECRET", "");
  expect((await action(args())).status).toBe(503);
});
it("returns 202 and browser/API URLs without waiting for any calculation", async () => {
  m.enqueue.mockResolvedValue({
    id: "run-123",
    status: "queued",
    reportId: null,
  });
  const response = await action(args());
  expect(response.status).toBe(202);
  expect(response.headers.get("Location")).toBe(
    "https://admin.example.test/admin/weekly-cost-review/jobs/run-123"
  );
  expect(await response.json()).toMatchObject({
    jobId: "run-123",
    status: "queued",
    accepted: true,
    trackingUrl:
      "https://admin.example.test/admin/weekly-cost-review/jobs/run-123",
    statusUrl: "https://admin.example.test/api/jobs/weekly-cost-review/run-123",
  });
});
it("returns the existing terminal job without pretending to start another run", async () => {
  m.enqueue.mockResolvedValue({
    id: "run-123",
    status: "completed",
    reportId: "saved",
  });
  const response = await action(args());
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    accepted: false,
    reportUrl:
      "https://admin.example.test/admin/weekly-cost-review?reportId=saved",
  });
});
it("does not expose connection errors or claim acceptance if persistence fails", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  m.enqueue.mockRejectedValue(new Error("private connection secret"));
  const response = await action(args());
  expect(response.status).toBe(503);
  expect(await response.text()).not.toContain("secret");
});
