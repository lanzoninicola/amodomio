import { randomUUID } from "node:crypto";
import {
  defer,
  json,
  type LoaderFunctionArgs,
  type ActionFunctionArgs,
} from "@remix-run/node";
import { MobilePublicationScreen } from "~/domain/social-publication/components/mobile-publication-editor";
import { useLoaderData } from "@remix-run/react";
import { loadPublicationConnections } from "~/domain/social-publication/publication-editor.server";
import { isAllowedRequestOrigin } from "~/domain/security/origin.server";
import { requireSocialAdmin } from "~/domain/social-publication/social-auth.server";
import { createContentPost } from "~/domain/content-post/content-post.server";
import { uploadFilesToExternalService } from "~/domain/media/media.service.server";
import {
  getUnsupportedMediaUploadMessage,
  MEDIA_UPLOAD_MAX_BYTES,
} from "~/domain/media/media.shared";

export async function loader({ request }: LoaderFunctionArgs) {
  await requireSocialAdmin(request);
  return defer(
    { connections: loadPublicationConnections() },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function action({ request }: ActionFunctionArgs) {
  await requireSocialAdmin(request);
  if (!isAllowedRequestOrigin(request))
    throw new Response("Origem inválida", { status: 403 });
  try {
    const form = await request.formData();
    const title = String(form.get("title") || "").trim();
    const caption = String(form.get("caption") || "").trim();
    const file = form.get("media");
    if (!title) throw new Error("Escreva um título no botão Aa.");
    if (
      !(file instanceof File) ||
      !file.size ||
      file.size > MEDIA_UPLOAD_MAX_BYTES
    )
      throw new Error("Selecione uma mídia de até 100 MB.");
    const kind = file.type.startsWith("video/") ? "video" : "image";
    if (!file.type.startsWith("image/") && !file.type.startsWith("video/"))
      throw new Error("Selecione uma foto ou vídeo.");
    const unsupported = getUnsupportedMediaUploadMessage(file, kind);
    if (unsupported) throw new Error(unsupported);
    const key = `mobile-${randomUUID()}`;
    const assetPath = `marketing/publicacoes/${key}`;
    const result = await uploadFilesToExternalService({
      files: [file],
      kind,
      assetPath,
    });
    const asset = result.payload.assets.find(
      (item) => item.assetPath === assetPath
    );
    if (!result.successCount || !asset)
      throw new Error("Não foi possível enviar a mídia. Tente novamente.");
    const post = await createContentPost({
      key,
      title,
      caption,
      media: [{ key: "0", title, kind, mediaUrl: asset.url, sortOrder: 0 }],
    });
    return json({ postId: post.id });
  } catch (error) {
    return json(
      {
        message:
          error instanceof Error
            ? error.message
            : "Não foi possível salvar a publicação.",
      },
      { status: 400 }
    );
  }
}

export default function NewMobilePublication() {
  const { connections } = useLoaderData<typeof loader>();
  return <MobilePublicationScreen connections={connections} />;
}
