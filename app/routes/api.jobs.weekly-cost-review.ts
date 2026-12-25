import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { authorizeWeeklyCostJob } from "~/domain/costs/weekly-cost-job-auth.server";
import { recalculateWeeklyCostSheets } from "~/domain/costs/weekly-cost-recalculation.server";
import { loadWeeklyCostReview } from "~/domain/costs/weekly-cost-review.server";
import { deliverWeeklyCostReview } from "~/domain/costs/weekly-cost-delivery.server";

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
    const now = new Date();
    const recalculation = await recalculateWeeklyCostSheets(now);
    const report = await loadWeeklyCostReview(now);
    const delivery = await deliverWeeklyCostReview(
      report,
      recalculation.updatedSheets
    );
    return json(
      {
        period: report.period,
        recalculation,
        summary: report.summary,
        delivery,
        reportPath: "/admin/weekly-cost-review",
      },
      { headers }
    );
  } catch {
    return json(
      {
        error:
          "Weekly job did not complete. Inspect weekly-cost-job events before retrying; previous steps may have completed.",
      },
      { status: 500, headers }
    );
  }
}
