import { describe, expect, it } from "vitest";
import type { ComposerConnections } from "./components/publication-composer";
import {
  MOBILE_SOCIAL_OPTIONS,
  mobileConnectionIssue,
  mobileMediaIssue,
  mobileOptionsIssue,
  mobileTargetLocked,
} from "./mobile-publication.shared";
const connection: ComposerConnections = {
  tiktok: true,
  google: true,
  instagram: true,
  whatsapp: true,
  googleLocation: true,
  youtubeChannel: "Padaria",
  setup: { tiktok: true, google: true },
  creator: {
    creator_nickname: "Padaria",
    privacy_level_options: ["PUBLIC_TO_EVERYONE", "SELF_ONLY"],
    comment_disabled: false,
    duet_disabled: false,
    stitch_disabled: false,
    max_video_post_duration_sec: 60,
  },
};
describe("preparação mobile de canais", () => {
  it("distingue conta conectada de unidade ou criador ausente", () => {
    expect(mobileConnectionIssue("google-business", connection)).toBeNull();
    expect(
      mobileConnectionIssue("google-business", {
        ...connection,
        googleLocation: false,
      })
    ).toContain("unidade");
    expect(
      mobileConnectionIssue("tiktok", { ...connection, creator: null })
    ).toContain("conectada");
    expect(
      mobileConnectionIssue("youtube-shorts", {
        ...connection,
        youtubeChannel: undefined,
      })
    ).toContain("conectada");
  });
  it("permite preparar um canal sem antecipar o consentimento final", () => {
    const options = {
      ...MOBILE_SOCIAL_OPTIONS,
      privacy: "SELF_ONLY",
      consent: false,
    };
    expect(
      mobileOptionsIssue("tiktok", options, connection, {
        requireConsent: false,
      })
    ).toBeNull();
    expect(mobileOptionsIssue("tiktok", options, connection)).toContain(
      "termos"
    );
  });
  it("mostra o impedimento retornado pelo TikTok sem sugerir uma nova conexão", () => {
    expect(
      mobileConnectionIssue("tiktok", {
        ...connection,
        creator: null,
        tiktokError: "Limite atingido. Tente novamente mais tarde.",
      })
    ).toContain("Limite atingido");
  });
  it("exige visibilidade, marca e consentimento no TikTok", () => {
    expect(
      mobileOptionsIssue("tiktok", MOBILE_SOCIAL_OPTIONS, connection)
    ).toContain("quem pode ver");
    const options = { ...MOBILE_SOCIAL_OPTIONS, privacy: "PUBLIC_TO_EVERYONE" };
    expect(mobileOptionsIssue("tiktok", options, connection)).toContain(
      "termos"
    );
    expect(
      mobileOptionsIssue(
        "tiktok",
        { ...options, commercial: true, consent: true },
        connection
      )
    ).toContain("marca");
    expect(
      mobileOptionsIssue(
        "tiktok",
        { ...options, commercial: true, ownBrand: true, consent: true },
        connection
      )
    ).toBeNull();
    expect(
      mobileOptionsIssue(
        "tiktok",
        {
          ...options,
          commercial: true,
          paidPartnership: true,
          privacy: "SELF_ONLY",
          consent: true,
        },
        connection
      )
    ).toContain("Parcerias");
  });
  it("aplica as regras de mídia e texto para cada canal", () => {
    expect(
      mobileMediaIssue("youtube-shorts", "image", "Título", "", null)
    ).toContain("vídeo");
    expect(
      mobileMediaIssue("google-business", "video", "Título", "", null)
    ).toContain("imagem");
    expect(
      mobileMediaIssue("youtube-shorts", "video", "Título", "", {
        width: 1920,
        height: 1080,
        duration: 30,
      })
    ).toContain("vertical");
    expect(
      mobileMediaIssue(
        "tiktok",
        "video",
        "Título",
        "",
        { width: 1080, height: 1920, duration: 61 },
        connection
      )
    ).toContain("60 segundos");
    expect(
      mobileMediaIssue(
        "instagram-feed",
        "image",
        "Título",
        "a".repeat(2201),
        null
      )
    ).toContain("2200");
    expect(
      mobileMediaIssue("instagram-feed", "image", "Título", "Legenda", {
        width: 1080,
        height: 1080,
      })
    ).toBeNull();
  });
  it("impede selecionar novamente canais já enviados ou em processamento", () => {
    for (const status of [
      "active",
      "publishing",
      "processing",
      "removal_pending",
    ])
      expect(mobileTargetLocked(status)).toBe(true);
    for (const status of ["draft", "failed", "unknown", "removed"])
      expect(mobileTargetLocked(status)).toBe(false);
  });
});
