import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ provider: vi.fn(), events: vi.fn(), meta: vi.fn(), memory: vi.fn(), clear: vi.fn() }));
vi.mock("~/domain/whatsapp/whatsapp-settings.server", () => ({ getWhatsappProvider: mocks.provider }));
vi.mock("~/lib/prisma/client.server", () => ({ default: { wppEvent: { findMany: mocks.events }, metaAdsLog: { findMany: mocks.meta } } }));
vi.mock("~/domain/z-api/webhook-log.server", () => ({ getWebhookLogs: mocks.memory, clearWebhookLogs: mocks.clear }));
import { loader, action } from "./admin.whatsapp.logs";
beforeEach(() => { vi.clearAllMocks(); mocks.provider.mockResolvedValue("wuzapi"); mocks.events.mockResolvedValue([{ id: "a", type: "wuzapi-inbound", createdAt: new Date(), payload: { messageId: "m" }, phone: "5511" }]); mocks.meta.mockResolvedValue([]); mocks.memory.mockReturnValue([]); });
it("shows WuzAPI audit events instead of Z-API logs", async () => {
 const response = await loader({ request: new Request("https://app.test/admin/whatsapp/logs") } as any);
 expect(await response.json()).toMatchObject({ provider: "wuzapi", logs: [{ id: "a", event: "received", source: "provider" }] });
 expect(mocks.meta).not.toHaveBeenCalled(); expect(mocks.memory).not.toHaveBeenCalled();
});
it("keeps Z-API logging when selected", async () => {
 mocks.provider.mockResolvedValue("zapi"); const response = await loader({ request: new Request("https://app.test/admin/whatsapp/logs") } as any);
 expect(await response.json()).toMatchObject({ provider: "zapi", logs: [] }); expect(mocks.events).not.toHaveBeenCalled(); expect(mocks.memory).toHaveBeenCalled();
});
it("does not delete WuzAPI tracking records", async () => {
 const response = await action({ request: new Request("https://app.test/admin/whatsapp/logs", { method: "POST", body: new URLSearchParams({ _intent: "clear-stored" }) }) } as any);
 expect(response.status).toBe(403); expect(mocks.clear).not.toHaveBeenCalled();
});
