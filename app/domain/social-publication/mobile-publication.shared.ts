import type {
  ComposerConnections,
  ComposerPost,
} from "./components/publication-composer";
import {
  validateMedia,
  type SocialChannel,
  type SocialOptions,
} from "./social-publication.shared";

export const MOBILE_SOCIAL_OPTIONS: SocialOptions = {
  privacy: "",
  allowComment: false,
  allowDuet: false,
  allowStitch: false,
  commercial: false,
  ownBrand: false,
  paidPartnership: false,
  consent: false,
  madeForKids: false,
  youtubePrivacy: "private",
};
export const MOBILE_TARGET_LABELS: Record<string, string> = {
  active: "Publicado",
  processing: "Processando",
  publishing: "Enviando",
  failed: "Falhou",
  unknown: "Conferir envio",
  removal_pending: "Remoção pendente",
  removed: "Removido",
};
export function mobileTargetLocked(status?: string) {
  return ["active", "processing", "publishing", "removal_pending"].includes(
    status || ""
  );
}
export function mobileConnectionIssue(
  channel: SocialChannel,
  connection: ComposerConnections
) {
  const ready =
    channel === "whatsapp-status"
      ? connection.whatsapp
      : channel === "instagram-feed"
      ? connection.instagram
      : channel === "tiktok"
      ? Boolean(connection.creator)
      : channel === "google-business"
      ? connection.google && connection.googleLocation
      : Boolean(connection.youtubeChannel);
  return ready
    ? null
    : channel === "google-business" && connection.google
    ? "Escolha a unidade do Google Meu Negócio nas configurações."
    : channel === "tiktok" && connection.tiktokError
    ? connection.tiktokError
    : "A conta deste canal precisa ser conectada antes de publicar.";
}
export function mobileOptionsIssue(
  channel: SocialChannel,
  options: SocialOptions,
  connection: ComposerConnections,
  { requireConsent = true }: { requireConsent?: boolean } = {}
) {
  if (channel === "tiktok") {
    if (!connection.creator?.privacy_level_options.includes(options.privacy))
      return "Escolha quem pode ver a publicação.";
    if (options.commercial && !options.ownBrand && !options.paidPartnership)
      return "Informe qual marca está sendo promovida.";
    if (
      options.commercial &&
      options.paidPartnership &&
      options.privacy === "SELF_ONLY"
    )
      return "Parcerias pagas não podem usar a opção Somente eu.";
    if (requireConsent && !options.consent)
      return "Confirme os termos de uso do TikTok.";
  }
  if (
    channel === "youtube-shorts" &&
    !["private", "unlisted", "public"].includes(options.youtubePrivacy)
  )
    return "Escolha a visibilidade do YouTube.";
  return null;
}
export function mobileMediaIssue(
  channel: SocialChannel,
  kind: string,
  title: string,
  caption: string,
  metadata: { width: number; height: number; duration?: number } | null,
  connection?: ComposerConnections
) {
  try {
    validateMedia(channel, kind, title, caption);
  } catch (error) {
    return (error as Error).message;
  }
  if (
    channel === "youtube-shorts" &&
    metadata &&
    (metadata.width > metadata.height ||
      !metadata.duration ||
      metadata.duration > 180)
  )
    return "Use vídeo vertical ou quadrado de até 3 minutos para Shorts.";
  if (
    channel === "tiktok" &&
    kind === "video" &&
    metadata?.duration &&
    connection?.creator &&
    metadata.duration > connection.creator.max_video_post_duration_sec
  )
    return `Esta conta do TikTok aceita vídeos de até ${connection.creator.max_video_post_duration_sec} segundos.`;
  return null;
}
export type MobileSetup = { channels: SocialChannel[]; options: SocialOptions };
export type MobileEditorPost = ComposerPost;
