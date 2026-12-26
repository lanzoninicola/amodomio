import { json, type LoaderFunctionArgs } from "@remix-run/node";
import { authenticator } from "~/domain/auth/google.server";
import { getWhatsappProvider } from "~/domain/whatsapp/whatsapp-settings.server";
import type { WhatsappProvider } from "~/domain/whatsapp/whatsapp-provider";
import { getWhatsappConnection } from "~/domain/whatsapp/whatsapp-provider.server";
import { enforceRateLimit } from "~/domain/z-api/route-helpers.server";

export async function loader({ request }: LoaderFunctionArgs) {
  const headers = { "Cache-Control": "no-store" };
  if (!(await authenticator.isAuthenticated(request)))
    return json({ connected: null }, { status: 401, headers });
  const limited = enforceRateLimit(request, 60, "zapi-header-status");
  if (limited) return limited;
  let provider: WhatsappProvider | null = null;
  try {
    provider = await getWhatsappProvider();
    const result = await getWhatsappConnection({ timeoutMs: 5_000, provider });
    return json(
      { provider, connected: result.connected, checkedAt: Date.now() },
      { headers }
    );
  } catch {
    return json(
      { provider, connected: null, checkedAt: Date.now() },
      { status: 502, headers }
    );
  }
}
