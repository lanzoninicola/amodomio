import type { SerializeFrom } from "@remix-run/node";
import prisma from "~/lib/prisma/client.server";
import {
  weeklyCostPeriod,
  type loadWeeklyCostReview,
} from "./weekly-cost-review.server";
import type { recalculateWeeklyCostSheets } from "./weekly-cost-recalculation.server";

const REPORT_EVENT_TYPE = "weekly-cost-report";
type Report = Awaited<ReturnType<typeof loadWeeklyCostReview>>;
type Recalculation = Awaited<ReturnType<typeof recalculateWeeklyCostSheets>>;
type SnapshotPayload = {
  version: 1;
  report: SerializeFrom<typeof loadWeeklyCostReview>;
  recalculation: SerializeFrom<typeof recalculateWeeklyCostSheets>;
  delivery: {
    status: "pending" | "disabled" | "accepted" | "failed";
    attachment?: boolean;
  };
};

// Append complete results; a failed later run must not replace a saved report.
export async function saveWeeklyCostReport(
  report: Report,
  recalculation: Recalculation,
  jobId?: string
) {
  const payload: SnapshotPayload = JSON.parse(
    JSON.stringify({
      version: 1,
      report,
      recalculation,
      delivery: { status: "pending" },
    })
  );
  const data = { type: REPORT_EVENT_TYPE, direction: "outbound", payload };
  const select = { id: true, createdAt: true } as const;
  const saved = jobId
    ? await prisma.wppEvent.upsert({
        where: { id: `weekly-cost-report:${jobId}` },
        create: { id: `weekly-cost-report:${jobId}`, ...data },
        update: {},
        select,
      })
    : await prisma.wppEvent.create({ data, select });
  return { id: saved.id, savedAt: saved.createdAt.toISOString() };
}

export async function recordWeeklyCostReportDelivery(
  id: string,
  delivery: SnapshotPayload["delivery"]
) {
  const saved = await prisma.wppEvent.findUniqueOrThrow({
    where: { id },
    select: { payload: true },
  });
  const payload = saved.payload as unknown as SnapshotPayload;
  await prisma.wppEvent.update({
    where: { id },
    data: { payload: { ...payload, delivery } },
  });
}

export async function loadLatestWeeklyCostReport(now = new Date()) {
  const saved = await prisma.wppEvent.findFirst({
    where: { type: REPORT_EVENT_TYPE },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true, createdAt: true, payload: true },
  });
  return decodeSnapshot(saved, now);
}

export async function loadWeeklyCostReportHistory() {
  const rows = await prisma.wppEvent.findMany({
    where: { type: REPORT_EVENT_TYPE },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 30,
    select: { id: true, createdAt: true },
  });
  return rows.map((row) => ({
    id: row.id,
    savedAt: row.createdAt.toISOString(),
  }));
}

export async function loadWeeklyCostReportById(id: string, now = new Date()) {
  const saved = await prisma.wppEvent.findFirst({
    where: { id, type: REPORT_EVENT_TYPE },
    select: { id: true, createdAt: true, payload: true },
  });
  return decodeSnapshot(saved, now);
}

function decodeSnapshot(
  saved: { id: string; createdAt: Date; payload: unknown } | null,
  now: Date
) {
  if (!saved) return null;
  const payload = saved.payload as unknown as SnapshotPayload;
  if (
    payload?.version !== 1 ||
    !payload.report?.period?.start ||
    !Array.isArray(payload.report.items) ||
    !Array.isArray(payload.recalculation?.failures) ||
    !["pending", "disabled", "accepted", "failed"].includes(
      payload.delivery?.status
    )
  ) {
    throw new Error("Invalid saved weekly cost report");
  }
  return {
    id: saved.id,
    savedAt: saved.createdAt.toISOString(),
    report: payload.report,
    recalculation: payload.recalculation,
    delivery: payload.delivery,
    isCurrentPeriod:
      payload.report.period.start === weeklyCostPeriod(now).start.toISOString(),
  };
}
