import { ZApiError } from "~/domain/z-api/zapi-client.server";

export class WuzapiError extends ZApiError {}
export type WuzapiOptions = { timeoutMs?: number };

export async function wuzapiRequest(
  method: "GET" | "POST",
  path: string,
  body?: Record<string, unknown>,
  options?: WuzapiOptions,
): Promise<Record<string, any>> {
  const token = process.env.WUZAPI_TOKEN?.trim();
  if (!token) throw new WuzapiError("Configure WUZAPI_TOKEN no servidor.", 503, null, path);
  const baseUrl = process.env.WUZAPI_BASE_URL?.trim() || "https://wuzapi.amodomio.com.br";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options?.timeoutMs ?? 15_000);
  try {
    const response = await fetch(`${baseUrl.replace(/\/$/, "")}${path}`, {
      method,
      headers: { Token: token, "Content-Type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: controller.signal,
      redirect: "error",
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || result?.success === false || result?.error) {
      // Do not expose provider bodies: they may contain credentials or private content.
      throw new WuzapiError("Operação rejeitada pela WuzAPI.", response.ok ? 502 : response.status, null, path);
    }
    if (!result || typeof result !== "object" || Array.isArray(result))
      throw new WuzapiError("Resposta inválida da WuzAPI.", 502, null, path);
    return result;
  } catch (error) {
    if (error instanceof WuzapiError) throw error;
    throw new WuzapiError("WuzAPI sem resposta. Verifique o resultado antes de repetir a operação.", 504, null, path);
  } finally {
    clearTimeout(timer);
  }
}

export async function getWuzapiConnection(options?: WuzapiOptions) {
  const response = await wuzapiRequest("GET", "/session/status", undefined, options);
  if (typeof response.data?.connected !== "boolean" || typeof response.data?.loggedIn !== "boolean")
    throw new WuzapiError("Resposta de conexão inválida da WuzAPI.", 502, null, "/session/status");
  return { connected: response.data.connected && response.data.loggedIn };
}
