import {
  defer,
  json,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
} from "@remix-run/node";
import {
  getContentPost,
  updateContentPostDetails,
} from "~/domain/content-post/content-post.server";
import {
  requireSocialAdmin,
  socialConnection,
} from "~/domain/social-publication/social-auth.server";
import {
  getTikTokCreator,
  getYoutubeChannel,
} from "~/domain/social-publication/social-adapters.server";
import {
  distributePost,
  refreshSocialPost,
  releaseStaleSocialPost,
} from "~/domain/social-publication/social-publisher.server";
import {
  readSocialOptions,
  safePublicationUrl,
} from "~/domain/social-publication/social-publication.shared";
import type { ComposerConnections } from "~/domain/social-publication/components/publication-composer";
import { getInstagramConnection } from "~/domain/instagram/instagram-facebook-login.server";
import { getWhatsappConnection } from "~/domain/whatsapp/whatsapp-provider.server";
import { getSocialSettings } from "~/domain/social-publication/social-settings.server";
import { TIKTOK_PROCESSING_NOTICE } from "./tiktok-publication.shared";
import { isAllowedRequestOrigin } from "~/domain/security/origin.server";
import { enforceRateLimit } from "~/domain/z-api/route-helpers.server";

export async function loadPublicationConnections(): Promise<ComposerConnections> {
  const [tiktok, google, instagram, whatsapp, settings] = await Promise.all([
    socialConnection("tiktok").catch(() => false),
    socialConnection("google").catch(() => false),
    getInstagramConnection().catch(() => null),
    getWhatsappConnection({ timeoutMs: 5_000 }).catch(() => null),
    getSocialSettings(),
  ]);
  let tiktokError: string | undefined;
  const [creator, youtubeChannel] = await Promise.all([
    tiktok
      ? getTikTokCreator().catch((error) => {
          const message = error instanceof Error ? error.message : "";
          tiktokError = /spam_risk_too_many_posts|reached_active_user_cap/.test(
            message
          )
            ? "O limite de publicações do TikTok foi atingido. Tente novamente mais tarde."
            : /spam_risk_user_banned_from_posting/.test(message)
            ? "O TikTok bloqueou novas publicações nesta conta. Confira a situação no TikTok."
            : "Não foi possível consultar as permissões atuais do TikTok. Atualize a página antes de publicar.";
          return null;
        })
      : null,
    google ? getYoutubeChannel().catch(() => undefined) : undefined,
  ]);
  return {
    tiktok,
    tiktokEnvironment: settings.tiktokEnvironment,
    tiktokClientKey: settings.tiktokKey,
    google,
    creator,
    tiktokError,
    youtubeChannel,
    whatsapp: whatsapp?.connected === true,
    instagram:
      instagram?.status === "connected" &&
      (!instagram.tokenExpiresAt ||
        instagram.tokenExpiresAt.getTime() > Date.now()),
    instagramUsername: instagram?.instagramUsername,
    googleLocation: Boolean(settings.googleLocation),
    setup: {
      tiktok: Boolean(
        settings.tiktokKey &&
          settings.tiktokCallback &&
          process.env[settings.tiktokSecretName || "TIKTOK_CLIENT_SECRET"] &&
          process.env.SOCIAL_TOKEN_ENCRYPTION_SECRET
      ),
      google: Boolean(
        settings.googleClientId &&
          settings.googleCallback &&
          process.env.SOCIAL_GOOGLE_CLIENT_SECRET &&
          process.env.SOCIAL_TOKEN_ENCRYPTION_SECRET
      ),
    },
  };
}
export async function loadPublicationEditor({
  request,
  params,
}: LoaderFunctionArgs) {
  await requireSocialAdmin(request);
  const post = await getContentPost(String(params.id || ""));
  return defer(
    {
      post: {
        id: post.id,
        status: post.status,
        title: post.title,
        caption: post.caption,
        Media: post.Media.map(({ id, title, kind, mediaUrl }) => ({
          id,
          title,
          kind,
          mediaUrl,
        })),
        Targets: post.Targets.map(
          ({
            channel,
            status,
            lastError,
            lastPublishedAt,
            updatedAt,
            Executions,
          }) => {
            const execution = Executions.find(
              (item) => item.operation === "publish"
            );
            return {
              channel,
              status,
              lastError,
              lastPublishedAt,
              updatedAt,
              url: safePublicationUrl(
                (execution?.response as { url?: unknown } | null)?.url
              ),
            };
          }
        ),
      },
      connections: loadPublicationConnections(),
      connectionNotice: new URL(request.url).searchParams.get("connection"),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
export async function actOnPublicationEditor({
  request,
  params,
}: ActionFunctionArgs) {
  await requireSocialAdmin(request);
  if (request.method !== "POST")
    throw new Response("Método inválido", { status: 405 });
  if (!isAllowedRequestOrigin(request))
    throw new Response("Origem inválida", { status: 403 });
  const limited = enforceRateLimit(request, 12, "social-distribution");
  if (limited)
    return json(
      {
        ok: false,
        results: [],
        message: "Aguarde um minuto antes de tentar novamente.",
      },
      { status: 429 }
    );
  const form = await request.formData(),
    postId = String(params.id || "");
  try {
    const intent = String(form.get("_intent") || "");
    if (intent === "save") {
      const post = await getContentPost(postId);
      await updateContentPostDetails(postId, {
        key: post.key,
        title: String(form.get("title") || ""),
        subtitle: post.subtitle || "",
        caption: String(form.get("caption") || ""),
      });
      return json({
        ok: true,
        results: [],
        message: "Texto salvo. Nenhuma publicação foi enviada.",
      });
    }
    if (intent === "refresh") {
      await refreshSocialPost(postId);
      return json({
        ok: true,
        results: [],
        message:
          "Resultados atualizados. Os canais em processamento serão consultados novamente.",
      });
    }
    if (intent === "release") {
      if (form.get("releaseReviewed") !== "on")
        throw new Error(
          "Confira a conta e marque a confirmação antes de liberar uma nova tentativa."
        );
      await releaseStaleSocialPost(postId);
      return json({
        ok: true,
        results: [],
        message:
          "Envios interrompidos há mais de dez minutos foram liberados para uma nova tentativa.",
      });
    }
    if (intent !== "publish") throw new Error("Operação inválida.");
    let tiktokContext;
    if (form.getAll("channel").includes("tiktok")) {
      const settings = await getSocialSettings();
      if (
        form.get("tiktokEnvironment") !== settings.tiktokEnvironment ||
        form.get("tiktokClientKey") !== settings.tiktokKey
      )
        throw new Error(
          "A configuração do TikTok mudou. Atualize a página e confirme novamente o ambiente e a conta."
        );
      tiktokContext = {
        environment: settings.tiktokEnvironment,
        clientId: settings.tiktokKey,
      };
    }
    const results = await distributePost({
      tiktokContext,
      postId,
      mediaId: String(form.get("mediaId") || ""),
      googleMediaId: String(form.get("googleMediaId") || ""),
      channels: form.getAll("channel").map(String),
      title: String(form.get("title") || ""),
      caption: String(form.get("caption") || ""),
      options: readSocialOptions(form),
      retryReviewed: form.get("retryReviewed") === "on",
      activateDraft: form.get("activateDraft") === "on",
    });
    const failures = results.filter((result) =>
      ["failed", "unknown"].includes(result.state)
    ).length;
    return json({
      ok: failures === 0,
      results,
      message: failures
        ? `${failures} ${
            failures === 1 ? "canal precisa" : "canais precisam"
          } de atenção. Os demais envios foram preservados.`
        : `Envio iniciado. Acompanhe a confirmação em cada canal.${
            results.some((result) => result.channel === "tiktok")
              ? ` ${TIKTOK_PROCESSING_NOTICE}`
              : ""
          }`,
    });
  } catch (error) {
    return json(
      {
        ok: false,
        results: [],
        message:
          error instanceof Error
            ? error.message
            : "Não foi possível concluir a operação.",
      },
      { status: 400 }
    );
  }
}
