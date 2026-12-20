import { useActionData, useLoaderData } from "@remix-run/react";
import { PublicationComposer } from "~/domain/social-publication/components/publication-composer";
import {
  loadPublicationEditor as loader,
  actOnPublicationEditor as action,
} from "~/domain/social-publication/publication-editor.server";
export { loader, action };

export default function DistributePage() {
  const { post, connections, connectionNotice } =
    useLoaderData<typeof loader>();
  const feedback = useActionData<typeof action>();
  return (
    <>
      <div role="status" className="mb-4 text-sm text-slate-600">
        {connectionNotice === "connected"
          ? "Conta conectada. Continue preparando sua publicação."
          : connectionNotice === "denied"
          ? "A conexão foi cancelada. Você pode conectar novamente quando quiser."
          : null}
      </div>
      <PublicationComposer
        key={post.id}
        post={post}
        connections={connections}
        feedback={feedback}
      />
    </>
  );
}
