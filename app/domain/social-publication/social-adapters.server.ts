import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { getInstagramPublishingCredentials } from "~/domain/instagram/instagram-facebook-login.server";
import { getInstagramSettings } from "~/domain/instagram/instagram-settings.server";
import {
  socialAccessToken,
  type TikTokAuthContext,
} from "./social-auth.server";
import { getSocialSettings } from "./social-settings.server";
import {
  validateMedia,
  type SocialChannel,
  type SocialOptions,
} from "./social-publication.shared";

export type SocialMedia = { id: string; kind: string; mediaUrl: string };
export class RejectedPublicationError extends Error {}
export type PublishResult = {
  externalId: string;
  stage: string;
  state: "processing" | "active";
  url?: string;
  tiktokContext?: TikTokAuthContext;
};
export type CreatorInfo = {
  creator_nickname: string;
  creator_username?: string;
  privacy_level_options: string[];
  comment_disabled: boolean;
  duet_disabled: boolean;
  stitch_disabled: boolean;
  max_video_post_duration_sec: number;
};
export function publicMediaUrl(value: string) {
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    (url.port && url.port !== "443") ||
    isIP(url.hostname.replace(/^\[|\]$/g, "")) ||
    url.hostname === "localhost" ||
    url.hostname.endsWith(".local")
  )
    throw new Error("A mídia precisa de uma URL HTTPS pública.");
  return url.toString();
}
export async function apiJson(
  url: string,
  token: string,
  body?: unknown,
  method = body === undefined ? "GET" : "POST"
) {
  const response = await fetch(url, {
    method,
    signal: AbortSignal.timeout(45_000),
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const payload = await response.json();
  if (!response.ok || (payload.error && payload.error.code !== "ok")) {
    // Provider errors may echo credential-bearing URLs. Only persist a safe status/code.
    const code =
      typeof payload.error?.code === "string"
        ? payload.error.code.replace(/[^a-zA-Z0-9_]/g, "").slice(0, 80)
        : response.status;
    throw new Error(
      `A plataforma recusou a operação (${code}). Verifique a conexão, as permissões e o formato da mídia.`
    );
  }
  return payload;
}
async function tiktokApi(
  path: string,
  body: unknown,
  context?: TikTokAuthContext
) {
  return apiJson(
    `https://open.tiktokapis.com/v2/${path}/`,
    await socialAccessToken("tiktok", context),
    body
  );
}
export async function getYoutubeChannel() {
  const data = await apiJson(
    "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true",
    await googleToken()
  );
  return data.items?.[0]?.snippet?.title as string | undefined;
}
export async function getTikTokCreator(
  context?: TikTokAuthContext
): Promise<CreatorInfo> {
  const payload = await tiktokApi(
    "post/publish/creator_info/query",
    {},
    context
  );
  if (!Array.isArray(payload.data?.privacy_level_options))
    throw new Error("Não foi possível consultar as opções da conta TikTok.");
  return payload.data;
}
export function validateTikTokOptions(
  options: SocialOptions,
  creator: CreatorInfo
) {
  if (!options.consent)
    throw new Error("Confirme os termos de publicação do TikTok.");
  if (!creator.privacy_level_options.includes(options.privacy))
    throw new Error(
      "Escolha uma visibilidade disponível para esta conta TikTok."
    );
  if (options.commercial && !options.ownBrand && !options.paidPartnership)
    throw new Error("Informe a marca promovida no TikTok.");
  if (
    options.commercial &&
    options.paidPartnership &&
    options.privacy === "SELF_ONLY"
  )
    throw new Error(
      "Parceria paga não pode ser publicada como privada no TikTok."
    );
}
async function googleToken() {
  return socialAccessToken("google");
}
async function instagramApi(path: string, body?: unknown) {
  const [credentials, settings] = await Promise.all([
    getInstagramPublishingCredentials(),
    getInstagramSettings(),
  ]);
  return apiJson(
    `https://graph.facebook.com/${settings.graphApiVersion}/${path}`,
    credentials.accessToken,
    body
  );
}
async function instagramAccount() {
  return (await getInstagramPublishingCredentials()).instagramAccountId;
}

const blocked = new BlockList();
for (const [ip, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.168.0.0", 16],
  ["100.64.0.0", 10],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const)
  blocked.addSubnet(ip, prefix, "ipv4");
for (const [ip, prefix] of [
  ["::", 128],
  ["::1", 128],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
  ["::ffff:0:0", 96],
] as const)
  blocked.addSubnet(ip, prefix, "ipv6");
async function downloadVideo(value: string) {
  const url = new URL(publicMediaUrl(value)),
    settings = await getSocialSettings();
  if (!settings.allowedHosts.includes(url.hostname))
    throw new Error(
      "Cadastre o domínio das mídias em marketing-social / media.allowed.hosts nas Settings."
    );
  const addresses = await lookup(url.hostname, { all: true });
  if (
    !addresses.length ||
    addresses.some((address) =>
      blocked.check(address.address, address.family === 6 ? "ipv6" : "ipv4")
    )
  )
    throw new Error(
      "O domínio da mídia deve apontar para um servidor público."
    );
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(120_000),
  });
  const limit = 100 * 1024 * 1024;
  if (
    !response.ok ||
    !response.body ||
    Number(response.headers.get("content-length")) > limit
  )
    throw new Error("Não foi possível ler o vídeo (limite de 100 MB).");
  const reader = response.body.getReader(),
    chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) throw new Error("O vídeo excede 100 MB.");
      chunks.push(value);
    }
  } finally {
    await reader.cancel();
  }
  return Buffer.concat(chunks);
}
async function checkShort(buffer: Buffer) {
  const directory = await mkdtemp(join(tmpdir(), "amodomio-short-"));
  try {
    const file = join(directory, "video");
    await writeFile(file, buffer);
    const { stdout } = await promisify(execFile)(
      "ffprobe",
      [
        "-v",
        "error",
        "-protocol_whitelist",
        "file",
        "-show_streams",
        "-show_format",
        "-of",
        "json",
        file,
      ],
      { timeout: 20_000, maxBuffer: 1024 * 1024 }
    );
    const data = JSON.parse(stdout),
      video = data.streams?.find(
        (stream: any) => stream.codec_type === "video"
      );
    const rotation = Number(
      video?.side_data_list?.find((entry: any) => entry.rotation !== undefined)
        ?.rotation ||
        video?.tags?.rotate ||
        0
    );
    const rotated = Math.abs(rotation) % 180 === 90;
    const width = Number(rotated ? video?.height : video?.width),
      height = Number(rotated ? video?.width : video?.height),
      duration = Number(data.format?.duration);
    if (
      !video ||
      !width ||
      !height ||
      width > height ||
      !duration ||
      duration > 180
    )
      throw new Error(
        "Use um vídeo vertical ou quadrado de até 3 minutos para YouTube Shorts."
      );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT")
      throw new Error(
        "Instale ffprobe no servidor para validar os vídeos do YouTube Shorts."
      );
    throw error;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
export async function submitSocial(
  channel: Exclude<SocialChannel, "whatsapp-status">,
  media: SocialMedia,
  title: string,
  caption: string,
  options: SocialOptions,
  tiktokContext?: TikTokAuthContext
): Promise<PublishResult> {
  validateMedia(channel, media.kind, title, caption);
  const mediaUrl = publicMediaUrl(media.mediaUrl);
  if (channel === "tiktok") {
    const settings = await getSocialSettings();
    const context: TikTokAuthContext = tiktokContext || {
      environment: settings.tiktokEnvironment || "production",
      clientId: settings.tiktokKey,
    };
    const creator = await getTikTokCreator(context);
    validateTikTokOptions(options, creator);
    const postInfo = {
      privacy_level: options.privacy,
      disable_comment: creator.comment_disabled || !options.allowComment,
      brand_organic_toggle: options.commercial && options.ownBrand,
      brand_content_toggle: options.commercial && options.paidPartnership,
    };
    const payload =
      media.kind === "video"
        ? await tiktokApi(
            "post/publish/video/init",
            {
              post_info: {
                ...postInfo,
                title: caption,
                disable_duet: creator.duet_disabled || !options.allowDuet,
                disable_stitch: creator.stitch_disabled || !options.allowStitch,
              },
              source_info: { source: "PULL_FROM_URL", video_url: mediaUrl },
            },
            context
          )
        : await tiktokApi(
            "post/publish/content/init",
            {
              post_info: {
                ...postInfo,
                title,
                description: caption,
              },
              source_info: {
                source: "PULL_FROM_URL",
                photo_cover_index: 0,
                photo_images: [mediaUrl],
              },
              post_mode: "DIRECT_POST",
              media_type: "PHOTO",
            },
            context
          );
    if (!payload.data?.publish_id)
      throw new Error("O TikTok não retornou o identificador do envio.");
    return {
      externalId: payload.data.publish_id,
      tiktokContext: context,
      stage: "tiktok-publish",
      state: "processing",
    };
  }
  if (channel === "instagram-feed") {
    const payload = await instagramApi(
      `${await instagramAccount()}/media`,
      media.kind === "video"
        ? { media_type: "REELS", video_url: mediaUrl, caption }
        : { image_url: mediaUrl, caption }
    );
    if (!payload.id)
      throw new Error("O Instagram não retornou o identificador da mídia.");
    return {
      externalId: payload.id,
      stage: "instagram-container",
      state: "processing",
    };
  }
  if (channel === "google-business") {
    const settings = await getSocialSettings();
    if (!/^accounts\/[^/]+\/locations\/[^/]+$/.test(settings.googleLocation))
      throw new Error(
        "Configure google.business.location nas Settings: accounts/ID/locations/ID."
      );
    const payload = await apiJson(
      `https://mybusiness.googleapis.com/v4/${settings.googleLocation}/localPosts`,
      await googleToken(),
      {
        languageCode: "pt-BR",
        summary: caption || title,
        topicType: "STANDARD",
        media: [{ sourceUrl: mediaUrl }],
      }
    );
    if (!payload.name)
      throw new Error("O Google não retornou o identificador da publicação.");
    if (payload.state === "REJECTED")
      throw new RejectedPublicationError(
        "A publicação foi rejeitada pelo Google."
      );
    return {
      externalId: payload.name,
      stage: "google-post",
      state: payload.state === "LIVE" ? "active" : "processing",
      ...(payload.searchUrl ? { url: payload.searchUrl } : {}),
    };
  }
  if (!["public", "unlisted", "private"].includes(options.youtubePrivacy))
    throw new Error("Visibilidade do YouTube inválida.");
  const buffer = await downloadVideo(mediaUrl);
  await checkShort(buffer);
  const token = await googleToken();
  const response = await fetch(
    "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
    {
      method: "POST",
      signal: AbortSignal.timeout(30_000),
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "X-Upload-Content-Type": "video/mp4",
        "X-Upload-Content-Length": String(buffer.length),
      },
      body: JSON.stringify({
        snippet: { title, description: caption },
        status: {
          privacyStatus: options.youtubePrivacy,
          selfDeclaredMadeForKids: options.madeForKids,
        },
      }),
    }
  );
  const uploadUrl = response.headers.get("location");
  if (
    !response.ok ||
    !uploadUrl ||
    new URL(uploadUrl).protocol !== "https:" ||
    !["www.googleapis.com", "youtube.googleapis.com"].includes(
      new URL(uploadUrl).hostname
    )
  )
    throw new Error(
      "O YouTube não iniciou o envio. Verifique as permissões da conta."
    );
  const uploaded = await fetch(uploadUrl, {
    method: "PUT",
    redirect: "error",
    signal: AbortSignal.timeout(180_000),
    headers: {
      "Content-Type": "video/mp4",
      "Content-Length": String(buffer.length),
    },
    body: buffer,
  });
  const payload = await uploaded.json();
  if (!uploaded.ok || !payload.id)
    throw new Error(
      "O YouTube não confirmou o recebimento. Verifique o canal antes de tentar novamente."
    );
  return {
    externalId: payload.id,
    stage: "youtube-video",
    state: "processing",
    url: `https://www.youtube.com/shorts/${encodeURIComponent(payload.id)}`,
  };
}

export async function checkSocial(
  channel: SocialChannel,
  previous: PublishResult
): Promise<PublishResult> {
  if (channel === "tiktok") {
    const payload = await tiktokApi(
      "post/publish/status/fetch",
      {
        publish_id: previous.externalId,
      },
      previous.tiktokContext || {
        environment: "production",
        clientId: (await getSocialSettings("production")).tiktokKey,
      }
    );
    if (payload.data?.status === "FAILED")
      throw new RejectedPublicationError(
        `TikTok: ${String(payload.data.fail_reason || "falha no processamento")
          .replace(/[^a-zA-Z0-9_ -]/g, "")
          .slice(0, 120)}`
      );
    return {
      ...previous,
      state:
        payload.data?.status === "PUBLISH_COMPLETE" ? "active" : "processing",
    };
  }
  if (channel === "instagram-feed") {
    if (previous.stage === "instagram-published")
      return { ...previous, state: "active" };
    const container = await instagramApi(
      `${encodeURIComponent(previous.externalId)}?fields=status_code`
    );
    if (["ERROR", "EXPIRED"].includes(container.status_code))
      throw new RejectedPublicationError(
        "O Instagram não conseguiu processar a mídia."
      );
    if (container.status_code !== "FINISHED") return previous;
    const payload = await instagramApi(
      `${await instagramAccount()}/media_publish`,
      { creation_id: previous.externalId }
    );
    if (!payload.id)
      throw new Error(
        "O Instagram não confirmou a publicação. Verifique o perfil antes de tentar novamente."
      );
    return {
      externalId: payload.id,
      stage: "instagram-published",
      state: "active",
    };
  }
  if (channel === "google-business") {
    if (
      !/^accounts\/[^/]+\/locations\/[^/]+\/localPosts\/[^/]+$/.test(
        previous.externalId
      )
    )
      throw new Error("Identificador do Google inválido.");
    const payload = await apiJson(
      `https://mybusiness.googleapis.com/v4/${previous.externalId}`,
      await googleToken()
    );
    if (payload.state === "REJECTED")
      throw new RejectedPublicationError(
        "A publicação foi rejeitada pelo Google."
      );
    return {
      ...previous,
      state: payload.state === "LIVE" ? "active" : "processing",
      ...(payload.searchUrl ? { url: payload.searchUrl } : {}),
    };
  }
  if (channel === "youtube-shorts") {
    const payload = await apiJson(
      `https://www.googleapis.com/youtube/v3/videos?part=status,processingDetails&id=${encodeURIComponent(
        previous.externalId
      )}`,
      await googleToken()
    );
    const video = payload.items?.[0];
    if (!video) throw new Error("Vídeo não encontrado no canal conectado.");
    if (
      ["failed", "rejected", "deleted"].includes(video.status?.uploadStatus) ||
      ["failed", "terminated"].includes(
        video.processingDetails?.processingStatus
      )
    )
      throw new RejectedPublicationError(
        "O YouTube não conseguiu processar o vídeo."
      );
    return {
      ...previous,
      state:
        video.status?.uploadStatus === "processed" ? "active" : "processing",
    };
  }
  return previous;
}
