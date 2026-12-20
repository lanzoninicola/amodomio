import { describe, expect, it } from "vitest";
import { readSocialOptions } from "./social-publication.shared";
import {
  tikTokConsentContext,
  tikTokDisclosure,
} from "./tiktok-publication.shared";
const options = { ...readSocialOptions(new FormData()), privacy: "SELF_ONLY" };
const content = {
  account: "padaria",
  media: "https://media.example.com/video.mp4",
  title: "Novidade",
  caption: "Pão do dia",
  options,
};
describe("confirmação final do TikTok", () => {
  it("prioriza Parceria paga quando as duas opções comerciais estão marcadas", () => {
    expect(
      tikTokDisclosure(
        { commercial: true, ownBrand: true, paidPartnership: false },
        "video"
      )
    ).toBe("Seu vídeo será identificado como “Conteúdo promocional”.");
    expect(
      tikTokDisclosure(
        { commercial: true, ownBrand: true, paidPartnership: true },
        "image"
      )
    ).toBe("Sua foto será identificada como “Parceria paga”.");
    expect(
      tikTokDisclosure(
        { commercial: false, ownBrand: true, paidPartnership: true },
        "video"
      )
    ).toBeNull();
  });
  it.each([
    { account: "outra-conta" },
    { media: "https://media.example.com/other.mp4" },
    { title: "Outro título" },
    { caption: "Outra legenda" },
    { options: { ...options, privacy: "PUBLIC_TO_EVERYONE" } },
    { options: { ...options, allowComment: true } },
    { options: { ...options, allowDuet: true } },
    { options: { ...options, allowStitch: true } },
    { options: { ...options, commercial: true } },
    { options: { ...options, ownBrand: true } },
    { options: { ...options, paidPartnership: true } },
  ])(
    "exige novo consentimento quando a conta, o conteúdo ou as escolhas mudam: %o",
    (change) => {
      expect(tikTokConsentContext({ ...content, ...change })).not.toBe(
        tikTokConsentContext(content)
      );
    }
  );
  it("mantém a confirmação ao mudar apenas dados de outro canal ou o próprio checkbox", () => {
    expect(
      tikTokConsentContext({
        ...content,
        options: {
          ...options,
          consent: true,
          youtubePrivacy: "public",
          madeForKids: true,
        },
      })
    ).toBe(tikTokConsentContext(content));
  });
});
