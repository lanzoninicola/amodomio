import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({
  create: vi.fn(),
  find: vi.fn(),
  get: vi.fn(),
  update: vi.fn(),
  calculate: vi.fn(),
  upsert: vi.fn(),
}));
vi.mock("~/lib/prisma/client.server", () => ({
  default: {
    wppEvent: {
      create: m.create,
      findFirst: m.find,
      findUniqueOrThrow: m.get,
      update: m.update,
      upsert: m.upsert,
    },
  },
}));
vi.mock("./weekly-cost-review.server", () => ({
  weeklyCostPeriod: () => ({ start: new Date("2026-12-14T03:00:00Z") }),
  loadWeeklyCostReview: m.calculate,
}));
import {
  saveWeeklyCostReport,
  loadLatestWeeklyCostReport,
  recordWeeklyCostReportDelivery,
} from "./weekly-cost-report-snapshot.server";
const payload = () => ({
  version: 1,
  report: { period: { start: "2026-12-14T03:00:00.000Z" }, items: [] },
  recalculation: {
    updatedSheets: 5,
    failures: [{ step: "ficha x", error: "failed" }],
  },
  delivery: { status: "pending" },
});
beforeEach(() => vi.resetAllMocks());
it("returns an explicit empty state without calculating or writing", async () => {
  m.find.mockResolvedValue(null);
  expect(await loadLatestWeeklyCostReport()).toBeNull();
  expect(m.calculate).not.toHaveBeenCalled();
  expect(m.create).not.toHaveBeenCalled();
});
it("loads the latest persisted report and partial recalculation warnings", async () => {
  m.find.mockResolvedValue({
    id: "r",
    createdAt: new Date("2026-12-26T12:00:00Z"),
    payload: payload(),
  });
  const saved = await loadLatestWeeklyCostReport();
  expect(saved).toMatchObject({
    id: "r",
    isCurrentPeriod: true,
    recalculation: { failures: [{ step: "ficha x" }] },
  });
  expect(m.find).toHaveBeenCalledWith(
    expect.objectContaining({
      where: { type: "weekly-cost-report" },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    })
  );
  expect(m.calculate).not.toHaveBeenCalled();
});
it("identifies reports from older weeks without replacing them", async () => {
  const data = payload();
  data.report.period.start = "2026-12-07T03:00:00.000Z";
  m.find.mockResolvedValue({ id: "r", createdAt: new Date(), payload: data });
  expect((await loadLatestWeeklyCostReport())?.isCurrentPeriod).toBe(false);
  expect(m.create).not.toHaveBeenCalled();
});
it("serializes dates and appends a snapshot with a pending delivery state", async () => {
  m.create.mockResolvedValue({
    id: "r",
    createdAt: new Date("2026-12-26T12:00:00Z"),
  });
  const report = {
    period: { start: new Date("2026-12-14T03:00:00Z") },
    items: [],
  };
  await saveWeeklyCostReport(
    report as never,
    { updatedSheets: 5, failures: [] } as never
  );
  expect(m.create.mock.calls[0][0].data.payload.report.period.start).toBe(
    "2026-12-14T03:00:00.000Z"
  );
  expect(m.create.mock.calls[0][0].data.payload.delivery.status).toBe(
    "pending"
  );
});
it("records disabled delivery while preserving the saved analysis", async () => {
  m.get.mockResolvedValue({ payload: payload() });
  await recordWeeklyCostReportDelivery("r", {
    status: "disabled",
    attachment: false,
  });
  expect(m.update).toHaveBeenCalledWith({
    where: { id: "r" },
    data: {
      payload: {
        ...payload(),
        delivery: { status: "disabled", attachment: false },
      },
    },
  });
});
it("rejects an invalid snapshot instead of silently calculating on page load", async () => {
  m.find.mockResolvedValue({ payload: { version: 99 } });
  await expect(loadLatestWeeklyCostReport()).rejects.toThrow("Invalid saved");
  expect(m.calculate).not.toHaveBeenCalled();
});
it("keeps one immutable snapshot for a queued job across restarts", async () => {
  m.upsert.mockResolvedValue({
    id: "weekly-cost-report:run",
    createdAt: new Date("2026-12-26T12:00:00Z"),
  });
  await saveWeeklyCostReport(
    { period: { start: new Date() }, items: [] } as never,
    { updatedSheets: 5, failures: [] } as never,
    "run"
  );
  expect(m.upsert).toHaveBeenCalledWith(
    expect.objectContaining({
      where: { id: "weekly-cost-report:run" },
      update: {},
    })
  );
  expect(m.create).not.toHaveBeenCalled();
});
