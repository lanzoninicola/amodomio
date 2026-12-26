import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ auth: vi.fn(), provider: vi.fn(), text: vi.fn(), video: vi.fn(), image: vi.fn(), connection: vi.fn() }));
vi.mock("~/domain/auth/google.server", () => ({ authenticator: { isAuthenticated: mocks.auth } }));
vi.mock("~/domain/whatsapp/whatsapp-settings.server", async original => ({ ...await original<typeof import("~/domain/whatsapp/whatsapp-settings.server")>(), getWhatsappProvider: mocks.provider }));
vi.mock("~/lib/prisma/client.server", () => ({ default: {} }));
vi.mock("~/domain/whatsapp/whatsapp-provider.server", () => ({ getWhatsappConnection: mocks.connection }));
vi.mock("~/domain/z-api/zapi.service.server", () => ({ sendTextMessage: mocks.text, sendVideoMessage: mocks.video, sendImageMessage: mocks.image }));
vi.mock("~/domain/z-api/route-helpers.server", () => ({ enforceRateLimit: vi.fn() }));
import { action, loader } from "./admin.whatsapp.testes";
const submit = (data: Record<string, string>, origin = "https://app.test") => action({ request: new Request("https://app.test/admin/whatsapp/testes", { method: "POST", headers: { Origin: origin }, body: new URLSearchParams(data) }) } as any);
beforeEach(() => { vi.clearAllMocks(); mocks.auth.mockResolvedValue({ roles: ["admin"] }); mocks.provider.mockResolvedValue("zapi"); mocks.text.mockResolvedValue({ messageId: "m" }); mocks.video.mockResolvedValue({ messageId: "v" }); mocks.image.mockResolvedValue({ messageId: "i" }); mocks.connection.mockResolvedValue({ connected: true }); });
it("loads the active provider as the default selection", async () => {
  expect(await (await loader({ request: new Request("https://app.test/admin/whatsapp/testes") } as any)).json()).toEqual({ activeProvider: "zapi" });
});
it.each(["zapi", "wuzapi"])("passes explicit %s to sending without reading/changing the global setting", async provider => {
  const response = await submit({ _intent: "send-text", provider, phone: "554699052049", message: "Teste" });
  expect(response.status).toBe(200);
  expect(mocks.text).toHaveBeenCalledWith({ phone: "554699052049", message: "Teste" }, expect.objectContaining({ provider, crmSource: "whatsapp-provider-test" }));
  expect(mocks.provider).not.toHaveBeenCalled();
});
it("checks the selected provider without sending a message", async () => {
  const response = await submit({ _intent: "connection", provider: "wuzapi" });
  expect(await response.json()).toMatchObject({ provider: "wuzapi", result: { connected: true } });
  expect(mocks.connection).toHaveBeenCalledWith({ provider: "wuzapi", timeoutMs: 15000 }); expect(mocks.text).not.toHaveBeenCalled();
});
it.each(["send-image", "send-video"])("passes selected provider and media options for %s", async _intent => {
  await submit({ _intent, provider: "wuzapi", phone: "554699052049", media: "https://media.test/file", caption: "Teste", viewOnce: "on", delayMessage: "2" });
  expect(_intent === "send-image" ? mocks.image : mocks.video).toHaveBeenCalledWith(expect.objectContaining({ viewOnce: true, delayMessage: 2 }), { provider: "wuzapi", timeoutMs: 15000 });
});
it("rejects invalid providers", async () => {
  expect((await submit({ _intent: "connection", provider: "invalid" })).status).toBe(400);
  expect(mocks.connection).not.toHaveBeenCalled();
});
it("requires authentication", async () => {
  mocks.auth.mockResolvedValue(null); expect((await submit({ _intent: "send-text", provider: "zapi" })).status).toBe(401); expect(mocks.text).not.toHaveBeenCalled();
});
it("requires an administrator", async () => {
  mocks.auth.mockResolvedValue({ roles: ["staff"] }); expect((await submit({ _intent: "connection", provider: "zapi" })).status).toBe(403); expect(mocks.connection).not.toHaveBeenCalled();
});
it("rejects foreign origins", async () => {
  expect((await submit({ _intent: "connection", provider: "zapi" }, "https://other.test")).status).toBe(403);
});
it("does not expose provider URLs or arbitrary error bodies", async () => {
  mocks.text.mockRejectedValue({ status: 502, path: "/instances/private/token/secret/send-text", message: "secret", body: { token: "secret", code: "send_rejected" } });
  const response = await submit({ _intent: "send-text", provider: "zapi", phone: "554699052049", message: "Teste" });
  expect(await response.text()).not.toContain("secret");
});
