import { describe, expect, it } from "vitest";
import { redirectLegacyIntegration } from "./integration-routes.server";
describe("compatibilidade dos endereços das integrações", () => {
  it.each([
    "instagram",
    "tiktok",
    "whatsapp",
    "google",
    "youtube",
    "cardapio",
    "facebook-pixel",
  ])(
    "leva %s ao layout compartilhado preservando o retorno do OAuth",
    (channel) => {
      const response = redirectLegacyIntegration(
        new Request(
          `https://example.com/admin/marketing/${channel}?status=connected&connection=connected`
        )
      );
      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe(
        `/admin/marketing/integracoes/${channel}?status=connected&connection=connected`
      );
    }
  );
  it("preserva os parâmetros das páginas de configuração do Pixel", () => {
    const response = redirectLegacyIntegration(
      new Request(
        "https://example.com/admin/marketing/facebook-pixel/config/config-1?tab=events"
      )
    );
    expect(response.headers.get("Location")).toBe(
      "/admin/marketing/integracoes/facebook-pixel/config/config-1?tab=events"
    );
  });
  it("preserva método e corpo de um formulário antigo com 307", () => {
    const response = redirectLegacyIntegration(
      new Request("https://example.com/admin/marketing/instagram", {
        method: "POST",
        body: "_intent=verify",
      })
    );
    expect(response.status).toBe(307);
  });
  it("leva a antiga subrota de publicações à visão geral", () => {
    expect(
      redirectLegacyIntegration(
        new Request(
          "https://example.com/admin/marketing/publicacoes/integracoes?connection=connected"
        )
      ).headers.get("Location")
    ).toBe("/admin/marketing/integracoes?connection=connected");
  });
  it("não captura a operação de WhatsApp Status ou cria loops", () => {
    expect(() =>
      redirectLegacyIntegration(
        new Request("https://example.com/admin/marketing/whatsapp-status")
      )
    ).toThrow();
    expect(() =>
      redirectLegacyIntegration(
        new Request("https://example.com/admin/marketing/integracoes")
      )
    ).toThrow();
  });
});
