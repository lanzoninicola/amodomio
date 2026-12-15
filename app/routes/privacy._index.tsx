import type { MetaFunction } from "@remix-run/node";
import { LegalIndex, legalMeta } from "~/domain/legal/legal-pages";
export const meta: MetaFunction = () =>
  legalMeta({
    title: "Privacidade",
    description:
      "Encontre as políticas de privacidade por serviço da A Modo Mio.",
    path: "/privacy",
  });
export default function PrivacyIndex() {
  return <LegalIndex kind="privacy" />;
}
