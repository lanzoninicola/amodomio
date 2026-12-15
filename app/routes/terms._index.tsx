import type { MetaFunction } from "@remix-run/node";
import { LegalIndex, legalMeta } from "~/domain/legal/legal-pages";
export const meta: MetaFunction = () =>
  legalMeta({
    title: "Termos de uso",
    description: "Encontre os termos de uso de cada serviço da A Modo Mio.",
    path: "/terms",
  });
export default function TermsIndex() {
  return <LegalIndex kind="terms" />;
}
