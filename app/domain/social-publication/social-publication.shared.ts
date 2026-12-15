export const SOCIAL_CHANNELS = [
  "whatsapp-status",
  "instagram-feed",
  "tiktok",
  "google-business",
  "youtube-shorts",
] as const;
export type SocialChannel = (typeof SOCIAL_CHANNELS)[number];
export const SOCIAL_LABELS: Record<SocialChannel, string> = {
  "whatsapp-status": "WhatsApp Status",
  "instagram-feed": "Instagram feed / Reels",
  tiktok: "TikTok",
  "google-business": "Google Meu Negócio",
  "youtube-shorts": "YouTube Shorts",
};
export function isSocialChannel(value: string): value is SocialChannel {
  return SOCIAL_CHANNELS.includes(value as SocialChannel);
}
export type SocialOptions = {
  privacy: string;
  allowComment: boolean;
  allowDuet: boolean;
  allowStitch: boolean;
  commercial: boolean;
  ownBrand: boolean;
  paidPartnership: boolean;
  consent: boolean;
  madeForKids: boolean;
  youtubePrivacy: string;
};
export function readSocialOptions(form: FormData): SocialOptions {
  const checked = (name: string) => form.get(name) === "on";
  return {
    privacy: String(form.get("privacy") || ""),
    allowComment: checked("allowComment"),
    allowDuet: checked("allowDuet"),
    allowStitch: checked("allowStitch"),
    commercial: checked("commercial"),
    ownBrand: checked("ownBrand"),
    paidPartnership: checked("paidPartnership"),
    consent: checked("consent"),
    madeForKids: checked("madeForKids"),
    youtubePrivacy: String(form.get("youtubePrivacy") || "private"),
  };
}
export function validateMedia(
  channel: SocialChannel,
  kind: string,
  title: string,
  caption: string
) {
  if (channel === "youtube-shorts" && kind !== "video")
    throw new Error(
      "YouTube Shorts precisa de um vídeo. Selecione um vídeo nas mídias."
    );
  if (channel === "google-business" && kind !== "image")
    throw new Error("Use uma imagem para a publicação do Google Meu Negócio.");
  if (channel === "youtube-shorts" && (!title.trim() || title.length > 100))
    throw new Error("O título do YouTube deve ter entre 1 e 100 caracteres.");
  if (channel === "tiktok" && kind === "image" && title.length > 90)
    throw new Error("O título da foto no TikTok deve ter até 90 caracteres.");
  const limit =
    channel === "google-business"
      ? 1500
      : channel === "instagram-feed"
      ? 2200
      : channel === "tiktok"
      ? kind === "image"
        ? 4000
        : 2200
      : 5000;
  if (caption.length > limit)
    throw new Error(
      `A legenda excede o limite de ${limit} caracteres deste canal.`
    );
}

/** Only link to known platform destinations; provider response URLs are untrusted. */
export function safePublicationUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      [
        "www.youtube.com",
        "youtube.com",
        "www.google.com",
        "google.com",
        "maps.google.com",
      ].includes(url.hostname)
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}
