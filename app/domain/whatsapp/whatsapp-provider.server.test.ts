import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ provider: vi.fn(), zapi: vi.fn(), begin: vi.fn(), finish: vi.fn() }));
vi.mock("./whatsapp-settings.server", () => ({ getWhatsappProvider: mocks.provider }));
vi.mock("~/domain/z-api/zapi-client.server", async (original) => ({
  ...await original<typeof import("~/domain/z-api/zapi-client.server")>(),
  zapiRequest: mocks.zapi, getZapiConnection: vi.fn(), zapiInstancePath: "/instances/test/token/test",
}));
vi.mock("@config/env", () => ({ env: { zapiInstanceId: "test" } }));
vi.mock("~/domain/z-api/message-tracking.server", () => ({ beginTrackedMessage: mocks.begin, finishTrackedMessage: mocks.finish }));
import { whatsappRequest, getWhatsappConnection } from "./whatsapp-provider.server";
vi.mock("node:timers/promises", () => ({ setTimeout: vi.fn().mockResolvedValue(undefined) }));
import { setTimeout as delay } from "node:timers/promises";
const fetchMock = vi.fn();
const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });
const connected = () => reply({ success: true, data: { connected: true, loggedIn: true } });
const send = (operation = "send-text", body = { phone: "554699052049", message: "Olá" }) =>
  whatsappRequest("POST", `/instances/test/token/test/${operation}`, body);
beforeEach(() => {
  vi.clearAllMocks(); vi.stubGlobal("fetch", fetchMock); vi.stubEnv("WUZAPI_TOKEN", "secret");
  vi.stubEnv("WUZAPI_BASE_URL", "https://wuzapi.test");
  mocks.provider.mockResolvedValue("wuzapi"); mocks.begin.mockResolvedValue("tracking");
  mocks.finish.mockResolvedValue({ status: "accepted" });
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
describe("WhatsApp provider dispatch", () => {
  it("uses a per-request provider without reading the global setting", async () => {
    mocks.zapi.mockResolvedValue({ messageId: "z" });
    await expect(whatsappRequest("POST", "/instances/test/token/test/send-text", { phone: "5511", message: "Teste" }, { provider: "zapi" })).resolves.toEqual({ messageId: "z" });
    expect(mocks.provider).not.toHaveBeenCalled(); expect(fetchMock).not.toHaveBeenCalled();
  });
  it("sends the weekly UTF-8 document with the WuzAPI contract", async () => {
    fetchMock.mockResolvedValueOnce(connected()).mockResolvedValueOnce(reply({ success: true, data: { Id: "doc" } }));
    await whatsappRequest("POST", "/instances/test/token/test/send-document/txt", {
      phone: "554699052049", document: "data:text/plain;base64,dGVzdA==", fileName: "custos.txt",
    });
    expect(fetchMock.mock.calls[1][0]).toBe("https://wuzapi.test/chat/send/document");
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ Phone: "554699052049", Document: "data:text/plain;base64,dGVzdA==", FileName: "custos.txt", MimeType: "text/plain" });
    expect(mocks.zapi).not.toHaveBeenCalled();
  });
  it("preserves Z-API requests", async () => {
    mocks.provider.mockResolvedValue("zapi"); mocks.zapi.mockResolvedValue({ messageId: "z" });
    await expect(send()).resolves.toEqual({ messageId: "z" }); expect(fetchMock).not.toHaveBeenCalled();
  });
  it("uses the configured WuzAPI token, payload, response and tracking namespace", async () => {
    fetchMock.mockResolvedValueOnce(connected()).mockResolvedValueOnce(reply({ success: true, data: { Id: "w" } }));
    await expect(send()).resolves.toMatchObject({ provider: "wuzapi", messageId: "w", trackingId: "tracking", status: "accepted", confirmed: false });
    const [url, options] = fetchMock.mock.calls[1];
    expect(url).toBe("https://wuzapi.test/chat/send/text"); expect(options.headers.Token).toBe("secret");
    expect(JSON.parse(options.body)).toEqual({ Phone: "554699052049", Body: "Olá" });
    expect(mocks.begin).toHaveBeenCalledWith("554699052049", "Olá", "provider:wuzapi");
    expect(mocks.zapi).not.toHaveBeenCalled();
  });
  it("recognizes the fork's synchronous send acknowledgment without claiming delivery", async () => {
    fetchMock.mockResolvedValueOnce(connected()).mockResolvedValueOnce(reply({ success: true, data: { Id: "w", Details: "Sent" } }));
    await expect(send()).resolves.toMatchObject({ status: "sent", confirmed: true });
    expect(mocks.finish).toHaveBeenCalledWith("tracking", "sent", expect.objectContaining({ messageId: "w" }), null);
  });
  it("maps avatar to the fork's POST endpoint", async () => {
    fetchMock.mockResolvedValueOnce(reply({ success: true, data: { URL: "https://avatar.test/photo" } }));
    await expect(whatsappRequest("GET", "/instances/test/token/test/profile-picture?phone=554699052049")).resolves.toEqual([{ link: "https://avatar.test/photo" }]);
    expect(fetchMock.mock.calls[0][1].method).toBe("POST");
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ Phone: "554699052049", Preview: false });
  });
  it.each(["send-text-status", "send-video-status", "send-image-status"])("publishes %s to the status broadcast", async (operation) => {
    fetchMock.mockResolvedValueOnce(connected()).mockResolvedValueOnce(reply({ success: true, data: { Id: "status", Details: "Sent" } }));
    await expect(send(operation)).resolves.toMatchObject({ status: "sent" });
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).Phone).toBe("status@broadcast");
    expect(mocks.zapi).not.toHaveBeenCalled();
  });
  it("waits before contacting the provider and sends view-once media", async () => {
    fetchMock.mockResolvedValueOnce(connected()).mockResolvedValueOnce(reply({ success: true, data: { Id: "media" } }));
    await whatsappRequest("POST", "/instances/test/token/test/send-image", { phone: "5511", image: "https://media.test/image.jpg", viewOnce: true, delayMessage: 2 });
    expect(delay).toHaveBeenCalledWith(2000);
    expect(vi.mocked(delay).mock.invocationCallOrder[0]).toBeLessThan(fetchMock.mock.invocationCallOrder[0]);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({ ViewOnce: true });
  });
  it.each([-1, 31, Infinity, NaN])("rejects invalid delay %s before sending", async (delayMessage) => {
    await expect(whatsappRequest("POST", "/instances/test/token/test/send-image", { delayMessage })).rejects.toMatchObject({ status: 422 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("does not send with a missing token", async () => {
    vi.stubEnv("WUZAPI_TOKEN", ""); await expect(send()).rejects.toMatchObject({ status: 503 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it.each([{ connected: false, loggedIn: false }, { connected: true, loggedIn: false }])("requires an authenticated session %j", async (data) => {
    fetchMock.mockResolvedValueOnce(reply({ success: true, data }));
    await expect(send()).rejects.toMatchObject({ status: 503 }); expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(mocks.begin).not.toHaveBeenCalled();
  });
  it("rejects malformed connection responses", async () => {
    fetchMock.mockResolvedValueOnce(reply({ success: true, data: { connected: "true" } }));
    await expect(getWhatsappConnection()).rejects.toMatchObject({ status: 502 });
  });
  it.each([{ success: true, data: {} }, { success: true, data: { Id: 7 } }])("does not claim acceptance without an ID", async (response) => {
    fetchMock.mockResolvedValueOnce(connected()).mockResolvedValueOnce(reply(response));
    await expect(send()).rejects.toMatchObject({ body: { status: "unknown" } });
    expect(mocks.finish).toHaveBeenCalledWith("tracking", "unknown", expect.anything(), expect.any(String));
  });
  it("keeps timeouts unknown without retry", async () => {
    fetchMock.mockResolvedValueOnce(connected()).mockRejectedValueOnce(new Error("timeout secret"));
    await expect(send()).rejects.toMatchObject({ status: 504, body: { status: "unknown" } });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it("tracks definite rejections", async () => {
    fetchMock.mockResolvedValueOnce(connected()).mockResolvedValueOnce(reply({ error: "private" }, 400));
    await expect(send()).rejects.toMatchObject({ body: { status: "failed" } });
  });
  it("does not send if initial tracking fails", async () => {
    fetchMock.mockResolvedValueOnce(connected()); mocks.begin.mockRejectedValueOnce(new Error("DB"));
    await expect(send()).rejects.toThrow("DB"); expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("reports a tracking update failure after sending", async () => {
    fetchMock.mockResolvedValueOnce(connected()).mockResolvedValueOnce(reply({ success: true, data: { Id: "w" } }));
    mocks.finish.mockRejectedValueOnce(new Error("DB"));
    await expect(send()).rejects.toMatchObject({ body: { code: "tracking_update_failed" } });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it("paginates and normalizes WuzAPI contacts", async () => {
    fetchMock.mockResolvedValueOnce(reply({ data: { "5511@s.whatsapp.net": { FullName: "Ana" }, "5522@s.whatsapp.net": { PushName: "Bia" } } }));
    await expect(whatsappRequest("GET", "/instances/test/token/test/contacts?page=2&pageSize=1")).resolves.toMatchObject({ data: [{ phone: "5522", pushname: "Bia" }], total: 2 });
  });
  it.each([['send-image', 'image', { image: 'https://media.test/image.jpg', caption: 'Foto' }, { Image: 'https://media.test/image.jpg', Caption: 'Foto' }],
    ['send-video', 'video', { video: 'https://media.test/video.mp4' }, { Video: 'https://media.test/video.mp4' }],
    ['send-button-actions', 'buttons', { message: 'Menu', buttonActions: [{ id: 'menu', text: 'Abrir', url: 'https://menu.test' }] }, { Body: 'Menu', Buttons: [{ type: 'cta_url', title: 'Abrir', id: 'menu', url: 'https://menu.test' }] }]])('maps %s to the fork contract', async (operation, kind, input, output) => {
    fetchMock.mockResolvedValueOnce(connected()).mockResolvedValueOnce(reply({ success: true, data: { Id: 'w' } }));
    await whatsappRequest('POST', `/instances/test/token/test/${operation}`, { phone: '554699052049', ...input });
    expect(fetchMock.mock.calls[1][0]).toBe(`https://wuzapi.test/chat/send/${kind}`);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ Phone: '554699052049', ...output });
  });
});

it("sends HTML documents with an HTML MIME type while preserving text documents", async () => {
  fetchMock.mockResolvedValueOnce(connected()).mockResolvedValueOnce(reply({ success: true, data: { Id: "html-message", Details: "Sent" } }));
  await whatsappRequest("POST", "/instances/test/token/test/send-document/html", {
    phone: "554699052049", document: "data:text/html;base64,PGgxPkN1c3RvczwvaDE+", fileName: "custos.html",
  });
  expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({
    Phone: "554699052049", Document: "data:text/html;base64,PGgxPkN1c3RvczwvaDE+", FileName: "custos.html", MimeType: "text/html",
  });
});
