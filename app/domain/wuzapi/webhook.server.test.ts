import { createHmac } from "node:crypto";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ create: vi.fn(), update: vi.fn(), process: vi.fn(), confirm: vi.fn(), provider: vi.fn() }));
vi.mock("~/lib/prisma/client.server", () => ({ default: { wppEvent: { create: mocks.create, update: mocks.update } } }));
vi.mock("~/domain/z-api/message-tracking.server", () => ({ recordMessageConfirmation: mocks.confirm }));
vi.mock("~/domain/whatsapp/received-whatsapp.server", () => ({ processReceivedWhatsappEvent: mocks.process }));
vi.mock("~/domain/whatsapp/whatsapp-settings.server", () => ({ getWhatsappProvider: mocks.provider }));
vi.mock("~/domain/z-api/route-helpers.server", () => ({ enforceRateLimit: vi.fn(), handleRouteError: () => new Response("error", { status: 500 }) }));
import { handleWuzapiWebhook } from "./webhook.server";
const info = { ID: "msg", Sender: "554699052049@s.whatsapp.net", Chat: "554699052049@s.whatsapp.net", IsFromMe: false, IsGroup: false };
const message = () => ({ userID: "user", type: "Message", event: { Info: info, Message: { conversation: "Oi" } } });
function request(payload: any, options: { signature?: string; type?: string; raw?: string } = {}) {
  const raw = options.raw ?? JSON.stringify(payload);
  return new Request("https://app.test/webhooks/wuzapi", { method: "POST", headers: { "Content-Type": options.type ?? "application/json", "x-hmac-signature": options.signature ?? createHmac("sha256", "key").update(raw).digest("hex") }, body: raw });
}
beforeEach(() => {
  vi.clearAllMocks(); vi.stubEnv("WUZAPI_WEBHOOK_HMAC_KEY", "key"); vi.stubEnv("WUZAPI_WEBHOOK_USER_ID", "user");
  mocks.provider.mockResolvedValue("wuzapi"); mocks.process.mockResolvedValue(new Response('{"ok":true}')); mocks.create.mockResolvedValue({}); mocks.update.mockResolvedValue({});
});
afterEach(() => vi.unstubAllEnvs());
it("authenticates before processing and records a durable inbound claim", async () => {
  expect((await handleWuzapiWebhook(request(message()))).status).toBe(200);
  expect(mocks.create).toHaveBeenCalledWith({ data: expect.objectContaining({ type: "wuzapi-inbound", phone: "554699052049" }) });
  expect(mocks.process).toHaveBeenCalledWith(expect.objectContaining({ messageText: "Oi" }), expect.stringMatching(/^wuzapi-inbound-/));
});
it.each(["", "a".repeat(64), "zz"])("rejects invalid signatures %s", async signature => {
  expect((await handleWuzapiWebhook(request(message(), { signature }))).status).toBe(401);
  expect(mocks.process).not.toHaveBeenCalled(); expect(mocks.create).not.toHaveBeenCalled();
});
it("requires explicit HMAC and user configuration", async () => {
  vi.stubEnv("WUZAPI_WEBHOOK_HMAC_KEY", ""); expect((await handleWuzapiWebhook(request(message()))).status).toBe(503);
});
it("isolates the configured user", async () => {
  expect((await handleWuzapiWebhook(request({ ...message(), userID: "other" })))).toHaveProperty("status", 400);
  expect(mocks.process).not.toHaveBeenCalled();
});
it("accepts the fork's default signed form envelope", async () => {
  const raw = new URLSearchParams({ userID: "user", jsonData: JSON.stringify(message()) }).toString();
  expect((await handleWuzapiWebhook(request(null, { type: "application/x-www-form-urlencoded", raw }))).status).toBe(200);
  expect(mocks.process).toHaveBeenCalled();
});
it("does not process duplicate inbound events", async () => {
  mocks.create.mockRejectedValueOnce({ code: "P2002" });
  expect(await (await handleWuzapiWebhook(request(message()))).json()).toEqual({ ok: true, duplicate: true });
  expect(mocks.process).not.toHaveBeenCalled();
});
it("records delivery and read even after changing provider", async () => {
  mocks.provider.mockResolvedValue("zapi");
  expect((await handleWuzapiWebhook(request({ userID: "user", type: "ReadReceipt", state: "Read", event: { ...info, MessageIDs: ["msg"] } }))).status).toBe(200);
  expect(mocks.confirm).toHaveBeenCalledWith({ ids: ["msg"], status: "read", instanceId: "provider:wuzapi", error: null });
});
it("does not auto-reply from an inactive provider", async () => {
  mocks.provider.mockResolvedValue("zapi"); await handleWuzapiWebhook(request(message())); expect(mocks.process).not.toHaveBeenCalled();
});
it("rejects oversized bodies even without content-length", async () => {
  expect((await handleWuzapiWebhook(request(null, { raw: "x".repeat(1024 * 1024 + 1) }))).status).toBe(413);
});
it("rejects malformed signed JSON", async () => {
  expect((await handleWuzapiWebhook(request(null, { raw: "{" }))).status).toBe(400);
});
it("marks failed processing for investigation without replaying side effects", async () => {
  mocks.process.mockRejectedValueOnce(new Error("DB"));
  expect((await handleWuzapiWebhook(request(message()))).status).toBe(500);
  expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ data: { payload: { messageId: "msg", processing: "failed" } } }));
});
