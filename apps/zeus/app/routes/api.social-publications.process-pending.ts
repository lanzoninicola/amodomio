import {
  json,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
} from "@remix-run/node";
import {
  enforceApiKey,
  enforceRateLimit,
} from "~/domain/z-api/route-helpers.server";
import { processPendingSocialPosts } from "~/domain/social-publication/social-publisher.server";
export function loader(_args: LoaderFunctionArgs) {
  return json({ error: "method_not_allowed" }, { status: 405 });
}
export async function action({ request }: ActionFunctionArgs) {
  if (request.method !== "POST")
    return json({ error: "method_not_allowed" }, { status: 405 });
  const denied = enforceApiKey(request);
  if (denied) return denied;
  const limited = enforceRateLimit(request, 6, "social-pending-worker");
  if (limited) return limited;
  try {
    return json(await processPendingSocialPosts(), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return json({ error: "processing_unavailable" }, { status: 503 });
  }
}
