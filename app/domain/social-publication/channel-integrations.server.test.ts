import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  admin: vi.fn(),
  connection: vi.fn(),
  settings: vi.fn(),
  youtube: vi.fn(),
  provider: vi.fn(),
  whatsapp: vi.fn(),
}));
vi.mock("./social-auth.server", () => ({
  requireSocialAdmin: mocks.admin,
  socialConnection: mocks.connection,
}));
vi.mock("./social-settings.server", () => ({
  getSocialSettings: mocks.settings,
}));
vi.mock("./social-adapters.server", () => ({
  getYoutubeChannel: mocks.youtube,
}));
vi.mock("~/domain/whatsapp/whatsapp-settings.server", () => ({
  getWhatsappProvider: mocks.provider,
}));
vi.mock("~/domain/whatsapp/whatsapp-provider.server", () => ({
  getWhatsappConnection: mocks.whatsapp,
}));
import {
  createChannelLoader,
  inspectChannel,
} from "./channel-integrations.server";
beforeEach(() => {
  vi.clearAllMocks();
  mocks.connection.mockResolvedValue(true);
  mocks.settings.mockResolvedValue({
    googleClientId: "public-id",
    googleCallback: "https://example.com/callback",
    googleLocation: "accounts/1/locations/2",
  });
  mocks.provider.mockResolvedValue("wuzapi");
  mocks.whatsapp.mockResolvedValue({ connected: true, token: "NEVER-EXPOSE" });
  mocks.youtube.mockResolvedValue("Canal A Modo Mio");
});
describe("inspeção dedicada dos canais", () => {
  it.each(["whatsapp", "google", "youtube", "cardapio"] as const)(
    "exige administrador antes de consultar %s",
    async (channel) => {
      mocks.admin.mockRejectedValueOnce(
        new Response("Restrito", { status: 403 })
      );
      await expect(
        createChannelLoader(channel)({
          request: new Request("https://example.com/"),
          params: {},
          context: {},
        })
      ).rejects.toMatchObject({ status: 403 });
      expect(mocks.settings).not.toHaveBeenCalled();
      expect(mocks.provider).not.toHaveBeenCalled();
    }
  );
  it("consulta o WhatsApp com o provedor exibido e entrega apenas os dados necessários", async () => {
    const data = await inspectChannel("whatsapp");
    expect(mocks.whatsapp).toHaveBeenCalledWith({
      provider: "wuzapi",
      timeoutMs: 5000,
    });
    expect(data.ready).toBe(true);
    expect(data.details).toContainEqual({
      label: "Provedor em uso",
      value: "WuzAPI",
    });
    expect(JSON.stringify(data)).not.toContain("NEVER-EXPOSE");
    expect(mocks.settings).not.toHaveBeenCalled();
    expect(mocks.youtube).not.toHaveBeenCalled();
  });
  it("distingue consulta indisponível de conta desconectada", async () => {
    mocks.whatsapp.mockRejectedValueOnce(new Error("SECRET-ERROR"));
    const data = await inspectChannel("whatsapp");
    expect(data.status).toBe("Consulta indisponível");
    expect(JSON.stringify(data)).not.toContain("SECRET-ERROR");
  });
  it("não considera o Google pronto sem local configurado", async () => {
    mocks.settings.mockResolvedValueOnce({
      googleClientId: "id",
      googleCallback: "callback",
      googleLocation: "",
    });
    expect((await inspectChannel("google")).ready).toBe(false);
    expect(mocks.youtube).not.toHaveBeenCalled();
  });
  it("valida o canal do YouTube e mantém os secrets no servidor", async () => {
    vi.stubEnv("SOCIAL_GOOGLE_CLIENT_SECRET", "NEVER-EXPOSE");
    vi.stubEnv("SOCIAL_TOKEN_ENCRYPTION_SECRET", "PRIVATE");
    try {
      const data = await inspectChannel("youtube");
      expect(data.ready).toBe(true);
      expect(data.details).toContainEqual({
        label: "Canal identificado",
        value: "Canal A Modo Mio",
      });
      expect(data.actions[0].href).toContain(
        encodeURIComponent("/admin/marketing/integracoes/youtube")
      );
      expect(JSON.stringify(data)).not.toContain("NEVER-EXPOSE");
      expect(JSON.stringify(data)).not.toContain("PRIVATE");
    } finally {
      vi.unstubAllEnvs();
    }
  });
  it("não consulta o YouTube antes de autorizar o Google", async () => {
    mocks.connection.mockResolvedValueOnce(false);
    expect((await inspectChannel("youtube")).ready).toBe(false);
    expect(mocks.youtube).not.toHaveBeenCalled();
  });
  it("mantém Cardápio independente das plataformas externas", async () => {
    expect((await inspectChannel("cardapio")).status).toBe("Canal interno");
    expect(mocks.settings).not.toHaveBeenCalled();
    expect(mocks.connection).not.toHaveBeenCalled();
  });
});
