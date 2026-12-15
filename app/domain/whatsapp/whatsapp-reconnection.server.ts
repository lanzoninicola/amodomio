import { getWhatsappProvider } from "./whatsapp-settings.server";
import { getWuzapiConnection, wuzapiRequest, WuzapiError } from "~/domain/wuzapi/wuzapi-client.server";
import { checkZapiReconnection, getZapiPairingQrCode, tryReconnectZapi, type ReconnectionResult } from "~/domain/z-api/reconnection.server";

const options = { timeoutMs: 5_000 };
export async function whatsappReconnection(intent: "check-connection" | "qr-code" | "reconnect"): Promise<ReconnectionResult> {
  if (await getWhatsappProvider() === "zapi") {
    return intent === "reconnect" ? tryReconnectZapi() : intent === "qr-code" ? getZapiPairingQrCode() : checkZapiReconnection();
  }
  if (intent === "reconnect")
    await wuzapiRequest("POST", "/session/connect", { Immediate: true }, options);
  const connection = await getWuzapiConnection(options);
  if (connection.connected) return { state: "connected", message: "WhatsApp conectado pela WuzAPI." };
  if (intent === "check-connection" || intent === "reconnect")
    return { state: "disconnected", message: "WhatsApp ainda desconectado. Aguarde e verifique a conexão ou gere um QR Code." };
  const response = await wuzapiRequest("GET", "/session/qr", undefined, options);
  const qrCode = response.data?.QRCode;
  if (typeof qrCode !== "string" || qrCode.length > 512_000 || !/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(qrCode))
    throw new WuzapiError("QR Code ainda indisponível na WuzAPI. Inicie a conexão e tente novamente.", 502, null, "/session/qr");
  return { state: "qr", message: "Leia o QR Code para conectar o WhatsApp.", qrCode, expiresAt: Date.now() + 20_000 };
}
