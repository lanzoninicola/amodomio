import {
  defer,
  json,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
} from "@remix-run/node";
import { requireSocialAdmin, socialConnection } from "./social-auth.server";
import { getTikTokCreator } from "./social-adapters.server";
import {
  activateTikTokEnvironment,
  getSocialSettings,
  saveTikTokSettings,
  TikTokSettingsValidationError,
  type TikTokEnvironment,
} from "./social-settings.server";
import { isAllowedRequestOrigin } from "~/domain/security/origin.server";
import { enforceRateLimit } from "~/domain/z-api/route-helpers.server";

export const TIKTOK_ENVIRONMENT_PATHS = {
  production: "/admin/marketing/integracoes/tiktok/producao",
  sandbox: "/admin/marketing/integracoes/tiktok/sandbox",
} as const;

async function inspectAccount(
  environment: TikTokEnvironment,
  clientId: string
) {
  const connected = await socialConnection("tiktok", environment);
  if (!connected)
    return {
      connected: false,
      nickname: "",
      username: "",
      privacyLevels: [] as string[],
      maxDuration: 0,
      error: "",
    };
  try {
    const creator = await getTikTokCreator({ environment, clientId });
    return {
      connected: true,
      nickname: creator.creator_nickname,
      username: creator.creator_username || "",
      privacyLevels: creator.privacy_level_options,
      maxDuration: creator.max_video_post_duration_sec,
      error: "",
    };
  } catch {
    return {
      connected: true,
      nickname: "",
      username: "",
      privacyLevels: [] as string[],
      maxDuration: 0,
      error:
        "Não foi possível consultar a conta no TikTok. Confira a autorização e atualize a conexão.",
    };
  }
}

export function createTikTokEnvironmentLoader(environment: TikTokEnvironment) {
  return async ({ request }: LoaderFunctionArgs) => {
    await requireSocialAdmin(request);
    const settings = await getSocialSettings(environment);
    const config = settings.tiktokEnvironments[environment];
    return defer(
      {
        config: {
          environment,
          clientKey: config.key,
          callbackUrl: config.callback,
          appId: settings.tiktokAppId,
          sandboxId: settings.tiktokSandboxId,
          keySource: config.keySource,
          callbackSource: config.callbackSource,
          secretName: config.secretName,
          secretConfigured: Boolean(process.env[config.secretName]?.trim()),
          encryptionConfigured: Boolean(
            process.env.SOCIAL_TOKEN_ENCRYPTION_SECRET?.trim()
          ),
        },
        account: inspectAccount(environment, config.key),
        connectionNotice: new URL(request.url).searchParams.get("connection"),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  };
}

export function createTikTokEnvironmentAction(environment: TikTokEnvironment) {
  return async ({ request }: ActionFunctionArgs) => {
    await requireSocialAdmin(request);
    if (request.method !== "POST")
      throw new Response("Método não permitido", { status: 405 });
    if (!isAllowedRequestOrigin(request))
      throw new Response("Origem não permitida", { status: 403 });
    if (enforceRateLimit(request, 20, "tiktok-integration-settings"))
      return json(
        { ok: false, message: "Aguarde um minuto antes de tentar novamente." },
        { status: 429 }
      );
    const form = await request.formData();
    try {
      const intent = String(form.get("_intent") || "");
      if (intent === "activate") {
        await activateTikTokEnvironment(environment);
        return json({
          ok: true,
          message: `Ambiente ${
            environment === "sandbox" ? "Sandbox" : "Produção"
          } selecionado para as publicações.`,
        });
      }
      if (intent !== "save-settings")
        return json({ ok: false, message: "Ação inválida." }, { status: 400 });
      await saveTikTokSettings(environment, {
        clientKey: String(form.get("clientKey") || ""),
        callbackUrl: String(form.get("callbackUrl") || ""),
        appId: String(form.get("appId") || ""),
        sandboxId: String(form.get("sandboxId") || ""),
      });
      return json({
        ok: true,
        message:
          "Configurações salvas no banco. Se a client key mudou, reconecte a conta deste ambiente.",
      });
    } catch (error) {
      return json(
        {
          ok: false,
          message:
            error instanceof TikTokSettingsValidationError
              ? error.message
              : "Não foi possível salvar a configuração. Tente novamente.",
        },
        { status: error instanceof TikTokSettingsValidationError ? 400 : 500 }
      );
    }
  };
}
