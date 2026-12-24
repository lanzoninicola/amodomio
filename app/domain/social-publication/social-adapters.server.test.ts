import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("./social-auth.server", () => ({
  socialAccessToken: vi.fn(async () => "server-token"),
}));
vi.mock("./social-settings.server", () => ({
  getSocialSettings: vi.fn(async () => ({
    tiktokKey: "public-key",
    tiktokEnvironment: "production",
    googleLocation: "accounts/1/locations/2",
    allowedHosts: [],
  })),
}));
vi.mock("~/domain/instagram/instagram-facebook-login.server", () => ({
  getInstagramPublishingCredentials: vi.fn(async () => ({
    instagramAccountId: "ig-account",
    accessToken: "ig-server-token",
  })),
}));
vi.mock("~/domain/instagram/instagram-settings.server", () => ({
  getInstagramSettings: vi.fn(async () => ({ graphApiVersion: "v25.0" })),
}));
import {
  checkSocial,
  submitSocial,
  validateTikTokOptions,
  publicMediaUrl,
  RejectedPublicationError,
} from "./social-adapters.server";
import {
  readSocialOptions,
  validateMedia,
  safePublicationUrl,
} from "./social-publication.shared";
const options = {
  ...readSocialOptions(new FormData()),
  consent: true,
  privacy: "SELF_ONLY",
};
const creator = {
  creator_nickname: "Bakery",
  privacy_level_options: ["SELF_ONLY"],
  comment_disabled: true,
  duet_disabled: false,
  stitch_disabled: false,
  max_video_post_duration_sec: 60,
};
const media = {
  id: "m1",
  mediaUrl: "https://media.example.com/photo.jpg",
  kind: "image",
};
const fetchMock = vi.fn();
function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}
beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
});
describe("publicação em canais externos", () => {
  it("exige vídeo para Shorts e imagem para o post do Google antes de chamar a API", async () => {
    await expect(
      submitSocial("youtube-shorts", media, "Pão", "", options)
    ).rejects.toThrow("precisa de um vídeo");
    expect(() => validateMedia("google-business", "video", "Pão", "")).toThrow(
      "imagem"
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("não escolhe a privacidade nem aceita consentimento ausente no TikTok", () => {
    expect(() =>
      validateTikTokOptions({ ...options, privacy: "" }, creator)
    ).toThrow("visibilidade");
    expect(() =>
      validateTikTokOptions({ ...options, consent: false }, creator)
    ).toThrow("termos");
    expect(() =>
      validateTikTokOptions(
        {
          ...options,
          commercial: true,
          ownBrand: false,
          paidPartnership: false,
        },
        creator
      )
    ).toThrow("marca");
    expect(() =>
      validateTikTokOptions(
        { ...options, commercial: true, paidPartnership: true },
        creator
      )
    ).toThrow("privada");
  });
  it("consulta permissões atuais e envia a foto ao TikTok sem marcar publicação concluída", async () => {
    fetchMock
      .mockResolvedValueOnce(response({ data: creator, error: { code: "ok" } }))
      .mockResolvedValueOnce(
        response({ data: { publish_id: "publish-1" }, error: { code: "ok" } })
      );
    const result = await submitSocial("tiktok", media, "Pão", "Saiu do forno", {
      ...options,
      allowComment: true,
    });
    expect(result).toEqual({
      externalId: "publish-1",
      tiktokContext: { environment: "production", clientId: "public-key" },
      stage: "tiktok-publish",
      state: "processing",
    });
    const [url, request] = fetchMock.mock.calls[1];
    expect(url).toContain("/post/publish/content/init/");
    expect(JSON.parse(request.body)).toMatchObject({
      post_mode: "DIRECT_POST",
      media_type: "PHOTO",
      post_info: { disable_comment: true, privacy_level: "SELF_ONLY" },
      source_info: { photo_images: [media.mediaUrl] },
    });
  });
  it("envia vídeo como Reel e só publica depois do processamento do container", async () => {
    fetchMock.mockResolvedValueOnce(response({ id: "container-1" }));
    const pending = await submitSocial(
      "instagram-feed",
      { ...media, kind: "video" },
      "Pão",
      "Legenda",
      options
    );
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({
      media_type: "REELS",
      caption: "Legenda",
    });
    fetchMock.mockResolvedValueOnce(response({ status_code: "IN_PROGRESS" }));
    expect(await checkSocial("instagram-feed", pending)).toEqual(pending);
    fetchMock
      .mockResolvedValueOnce(response({ status_code: "FINISHED" }))
      .mockResolvedValueOnce(response({ id: "post-1" }));
    expect(await checkSocial("instagram-feed", pending)).toMatchObject({
      state: "active",
      externalId: "post-1",
      stage: "instagram-published",
    });
    expect(fetchMock.mock.calls[3][0]).toContain("/ig-account/media_publish");
  });
  it("distingue processamento e rejeição definitiva no TikTok", async () => {
    const pending = {
      externalId: "p1",
      stage: "tiktok-publish",
      state: "processing" as const,
    };
    fetchMock.mockResolvedValueOnce(
      response({ data: { status: "PROCESSING_UPLOAD" } })
    );
    expect((await checkSocial("tiktok", pending)).state).toBe("processing");
    fetchMock.mockResolvedValueOnce(
      response({ data: { status: "PUBLISH_COMPLETE" } })
    );
    expect((await checkSocial("tiktok", pending)).state).toBe("active");
    fetchMock.mockResolvedValueOnce(
      response({
        data: { status: "FAILED", fail_reason: "file_format_check_failed" },
      })
    );
    await expect(checkSocial("tiktok", pending)).rejects.toBeInstanceOf(
      RejectedPublicationError
    );
  });
  it("usa a unidade configurada e mantém posts do Google em processamento até LIVE", async () => {
    fetchMock.mockResolvedValueOnce(
      response({
        name: "accounts/1/locations/2/localPosts/3",
        state: "PROCESSING",
      })
    );
    const result = await submitSocial(
      "google-business",
      media,
      "Pão",
      "Legenda",
      options
    );
    expect(result.state).toBe("processing");
    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://mybusiness.googleapis.com/v4/accounts/1/locations/2/localPosts"
    );
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({
      media: [{ sourceUrl: media.mediaUrl }],
      summary: "Legenda",
    });
  });
  it("não expõe o corpo de erro do provedor", async () => {
    fetchMock.mockResolvedValueOnce(
      response(
        { error: { code: "denied", message: "access_token=SECRET" } },
        403
      )
    );
    await expect(
      submitSocial("tiktok", media, "Pão", "", options)
    ).rejects.toThrow("denied");
    fetchMock.mockResolvedValueOnce(
      response(
        { error: { code: "denied", message: "access_token=SECRET" } },
        403
      )
    );
    await expect(
      submitSocial("tiktok", media, "Pão", "", options)
    ).rejects.not.toThrow("SECRET");
  });
  it("só exibe links de publicação HTTPS de plataformas conhecidas", () => {
    expect(safePublicationUrl("https://www.youtube.com/shorts/123")).toBe(
      "https://www.youtube.com/shorts/123"
    );
    for (const url of [
      "javascript:alert(1)",
      "https://www.youtube.com.evil.example/a",
      "https://secret@www.google.com/a",
      "http://www.google.com/a",
    ])
      expect(safePublicationUrl(url)).toBeNull();
  });
  it("recusa mídia local, sem HTTPS e com credenciais na URL", () => {
    for (const url of [
      "http://example.com/a",
      "https://localhost/a",
      "https://127.0.0.1/a",
      "https://[::1]/a",
      "https://user:secret@example.com/a",
    ])
      expect(() => publicMediaUrl(url)).toThrow();
  });
});

it("consulta o envio no ambiente registrado, independentemente do ambiente ativo", async () => {
  const { socialAccessToken } = await import("./social-auth.server");
  fetchMock.mockResolvedValueOnce(
    response({ data: { status: "PUBLISH_COMPLETE" }, error: { code: "ok" } })
  );
  const context = { environment: "sandbox" as const, clientId: "sandbox-key" };
  const result = await checkSocial("tiktok", {
    externalId: "sandbox-publish",
    stage: "tiktok-publish",
    state: "processing",
    tiktokContext: context,
  });
  expect(socialAccessToken).toHaveBeenLastCalledWith("tiktok", context);
  expect(result).toMatchObject({ state: "active", tiktokContext: context });
});
