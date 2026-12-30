import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({
  create: vi.fn(),
  find: vi.fn(),
  list: vi.fn(),
  claim: vi.fn(),
  transaction: vi.fn(),
  lock: vi.fn(),
  update: vi.fn(),
  recalc: vi.fn(),
  report: vi.fn(),
  save: vi.fn(),
  snapshot: vi.fn(),
  deliver: vi.fn(),
  record: vi.fn(),
}));
vi.mock("~/lib/prisma/client.server", () => ({
  default: {
    $transaction: m.transaction,
    wppEvent: {
      create: m.create,
      findFirst: m.find,
      findMany: m.list,
      updateMany: m.claim,
      update: m.update,
    },
  },
}));
vi.mock("./weekly-cost-review.server", () => ({
  weeklyCostPeriod: () => ({ start: new Date("2026-12-14T03:00:00Z") }),
  loadWeeklyCostReview: m.report,
}));
vi.mock("./weekly-cost-recalculation.server", () => ({
  recalculateWeeklyCostSheets: m.recalc,
}));
vi.mock("./weekly-cost-delivery.server", () => ({
  deliverWeeklyCostReview: m.deliver,
}));
vi.mock("./weekly-cost-report-snapshot.server", () => ({
  saveWeeklyCostReport: m.save,
  loadWeeklyCostReportById: m.snapshot,
  recordWeeklyCostReportDelivery: m.record,
}));
import {
  enqueueWeeklyCostJob,
  executeWeeklyCostJob,
  findNextWeeklyCostJob,
  weeklyCostJobLinks,
  type WeeklyCostRun,
} from "./weekly-cost-run.server";
const now = new Date("2026-12-26T12:00:00Z");
const snapshot = () => ({
  id: "saved",
  report: {
    period: {
      start: "2026-12-14T03:00:00Z",
      end: "2026-12-21T03:00:00Z",
      baselineStart: "2026-11-16T03:00:00Z",
      monthReference: "2026-11-21T03:00:00Z",
    },
    items: [],
  },
  recalculation: { updatedSheets: 5, failures: [] },
});
const lastState = () =>
  m.update.mock.calls.at(-1)?.[0].data.payload as WeeklyCostRun;
beforeEach(() => {
  vi.resetAllMocks();
  m.create.mockResolvedValue({});
  m.find.mockResolvedValue(null);
  m.transaction.mockImplementation(async (work) => work({
    $executeRaw: m.lock,
    wppEvent: { findFirst: m.find, create: m.create },
  }));
  m.claim.mockResolvedValue({ count: 1 });
  m.update.mockResolvedValue({});
  m.record.mockResolvedValue(undefined);
  m.recalc.mockResolvedValue({ updatedSheets: 5, failures: [] });
  m.report.mockResolvedValue({});
  m.save.mockResolvedValue({ id: "saved" });
  m.deliver.mockResolvedValue({ status: "accepted", attachment: true });
  m.snapshot.mockResolvedValueOnce(null).mockResolvedValue(snapshot());
  vi.spyOn(console, "error").mockImplementation(() => {});
});
it("persists a queued job without performing business work", async () => {
  const job = await enqueueWeeklyCostJob(now);
  expect(job).toMatchObject({ status: "queued", attempts: 0 });
  expect(m.recalc).not.toHaveBeenCalled();
  expect(m.deliver).not.toHaveBeenCalled();
});
it("returns the active run instead of starting another", async () => {
  const job = await enqueueWeeklyCostJob(now);
  m.create.mockClear();
  m.find.mockResolvedValue({ payload: { ...job, status: "running" } });
  expect((await enqueueWeeklyCostJob(now)).id).toBe(job.id);
  expect(m.create).not.toHaveBeenCalled();
});
it("takes the enqueue lock before checking and inserting an active job", async () => {
  const order: string[] = [];
  m.lock.mockImplementation(async () => { order.push("lock"); });
  m.find.mockImplementation(async () => { order.push("find"); return null; });
  m.create.mockImplementation(async () => { order.push("create"); return {}; });
  await enqueueWeeklyCostJob(now);
  expect(order).toEqual(["lock", "find", "create"]);
  expect(m.find).toHaveBeenCalledWith(expect.objectContaining({
    where: { type: "weekly-cost-run", OR: [
      { payload: { path: ["status"], equals: "queued" } },
      { payload: { path: ["status"], equals: "running" } },
    ] },
  }));
});
it("starts an independent run after the previous one finished", async () => {
  const first = await enqueueWeeklyCostJob(now);

  const second = await enqueueWeeklyCostJob(now);
  expect(second.id).not.toBe(first.id);
  await executeWeeklyCostJob(second);
  expect(m.recalc).toHaveBeenCalledWith(now, expect.any(Function), second.id);
  expect(m.save).toHaveBeenCalledWith(expect.anything(), expect.anything(), second.id);
  expect(m.deliver).toHaveBeenCalledWith(expect.anything(), 5, [], second.id);
});
it("claims once, publishes progress, saves before delivery, and marks completion", async () => {
  const job = await enqueueWeeklyCostJob(now);
  const order: string[] = [];
  m.recalc.mockImplementation(async (_now, onProgress) => {
    order.push("recalc");
    await onProgress({
      phase: "recalculation",
      completed: 1,
      total: 2,
      failed: 0,
      currentSheet: "Ficha",
    });
    return { updatedSheets: 5, failures: [] };
  });
  m.report.mockImplementation(async () => {
    order.push("report");
    return {};
  });
  m.save.mockImplementation(async () => {
    order.push("save");
    return { id: "saved" };
  });
  m.deliver.mockImplementation(async () => {
    order.push("delivery");
    return { status: "accepted", attachment: true };
  });
  await executeWeeklyCostJob(job);
  expect(order).toEqual(["recalc", "report", "save", "delivery"]);
  expect(lastState()).toMatchObject({
    status: "completed",
    stage: "finished",
    reportId: "saved",
    progress: { completed: 1, total: 2 },
  });
  expect(m.deliver.mock.calls[0][0].period.start).toBeInstanceOf(Date);
});
it("does no work when another worker already won the claim", async () => {
  const job = await enqueueWeeklyCostJob(now);
  m.claim.mockResolvedValue({ count: 0 });
  await executeWeeklyCostJob(job);
  expect(m.recalc).not.toHaveBeenCalled();
  expect(m.snapshot).not.toHaveBeenCalled();
});
it("resumes a saved snapshot rather than recalculating or replacing the sent report", async () => {
  const job = await enqueueWeeklyCostJob(now);
  m.snapshot.mockReset().mockResolvedValue(snapshot());
  await executeWeeklyCostJob({ ...job, status: "running", stage: "delivery" });
  expect(m.recalc).not.toHaveBeenCalled();
  expect(m.save).not.toHaveBeenCalled();
  expect(lastState().status).toBe("completed");
});
it("completes with a visible warning if WhatsApp is disabled", async () => {
  const job = await enqueueWeeklyCostJob(now);
  m.deliver.mockResolvedValue({ status: "disabled", attachment: false });
  await executeWeeklyCostJob(job);
  expect(lastState()).toMatchObject({
    status: "completed_with_warnings",
    delivery: { status: "disabled" },
  });
});
it("preserves the saved report and requires review after an uncertain send", async () => {
  const job = await enqueueWeeklyCostJob(now);
  m.deliver.mockRejectedValue(new Error("Weekly stage incomplete (text)"));
  await executeWeeklyCostJob(job);
  expect(lastState()).toMatchObject({
    status: "needs_review",
    reportId: "saved",
  });
});
it("records a terminal failure without exposing secrets", async () => {
  const job = await enqueueWeeklyCostJob(now);
  m.recalc.mockRejectedValue(new Error("private-secret"));
  await executeWeeklyCostJob(job);
  expect(lastState().status).toBe("failed");
  expect(JSON.stringify(lastState())).not.toContain("private-secret");
  expect(m.deliver).not.toHaveBeenCalled();
});
it("waits for the safety window before recovering an interrupted job", async () => {
  const job = await enqueueWeeklyCostJob(now);
  m.list.mockResolvedValue([
    {
      payload: {
        ...job,
        status: "running",
        heartbeatAt: "2026-12-26T11:59:00Z",
      },
    },
  ]);
  expect(await findNextWeeklyCostJob(now)).toBeNull();
  expect(
    (await findNextWeeklyCostJob(new Date("2026-12-26T12:15:01Z")))?.id
  ).toBe(job.id);
});
it("returns absolute browser and machine URLs without any credentials", () => {
  const links = weeklyCostJobLinks(
    "https://admin.example.test/api/jobs/weekly-cost-review",
    "run:123",
    "saved"
  );
  expect(links.trackingUrl).toBe(
    "https://admin.example.test/admin/weekly-cost-review/jobs/run%3A123"
  );
  expect(links.statusUrl).toContain("/api/jobs/weekly-cost-review/run%3A123");
  expect(links.reportUrl).toContain("?reportId=saved");
});

it("keeps week-based stage keys when resuming a job queued under the old ID", async () => {
  const job = await enqueueWeeklyCostJob(now);
  await executeWeeklyCostJob({ ...job, id: `weekly-cost-run:${job.periodStart}` });
  expect(m.recalc).toHaveBeenCalledWith(now, expect.any(Function), undefined);
  expect(m.deliver).toHaveBeenCalledWith(expect.anything(), 5, [], undefined);
});

it("reuses a queued job even across a weekly boundary", async () => {
  const active = await enqueueWeeklyCostJob(now);
  m.find.mockResolvedValue({ payload: active });
  m.create.mockClear();
  expect(await enqueueWeeklyCostJob(new Date("2027-01-04T12:00:00Z"))).toEqual(active);
  expect(m.create).not.toHaveBeenCalled();
});
it("does not claim acceptance if the enqueue transaction fails", async () => {
  m.lock.mockRejectedValue(new Error("database unavailable"));
  await expect(enqueueWeeklyCostJob(now)).rejects.toThrow("database unavailable");
  expect(m.create).not.toHaveBeenCalled();
});
