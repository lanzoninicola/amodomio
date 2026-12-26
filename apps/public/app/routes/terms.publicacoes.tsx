import type { MetaFunction } from "@remix-run/node";
import { LegalDocumentPage, legalMeta } from "~/domain/legal/legal-pages";
import { PUBLICATION_TERMS } from "~/domain/legal/legal-documents";
export const meta: MetaFunction = () => legalMeta(PUBLICATION_TERMS);
export default function PublicationTerms() {
  return <LegalDocumentPage document={PUBLICATION_TERMS} />;
}
