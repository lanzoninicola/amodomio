import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { TikTokPublicationConfirmation } from "./tiktok-publication-confirmation";
import { readSocialOptions } from "../social-publication.shared";
const creator = {
  creator_nickname: "Padaria",
  creator_username: "padaria",
  privacy_level_options: ["SELF_ONLY"],
  comment_disabled: false,
  duet_disabled: false,
  stitch_disabled: false,
  max_video_post_duration_sec: 60,
};
const options = {
  ...readSocialOptions(new FormData()),
  privacy: "SELF_ONLY",
  commercial: true,
  ownBrand: true,
};
it("mostra conta, privacidade, conteúdo, rótulo e termos junto ao checkbox final sem consentimento pré-marcado", () => {
  const html = renderToStaticMarkup(
    <TikTokPublicationConfirmation
      creator={creator}
      media={{ kind: "video", mediaUrl: "https://media.example.com/video.mp4" }}
      title="Novidade"
      caption="Pão do dia"
      options={options}
      checked={false}
      onChange={() => {}}
      disabled={false}
      name="consent"
    />
  );
  expect(html).toContain("Padaria (@padaria)");
  expect(html).toContain("Somente eu");
  expect(html).toContain("<video");
  expect(html).toContain("Pão do dia");
  expect(html).toContain("Conteúdo promocional");
  expect(html).toContain("alguns minutos");
  expect(html).toContain('name="consent"');
  expect(html).not.toContain('checked=""');
  expect(html).toContain("music-usage-confirmation");
  expect(html).not.toContain("bc-policy");
});
it("inclui a política de conteúdo de marca apenas para parceria paga declarada", () => {
  const html = renderToStaticMarkup(
    <TikTokPublicationConfirmation
      creator={creator}
      media={{ kind: "image", mediaUrl: "https://media.example.com/photo.jpg" }}
      title="Novidade"
      caption="Legenda"
      options={{ ...options, paidPartnership: true }}
      checked={true}
      onChange={() => {}}
      disabled={false}
    />
  );
  expect(html).toContain("bc-policy");
  expect(html).toContain("Parceria paga");
});
