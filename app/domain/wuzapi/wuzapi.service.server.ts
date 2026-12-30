import { setTimeout as delay } from "node:timers/promises";
import { beginTrackedMessage, finishTrackedMessage } from "~/domain/z-api/message-tracking.server";
import { wuzapiRequest, getWuzapiConnection, WuzapiError, type WuzapiOptions } from "./wuzapi-client.server";

export const WUZAPI_TRACKING_INSTANCE = "provider:wuzapi";

export async function wuzapiOperation(
  method: "GET" | "POST", operation: string, body: Record<string, any> = {}, options?: WuzapiOptions,
): Promise<any> {
  if (operation.startsWith("profile-picture?")) {
    const phone = new URLSearchParams(operation.split("?")[1]).get("phone");
    const result = await wuzapiRequest("POST", "/user/avatar", { Phone: phone, Preview: false }, options);
    if (typeof result.data?.URL !== "string")
      throw new WuzapiError("Resposta de avatar inválida da WuzAPI.", 502, null, "/user/avatar");
    return [{ link: result.data.URL }];
  }
  if (operation.startsWith("contacts")) {
    const result = await wuzapiRequest("GET", "/user/contacts", undefined, options);
    if (!result.data || typeof result.data !== "object" || Array.isArray(result.data))
      throw new WuzapiError("Resposta de contatos inválida da WuzAPI.", 502, null, "/user/contacts");
    const contacts = Object.entries(result.data).map(([jid, value]) => {
      const contact = value as Record<string, string>;
      return { id: jid, phone: jid.split("@")[0], name: contact.FullName || contact.FirstName || contact.BusinessName, pushname: contact.PushName };
    });
    const query = new URLSearchParams(operation.split("?")[1]);
    const page = Number(query.get("page")) || 1;
    const pageSize = Number(query.get("pageSize")) || 20;
    return { data: contacts.slice((page - 1) * pageSize, page * pageSize), page, pageSize, total: contacts.length };
  }
  const kinds: Record<string, string> = { "send-document/txt": "document", "send-document/html": "document", "send-text": "text", "send-video": "video", "send-image": "image", "send-button-actions": "buttons" };
  const isStatus = ["send-text-status", "send-image-status", "send-video-status"].includes(operation);
  const kind = kinds[isStatus ? operation.replace(/-status$/, "") : operation];
  if (method !== "POST" || !kind) {
    throw new WuzapiError(`Operação ${operation.split("?")[0]} indisponível na integração WuzAPI.`, 422,
      { code: "provider_operation_unsupported", provider: "wuzapi" }, "/operation");
  }
  const delaySeconds = body.delayMessage ?? 0;
  if (!Number.isFinite(delaySeconds) || delaySeconds < 0 || delaySeconds > 30)
    throw new WuzapiError("O atraso na WuzAPI deve ser entre 0 e 30 segundos.", 422, null, "/operation");
  if (delaySeconds > 0) await delay(delaySeconds * 1000);
  if (!(await getWuzapiConnection(options)).connected)
    throw new WuzapiError("WhatsApp desconectado na WuzAPI.", 503, { code: "instance_disconnected" }, "/session/status");
  const trackingId = await beginTrackedMessage(body.phone, body.message || body.caption, WUZAPI_TRACKING_INSTANCE);
  const path = `/chat/send/${kind}`;
  const payload: Record<string, unknown> = { Phone: isStatus ? "status@broadcast" : body.phone };
  if (kind === "text") payload.Body = body.message;
  if (kind === "video" || kind === "image") {
    payload[kind === "video" ? "Video" : "Image"] = kind === "video" ? body.video : body.image;
    if (body.caption) payload.Caption = body.caption;
    if (body.viewOnce !== undefined) payload.ViewOnce = body.viewOnce;
  }
  if (kind === "document") {
    payload.Document = body.document;
    payload.FileName = body.fileName;
    payload.MimeType = operation === "send-document/html" ? "text/html" : "text/plain";
  }
  if (kind === "buttons") {
    payload.Body = body.message;
    if (body.footerText) payload.Footer = body.footerText;
    payload.Buttons = body.buttonActions.map((action: { id: string; text: string; url?: string }) => ({
      type: action.url ? "cta_url" : "reply", title: action.text, id: action.id, ...(action.url ? { url: action.url } : {}),
    }));
  }
  let result: Record<string, any>;
  try {
    result = await wuzapiRequest("POST", path, payload, options);
  } catch (error) {
    const rejected = error instanceof WuzapiError && error.status >= 400 && error.status < 500;
    const status = rejected ? "failed" : "unknown";
    await finishTrackedMessage(trackingId, status, undefined, rejected ? "Envio rejeitado pela WuzAPI." : "Envio sem confirmação.").catch(() => {});
    throw new WuzapiError(rejected ? "Envio rejeitado pela WuzAPI." : "Envio sem confirmação. Consulte o status antes de tentar novamente.",
      rejected ? 502 : 504, { code: rejected ? "send_rejected" : "send_outcome_unknown", trackingId, status }, "/send");
  }
  const id = result.data?.Id;
  const accepted = result.success === true && typeof id === "string" && Boolean(id.trim());
  const status = accepted ? (result.data?.Details === "Sent" ? "sent" : "accepted") : "unknown";
  const response = { provider: "wuzapi", messageId: typeof id === "string" ? id : undefined };
  try {
    await finishTrackedMessage(trackingId, status, response,
      accepted ? null : "WuzAPI não retornou confirmação e identificador da mensagem.");
  } catch {
    throw new WuzapiError("O acompanhamento do envio não foi atualizado. Não reenvie automaticamente.", 503,
      { code: "tracking_update_failed", trackingId, status: "unknown" }, "/send");
  }
  if (!accepted) throw new WuzapiError("Envio sem confirmação. Consulte o status antes de tentar novamente.", 502,
    { code: "send_outcome_unknown", trackingId, status: "unknown" }, "/send");
  return { ...response, trackingId, status, confirmed: status === "sent" };
}
