import { json, type LoaderFunctionArgs } from "@remix-run/node";
import { authorizeWeeklyCostJob } from "~/domain/costs/weekly-cost-job-auth.server";
import {
  getWeeklyCostJob,
  weeklyCostJobLinks,
} from "~/domain/costs/weekly-cost-run.server";

export async function loader({ request, params }: LoaderFunctionArgs) {
  const denied = authorizeWeeklyCostJob(request);
  if (denied) return denied;
  const job = await getWeeklyCostJob(params.jobId ?? "");
  if (!job) throw new Response("Job not found", { status: 404 });
  return json(
    {
      jobId: job.id,
      ...job,
      ...weeklyCostJobLinks(request.url, job.id, job.reportId),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
