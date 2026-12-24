import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  connection: vi.fn(async (_provider?: string) => false),
  creator: vi.fn(),
  admin: vi.fn(),
  allowed: vi.fn(() => true),
  limited: vi.fn(() => null),
  getPost: vi.fn(),
  update: vi.fn(),
  distribute: vi.fn(),
  refresh: vi.fn(),
  release: vi.fn(),
}));
vi.mock("~/domain/content-post/content-post.server", () => ({
  getContentPost: mocks.getPost,
  updateContentPostDetails: mocks.update,
}));
vi.mock("~/domain/social-publication/social-auth.server", () => ({
  requireSocialAdmin: mocks.admin,
  socialConnection: mocks.connection,
}));
vi.mock("~/domain/social-publication/social-adapters.server", () => ({
  getTikTokCreator: mocks.creator,
  getYoutubeChannel: vi.fn(),
}));
vi.mock("~/domain/social-publication/social-publisher.server", () => ({
  distributePost: mocks.distribute,
  refreshSocialPost: mocks.refresh,
  releaseStaleSocialPost: mocks.release,
}));
vi.mock("~/domain/instagram/instagram-facebook-login.server", () => ({
  getInstagramConnection: vi.fn(async () => null),
}));
vi.mock("~/domain/whatsapp/whatsapp-provider.server", () => ({
  getWhatsappConnection: vi.fn(async () => null),
}));
vi.mock("~/domain/social-publication/social-settings.server", () => ({
  getSocialSettings: vi.fn(async () => ({
    tiktokEnvironment: "production",
    tiktokKey: "public-key",
  })),
}));
vi.mock("~/domain/security/origin.server", () => ({
  isAllowedRequestOrigin: mocks.allowed,
}));
vi.mock("~/domain/z-api/route-helpers.server", () => ({
  enforceRateLimit: mocks.limited,
}));
import {
  actOnPublicationEditor,
  loadPublicationConnections,
} from "./publication-editor.server";
function submit(values: Record<string, string>, channels: string[] = []) {
  const form = new FormData();
  form.set("tiktokEnvironment", "production");
  form.set("tiktokClientKey", "public-key");
  Object.entries(values).forEach(([key, value]) => form.set(key, value));
  channels.forEach((channel) => form.append("channel", channel));
  return actOnPublicationEditor({
    request: new Request("http://localhost/admin/mobile/publicacoes/post-1", {
      method: "POST",
      body: form,
    }),
    params: { id: "post-1" },
    context: {},
  });
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.allowed.mockReturnValue(true);
  mocks.connection.mockResolvedValue(false);
  mocks.creator.mockReset();
  mocks.distribute.mockResolvedValue([
    { channel: "tiktok", state: "processing", message: "Processando" },
  ]);
});
describe("operações compartilhadas no editor mobile", () => {
  it.each([
    ["spam_risk_too_many_posts", "limite de publicações"],
    ["reached_active_user_cap", "limite de publicações"],
    ["spam_risk_user_banned_from_posting", "bloqueou novas publicações"],
    ["scope_not_authorized", "permissões atuais"],
  ])(
    "bloqueia o canal e preserva o motivo quando Creator Info falha: %s",
    async (code, message) => {
      mocks.connection.mockImplementation(
        async (provider?: string) => provider === "tiktok"
      );
      mocks.creator.mockRejectedValue(
        new Error(`A plataforma recusou a operação (${code}).`)
      );
      const result = await loadPublicationConnections();
      expect(result.creator).toBeNull();
      expect(result.tiktok).toBe(true);
      expect(result.tiktokError).toContain(message);
      expect(mocks.distribute).not.toHaveBeenCalled();
    }
  );
  it("publica com as opções do canal e responde no editor sem redirecionar", async () => {
    const response = await submit(
      {
        _intent: "publish",
        mediaId: "media-1",
        title: "Novidade",
        caption: "Legenda",
        activateDraft: "on",
        privacy: "PUBLIC_TO_EVERYONE",
        consent: "on",
        commercial: "on",
        ownBrand: "on",
        youtubePrivacy: "unlisted",
        madeForKids: "on",
        retryReviewed: "on",
      },
      ["tiktok", "youtube-shorts"]
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
    expect(await response.json()).toMatchObject({
      ok: true,
      results: [{ channel: "tiktok", state: "processing" }],
    });
    expect(mocks.distribute).toHaveBeenCalledWith(
      expect.objectContaining({
        postId: "post-1",
        mediaId: "media-1",
        title: "Novidade",
        caption: "Legenda",
        channels: ["tiktok", "youtube-shorts"],
        activateDraft: true,
        retryReviewed: true,
        options: expect.objectContaining({
          privacy: "PUBLIC_TO_EVERYONE",
          consent: true,
          commercial: true,
          ownBrand: true,
          youtubePrivacy: "unlisted",
          madeForKids: true,
        }),
      })
    );
  });
  it("mantém os resultados independentes quando um canal falha", async () => {
    mocks.distribute.mockResolvedValue([
      { channel: "whatsapp-status", state: "active", message: "Enviado" },
      { channel: "tiktok", state: "failed", message: "Revise a conta" },
    ]);
    const response = await submit({ _intent: "publish" }, [
      "whatsapp-status",
      "tiktok",
    ]);
    expect(await response.json()).toMatchObject({
      ok: false,
      results: [
        { channel: "whatsapp-status", state: "active" },
        { channel: "tiktok", state: "failed" },
      ],
    });
    expect(mocks.distribute).toHaveBeenCalledTimes(1);
  });
  it("atualiza resultados sem reenviar e exige revisão para liberar envio parado", async () => {
    await submit({ _intent: "refresh" });
    expect(mocks.refresh).toHaveBeenCalledWith("post-1");
    expect(mocks.distribute).not.toHaveBeenCalled();
    expect((await submit({ _intent: "release" })).status).toBe(400);
    expect(mocks.release).not.toHaveBeenCalled();
    await submit({ _intent: "release", releaseReviewed: "on" });
    expect(mocks.release).toHaveBeenCalledWith("post-1");
  });
  it("preserva a verificação de administrador e origem", async () => {
    mocks.allowed.mockReturnValue(false);
    await expect(
      submit({ _intent: "publish" }, ["tiktok"])
    ).rejects.toMatchObject({ status: 403 });
    expect(mocks.admin).toHaveBeenCalled();
    expect(mocks.distribute).not.toHaveBeenCalled();
  });
});

it("bloqueia envio quando o ambiente mudou desde a confirmação", async () => {
  const response = await submit(
    { _intent: "publish", tiktokEnvironment: "sandbox" },
    ["tiktok"]
  );
  expect(response.status).toBe(400);
  expect((await response.json()).message).toContain(
    "configuração do TikTok mudou"
  );
  expect(mocks.distribute).not.toHaveBeenCalled();
});
