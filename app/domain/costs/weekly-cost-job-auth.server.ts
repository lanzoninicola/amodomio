import { timingSafeEqual } from "node:crypto";
import { json } from "@remix-run/node";

export function authorizeWeeklyCostJob(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  const secret = process.env.WEEKLY_COST_REVIEW_SECRET;
  if (!secret)
    return json(
      { error: "Weekly review is not configured" },
      { status: 503, headers }
    );
  const actual = Buffer.from(request.headers.get("authorization") || "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
    return json({ error: "Unauthorized" }, { status: 401, headers });
  return null;
}
