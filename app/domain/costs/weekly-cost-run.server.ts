import { randomUUID } from "node:crypto";
import prisma from "~/lib/prisma/client.server";
import {
  loadWeeklyCostReview,
  weeklyCostPeriod,
} from "./weekly-cost-review.server";
import {
  recalculateWeeklyCostSheets,
  type WeeklyCostProgress,
} from "./weekly-cost-recalculation.server";
import { deliverWeeklyCostReview } from "./weekly-cost-delivery.server";
import {
  loadWeeklyCostReportById,
  recordWeeklyCostReportDelivery,
  saveWeeklyCostReport,
} from "./weekly-cost-report-snapshot.server";

const TYPE = "weekly-cost-run";
export const WEEKLY_COST_RECOVERY_MS = 15 * 60_000;
export const weeklyCostTerminalStatuses = [
  "completed",
  "completed_with_warnings",
  "failed",
  "needs_review",
] as const;
export type WeeklyCostRun = {
  version: 1;
  id: string;
  status: "queued" | "running" | (typeof weeklyCostTerminalStatuses)[number];
  stage:
    | "queued"
    | "recalculation"
    | "sync"
    | "report"
    | "save-report"
    | "delivery"
    | "save-delivery"
    | "finished";
  periodStart: string;
  requestedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  heartbeatAt: string | null;
  attempts: number;
  progress: WeeklyCostProgress | null;
  reportId: string | null;
  delivery: {
    status: "pending" | "disabled" | "accepted" | "failed";
    attachment?: boolean;
  };
  failures: { step: string }[];
  error: string | null;
};
const json = (value: WeeklyCostRun) => JSON.parse(JSON.stringify(value));
const decode = (payload: unknown) => {
  const run = payload as WeeklyCostRun;
  if (
    run?.version !== 1 ||
    !run.id ||
    !["queued", "running", ...weeklyCostTerminalStatuses].includes(run.status)
  )
    throw new Error("Invalid weekly job record");
  return run;
};

// Each request after a finished run starts a new one, so corrected purchases are
// picked up. A queued or running job is returned instead of starting another.
export async function enqueueWeeklyCostJob(now = new Date()) {
  return prisma.$transaction(async (tx) => {
    // Serialize enqueue requests across processes without locking the worker.
    // The transaction releases this lock after the active-job check and insert.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(729001, 1)`;
    const active = await tx.wppEvent.findFirst({
      where: {
        type: TYPE,
        OR: [
          { payload: { path: ["status"], equals: "queued" } },
          { payload: { path: ["status"], equals: "running" } },
        ],
      },
      orderBy: { createdAt: "asc" },
      select: { payload: true },
    });
    if (active) return decode(active.payload);

    const periodStart = weeklyCostPeriod(now).start.toISOString();
    const id = `weekly-cost-run:${periodStart}:run:${randomUUID()}`;
    const run: WeeklyCostRun = {
      version: 1,
      id,
      status: "queued",
      stage: "queued",
      periodStart,
      requestedAt: now.toISOString(),
      startedAt: null,
      finishedAt: null,
      heartbeatAt: null,
      attempts: 0,
      progress: null,
      reportId: null,
      delivery: { status: "pending" },
      failures: [],
      error: null,
    };
    await tx.wppEvent.create({
      data: { id, type: TYPE, direction: "outbound", payload: json(run) },
    });
    return run;
  });
}

export async function getWeeklyCostJob(id: string) {
  const row = await prisma.wppEvent.findFirst({
    where: { id, type: TYPE },
    select: { payload: true },
  });
  return row ? decode(row.payload) : null;
}

// Called only while the worker owns the global PostgreSQL advisory lock.
export async function findNextWeeklyCostJob(now = new Date()) {
  const rows = await prisma.wppEvent.findMany({
    where: {
      type: TYPE,
      OR: [
        { payload: { path: ["status"], equals: "queued" } },
        { payload: { path: ["status"], equals: "running" } },
      ],
    },
    orderBy: { createdAt: "asc" },
    take: 100,
    select: { payload: true },
  });
  const runs = rows.map((row) => decode(row.payload));
  const interrupted = runs.find((run) => run.status === "running");
  if (interrupted)
    return +now -
      +new Date(interrupted.heartbeatAt ?? interrupted.requestedAt) >=
      WEEKLY_COST_RECOVERY_MS
      ? interrupted
      : null;
  return runs.find((run) => run.status === "queued") ?? null;
}

export async function executeWeeklyCostJob(candidate: WeeklyCostRun) {
  let state: WeeklyCostRun = {
    ...candidate,
    status: "running",
    startedAt: candidate.startedAt ?? new Date().toISOString(),
    heartbeatAt: new Date().toISOString(),
    attempts: candidate.attempts + 1,
    error: null,
  };
  const claimed = await prisma.wppEvent.updateMany({
    where: {
      id: candidate.id,
      type: TYPE,
      payload: { equals: json(candidate) },
    },
    data: { payload: json(state) },
  });
  if (!claimed.count) return;
  // Serialize progress and heartbeat writes so an older update cannot erase a checkpoint.
  let writes: Promise<void> = Promise.resolve();
  let heartbeatError: unknown = null;
  const patch = (changes: Partial<WeeklyCostRun>) => {
    const write = writes.then(async () => {
      if (heartbeatError) throw heartbeatError;
      const next = {
        ...state,
        ...changes,
        heartbeatAt: new Date().toISOString(),
      };
      await prisma.wppEvent.update({
        where: { id: state.id },
        data: { payload: json(next) },
      });
      state = next;
    });
    writes = write.catch(() => {});
    return write;
  };
  const heartbeat = setInterval(() => {
    void patch({}).catch((error) => {
      heartbeatError = error;
    });
  }, 10_000);
  heartbeat.unref();
  try {
    const now = new Date(candidate.requestedAt);
    // Each run owns its stages. Runs queued under the old one-per-week ID keep
    // their week-based claims, so resuming one does not resend messages.
    const stageKey =
      state.id === `weekly-cost-run:${state.periodStart}` ? undefined : state.id;
    // A deterministic snapshot survives a crash between saving it and recording its ID.
    let snapshot = await loadWeeklyCostReportById(
      state.reportId ?? `weekly-cost-report:${state.id}`
    );
    if (!snapshot) {
      await patch({ stage: "recalculation" });
      const recalculation = await recalculateWeeklyCostSheets(
        now,
        async (progress) => {
          await patch({ stage: progress.phase, progress });
        },
        stageKey
      );
      await patch({
        stage: "report",
        failures: recalculation.failures.map(({ step }) => ({ step })),
      });
      const report = await loadWeeklyCostReview(now);
      await patch({ stage: "save-report" });
      const saved = await saveWeeklyCostReport(report, recalculation, state.id);
      await patch({ reportId: saved.id });
      snapshot = await loadWeeklyCostReportById(saved.id);
      if (!snapshot) throw new Error("Saved report unavailable");
    }
    await patch({
      reportId: snapshot.id,
      stage: "delivery",
      failures: snapshot.recalculation.failures.map(({ step }) => ({ step })),
    });
    const data = snapshot.report;
    const report = {
      ...data,
      period: {
        start: new Date(data.period.start),
        end: new Date(data.period.end),
        baselineStart: new Date(data.period.baselineStart),
        monthReference: new Date(data.period.monthReference),
      },
    };
    const delivery = await deliverWeeklyCostReview(
      report,
      snapshot.recalculation.updatedSheets,
      snapshot.recalculation.failures,
      stageKey
    );
    await patch({ stage: "save-delivery", delivery });
    await recordWeeklyCostReportDelivery(snapshot.id, delivery);
    await patch({
      stage: "finished",
      status:
        state.failures.length || delivery.status === "disabled"
          ? "completed_with_warnings"
          : "completed",
      finishedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("[weekly-cost-worker] Job failed", {
      id: state.id,
      stage: state.stage,
      error,
    });
    const uncertain =
      state.stage === "delivery" &&
      /Weekly stage incomplete/.test(
        error instanceof Error ? error.message : ""
      );
    if (state.stage === "delivery" && state.reportId) {
      await recordWeeklyCostReportDelivery(state.reportId, {
        status: "failed",
      }).catch(() => {});
    }
    // Never publish raw provider/SQL errors or credentials through the status endpoint.
    await patch({
      status: uncertain ? "needs_review" : "failed",
      finishedAt: new Date().toISOString(),
      delivery:
        state.stage === "delivery" ? { status: "failed" } : state.delivery,
      error: uncertain
        ? "O envio anterior tem resultado incerto. Confira os registros do provedor antes de tentar novamente."
        : "Não foi possível concluir esta etapa. Confira os registros do servidor.",
    });
  } finally {
    clearInterval(heartbeat);
    await writes;
  }
}

export function weeklyCostJobLinks(
  requestUrl: string,
  jobId: string,
  reportId?: string | null
) {
  const encodedId = encodeURIComponent(jobId);
  return {
    trackingUrl: new URL(
      `/admin/weekly-cost-review/jobs/${encodedId}`,
      requestUrl
    ).href,
    statusUrl: new URL(`/api/jobs/weekly-cost-review/${encodedId}`, requestUrl)
      .href,
    reportUrl: new URL(
      `/admin/weekly-cost-review${
        reportId ? `?reportId=${encodeURIComponent(reportId)}` : ""
      }`,
      requestUrl
    ).href,
  };
}
