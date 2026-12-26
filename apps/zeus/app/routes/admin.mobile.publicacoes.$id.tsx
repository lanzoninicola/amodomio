import { useLoaderData } from "@remix-run/react";
import { MobilePublicationScreen } from "~/domain/social-publication/components/mobile-publication-editor";
import {
  loadPublicationEditor as loader,
  actOnPublicationEditor as action,
} from "~/domain/social-publication/publication-editor.server";
export { loader, action };
export default function MobilePublicationPage() {
  const { post, connections, connectionNotice } =
    useLoaderData<typeof loader>();
  return (
    <MobilePublicationScreen
      key={post.id}
      post={post}
      connections={connections}
      connectionNotice={connectionNotice}
    />
  );
}
