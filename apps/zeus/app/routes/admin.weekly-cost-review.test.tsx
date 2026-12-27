import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({
  auth: vi.fn(),
  snapshot: vi.fn(),
  byId: vi.fn(),
}));
vi.mock("~/domain/auth/google.server", () => ({
  authenticator: { isAuthenticated: m.auth },
}));
vi.mock("~/domain/costs/weekly-cost-report-snapshot.server", () => ({
  loadLatestWeeklyCostReport: m.snapshot,
  loadWeeklyCostReportById: m.byId,
}));
import { loader } from "./admin.weekly-cost-review";
const args = () => ({
  request: new Request("http://localhost/admin/weekly-cost-review"),
  params: {},
  context: {},
});
it("loads the snapshot linked to a specific job instead of a newer report", async () => {
  m.auth.mockResolvedValue({ id: "user" });
  m.byId.mockResolvedValue({ id: "saved-for-this-job" });
  const response = await loader({
    ...args(),
    request: new Request(
      "http://localhost/admin/weekly-cost-review?reportId=saved-for-this-job"
    ),
  });
  expect(await response.data.payload).toEqual({ id: "saved-for-this-job" });
  expect(m.byId).toHaveBeenCalledWith("saved-for-this-job");
  expect(m.snapshot).not.toHaveBeenCalled();
});
beforeEach(() => {
  vi.resetAllMocks();
});
it("checks authentication before reading the saved report", async () => {
  m.auth.mockResolvedValue(null);
  await expect(loader(args())).rejects.toMatchObject({ status: 302 });
  expect(m.snapshot).not.toHaveBeenCalled();
});
it("defers only the saved report query when opening the page", async () => {
  m.auth.mockResolvedValue({ id: "user" });
  const saved = { id: "snapshot", report: { items: [] } };
  m.snapshot.mockResolvedValue(saved);
  const response = await loader(args());
  expect(await response.data.payload).toEqual(saved);
  expect(m.snapshot).toHaveBeenCalledTimes(1);
});
it("does not generate a report when the job has never saved one", async () => {
  m.auth.mockResolvedValue({ id: "user" });
  m.snapshot.mockResolvedValue(null);
  const response = await loader(args());
  expect(await response.data.payload).toBeNull();
});
