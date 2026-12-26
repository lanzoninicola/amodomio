import { authorizeWeeklyCostJob } from "~/domain/costs/weekly-cost-job-auth.server";
import {
  json,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
} from "@remix-run/node";
import { loadWeeklyCostReview } from "~/domain/costs/weekly-cost-review.server";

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
    const report = await loadWeeklyCostReview();
    // Scheduler stores at most 16 KiB per response. Full detail remains in the admin report.
    return json(
      {
        generatedAt: report.generatedAt,
        period: report.period,
        summary: report.summary,
        thresholdPercent: report.thresholdPercent,
        excludedSamples: report.excludedSamples,
        reportPath: "/admin/weekly-cost-review",
        highlights: report.items
          .filter((item) => item.status === "rise" || item.status === "drop")
          .slice(0, 10)
          .map(
            ({
              name,
              status,
              changePercent,
              recentAverage,
              baselineAverage,
              unit,
            }) => ({
              name: name.slice(0, 120),
              status,
              changePercent,
              recentAverage,
              baselineAverage,
              unit,
            })
          ),
      },
      { headers }
    );
  } catch {
    return json(
      { error: "Unable to generate weekly cost review" },
      { status: 500, headers }
    );
  }
}
