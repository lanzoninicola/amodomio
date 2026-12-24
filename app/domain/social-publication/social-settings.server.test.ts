import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ rows: [] as any[] }));
vi.mock("~/lib/prisma/client.server", () => {
  const setting = {
    findFirst: vi.fn(async ({ where }: any) =>
      mocks.rows.find((row) => row.name === where.name)
    ),
    create: vi.fn(async ({ data }: any) => {
      const row = { ...data, id: `setting-${mocks.rows.length}` };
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
      $transaction: vi.fn(async (callback: any) => callback({ setting })),
    },
  };
});
import {
  getSocialSettings,
  parseTikTokEnvironment,
  saveTikTokSettings,
  activateTikTokEnvironment,
} from "./social-settings.server";
beforeEach(() => {
  mocks.rows = [];
  vi.unstubAllEnvs();
});
describe("configuração dos ambientes TikTok", () => {
  it("preserva produção e cria configurações no editor genérico", async () => {
    vi.stubEnv("TIKTOK_CLIENT_KEY", "legacy-key");
    const settings = await getSocialSettings();
    expect(settings.tiktokEnvironment).toBe("production");
    expect(settings.tiktokKey).toBe("legacy-key");
    expect(
      mocks.rows.every(
        (row) => row.context === "marketing-social" && row.type === "string"
      )
    ).toBe(true);
  });
  it("sandbox nunca herda a chave de produção", async () => {
    mocks.rows.push({ name: "tiktok.environment", value: "sandbox" });
    vi.stubEnv("TIKTOK_CLIENT_KEY", "production-key");
    expect((await getSocialSettings()).tiktokKey).toBe("");
    vi.stubEnv("TIKTOK_SANDBOX_CLIENT_KEY", "sandbox-env-key");
    expect((await getSocialSettings()).tiktokKey).toBe("sandbox-env-key");
    mocks.rows.find((row) => row.name === "tiktok.sandbox.client.key").value =
      "sandbox-setting-key";
    expect((await getSocialSettings()).tiktokKey).toBe("sandbox-setting-key");
  });
  it("recusa ambiente inválido em vez de publicar em produção", async () => {
    expect(() => parseTikTokEnvironment("test")).toThrow(
      "production ou sandbox"
    );
    mocks.rows.push({ name: "tiktok.environment", value: "test" });
    await expect(getSocialSettings()).rejects.toThrow("production ou sandbox");
  });
});

describe("edição TikTok no banco", () => {
  const input = {
    clientKey: "sandbox-db-key",
    callbackUrl: "https://www.amodomio.com.br/auth/social/tiktok/callback",
    appId: "123",
    sandboxId: "456",
  };
  it("salva a sandbox e a integração passa a ler o banco sem mudar produção ou o ambiente ativo", async () => {
    vi.stubEnv("TIKTOK_CLIENT_KEY", "production-env-key");
    vi.stubEnv("TIKTOK_SANDBOX_CLIENT_KEY", "sandbox-env-key");
    await saveTikTokSettings("sandbox", input);
    expect((await getSocialSettings("sandbox")).tiktokKey).toBe(
      "sandbox-db-key"
    );
    expect((await getSocialSettings("sandbox")).tiktokCallback).toBe(
      input.callbackUrl
    );
    expect((await getSocialSettings()).tiktokKey).toBe("production-env-key");
    expect((await getSocialSettings()).tiktokEnvironment).toBe("production");
    expect((await getSocialSettings()).tiktokSandboxId).toBe("456");
  });
  it("salvar produção não altera os dados de sandbox", async () => {
    await saveTikTokSettings("sandbox", input);
    await saveTikTokSettings("production", {
      ...input,
      clientKey: "production-db-key",
      sandboxId: "999",
    });
    expect((await getSocialSettings("sandbox")).tiktokKey).toBe(
      "sandbox-db-key"
    );
    expect((await getSocialSettings()).tiktokKey).toBe("production-db-key");
    expect((await getSocialSettings()).tiktokSandboxId).toBe("456");
  });
  it.each([
    { ...input, clientKey: "" },
    { ...input, callbackUrl: "javascript:alert(1)" },
    { ...input, callbackUrl: "https://user:password@example.com/callback" },
    { ...input, appId: "invalid" },
    { ...input, sandboxId: "invalid" },
  ])("recusa dados inválidos sem gravar configurações", async (invalid) => {
    await expect(saveTikTokSettings("sandbox", invalid)).rejects.toThrow();
    expect(mocks.rows).toHaveLength(0);
  });
  it("ativar é separado de salvar e exige os secrets do próprio ambiente", async () => {
    await saveTikTokSettings("sandbox", input);
    vi.stubEnv("TIKTOK_CLIENT_SECRET", "production-only");
    vi.stubEnv("TIKTOK_SANDBOX_CLIENT_SECRET", "");
    await expect(activateTikTokEnvironment("sandbox")).rejects.toThrow(
      "secrets"
    );
    expect((await getSocialSettings()).tiktokEnvironment).toBe("production");
    vi.stubEnv("TIKTOK_SANDBOX_CLIENT_SECRET", "sandbox-secret");
    vi.stubEnv("SOCIAL_TOKEN_ENCRYPTION_SECRET", "token-secret");
    await activateTikTokEnvironment("sandbox");
    expect((await getSocialSettings()).tiktokEnvironment).toBe("sandbox");
    expect((await getSocialSettings()).tiktokKey).toBe("sandbox-db-key");
  });
});
