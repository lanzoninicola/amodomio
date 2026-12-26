import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ auth: vi.fn(), snapshot: vi.fn() }));
vi.mock("~/domain/auth/google.server", () => ({
  authenticator: { isAuthenticated: m.auth },
}));
vi.mock("~/domain/costs/weekly-cost-report-snapshot.server", () => ({
  loadLatestWeeklyCostReport: m.snapshot,
}));
import { loader } from "./admin.weekly-cost-review";
const args = () => ({
  request: new Request("http://localhost/admin/weekly-cost-review"),
  params: {},
  context: {},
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
