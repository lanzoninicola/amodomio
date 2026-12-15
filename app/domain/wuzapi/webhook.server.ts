import { createHmac, timingSafeEqual, createHash } from "node:crypto";
import { json } from "@remix-run/node";
import prisma from "~/lib/prisma/client.server";
import { recordMessageConfirmation } from "~/domain/z-api/message-tracking.server";
import { processReceivedWhatsappEvent } from "~/domain/whatsapp/received-whatsapp.server";
import { getWhatsappProvider } from "~/domain/whatsapp/whatsapp-settings.server";
import { enforceRateLimit, handleRouteError } from "~/domain/z-api/route-helpers.server";
import { parseWuzapiMessage, parseWuzapiReceipt } from "./webhook.parser";

const MAX_BYTES = 1024 * 1024;
export async function handleWuzapiWebhook(request: Request) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, { status: 405 });
  const key = process.env.WUZAPI_WEBHOOK_HMAC_KEY;
  const userId = process.env.WUZAPI_WEBHOOK_USER_ID;
  if (!key || !userId) return json({ error: "webhook_not_configured" }, { status: 503 });
  const limited = enforceRateLimit(request, 120, "wuzapi-webhook");
  if (limited) return limited;
  try {
    if (Number(request.headers.get("content-length")) > MAX_BYTES) return json({ error: "payload_too_large" }, { status: 413 });
    // Bound the actual stream too: content-length is optional and untrusted.
    const reader = request.body?.getReader();
    const chunks: Uint8Array[] = []; let size = 0;
    if (reader) {
      for (;;) {
        const { done, value } = await reader.read(); if (done) break;
        size += value.byteLength;
        if (size > MAX_BYTES) { await reader.cancel(); return json({ error: "payload_too_large" }, { status: 413 }); }
        chunks.push(value);
      }
    }
    const raw = Buffer.concat(chunks);
    const provided = request.headers.get("x-hmac-signature") || "";
    const expected = createHmac("sha256", key).update(raw).digest();
    if (!/^[a-fA-F0-9]{64}$/.test(provided) || !timingSafeEqual(expected, Buffer.from(provided, "hex")))
      return json({ error: "unauthorized" }, { status: 401 });
    const contentType = request.headers.get("content-type")?.split(";")[0];
    let payload: any; let incomingUserId: unknown;
    try {
      if (contentType === "application/json") {
        payload = JSON.parse(raw.toString("utf8")); incomingUserId = payload.userID;
        if (typeof payload.jsonData === "string") payload = JSON.parse(payload.jsonData);
      } else if (contentType === "application/x-www-form-urlencoded") {
        const form = new URLSearchParams(raw.toString("utf8"));
        incomingUserId = form.get("userID"); payload = JSON.parse(form.get("jsonData") || "");
      } else return json({ error: "unsupported_content_type" }, { status: 415 });
    } catch { return json({ error: "invalid_payload" }, { status: 400 }); }
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return json({ error: "invalid_payload" }, { status: 400 });
    if (incomingUserId !== userId) return json({ error: "wrong_instance" }, { status: 400 });
    if (payload.type === "ReadReceipt") {
      const receipt = parseWuzapiReceipt(payload);
      if (!receipt) return json({ ok: true, ignored: true });
      await recordMessageConfirmation(receipt);
      return json({ ok: true });
    }
    const normalized = parseWuzapiMessage(payload);
    if (!normalized) return json({ ok: true, ignored: true });
    // Still accept receipts for earlier sends after switching providers, but never auto-reply from an inactive provider.
    if (await getWhatsappProvider() !== "wuzapi") return json({ ok: true, ignored: true });
    const id = `wuzapi-inbound-${createHash("sha256").update(JSON.stringify([userId, normalized.phone, normalized.messageId, normalized.fromMe])).digest("hex")}`;
    try {
      await prisma.wppEvent.create({ data: { id, type: "wuzapi-inbound", direction: normalized.fromMe ? "outbound" : "inbound", phone: normalized.phone, payload: { messageId: normalized.messageId, processing: "started" } } });
    } catch (error) {
      if ((error as { code?: string }).code === "P2002") return json({ ok: true, duplicate: true });
      throw error;
    }
    // Claim before side effects. Retried hooks cannot send duplicate automated replies.
    try {
      const result = await processReceivedWhatsappEvent(normalized, id);
      await prisma.wppEvent.update({ where: { id }, data: { payload: { messageId: normalized.messageId, processing: "completed" } } });
      return result;
    } catch (error) {
      await prisma.wppEvent.update({ where: { id }, data: { payload: { messageId: normalized.messageId, processing: "failed" } } }).catch(() => {});
      throw error;
    }
  } catch (error) { return handleRouteError(error); }
}
