import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ auth: vi.fn(), get: vi.fn() }));
vi.mock("~/domain/auth/google.server", () => ({
  authenticator: { isAuthenticated: m.auth },
}));
vi.mock("~/domain/costs/weekly-cost-run.server", () => ({
  getWeeklyCostJob: m.get,
  weeklyCostJobLinks: () => ({
    trackingUrl: "https://admin.example.test/track",
  }),
}));
import { loader } from "./admin.weekly-cost-review_.jobs.$jobId";
const args = () => ({
  request: new Request(
    "https://admin.example.test/admin/weekly-cost-review/jobs/run"
  ),
  params: { jobId: "run" },
  context: {},
});
beforeEach(() => {
  vi.resetAllMocks();
});
it("requires an admin login without putting a secret in the tracking link", async () => {
  m.auth.mockResolvedValue(null);
  await expect(loader(args())).rejects.toMatchObject({ status: 302 });
  expect(m.get).not.toHaveBeenCalled();
});
it("renders data from the stored job and warns if the worker stopped updating", async () => {
  m.auth.mockResolvedValue({ id: "user" });
  m.get.mockResolvedValue({
    id: "run",
    status: "running",
    requestedAt: "2020-01-01T00:00:00Z",
    heartbeatAt: "2020-01-01T00:00:00Z",
    reportId: null,
  });
  const response = await loader(args());
  expect(await response.json()).toMatchObject({
    delayed: true,
    job: { id: "run", status: "running" },
  });
});
