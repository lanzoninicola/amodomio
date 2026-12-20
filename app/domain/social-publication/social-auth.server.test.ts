import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  user: { email: "admin@example.com", roles: ["admin"] },
  rows: [] as any[],
}));
vi.mock("~/domain/auth/google.server", () => ({
  authenticator: { isAuthenticated: vi.fn(async () => mocks.user) },
}));
vi.mock("./social-settings.server", () => ({
  SOCIAL_CONTEXT: "marketing-social",
  getSocialSettings: vi.fn(async () => ({
    tiktokKey: "public-key",
    tiktokCallback: "https://www.amodomio.com.br/auth/social/tiktok/callback",
    googleClientId: "google-id",
    googleCallback: "https://www.amodomio.com.br/auth/social/google/callback",
  })),
}));
vi.mock("~/lib/prisma/client.server", () => ({
  default: {
    setting: {
      findFirst: vi.fn(async ({ where }: any) =>
        mocks.rows.find((row) => row.name === where.name)
      ),
      create: vi.fn(async ({ data }: any) => {
        const row = { ...data, id: "row" };
        mocks.rows.push(row);
        return row;
      }),
      update: vi.fn(async ({ where, data }: any) =>
        Object.assign(
          mocks.rows.find((row) => row.id === where.id),
          data
        )
      ),
    },
  },
}));
import {
  beginSocialOAuth,
  finishSocialOAuth,
  socialAccessToken,
} from "./social-auth.server";
const fetchMock = vi.fn();
beforeEach(() => {
  mocks.user = { email: "admin@example.com", roles: ["admin"] };
  mocks.rows.length = 0;
  vi.stubEnv(
    "SOCIAL_TOKEN_ENCRYPTION_SECRET",
    "unit-test-stable-encryption-secret"
  );
  vi.stubEnv("TIKTOK_CLIENT_SECRET", "unit-test-client-secret");
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
});
async function authorization(returnTo?: string) {
  const response = await beginSocialOAuth(
    new Request(
      `https://www.amodomio.com.br/auth/social/tiktok${
        returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : ""
      }`
    ),
    "tiktok"
  );
  const location = new URL(response.headers.get("location")!);
  return {
    state: location.searchParams.get("state"),
    cookie: response.headers.get("set-cookie")!.split(";")[0],
    location,
  };
}
function callback(state: string, cookie: string) {
  return new Request(
    `https://www.amodomio.com.br/auth/social/tiktok/callback?code=auth-code&state=${state}`,
    { headers: { cookie } }
  );
}
describe("autorização das contas sociais", () => {
  it("não expõe o client secret e usa o callback público exato", async () => {
    const { location } = await authorization();
    expect(location.searchParams.get("redirect_uri")).toBe(
      "https://www.amodomio.com.br/auth/social/tiktok/callback"
    );
    expect(location.searchParams.get("scope")).toBe("video.publish");
    expect(location.toString()).not.toContain("unit-test-client-secret");
  });
  it("recusa estado inválido ou troca de administrador antes de trocar o código", async () => {
    const { state, cookie } = await authorization();
    await expect(
      finishSocialOAuth(callback("invalid", cookie), "tiktok")
    ).rejects.toMatchObject({ status: 400 });
    mocks.user.email = "another@example.com";
    await expect(
      finishSocialOAuth(callback(state!, cookie), "tiktok")
    ).rejects.toMatchObject({ status: 400 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("armazena tokens criptografados e só entrega o access token ao código do servidor", async () => {
    const { state, cookie } = await authorization();
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          access_token: "SECRET-ACCESS-TOKEN",
          refresh_token: "SECRET-REFRESH-TOKEN",
          expires_in: 3600,
          scope: "video.publish",
        })
      )
    );
    const response = await finishSocialOAuth(
      callback(state!, cookie),
      "tiktok"
    );
    expect(response.status).toBe(302);
    expect(mocks.rows[0].value).not.toContain("SECRET");
    expect(await socialAccessToken("tiktok")).toBe("SECRET-ACCESS-TOKEN");
  });
  it.each([
    "/admin/mobile/publicacoes/post-123",
    "/admin/mobile/publicacoes/nova",
  ])(
    "retorna à experiência mobile após conectar a conta: %s",
    async (returnTo) => {
      const { state, cookie } = await authorization(returnTo);
      fetchMock.mockResolvedValue(
        new Response(
          JSON.stringify({
            access_token: "token",
            expires_in: 3600,
            scope: "video.publish",
          })
        )
      );
      const response = await finishSocialOAuth(
        callback(state!, cookie),
        "tiktok"
      );
      expect(response.headers.get("location")).toBe(
        `${returnTo}?connection=connected`
      );
    }
  );
  it("retorna ao cadastro de origem sem permitir redirecionamento externo", async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          access_token: "token",
          refresh_token: "refresh",
          expires_in: 3600,
          scope: "video.publish",
        })
      )
    );
    const valid = await authorization(
      "/admin/marketing/publicacoes/post-123/distribuir"
    );
    const response = await finishSocialOAuth(
      callback(valid.state!, valid.cookie),
      "tiktok"
    );
    expect(response.headers.get("location")).toBe(
      "/admin/marketing/publicacoes/post-123/distribuir?connection=connected"
    );
    const invalid = await authorization("https://evil.example.com");
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          access_token: "token",
          expires_in: 3600,
          scope: "video.publish",
        })
      )
    );
    const fallback = await finishSocialOAuth(
      callback(invalid.state!, invalid.cookie),
      "tiktok"
    );
    expect(fallback.headers.get("location")).toBe(
      "/admin/marketing/publicacoes?connection=connected"
    );
  });
  it("não salva uma autorização sem a permissão de publicação", async () => {
    const { state, cookie } = await authorization();
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          access_token: "token",
          expires_in: 3600,
          scope: "user.info.basic",
        })
      )
    );
    await expect(
      finishSocialOAuth(callback(state!, cookie), "tiktok")
    ).rejects.toMatchObject({ status: 400 });
    expect(mocks.rows).toHaveLength(0);
  });
});
