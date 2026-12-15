import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ provider: vi.fn(), connection: vi.fn(), request: vi.fn(), zapi: vi.fn() }));
vi.mock("./whatsapp-settings.server", () => ({ getWhatsappProvider: mocks.provider }));
vi.mock("~/domain/z-api/zapi-client.server", () => ({ ZApiError: class extends Error {} }));
vi.mock("~/domain/z-api/reconnection.server", () => ({ checkZapiReconnection: mocks.zapi, getZapiPairingQrCode: mocks.zapi, tryReconnectZapi: mocks.zapi }));
vi.mock("~/domain/wuzapi/wuzapi-client.server", () => ({ getWuzapiConnection: mocks.connection, wuzapiRequest: mocks.request, WuzapiError: class extends Error {} }));
import { whatsappReconnection } from "./whatsapp-reconnection.server";
beforeEach(() => { vi.clearAllMocks(); mocks.provider.mockResolvedValue("wuzapi"); mocks.connection.mockResolvedValue({ connected: false }); });
it("checks the selected provider", async () => {
  await expect(whatsappReconnection("check-connection")).resolves.toMatchObject({ state: "disconnected" });
  expect(mocks.zapi).not.toHaveBeenCalled(); expect(mocks.request).not.toHaveBeenCalled();
});
it("connects WuzAPI without restarting Z-API", async () => {
  await whatsappReconnection("reconnect");
  expect(mocks.request).toHaveBeenCalledWith("POST", "/session/connect", { Immediate: true }, { timeoutMs: 5000 });
  expect(mocks.zapi).not.toHaveBeenCalled();
});
it("returns a QR image from the WuzAPI envelope", async () => {
  mocks.request.mockResolvedValue({ data: { QRCode: "data:image/png;base64,aW1hZ2U=" } });
  await expect(whatsappReconnection("qr-code")).resolves.toMatchObject({ state: "qr", qrCode: "data:image/png;base64,aW1hZ2U=" });
});
it("rejects invalid QR content", async () => {
  mocks.request.mockResolvedValue({ data: { QRCode: "https://untrusted.test" } });
  await expect(whatsappReconnection("qr-code")).rejects.toThrow();
});
it("keeps Z-API connection management", async () => {
  mocks.provider.mockResolvedValue("zapi"); await whatsappReconnection("reconnect");
  expect(mocks.zapi).toHaveBeenCalled(); expect(mocks.request).not.toHaveBeenCalled();
});
