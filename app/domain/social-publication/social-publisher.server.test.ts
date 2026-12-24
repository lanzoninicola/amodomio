import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  post: vi.fn(),
  submit: vi.fn(),
  check: vi.fn(),
  targets: new Map<string, any>(),
  executions: [] as any[],
  activate: vi.fn(),
}));
vi.mock("~/domain/content-post/content-post.server", () => ({
  getContentPost: mocks.post,
  setContentPostStatus: mocks.activate,
  contentPostSocialSource: (id: string) => ({
    sourceType: "content-post-target",
    sourceId: id,
  }),
}));
vi.mock("./social-adapters.server", () => ({
  submitSocial: mocks.submit,
  checkSocial: mocks.check,
  RejectedPublicationError: class extends Error {},
}));
vi.mock(
  "~/domain/whatsapp-status/whatsapp-status-publication-group.server",
  () => ({
    publishStatusPublicationGroup: vi.fn(),
    syncStatusPublicationGroup: vi.fn(),
  })
);
vi.mock("~/lib/prisma/client.server", () => {
  const db: any = {
    $queryRaw: vi.fn(async () => []),
    contentPublicationTarget: {
      findUnique: vi.fn(async ({ where }: any) => {
        const target = [...mocks.targets.values()].find(
          (t) => t.id === where.id
        );
        return target
          ? { ...target, ContentPost: { status: "active", deletedAt: null } }
          : null;
      }),
      findMany: vi.fn(async () => [{ contentPostId: "post" }]),
      upsert: vi.fn(async ({ create }: any) => {
        if (!mocks.targets.has(create.channel))
          mocks.targets.set(create.channel, { ...create, id: create.channel });
        return { ...mocks.targets.get(create.channel) };
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        const target = [...mocks.targets.values()].find(
          (t) => t.id === where.id && t.status === where.status
        );
        if (!target) return { count: 0 };
        Object.assign(target, data);
        return { count: 1 };
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const target = [...mocks.targets.values()].find(
          (t) => t.id === where.id
        );
        Object.assign(target, data);
        return target;
      }),
    },
    contentPublicationExecution: {
      findUnique: vi.fn(async ({ where }: any) =>
        mocks.executions.find((item) => item.id === where.id)
      ),
      create: vi.fn(async ({ data }: any) => {
        const execution = { ...data, id: String(mocks.executions.length) };
        mocks.executions.push(execution);
        return execution;
      }),
      update: vi.fn(async ({ where, data }: any) =>
        Object.assign(
          mocks.executions.find((e) => e.id === where.id),
          data
        )
      ),
    },
  };
  db.$transaction = vi.fn(async (value: any) =>
    typeof value === "function" ? value(db) : Promise.all(value)
  );
  return { default: db };
});
import {
  distributePost,
  refreshSocialPost,
  processPendingSocialPosts,
} from "./social-publisher.server";
import { readSocialOptions } from "./social-publication.shared";
const input = {
  postId: "post",
  mediaId: "m1",
  channels: ["tiktok", "instagram-feed"],
  title: "Pão",
  caption: "Hoje",
  options: readSocialOptions(new FormData()),
  retryReviewed: false,
};
beforeEach(() => {
  mocks.targets.clear();
  mocks.executions.length = 0;
  mocks.submit.mockReset();
  mocks.check.mockReset();
  mocks.activate.mockReset();
  mocks.post.mockResolvedValue({
    id: "post",
    status: "active",
    Media: [{ id: "m1", kind: "image", mediaUrl: "https://example.com/a.jpg" }],
    Targets: [],
  });
});
describe("distribuição de uma publicação", () => {
  it("preserva o sucesso de um canal quando outro falha", async () => {
    mocks.submit.mockImplementation(async (channel) => {
      if (channel === "tiktok") throw new Error("Permissão pendente");
      return {
        externalId: "ig-1",
        stage: "instagram-container",
        state: "processing",
      };
    });
    const results = await distributePost(input);
    expect(results.map((result) => result.state)).toEqual([
      "failed",
      "processing",
    ]);
    expect(mocks.targets.get("tiktok").status).toBe("failed");
    expect(mocks.targets.get("instagram-feed").status).toBe("processing");
    expect(mocks.targets.get("instagram-feed").lastPublishedAt).toBeNull();
    expect(mocks.executions[1].externalId).toBe("ig-1");
  });
  it("usa a imagem escolhida para o Google e o vídeo nos outros canais no mesmo envio", async () => {
    mocks.post.mockResolvedValue({
      id: "post",
      status: "active",
      Media: [
        {
          id: "video",
          kind: "video",
          mediaUrl: "https://example.com/video.mp4",
        },
        {
          id: "cover",
          kind: "image",
          mediaUrl: "https://example.com/cover.jpg",
        },
      ],
      Targets: [],
    });
    mocks.submit.mockResolvedValue({
      externalId: "external-1",
      stage: "submitted",
      state: "processing",
    });
    const results = await distributePost({
      ...input,
      mediaId: "video",
      googleMediaId: "cover",
      channels: ["google-business", "youtube-shorts"],
    });
    expect(results.map((result) => result.state)).toEqual([
      "processing",
      "processing",
    ]);
    expect(mocks.submit).toHaveBeenCalledWith(
      "google-business",
      expect.objectContaining({ id: "cover" }),
      input.title,
      input.caption,
      input.options,
      undefined
    );
    expect(mocks.submit).toHaveBeenCalledWith(
      "youtube-shorts",
      expect.objectContaining({ id: "video" }),
      input.title,
      input.caption,
      input.options,
      undefined
    );
  });
  it("não duplica canais nem reenvia canais já confirmados", async () => {
    mocks.targets.set("tiktok", {
      id: "tiktok",
      channel: "tiktok",
      status: "active",
    });
    const results = await distributePost({
      ...input,
      channels: ["tiktok", "tiktok"],
    });
    expect(results).toHaveLength(1);
    expect(results[0].state).toBe("active");
    expect(mocks.submit).not.toHaveBeenCalled();
  });
  it("exige conferência explícita antes de reenviar falhas", async () => {
    mocks.targets.set("tiktok", {
      id: "tiktok",
      channel: "tiktok",
      status: "failed",
    });
    const results = await distributePost({ ...input, channels: ["tiktok"] });
    expect(results[0].message).toContain("confirmação");
    expect(mocks.submit).not.toHaveBeenCalled();
  });
  it("recusa rascunhos, mídia de outro cadastro e canais desconhecidos", async () => {
    await expect(
      distributePost({ ...input, mediaId: "other" })
    ).rejects.toThrow("desta publicação");
    await expect(
      distributePost({ ...input, channels: ["unknown"] })
    ).rejects.toThrow("canais");
    mocks.post.mockResolvedValue({ status: "draft", Media: [] });
    await expect(distributePost(input)).rejects.toThrow("Ative");
  });
  it("mantém timeouts como envio sem confirmação, sem republicação automática", async () => {
    mocks.submit.mockRejectedValue(new TypeError("fetch failed"));
    const result = await distributePost({ ...input, channels: ["tiktok"] });
    expect(result[0].state).toBe("unknown");
    expect(mocks.targets.get("tiktok").status).toBe("unknown");
    expect(mocks.executions[0].status).toBe("unknown");
    await distributePost({ ...input, channels: ["tiktok"] });
    expect(mocks.submit).toHaveBeenCalledOnce();
  });
  it("ativa rascunho somente com intenção explícita e guarda o texto enviado", async () => {
    mocks.post.mockResolvedValue({
      id: "post",
      status: "draft",
      Media: [
        { id: "m1", kind: "image", mediaUrl: "https://example.com/a.jpg" },
      ],
      Targets: [],
    });
    mocks.submit.mockResolvedValue({
      state: "processing",
      externalId: "tk-1",
      stage: "tiktok-publish",
    });
    await distributePost({
      ...input,
      channels: ["tiktok"],
      activateDraft: true,
    });
    expect(mocks.activate).toHaveBeenCalledWith("post", "active");
    expect(mocks.executions[0].response).toMatchObject({
      title: input.title,
      caption: input.caption,
      mediaId: "m1",
    });
  });
  it("conclui pendências pelo processador sem depender de navegador e sem repetir o envio", async () => {
    const execution = {
      id: "e1",
      operation: "publish",
      externalId: "ig-1",
      status: "processing",
      response: {
        externalId: "ig-1",
        stage: "instagram-container",
        state: "processing",
      },
    };
    const target = {
      id: "instagram-feed",
      channel: "instagram-feed",
      status: "processing",
      Executions: [execution],
    };
    mocks.targets.set("instagram-feed", target);
    mocks.executions.push(execution);
    mocks.post.mockResolvedValue({
      id: "post",
      status: "active",
      Targets: [target],
    });
    mocks.check.mockResolvedValue({
      externalId: "published-1",
      stage: "instagram-published",
      state: "active",
    });
    expect(await processPendingSocialPosts()).toEqual({
      processed: 1,
      failed: 0,
    });
    expect(mocks.targets.get("instagram-feed").status).toBe("active");
    expect(mocks.executions[0].externalId).toBe("published-1");
    await refreshSocialPost("post");
    expect(mocks.check).toHaveBeenCalledOnce();
    expect(mocks.submit).not.toHaveBeenCalled();
  });
  it("protege duas solicitações simultâneas contra envio duplicado", async () => {
    let finish!: (result: unknown) => void;
    mocks.submit.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        })
    );
    const first = distributePost({ ...input, channels: ["tiktok"] });
    await vi.waitFor(() => expect(mocks.submit).toHaveBeenCalledOnce());
    const second = await distributePost({ ...input, channels: ["tiktok"] });
    expect(second[0].state).toBe("publishing");
    finish({
      externalId: "tk-1",
      stage: "tiktok-publish",
      state: "processing",
    });
    await first;
    expect(mocks.submit).toHaveBeenCalledOnce();
  });
});
