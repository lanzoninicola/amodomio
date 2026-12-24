import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  admin: vi.fn(),
  settings: vi.fn(),
  connection: vi.fn(),
  creator: vi.fn(),
  save: vi.fn(),
  activate: vi.fn(),
  allowed: vi.fn(),
  limited: vi.fn(),
}));
vi.mock("./social-auth.server", () => ({
  requireSocialAdmin: mocks.admin,
  socialConnection: mocks.connection,
}));
vi.mock("./social-adapters.server", () => ({
  getTikTokCreator: mocks.creator,
}));
vi.mock("./social-settings.server", () => ({
  getSocialSettings: mocks.settings,
  saveTikTokSettings: mocks.save,
  activateTikTokEnvironment: mocks.activate,
  TikTokSettingsValidationError: class extends Error {},
}));
vi.mock("~/domain/security/origin.server", () => ({
  isAllowedRequestOrigin: mocks.allowed,
}));
vi.mock("~/domain/z-api/route-helpers.server", () => ({
  enforceRateLimit: mocks.limited,
}));
import {
  createTikTokEnvironmentAction,
  createTikTokEnvironmentLoader,
} from "./tiktok-integration.server";
function args(values: Record<string, string> = {}, method = "POST") {
  return {
    request: new Request(
      "https://example.com/admin/marketing/integracoes/tiktok/sandbox",
      {
        method,
        ...(method === "POST" ? { body: new URLSearchParams(values) } : {}),
      }
    ),
    params: {},
    context: {},
  };
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.admin.mockResolvedValue({ roles: ["admin"] });
  mocks.allowed.mockReturnValue(true);
  mocks.limited.mockReturnValue(null);
  mocks.connection.mockResolvedValue(false);
  mocks.settings.mockResolvedValue({
    tiktokAppId: "123",
    tiktokSandboxId: "456",
    tiktokEnvironments: {
      sandbox: {
        key: "sandbox-db-key",
        callback: "https://example.com/callback",
        secretName: "TIKTOK_SANDBOX_CLIENT_SECRET",
        keySource: "Settings",
        callbackSource: "Settings",
      },
    },
  });
});
it("o loader lê o ambiente da subrota e não expõe secrets", async () => {
  vi.stubEnv("TIKTOK_SANDBOX_CLIENT_SECRET", "DO-NOT-EXPOSE");
  try {
    const result = await createTikTokEnvironmentLoader("sandbox")(
      args({}, "GET")
    );
    expect(mocks.settings).toHaveBeenCalledWith("sandbox");
    expect(result.data.config).toMatchObject({
      environment: "sandbox",
      clientKey: "sandbox-db-key",
      secretConfigured: true,
    });
    expect(
      JSON.stringify({
        config: result.data.config,
        account: await result.data.account,
      })
    ).not.toContain("DO-NOT-EXPOSE");
    expect(mocks.connection).toHaveBeenCalledWith("tiktok", "sandbox");
  } finally {
    vi.unstubAllEnvs();
  }
});
it("uma consulta do criador usa a chave e o ambiente da subrota", async () => {
  mocks.connection.mockResolvedValue(true);
  mocks.creator.mockResolvedValue({
    creator_nickname: "A Modo Mio",
    privacy_level_options: ["SELF_ONLY"],
    max_video_post_duration_sec: 60,
  });
  const result = await createTikTokEnvironmentLoader("sandbox")(
    args({}, "GET")
  );
  expect((await result.data.account).nickname).toBe("A Modo Mio");
  expect(mocks.creator).toHaveBeenCalledWith({
    environment: "sandbox",
    clientId: "sandbox-db-key",
  });
});
it("salvar usa o ambiente da rota e não muda o ambiente ativo", async () => {
  const response = await createTikTokEnvironmentAction("sandbox")(
    args({
      _intent: "save-settings",
      environment: "production",
      clientKey: "new-key",
      callbackUrl: "https://example.com/callback",
      appId: "123",
      sandboxId: "456",
      clientSecret: "IGNORED",
    })
  );
  expect(response.status).toBe(200);
  expect(mocks.save).toHaveBeenCalledWith("sandbox", {
    clientKey: "new-key",
    callbackUrl: "https://example.com/callback",
    appId: "123",
    sandboxId: "456",
  });
  expect(mocks.activate).not.toHaveBeenCalled();
});
it("trocar o ambiente ativo exige a ação explícita", async () => {
  await createTikTokEnvironmentAction("sandbox")(args({ _intent: "activate" }));
  expect(mocks.activate).toHaveBeenCalledWith("sandbox");
  expect(mocks.save).not.toHaveBeenCalled();
});
it("exige administrador e origem permitida antes de gravar", async () => {
  mocks.admin.mockRejectedValueOnce(new Response("Restrito", { status: 403 }));
  await expect(
    createTikTokEnvironmentAction("sandbox")(args())
  ).rejects.toMatchObject({ status: 403 });
  mocks.allowed.mockReturnValue(false);
  await expect(
    createTikTokEnvironmentAction("sandbox")(args())
  ).rejects.toMatchObject({ status: 403 });
  expect(mocks.save).not.toHaveBeenCalled();
});
it("não grava com método inválido ou limite atingido", async () => {
  await expect(
    createTikTokEnvironmentAction("sandbox")(args({}, "GET"))
  ).rejects.toMatchObject({ status: 405 });
  mocks.limited.mockReturnValue({ limited: true });
  expect((await createTikTokEnvironmentAction("sandbox")(args())).status).toBe(
    429
  );
  expect(mocks.save).not.toHaveBeenCalled();
});
