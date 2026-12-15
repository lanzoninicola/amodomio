import type { NormalizedWebhookEvent } from "~/domain/z-api/webhook.types";
import type { MessageStatus } from "~/domain/z-api/message-status";

export const WUZAPI_INSTANCE = "provider:wuzapi";
function phoneFromJid(value: unknown) {
  if (typeof value !== "string" || !/^\d+(?::\d+)?@s\.whatsapp\.net$/.test(value)) return undefined;
  return value.split("@")[0].split(":")[0];
}
export function parseWuzapiMessage(payload: any): NormalizedWebhookEvent | null {
  const info = payload?.event?.Info;
  if (payload?.type !== "Message" || !info || typeof info.ID !== "string" || !info.ID.trim()) return null;
  if (info.IsGroup !== false || typeof info.IsFromMe !== "boolean") return null;
  const phone = info.IsFromMe ? phoneFromJid(info.Chat) : phoneFromJid(info.SenderAlt) || phoneFromJid(info.Sender) || phoneFromJid(info.Chat);
  if (!phone || info.Chat === "status@broadcast") return null;
  let message = payload.event.Message;
  for (let i = 0; i < 4; i++) {
    const inner = message?.ephemeralMessage?.message || message?.viewOnceMessage?.message || message?.viewOnceMessageV2?.message;
    if (!inner) break;
    message = inner;
  }
  const messageText = message?.conversation || message?.extendedTextMessage?.text || message?.imageMessage?.caption || message?.videoMessage?.caption || message?.documentMessage?.caption || message?.buttonsResponseMessage?.selectedDisplayText || message?.listResponseMessage?.title;
  return {
    event: "received", phone, fromMe: info.IsFromMe, messageId: info.ID,
    contactName: typeof info.PushName === "string" ? info.PushName : undefined,
    instanceId: WUZAPI_INSTANCE, messageText: typeof messageText === "string" ? messageText : undefined,
    messageType: message?.imageMessage ? "image" : message?.videoMessage ? "video" : message?.audioMessage ? "audio" : message?.documentMessage ? "document" : "text",
    raw: payload,
  };
}
export function parseWuzapiReceipt(payload: any): { ids: string[]; status: MessageStatus; error: null; instanceId: string } | null {
  if (payload?.type !== "ReadReceipt" || payload.event?.IsFromMe !== false || (payload.event?.IsGroup !== false && payload.event?.Chat !== "status@broadcast")) return null;
  const status = payload.state === "Read" ? "read" : payload.state === "Delivered" ? "delivered" : null;
  const ids = payload.event?.MessageIDs;
  if (!status || !Array.isArray(ids) || ids.length === 0 || ids.length > 100 || ids.some(id => typeof id !== "string" || !id.trim())) return null;
  return { ids: [...new Set(ids)] as string[], status, error: null, instanceId: WUZAPI_INSTANCE };
}
