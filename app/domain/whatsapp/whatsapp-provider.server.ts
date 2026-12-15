import { zapiInstancePath, zapiRequest, getZapiConnection } from "~/domain/z-api/zapi-client.server";
import { wuzapiOperation } from "~/domain/wuzapi/wuzapi.service.server";
import { getWuzapiConnection } from "~/domain/wuzapi/wuzapi-client.server";
import type { WhatsappProvider } from "./whatsapp-provider";
import { getWhatsappProvider } from "./whatsapp-settings.server";

export type WhatsappRequestOptions = { timeoutMs?: number; provider?: WhatsappProvider };

/** Keeps existing callers compatible while dispatching every operation through the selected provider. */
export async function whatsappRequest<T = any>(method: "GET" | "POST", path: string, body?: any, options?: WhatsappRequestOptions): Promise<T> {
  const provider = options?.provider ?? await getWhatsappProvider();
  if (provider === "zapi") return zapiRequest<T>(method, path, body, options);
  const operation = path.slice(`${zapiInstancePath}/`.length);
  return wuzapiOperation(method, operation, body, options);
}

export async function getWhatsappConnection(options?: WhatsappRequestOptions) {
  return (options?.provider ?? await getWhatsappProvider()) === "wuzapi" ? getWuzapiConnection(options) : getZapiConnection(options);
}
