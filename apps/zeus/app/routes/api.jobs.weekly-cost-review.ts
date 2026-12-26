import {
  json,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
} from "@remix-run/node";
import { authorizeWeeklyCostJob } from "~/domain/costs/weekly-cost-job-auth.server";
import {
  enqueueWeeklyCostJob,
  weeklyCostJobLinks,
} from "~/domain/costs/weekly-cost-run.server";

const headers = { "Cache-Control": "no-store" };
export function loader(_: LoaderFunctionArgs) {
  return json(
    { error: "Use POST" },
    { status: 405, headers: { ...headers, Allow: "POST" } }
  );
}
export async function action({ request }: ActionFunctionArgs) {
  if (request.method !== "POST") return loader({} as LoaderFunctionArgs);
  const denied = authorizeWeeklyCostJob(request);
  if (denied) return denied;
  try {
    const job = await enqueueWeeklyCostJob();
    const links = weeklyCostJobLinks(request.url, job.id, job.reportId);
    const pending = job.status === "queued" || job.status === "running";
    return json(
      {
        jobId: job.id,
        status: job.status,
        accepted: pending,
        ...links,
        message: pending
          ? "Execução aceita. Acompanhe o processamento em trackingUrl."
          : "Esta semana já possui uma execução registrada. Consulte trackingUrl.",
      },
      {
        status: pending ? 202 : 200,
        headers: { ...headers, Location: links.trackingUrl },
      }
    );
  } catch (error) {
    console.error("[weekly-cost-job] Could not enqueue", error);
    return json(
      { error: "Unable to queue weekly cost job" },
      { status: 503, headers }
    );
  }
}
