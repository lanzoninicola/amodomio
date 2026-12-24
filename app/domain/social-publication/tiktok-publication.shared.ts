import type { SocialOptions } from "./social-publication.shared";

export const TIKTOK_PRIVACY_LABELS: Record<string, string> = {
  PUBLIC_TO_EVERYONE: "Todos",
  MUTUAL_FOLLOW_FRIENDS: "Amigos",
  FOLLOWER_OF_CREATOR: "Seguidores",
  SELF_ONLY: "Somente eu",
};
export const TIKTOK_PROCESSING_NOTICE =
  "Após o envio, o TikTok pode levar alguns minutos para processar o conteúdo e disponibilizá-lo no perfil, conforme a visibilidade escolhida.";

export function tikTokDisclosure(
  options: Pick<SocialOptions, "commercial" | "ownBrand" | "paidPartnership">,
  kind: string
) {
  if (!options.commercial || (!options.ownBrand && !options.paidPartnership))
    return null;
  const media =
    kind === "video"
      ? "Seu vídeo será identificado"
      : "Sua foto será identificada";
  return `${media} como “${
    options.paidPartnership ? "Parceria paga" : "Conteúdo promocional"
  }”.`;
}

/** A confirmation applies only to the exact account, content and posting choices shown. */
export function tikTokConsentContext(input: {
  environment?: string;
  clientKey?: string;
  account: string;
  media: string;
  title: string;
  caption: string;
  options: SocialOptions;
}) {
  const { options } = input;
  return JSON.stringify([
    input.environment,
    input.clientKey,
    input.account,
    input.media,
    input.title,
    input.caption,
    options.privacy,
    options.allowComment,
    options.allowDuet,
    options.allowStitch,
    options.commercial,
    options.ownBrand,
    options.paidPartnership,
  ]);
}
