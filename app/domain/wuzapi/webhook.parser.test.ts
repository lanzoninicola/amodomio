import { expect, it } from "vitest";
import { parseWuzapiMessage, parseWuzapiReceipt } from "./webhook.parser";
const info = { ID: "msg", Chat: "554699052049@s.whatsapp.net", Sender: "554699052049@s.whatsapp.net", IsFromMe: false, IsGroup: false, PushName: "Ana" };
it("normalizes a direct text message", () => {
  expect(parseWuzapiMessage({ type: "Message", event: { Info: info, Message: { conversation: "Oi" } } })).toMatchObject({ phone: "554699052049", fromMe: false, messageText: "Oi", messageId: "msg", instanceId: "provider:wuzapi" });
});
it("uses a PN alternative without treating a LID as a phone", () => {
  const packet = { type: "Message", event: { Info: { ...info, Sender: "123@lid", Chat: "123@lid", SenderAlt: "554699052049@s.whatsapp.net" }, Message: { extendedTextMessage: { text: "Oi" } } } };
  expect(parseWuzapiMessage(packet)?.phone).toBe("554699052049");
  delete (packet.event.Info as any).SenderAlt;
  expect(parseWuzapiMessage(packet)).toBeNull();
});
it("uses the recipient for own message echoes", () => {
  expect(parseWuzapiMessage({ type: "Message", event: { Info: { ...info, IsFromMe: true, Sender: "551111111111@s.whatsapp.net" }, Message: { conversation: "Oi" } } })?.phone).toBe("554699052049");
});
it.each([true, undefined])("ignores group or malformed sources", (IsGroup) => {
  expect(parseWuzapiMessage({ type: "Message", event: { Info: { ...info, IsGroup } } })).toBeNull();
});
it("unwraps media captions", () => {
  expect(parseWuzapiMessage({ type: "Message", event: { Info: info, Message: { viewOnceMessageV2: { message: { imageMessage: { caption: "Foto" } } } } } })).toMatchObject({ messageText: "Foto", messageType: "image" });
});
it.each([["Read", "read"], ["Delivered", "delivered"]])("maps %s receipts", (state, status) => {
  expect(parseWuzapiReceipt({ type: "ReadReceipt", state, event: { ...info, MessageIDs: ["a", "a", "b"] } })).toEqual({ ids: ["a", "b"], status, error: null, instanceId: "provider:wuzapi" });
});
it.each(["ReadSelf", "Played", "Unknown"])("does not treat %s as customer delivery/read", state => {
  expect(parseWuzapiReceipt({ type: "ReadReceipt", state, event: { ...info, MessageIDs: ["a"] } })).toBeNull();
});
it("rejects malformed receipt IDs", () => {
  expect(parseWuzapiReceipt({ type: "ReadReceipt", state: "Read", event: { ...info, MessageIDs: [1] } })).toBeNull();
});
