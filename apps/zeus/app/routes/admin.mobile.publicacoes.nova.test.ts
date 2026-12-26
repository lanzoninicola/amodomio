import { afterEach, expect, it, vi } from "vitest";

vi.mock("~/domain/social-publication/publication-editor.server", () => ({
  loadPublicationConnections: vi.fn(),
}));
vi.mock("~/domain/security/origin.server", () => ({
  isAllowedRequestOrigin: () => true,
}));
vi.mock("~/domain/social-publication/social-auth.server", () => ({
  requireSocialAdmin: vi.fn(),
}));
vi.mock("~/domain/content-post/content-post.server", () => ({
  createContentPost: vi.fn(async () => ({ id: "post-1" })),
}));
vi.mock("~/domain/media/media.service.server", () => ({
  uploadFilesToExternalService: vi.fn(async ({ assetPath }) => ({
    successCount: 1,
    payload: { assets: [{ assetPath, url: "https://example.com/photo.jpg" }] },
  })),
}));

import { action } from "./admin.mobile.publicacoes.nova";
import { createContentPost } from "~/domain/content-post/content-post.server";
import { uploadFilesToExternalService } from "~/domain/media/media.service.server";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("saves a mobile publication without a global crypto object", async () => {
  vi.stubGlobal("crypto", undefined);
  const form = new FormData();
  form.set("title", "Melhor chef do mundo");
  form.set("caption", "Novidade na cozinha");
  form.set("media", new File(["photo"], "photo.jpg", { type: "image/jpeg" }));
  const request = new Request(
    "http://localhost/admin/mobile/publicacoes/nova",
    { method: "POST", body: form }
  );
  const response = await action({ request, params: {}, context: {} });
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ postId: "post-1" });
  expect(uploadFilesToExternalService).toHaveBeenCalledWith(
    expect.objectContaining({
      assetPath: expect.stringMatching(
        /^marketing\/publicacoes\/mobile-[\da-f-]{36}$/
      ),
    })
  );
  expect(createContentPost).toHaveBeenCalledWith(
    expect.objectContaining({
      title: "Melhor chef do mundo",
      caption: "Novidade na cozinha",
      media: [
        expect.objectContaining({
          kind: "image",
          mediaUrl: "https://example.com/photo.jpg",
        }),
      ],
    })
  );
});
