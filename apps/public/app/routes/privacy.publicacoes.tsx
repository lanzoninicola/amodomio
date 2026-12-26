import type { MetaFunction } from "@remix-run/node";
import { LegalDocumentPage, legalMeta } from "~/domain/legal/legal-pages";
import { PUBLICATION_PRIVACY } from "~/domain/legal/legal-documents";
export const meta: MetaFunction = () => legalMeta(PUBLICATION_PRIVACY);
export default function PublicationPrivacy() {
  return <LegalDocumentPage document={PUBLICATION_PRIVACY} />;
}
