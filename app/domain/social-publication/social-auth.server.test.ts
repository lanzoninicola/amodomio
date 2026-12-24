import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  user: { email: "admin@example.com", roles: ["admin"] },
  rows: [] as any[],
  environment: "production" as "production" | "sandbox",
  keySuffix: "",
}));
vi.mock("~/domain/auth/google.server", () => ({
  authenticator: { isAuthenticated: vi.fn(async () => mocks.user) },
}));
vi.mock("./social-settings.server", () => ({
  SOCIAL_CONTEXT: "marketing-social",
  parseTikTokEnvironment: (value: string) => {
    if (value !== "production" && value !== "sandbox")
      throw new Error("Ambiente inválido");
    return value;
  },
  getSocialSettings: vi.fn(async (environment?: string) => ({
    tiktokEnvironment: environment || mocks.environment,
    tiktokSecretName:
      (environment || mocks.environment) === "sandbox"
        ? "TIKTOK_SANDBOX_CLIENT_SECRET"
        : "TIKTOK_CLIENT_SECRET",
    tiktokKey: `${
      (environment || mocks.environment) === "sandbox"
        ? "sandbox-key"
        : "public-key"
    }${mocks.keySuffix}`,
    tiktokCallback: "https://www.amodomio.com.br/auth/social/tiktok/callback",
    googleClientId: "google-id",
    googleCallback: "https://www.amodomio.com.br/auth/social/google/callback",
  })),
}));
vi.mock("~/lib/prisma/client.server", () => {
  const setting = {
    findFirst: vi.fn(async ({ where }: any) =>
      mocks.rows.find((row) => row.name === where.name)
    ),
    findUnique: vi.fn(async ({ where }: any) =>
      mocks.rows.find((row) => row.id === where.id)
    ),
    create: vi.fn(async ({ data }: any) => {
      const row = { ...data, id: `row-${mocks.rows.length}` };
      mocks.rows.push(row);
      return row;
    }),
    update: vi.fn(async ({ where, data }: any) =>
      Object.assign(
        mocks.rows.find((row) => row.id === where.id),
        data
      )
    ),
  };
  return {
    default: {
      setting,
      $transaction: vi.fn(async (callback: any) =>
        callback({ setting, $queryRaw: vi.fn() })
      ),
    },
  };
});
import {
  beginSocialOAuth,
  finishSocialOAuth,
  socialAccessToken,
  socialConnection,
} from "./social-auth.server";
const fetchMock = vi.fn();
beforeEach(() => {
  mocks.user = { email: "admin@example.com", roles: ["admin"] };
  mocks.rows.length = 0;
  mocks.environment = "production";
  mocks.keySuffix = "";
  vi.stubEnv("TIKTOK_SANDBOX_CLIENT_SECRET", "sandbox-secret");
  vi.stubEnv(
    "SOCIAL_TOKEN_ENCRYPTION_SECRET",
    "unit-test-stable-encryption-secret"
  );
  vi.stubEnv("TIKTOK_CLIENT_SECRET", "unit-test-client-secret");
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
});
async function authorization(returnTo?: string, environment?: string) {
  const url = new URL("https://www.amodomio.com.br/auth/social/tiktok");
  if (returnTo) url.searchParams.set("returnTo", returnTo);
  if (environment) url.searchParams.set("environment", environment);
  const response = await beginSocialOAuth(new Request(url), "tiktok");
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
    "/admin/marketing/tiktok",
    "/admin/marketing/google",
    "/admin/marketing/youtube",
    "/admin/marketing/integracoes/tiktok",
    "/admin/marketing/integracoes/google",
    "/admin/marketing/integracoes/youtube",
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

describe("ambientes TikTok", () => {
  async function connect(token: string) {
    const { state, cookie } = await authorization(
      "/admin/marketing/publicacoes/integracoes"
    );
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          access_token: token,
          refresh_token: "refresh",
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
      "/admin/marketing/publicacoes/integracoes?connection=connected"
    );
  }
  it("mantém autorizações separadas e permite consultar o ambiente original após a troca", async () => {
    await connect("prod-token");
    mocks.environment = "sandbox";
    expect(await socialConnection("tiktok")).toBe(false);
    await connect("sandbox-token");
    expect(await socialAccessToken("tiktok")).toBe("sandbox-token");
    expect(
      await socialAccessToken("tiktok", {
        environment: "production",
        clientId: "public-key",
      })
    ).toBe("prod-token");
    expect(mocks.rows.map((row) => row.name)).toEqual([
      "tiktok.oauth.encrypted",
      "tiktok.sandbox.oauth.encrypted",
    ]);
    const body = String(fetchMock.mock.calls.at(-1)?.[1]?.body);
    expect(body).toContain("client_key=sandbox-key");
    expect(body).toContain("client_secret=sandbox-secret");
  });
  it("recusa callback iniciado antes da troca de ambiente", async () => {
    const { state, cookie } = await authorization();
    mocks.environment = "sandbox";
    await expect(
      finishSocialOAuth(callback(state!, cookie), "tiktok")
    ).rejects.toMatchObject({ status: 400 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("exige reconexão ao mudar a client key", async () => {
    await connect("prod-token");
    mocks.keySuffix = "-changed";
    expect(await socialConnection("tiktok")).toBe(false);
    await expect(socialAccessToken("tiktok")).rejects.toThrow("Reconecte");
    await expect(
      socialAccessToken("tiktok", {
        environment: "production",
        clientId: "public-key",
      })
    ).rejects.toThrow("configuração deste envio mudou");
  });
  it("não usa o secret de produção na ausência do secret da sandbox", async () => {
    mocks.environment = "sandbox";
    vi.stubEnv("TIKTOK_SANDBOX_CLIENT_SECRET", "");
    await expect(authorization()).rejects.toThrow(
      "TIKTOK_SANDBOX_CLIENT_SECRET"
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

it("renova um token de sandbox com as credenciais originais mesmo após ativar produção", async () => {
  mocks.environment = "sandbox";
  const { state, cookie } = await authorization();
  fetchMock.mockResolvedValueOnce(
    new Response(
      JSON.stringify({
        access_token: "expired-token",
        refresh_token: "sandbox-refresh",
        expires_in: 0,
        scope: "video.publish",
      })
    )
  );
  await finishSocialOAuth(callback(state!, cookie), "tiktok");
  mocks.environment = "production";
  fetchMock.mockResolvedValueOnce(
    new Response(
      JSON.stringify({
        access_token: "new-sandbox-token",
        refresh_token: "rotated-refresh",
        expires_in: 3600,
        scope: "video.publish",
      })
    )
  );
  expect(
    await socialAccessToken("tiktok", {
      environment: "sandbox",
      clientId: "sandbox-key",
    })
  ).toBe("new-sandbox-token");
  const body = String(fetchMock.mock.calls.at(-1)?.[1]?.body);
  expect(body).toContain("client_key=sandbox-key");
  expect(body).toContain("client_secret=sandbox-secret");
  expect(body).toContain("refresh_token=sandbox-refresh");
  expect(
    await socialAccessToken("tiktok", {
      environment: "sandbox",
      clientId: "sandbox-key",
    })
  ).toBe("new-sandbox-token");
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it("conecta a sandbox explicitamente sem mudar o ambiente ativo e retorna à sua subrota", async () => {
  const returnTo = "/admin/marketing/integracoes/tiktok/sandbox";
  const { state, cookie, location } = await authorization(returnTo, "sandbox");
  expect(location.searchParams.get("client_key")).toBe("sandbox-key");
  expect(mocks.environment).toBe("production");
  fetchMock.mockResolvedValueOnce(
    new Response(
      JSON.stringify({
        access_token: "sandbox-token",
        refresh_token: "sandbox-refresh",
        expires_in: 3600,
        scope: "video.publish",
      })
    )
  );
  const response = await finishSocialOAuth(callback(state!, cookie), "tiktok");
  expect(response.headers.get("Location")).toBe(
    `${returnTo}?connection=connected`
  );
  expect(mocks.rows[0].name).toBe("tiktok.sandbox.oauth.encrypted");
  expect(mocks.environment).toBe("production");
});
it("conecta produção explicitamente enquanto sandbox permanece ativa", async () => {
  mocks.environment = "sandbox";
  const returnTo = "/admin/marketing/integracoes/tiktok/producao";
  const { state, cookie, location } = await authorization(
    returnTo,
    "production"
  );
  expect(location.searchParams.get("client_key")).toBe("public-key");
  fetchMock.mockResolvedValueOnce(
    new Response(
      JSON.stringify({
        access_token: "production-token",
        expires_in: 3600,
        scope: "video.publish",
      })
    )
  );
  const response = await finishSocialOAuth(callback(state!, cookie), "tiktok");
  expect(response.headers.get("Location")).toBe(
    `${returnTo}?connection=connected`
  );
  expect(mocks.rows[0].name).toBe("tiktok.oauth.encrypted");
  expect(mocks.environment).toBe("sandbox");
});

it("recusa um ambiente explícito inválido antes de chamar o TikTok", async () => {
  await expect(authorization(undefined, "invalid")).rejects.toMatchObject({
    status: 400,
  });
  expect(fetchMock).not.toHaveBeenCalled();
});
it("o retorno da autorização explícita acompanha o ambiente escolhido", async () => {
  const { state, cookie } = await authorization(
    "/admin/marketing/integracoes/tiktok/producao",
    "sandbox"
  );
  fetchMock.mockResolvedValueOnce(
    new Response(
      JSON.stringify({
        access_token: "sandbox-token",
        expires_in: 3600,
        scope: "video.publish",
      })
    )
  );
  const response = await finishSocialOAuth(callback(state!, cookie), "tiktok");
  expect(response.headers.get("Location")).toBe(
    "/admin/marketing/integracoes/tiktok/sandbox?connection=connected"
  );
});
