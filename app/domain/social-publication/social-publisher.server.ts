import prisma from "~/lib/prisma/client.server";
import {
  getContentPost,
  contentPostSocialSource,
  setContentPostStatus,
} from "~/domain/content-post/content-post.server";
import {
  publishStatusPublicationGroup,
  syncStatusPublicationGroup,
} from "~/domain/whatsapp-status/whatsapp-status-publication-group.server";
import {
  RejectedPublicationError,
  checkSocial,
  submitSocial,
  type PublishResult,
} from "./social-adapters.server";
import {
  isSocialChannel,
  SOCIAL_LABELS,
  type SocialChannel,
  type SocialOptions,
} from "./social-publication.shared";

import type { TikTokAuthContext } from "./social-auth.server";

export type ChannelResult = {
  channel: SocialChannel;
  state: string;
  message: string;
};
export async function distributePost(input: {
  tiktokContext?: TikTokAuthContext;
  postId: string;
  mediaId: string;
  googleMediaId?: string;
  channels: string[];
  title: string;
  caption: string;
  options: SocialOptions;
  retryReviewed: boolean;
  activateDraft?: boolean;
}) {
  const post = await getContentPost(input.postId);
  if (
    post.status !== "active" &&
    !(post.status === "draft" && input.activateDraft)
  )
    throw new Error("Ative o conteúdo antes de publicar.");
  const media = post.Media.find((item) => item.id === input.mediaId);
  if (!media) throw new Error("Selecione uma mídia desta publicação.");
  const channels = [...new Set(input.channels)];
  if (!channels.length || channels.some((channel) => !isSocialChannel(channel)))
    throw new Error("Selecione os canais de publicação.");
  if (post.status === "draft" && input.activateDraft)
    await setContentPostStatus(post.id, "active");
  // Each channel is independent. A platform failure must not hide successful sends to other platforms.
  const results = await Promise.allSettled(
    channels.map(async (raw) => {
      const channel = raw as SocialChannel;
      const channelMedia =
        channel === "google-business" && media.kind === "video"
          ? post.Media.find(
              (item) => item.id === input.googleMediaId && item.kind === "image"
            )
          : media;
      if (!channelMedia)
        throw new Error(
          "Selecione uma imagem deste cadastro para acompanhar o vídeo no Google Meu Negócio."
        );
      const target = await prisma.contentPublicationTarget.upsert({
        where: { contentPostId_channel: { contentPostId: post.id, channel } },
        create: { contentPostId: post.id, channel, status: "needs_sync" },
        update: { deletedAt: null },
      });
      if (["active", "processing", "publishing"].includes(target.status))
        return {
          channel,
          state: target.status,
          message:
            "Já enviado ou em processamento. Nenhum novo envio foi feito.",
        };
      if (["failed", "unknown"].includes(target.status) && !input.retryReviewed)
        throw new Error(
          "Confira a conta e marque a confirmação de nova tentativa antes de reenviar."
        );
      const execution = await prisma.$transaction(async (tx) => {
        const claimed = await tx.contentPublicationTarget.updateMany({
          where: { id: target.id, status: target.status },
          data: { status: "publishing", lastError: null },
        });
        if (claimed.count !== 1)
          throw new Error(
            "Este canal já está sendo publicado. Atualize o resultado."
          );
        return tx.contentPublicationExecution.create({
          data: {
            targetId: target.id,
            operation: "publish",
            source: "multichannel",
            status: "running",
            response: {
              mediaId: channelMedia.id,
              title: input.title,
              caption: input.caption,
              ...(channel === "youtube-shorts"
                ? { privacy: input.options.youtubePrivacy }
                : {}),
            },
          },
        });
      });
      let result: PublishResult | undefined;
      try {
        if (channel === "whatsapp-status") {
          const source = contentPostSocialSource(target.id);
          await syncStatusPublicationGroup({
            source,
            caption: input.caption,
            selectedKeys: [media.id],
            items: post.Media.map((item) => ({
              key: item.id,
              title: item.title,
              kind: item.kind === "video" ? "video" : "image",
              imageUrl: item.kind === "image" ? item.mediaUrl : null,
              videoUrl: item.kind === "video" ? item.mediaUrl : null,
            })),
          });
          const sent = await publishStatusPublicationGroup(source, {
            source: "manual",
          });
          result = {
            externalId: sent.publications.at(-1)?.publication.id || target.id,
            stage: "whatsapp-sent",
            state: "active",
          };
        } else
          result = await submitSocial(
            channel,
            channelMedia,
            input.title,
            input.caption,
            input.options,
            input.tiktokContext
          );
        await prisma.$transaction([
          prisma.contentPublicationExecution.update({
            where: { id: execution.id },
            data: {
              status: result.state === "active" ? "success" : "processing",
              externalId: result.externalId,
              response: {
                ...result,
                mediaId: channelMedia.id,
                title: input.title,
                caption: input.caption,
                ...(channel === "youtube-shorts"
                  ? { privacy: input.options.youtubePrivacy }
                  : {}),
              },
              finishedAt: result.state === "active" ? new Date() : null,
            },
          }),
          prisma.contentPublicationTarget.updateMany({
            where: { id: target.id, status: "publishing" },
            data: {
              status: result.state,
              lastPublishedAt: result.state === "active" ? new Date() : null,
              lastError: null,
              removalRequestedAt: null,
              removedAt: null,
            },
          }),
        ]);
        return {
          channel,
          state: result.state,
          message:
            result.state === "active"
              ? "Publicação confirmada pelo serviço."
              : "Enviado. Aguardando processamento da plataforma.",
        };
      } catch (error) {
        // A timeout can occur after the platform accepted the upload. Never automatically resend.
        const message =
          error instanceof Error &&
          !(error instanceof TypeError) &&
          error.name !== "TimeoutError" &&
          error.name !== "AbortError"
            ? error.message
            : "Não foi possível confirmar o envio. Confira a conta antes de tentar novamente.";
        const unknown =
          error instanceof TypeError ||
          (error instanceof Error &&
            ["TimeoutError", "AbortError"].includes(error.name)) ||
          /sem confirmação|não confirmou|confira.*antes/i.test(message);
        const state = result ? "processing" : unknown ? "unknown" : "failed";
        await prisma.$transaction([
          prisma.contentPublicationExecution.update({
            where: { id: execution.id },
            data: {
              status: result ? "processing" : unknown ? "unknown" : "error",
              error: message,
              finishedAt: new Date(),
              ...(result
                ? {
                    externalId: result.externalId,
                    response: {
                      ...result,
                      mediaId: channelMedia.id,
                      title: input.title,
                      caption: input.caption,
                      ...(channel === "youtube-shorts"
                        ? { privacy: input.options.youtubePrivacy }
                        : {}),
                    },
                  }
                : {}),
            },
          }),
          prisma.contentPublicationTarget.updateMany({
            where: { id: target.id, status: "publishing" },
            data: {
              status: state,
              lastError: message,
            },
          }),
        ]);
        return { channel, state, message };
      }
    })
  );
  return results.map(
    (result, index): ChannelResult =>
      result.status === "fulfilled"
        ? result.value
        : {
            channel: channels[index] as SocialChannel,
            state: "failed",
            message:
              result.reason instanceof Error
                ? result.reason.message
                : "Falha ao publicar neste canal.",
          }
  );
}
export async function refreshSocialPost(postId: string) {
  const post = await getContentPost(postId);
  const results = await Promise.allSettled(
    post.Targets.filter(
      (target) =>
        target.status === "processing" && isSocialChannel(target.channel)
    ).map(async (target) => {
      const execution = target.Executions.find(
        (item) =>
          item.operation === "publish" && item.externalId && item.response
      );
      if (!execution) return;
      // The lock serializes Instagram media_publish across concurrent status requests.
      return prisma.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`social-check:${target.id}`}))::text`;
          const latest = await tx.contentPublicationExecution.findUnique({
            where: { id: execution.id },
          });
          if (!latest || latest.status === "success") return;
          const current = await tx.contentPublicationTarget.findUnique({
            where: { id: target.id },
            include: {
              ContentPost: { select: { status: true, deletedAt: true } },
            },
          });
          if (
            !current ||
            current.status !== "processing" ||
            current.deletedAt ||
            current.ContentPost.status !== "active" ||
            current.ContentPost.deletedAt
          )
            return;
          let result: PublishResult;
          try {
            result = await checkSocial(
              target.channel as SocialChannel,
              latest.response as unknown as PublishResult
            );
          } catch (error) {
            const terminal = error instanceof RejectedPublicationError;
            const message = terminal
              ? error.message
              : "Não foi possível consultar a plataforma. Tente consultar novamente; o envio não será repetido.";
            await tx.contentPublicationTarget.update({
              where: { id: target.id },
              data: {
                ...(terminal ? { status: "failed" } : {}),
                lastError: message,
              },
            });
            if (terminal)
              await tx.contentPublicationExecution.update({
                where: { id: execution.id },
                data: {
                  status: "error",
                  error: message,
                  finishedAt: new Date(),
                },
              });
            return;
          }
          await tx.contentPublicationExecution.update({
            where: { id: execution.id },
            data: {
              status: result.state === "active" ? "success" : "processing",
              externalId: result.externalId,
              response: { ...(execution.response as object), ...result },
              finishedAt: result.state === "active" ? new Date() : null,
            },
          });
          await tx.contentPublicationTarget.updateMany({
            where: { id: target.id, status: "processing" },
            data: {
              status: result.state,
              lastPublishedAt: result.state === "active" ? new Date() : null,
              lastError: null,
            },
          });
        },
        { timeout: 100_000 }
      );
    })
  );
  if (results.some((result) => result.status === "rejected"))
    throw new Error(
      "Não foi possível atualizar todos os canais. Tente consultar novamente."
    );
}
export async function releaseStaleSocialPost(postId: string) {
  const post = await getContentPost(postId);
  const cutoff = new Date(Date.now() - 10 * 60_000);
  await prisma.contentPublicationTarget.updateMany({
    where: {
      contentPostId: post.id,
      status: "publishing",
      updatedAt: { lt: cutoff },
      channel: { in: Object.keys(SOCIAL_LABELS) },
    },
    data: {
      status: "unknown",
      lastError:
        "Envio interrompido. Confira a conta antes de tentar novamente.",
    },
  });
}

/** Called by the authenticated scheduler endpoint, independently of browser sessions. */
export async function processPendingSocialPosts() {
  const targets = await prisma.contentPublicationTarget.findMany({
    where: {
      status: "processing",
      deletedAt: null,
      channel: { in: Object.keys(SOCIAL_LABELS) },
      ContentPost: { status: "active", deletedAt: null },
    },
    select: { contentPostId: true },
    distinct: ["contentPostId"],
    orderBy: { updatedAt: "asc" },
    take: 1,
  });
  // Bound concurrency to avoid exhausting the connection pool and platform limits.
  let processed = 0,
    failed = 0;
  for (const target of targets) {
    try {
      await refreshSocialPost(target.contentPostId);
      processed++;
    } catch {
      failed++;
    }
  }
  return { processed, failed };
}
