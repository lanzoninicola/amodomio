import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ auth: vi.fn(), provider: vi.fn(), connection: vi.fn() }));
vi.mock("~/domain/auth/google.server", () => ({ authenticator: { isAuthenticated: mocks.auth } }));
vi.mock("~/domain/whatsapp/whatsapp-settings.server", () => ({ getWhatsappProvider: mocks.provider }));
vi.mock("~/domain/whatsapp/whatsapp-provider.server", () => ({ getWhatsappConnection: mocks.connection }));
vi.mock("~/domain/z-api/route-helpers.server", () => ({ enforceRateLimit: vi.fn() }));
import { loader } from "./api.zapi.connection";
const check = () => loader({ request: new Request("https://app.test/api/zapi/connection") } as any);
beforeEach(() => { vi.clearAllMocks(); mocks.auth.mockResolvedValue({}); mocks.provider.mockResolvedValue("wuzapi"); mocks.connection.mockResolvedValue({ connected: true }); });
it("returns the configured provider and connection", async () => {
  expect(await (await check()).json()).toMatchObject({ provider: "wuzapi", connected: true });
  expect(mocks.connection).toHaveBeenCalledWith({ provider: "wuzapi", timeoutMs: 5000 });
});
it("retains the provider when connection checking fails", async () => {
  mocks.connection.mockRejectedValue(new Error("timeout")); const response = await check();
  expect(response.status).toBe(502); expect(await response.json()).toMatchObject({ provider: "wuzapi", connected: null });
});
it("does not expose settings to unauthenticated users", async () => {
  mocks.auth.mockResolvedValue(null); expect((await check()).status).toBe(401); expect(mocks.provider).not.toHaveBeenCalled();
});
