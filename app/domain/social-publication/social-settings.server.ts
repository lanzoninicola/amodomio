import prisma from "~/lib/prisma/client.server";

export const SOCIAL_CONTEXT = "marketing-social";
export type TikTokEnvironment = "production" | "sandbox";
export function parseTikTokEnvironment(value: string): TikTokEnvironment {
  if (value !== "production" && value !== "sandbox")
    throw new Error("Use production ou sandbox em tiktok.environment.");
  return value;
}
const definitions = {
  "tiktok.environment": "production",
  "tiktok.sandbox.client.key": "",
  "tiktok.sandbox.callback.url":
    "https://zeus.amodomio.com.br/auth/social/tiktok/callback",
  "tiktok.app.id": "7719248158596990984",
  "tiktok.sandbox.id": "7721426609613359122",
  "tiktok.client.key": "",
  "tiktok.callback.url":
    "https://zeus.amodomio.com.br/auth/social/tiktok/callback",
  "google.client.id": "",
  "google.callback.url":
    "https://zeus.amodomio.com.br/auth/social/google/callback",
  "google.business.location": "",
  "media.allowed.hosts": "",
};
export async function ensureSocialSettings() {
  return Promise.all(
    Object.entries(definitions).map(async ([name, value]) => {
      const current = await prisma.setting.findFirst({
        where: { context: SOCIAL_CONTEXT, name },
        orderBy: { createdAt: "desc" },
      });
      return (
        current ||
        prisma.setting.create({
          data: {
            context: SOCIAL_CONTEXT,
            name,
            type: "string",
            value,
            createdAt: new Date(),
          },
        })
      );
    })
  );
}
export async function getSocialSettings(environment?: TikTokEnvironment) {
  const rows = await ensureSocialSettings();
  const value = (name: keyof typeof definitions, env?: string) =>
    rows.find((row) => row.name === name)?.value.trim() ||
    (env ? process.env[env]?.trim() : "") ||
    "";
  const source = (name: keyof typeof definitions, env: string) =>
    rows.find((row) => row.name === name)?.value.trim()
      ? `Settings: ${name}`
      : process.env[env]?.trim()
      ? `Servidor: ${env}`
      : "Não configurada";
  const tiktokEnvironment =
    environment || parseTikTokEnvironment(value("tiktok.environment"));
  const sandbox = tiktokEnvironment === "sandbox";
  const production = {
    key: value("tiktok.client.key", "TIKTOK_CLIENT_KEY"),
    callback: value("tiktok.callback.url", "TIKTOK_CALLBACK_URL"),
    secretName: "TIKTOK_CLIENT_SECRET",
    keySource: source("tiktok.client.key", "TIKTOK_CLIENT_KEY"),
    callbackSource: source("tiktok.callback.url", "TIKTOK_CALLBACK_URL"),
  };
  const sandboxConfig = {
    key: value("tiktok.sandbox.client.key", "TIKTOK_SANDBOX_CLIENT_KEY"),
    callback: value(
      "tiktok.sandbox.callback.url",
      "TIKTOK_SANDBOX_CALLBACK_URL"
    ),
    secretName: "TIKTOK_SANDBOX_CLIENT_SECRET",
    keySource: source("tiktok.sandbox.client.key", "TIKTOK_SANDBOX_CLIENT_KEY"),
    callbackSource: source(
      "tiktok.sandbox.callback.url",
      "TIKTOK_SANDBOX_CALLBACK_URL"
    ),
  };
  const active = sandbox ? sandboxConfig : production;
  return {
    tiktokEnvironment,
    tiktokEnvironments: { production, sandbox: sandboxConfig },
    tiktokAppId: value("tiktok.app.id"),
    tiktokSandboxId: value("tiktok.sandbox.id"),
    tiktokKey: active.key,
    tiktokCallback: active.callback,
    tiktokSecretName: active.secretName,
    googleClientId: value("google.client.id", "SOCIAL_GOOGLE_CLIENT_ID"),
    googleCallback: value("google.callback.url", "SOCIAL_GOOGLE_CALLBACK_URL"),
    googleLocation: value("google.business.location"),
    allowedHosts: value("media.allowed.hosts", "SOCIAL_MEDIA_ALLOWED_HOSTS")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  };
}

export class TikTokSettingsValidationError extends Error {}

export async function saveTikTokSettings(
  environment: TikTokEnvironment,
  input: {
    clientKey: string;
    callbackUrl: string;
    appId: string;
    sandboxId?: string;
  }
) {
  parseTikTokEnvironment(environment);
  const clientKey = input.clientKey.trim();
  const callbackUrl = input.callbackUrl.trim();
  const appId = input.appId.trim();
  const sandboxId = input.sandboxId?.trim() || "";
  if (!clientKey || clientKey.length > 200 || /\s/.test(clientKey))
    throw new TikTokSettingsValidationError(
      "Informe uma client key válida, sem espaços."
    );
  try {
    const url = new URL(callbackUrl);
    if (url.protocol !== "https:" || url.username || url.password || url.hash)
      throw new Error();
  } catch {
    throw new TikTokSettingsValidationError(
      "Informe uma URL de retorno HTTPS válida, sem credenciais ou fragmento."
    );
  }
  if (
    (appId && !/^\d{1,64}$/.test(appId)) ||
    (environment === "sandbox" && sandboxId && !/^\d{1,64}$/.test(sandboxId))
  )
    throw new TikTokSettingsValidationError(
      "Os IDs do aplicativo e da sandbox devem conter apenas números."
    );
  const prefix = environment === "sandbox" ? "tiktok.sandbox" : "tiktok";
  const values: Record<string, string> = {
    [`${prefix}.client.key`]: clientKey,
    [`${prefix}.callback.url`]: callbackUrl,
    "tiktok.app.id": appId,
    ...(environment === "sandbox" ? { "tiktok.sandbox.id": sandboxId } : {}),
  };
  const rows = await ensureSocialSettings();
  await prisma.$transaction(async (tx) => {
    for (const [name, value] of Object.entries(values)) {
      const row = rows.find((item) => item.name === name)!;
      await tx.setting.update({ where: { id: row.id }, data: { value } });
    }
  });
}

export async function activateTikTokEnvironment(
  environment: TikTokEnvironment
) {
  parseTikTokEnvironment(environment);
  const settings = await getSocialSettings(environment);
  if (
    !settings.tiktokKey ||
    !settings.tiktokCallback ||
    !process.env[settings.tiktokSecretName]?.trim() ||
    !process.env.SOCIAL_TOKEN_ENCRYPTION_SECRET?.trim()
  )
    throw new TikTokSettingsValidationError(
      "Configure a client key, o callback e os secrets deste ambiente antes de ativá-lo."
    );
  const rows = await ensureSocialSettings();
  await prisma.setting.update({
    where: { id: rows.find((row) => row.name === "tiktok.environment")!.id },
    data: { value: environment },
  });
}
