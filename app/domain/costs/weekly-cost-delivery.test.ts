import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  find: vi.fn(),
  reclaim: vi.fn(),
  send: vi.fn(),
  settings: vi.fn(),
}));
vi.mock("~/lib/prisma/client.server", () => ({
  default: {
    wppEvent: {
      create: mocks.create,
      update: mocks.update,
      findUniqueOrThrow: mocks.find,
      updateMany: mocks.reclaim,
    },
  },
}));
vi.mock("~/domain/wuzapi/wuzapi.service.server", () => ({
  wuzapiOperation: mocks.send,
}));
vi.mock("./weekly-cost-review-settings.server", () => ({
  getWeeklyCostReviewSettings: mocks.settings,
}));
import {
  deliverWeeklyCostReview,
  formatWeeklyCostMessage,
  formatWeeklyCostAttachment,
  runWeeklyStage,
} from "./weekly-cost-delivery.server";
import type { loadWeeklyCostReview } from "./weekly-cost-review.server";
function report() {
  return {
    period: {
      start: new Date("2026-12-21T03:00:00Z"),
      end: new Date("2026-12-28T03:00:00Z"),
    },
    summary: { rises: 6, drops: 0, affectedSheets: 3 },
    items: Array.from({ length: 7 }, (_, i) => ({
      itemId: `i${i}`,
      name: `Insumo ${i}`,
      changePercent: i + 1,
      baselineAverage: 10,
      recentAverage: 11,
      unit: "KG",
      status: "rise",
      affectedSheets: [],
      affectedMenuItemIds: [],
    })),
  } as unknown as Awaited<ReturnType<typeof loadWeeklyCostReview>>;
}
describe("weekly WhatsApp report", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.update.mockResolvedValue({});
    mocks.settings.mockResolvedValue({
      provider: "wuzapi",
      enabled: true,
      phone: "44999999999",
    });
    mocks.send.mockResolvedValue({ messageId: "m1", status: "accepted" });
  });
  it("shows the five largest increases in descending order", () => {
    const message = formatWeeklyCostMessage(report(), 12);
    expect(message).toContain("1. Insumo 6: +7.00%");
    expect(message).toContain("5. Insumo 2: +3.00%");
    expect(message).not.toContain("Insumo 1:");
    expect(message).toContain("12 fichas/variações recalculadas");
  });
  it("includes monthly-only increases and the purchase date in the report", () => {
    const data = report();
    data.items[0] = {
      ...data.items[0],
      changePercent: 0,
      monthlyChangePercent: 30,
      monthlyReferenceCost: 8,
      lastPurchaseAt: "2026-12-10T12:00:00Z",
      carriedForward: true,
    };
    const message = formatWeeklyCostMessage(data, 12);
    expect(message).toContain("1. Insumo 0: +30.00% (mês)");
    expect(message).toContain("semana: 0.00% | mês: 30.00%");
    expect(message).toContain("última compra: 10/12/2026");
    const attachment = formatWeeklyCostAttachment(data);
    expect(attachment).toContain("sem compras na semana");
    expect(attachment).toContain("Mês anterior:");
    expect(attachment).not.toContain("Médias simples");
  });
  it("sends through WuzAPI and attaches a UTF-8 report for significant changes", async () => {
    expect(await deliverWeeklyCostReview(report(), 12)).toMatchObject({
      status: "accepted",
      attachment: true,
    });
    expect(mocks.send.mock.calls[0].slice(0, 2)).toEqual(["POST", "send-text"]);
    expect(mocks.send.mock.calls[1][2]).toMatchObject({
      phone: "5544999999999",
      fileName: "custos-semana-2026-12-21.html",
    });
    expect(mocks.send.mock.calls[1][2].document).toMatch(
      /^data:text\/html;base64,/
    );
  });
  it("still attaches the HTML report when there are no relevant changes", async () => {
    const data = report();
    data.summary.rises = 0;
    data.summary.drops = 0;
    data.items = [];
    expect(await deliverWeeklyCostReview(data, 1)).toMatchObject({ attachment: true });
    expect(mocks.send.mock.calls[1][1]).toBe("send-document/html");
    const body = mocks.send.mock.calls[1][2].document.split(",")[1];
    expect(Buffer.from(body, "base64").toString("utf8")).toContain("Nenhuma variação relevante");
  });
  it("gives explicit reruns separate text and attachment claims", async () => {
    await deliverWeeklyCostReview(report(), 1, [], "rerun-job");
    expect(mocks.create.mock.calls.map(([args]) => args.data.payload.key)).toEqual([
      "rerun-job:5544999999999:text", "rerun-job:5544999999999:attachment",
    ]);
  });
  it("skips delivery when disabled and rejects unsupported providers", async () => {
    mocks.settings.mockResolvedValueOnce({ enabled: false });
    expect(await deliverWeeklyCostReview(report(), 1)).toMatchObject({
      status: "disabled",
    });
    expect(mocks.send).not.toHaveBeenCalled();
    mocks.settings.mockResolvedValueOnce({ enabled: true, provider: "zapi" });
    await expect(deliverWeeklyCostReview(report(), 1)).rejects.toThrow(
      "wuzapi only"
    );
  });
  it("does not repeat completed stages", async () => {
    mocks.create.mockRejectedValue({ code: "P2002" });
    mocks.find.mockResolvedValue({
      payload: { status: "completed", result: { messageId: "old" } },
    });
    const work = vi.fn();
    expect(await runWeeklyStage("week:text", work)).toEqual({
      messageId: "old",
    });
    expect(work).not.toHaveBeenCalled();
  });
  it("does not repeat an uncertain provider request", async () => {
    mocks.create.mockRejectedValue({ code: "P2002" });
    mocks.find.mockResolvedValue({ payload: { status: "running" } });
    await expect(runWeeklyStage("week:text", mocks.send)).rejects.toThrow(
      "inspect persisted"
    );
    expect(mocks.send).not.toHaveBeenCalled();
  });
  it("reruns a failed stage only when it is retryable", async () => {
    mocks.create.mockRejectedValue({ code: "P2002" });
    mocks.find.mockResolvedValue({ payload: { status: "needs-review" } });
    mocks.reclaim.mockResolvedValue({ count: 1 });
    const work = vi.fn().mockResolvedValue({ updatedSheets: 1 });
    await expect(runWeeklyStage("week:text", work)).rejects.toThrow(
      "incomplete"
    );
    expect(
      await runWeeklyStage("week:recalculate:a", work, { retryable: true })
    ).toEqual({ updatedSheets: 1 });
    expect(work).toHaveBeenCalledTimes(1);
  });
  it("does not take over a stage that is still running", async () => {
    mocks.create.mockRejectedValue({ code: "P2002" });
    mocks.find.mockResolvedValue({
      payload: { status: "running" },
      createdAt: new Date(),
    });
    const work = vi.fn();
    await expect(
      runWeeklyStage("week:recalculate:a", work, { retryable: true })
    ).rejects.toThrow("incomplete");
    expect(work).not.toHaveBeenCalled();
  });
  it("marks failed sends for manual review", async () => {
    mocks.send.mockRejectedValue(new Error("timeout"));
    await expect(runWeeklyStage("week:text", mocks.send)).rejects.toThrow(
      "timeout"
    );
    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { payload: expect.objectContaining({ status: "needs-review" }) },
      })
    );
  });
});
