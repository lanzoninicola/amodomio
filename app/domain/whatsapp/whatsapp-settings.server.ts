import prisma from "~/lib/prisma/client.server";
import { ValidationError } from "~/domain/z-api/errors";

export const WHATSAPP_SETTINGS_CONTEXT = "whatsapp";
export const WHATSAPP_PROVIDER_SETTING = "provider";
import type { WhatsappProvider } from "./whatsapp-provider";
export type { WhatsappProvider } from "./whatsapp-provider";

export function parseWhatsappProvider(value: string): WhatsappProvider {
  if (value === "zapi" || value === "wuzapi") return value;
  throw new ValidationError("Provider WhatsApp inválido. Use zapi ou wuzapi.");
}

export async function ensureWhatsappProviderSetting() {
  const existing = await prisma.setting.findFirst({
    where: { context: WHATSAPP_SETTINGS_CONTEXT, name: WHATSAPP_PROVIDER_SETTING },
    orderBy: { createdAt: "desc" },
  });
  return existing ?? prisma.setting.create({
    data: { context: WHATSAPP_SETTINGS_CONTEXT, name: WHATSAPP_PROVIDER_SETTING, type: "string", value: "zapi", createdAt: new Date() },
  });
}

export async function getWhatsappProvider(): Promise<WhatsappProvider> {
  const setting = await prisma.setting.findFirst({
    where: { context: WHATSAPP_SETTINGS_CONTEXT, name: WHATSAPP_PROVIDER_SETTING },
    orderBy: { createdAt: "desc" },
  });
  return parseWhatsappProvider(setting?.value ?? "zapi");
}
