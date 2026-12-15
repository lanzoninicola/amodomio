import { Link, Outlet } from "@remix-run/react";
import {
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  FileText,
  ShieldCheck,
} from "lucide-react";
import Logo from "~/components/primitives/logo/logo";
import {
  LEGAL_ORIGIN,
  LEGAL_UPDATED_AT,
  LegalContact,
  PUBLICATION_PRIVACY,
  PUBLICATION_TERMS,
  type LegalDocument,
} from "./legal-documents";

export function legalMeta(
  document: Pick<LegalDocument, "title" | "description" | "path">
) {
  return [
    { title: `${document.title} | A Modo Mio` },
    { name: "description", content: document.description },
    { property: "og:title", content: `${document.title} | A Modo Mio` },
    { property: "og:description", content: document.description },
    { property: "og:type", content: "website" },
    { property: "og:locale", content: "pt_BR" },
    {
      tagName: "link",
      rel: "canonical",
      href: `${LEGAL_ORIGIN}${document.path}`,
    },
  ];
}
export function LegalShell() {
  return (
    <div className="min-h-screen bg-[#faf9f6] text-slate-900">
      <a
        href="#conteudo-legal"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:p-3 focus:ring-2 focus:ring-slate-900"
      >
        Pular para o conteúdo
      </a>
      <header className="border-b border-slate-200/80 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-5 px-5 py-5 sm:px-8">
          <Link
            to="/"
            aria-label="A Modo Mio — página inicial"
            className="inline-flex"
          >
            <Logo onlyText color="black" className="h-7 w-auto" />
          </Link>
          <nav
            aria-label="Documentos legais"
            className="flex gap-4 text-sm text-slate-600"
          >
            <Link to="/terms" className="hover:text-slate-950 hover:underline">
              Termos
            </Link>
            <Link
              to="/privacy"
              className="hover:text-slate-950 hover:underline"
            >
              Privacidade
            </Link>
          </nav>
        </div>
      </header>
      <main
        id="conteudo-legal"
        className="mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-14"
      >
        <Outlet />
      </main>
      <footer className="border-t border-slate-200/80">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-5 py-7 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <p>A Modo Mio · Informações sobre nossos serviços</p>
          <p>
            Contato: <LegalContact />
          </p>
        </div>
      </footer>
    </div>
  );
}
export function LegalIndex({ kind }: { kind: "terms" | "privacy" }) {
  const privacy = kind === "privacy",
    document = privacy ? PUBLICATION_PRIVACY : PUBLICATION_TERMS;
  const Icon = privacy ? ShieldCheck : FileText;
  return (
    <div className="max-w-3xl space-y-8">
      <Link
        to="/"
        className="inline-flex items-center gap-2 text-xs text-slate-500 hover:text-slate-900"
      >
        <ArrowLeft className="size-3.5" aria-hidden="true" />
        Página inicial
      </Link>
      <header className="space-y-4">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
          A Modo Mio
        </p>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          {privacy ? "Privacidade" : "Termos de uso"}
        </h1>
        <p className="max-w-2xl text-base leading-7 text-slate-600">
          {privacy
            ? "Veja como os dados são tratados em cada serviço. Escolha o contexto para conhecer as informações que se aplicam a ele."
            : "Cada serviço tem condições próprias. Escolha o contexto para ler o documento correspondente."}
        </p>
      </header>
      <Link
        to={document.path}
        className="group flex items-start gap-4 rounded-2xl border border-slate-200 bg-white p-5 transition-colors hover:border-slate-400 sm:p-6"
      >
        <span className="rounded-xl bg-slate-50 p-3">
          <Icon className="size-5 text-slate-600" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1 space-y-2">
          <h2 className="text-lg font-semibold">Central de publicações</h2>
          <p className="text-sm leading-6 text-slate-500">
            TikTok, Instagram, Google Meu Negócio, YouTube e WhatsApp Status.
          </p>
          <span className="inline-flex items-center gap-1.5 pt-1 text-sm font-medium">
            {privacy ? "Ler política de privacidade" : "Ler termos de uso"}
            <ArrowRight
              className="size-3.5 transition-transform group-hover:translate-x-1"
              aria-hidden="true"
            />
          </span>
        </div>
      </Link>
      <p className="text-sm leading-6 text-slate-500">
        Não encontrou o contexto que procura? Fale com a A Modo Mio pelo e-mail{" "}
        <LegalContact />.
      </p>
    </div>
  );
}
export function LegalDocumentPage({ document }: { document: LegalDocument }) {
  return (
    <>
      <Link
        to={document.path.startsWith("/privacy") ? "/privacy" : "/terms"}
        className="mb-8 inline-flex items-center gap-2 text-xs text-slate-500 hover:text-slate-900"
      >
        <ArrowLeft className="size-3.5" aria-hidden="true" />
        Todos os documentos deste contexto
      </Link>
      <header className="mb-10 max-w-3xl space-y-4">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
          Central de publicações · A Modo Mio
        </p>
        <h1 className="text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
          {document.title}
        </h1>
        <p className="text-base leading-7 text-slate-600">
          {document.description}
        </p>
        <p className="text-xs text-slate-500">
          Última atualização:{" "}
          <time dateTime="2026-12-15">{LEGAL_UPDATED_AT}</time>
        </p>
        <Link
          to={document.relatedPath}
          className="inline-flex items-center gap-2 text-sm font-medium underline underline-offset-4"
        >
          {document.relatedLabel}
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </Link>
      </header>
      <div className="grid items-start gap-10 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-14">
        <nav
          aria-label="Nesta página"
          className="rounded-xl border border-slate-200/80 bg-white p-4 lg:sticky lg:top-6"
        >
          <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
            Nesta página
          </p>
          <ol className="grid gap-2.5">
            {document.sections.map((section) => (
              <li key={section.id}>
                <a
                  href={`#${section.id}`}
                  className="block text-xs leading-5 text-slate-600 hover:text-slate-950 hover:underline"
                >
                  {section.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>
        <article className="min-w-0 max-w-3xl space-y-9">
          {document.sections.map((section) => (
            <section
              key={section.id}
              id={section.id}
              className="scroll-mt-6 space-y-3"
            >
              <h2 className="text-lg font-semibold leading-7">
                {section.title}
              </h2>
              <div className="space-y-3 text-sm leading-7 text-slate-600 [&_li]:pl-1 [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5">
                {section.content}
              </div>
            </section>
          ))}
          <div className="border-t border-slate-200 pt-6">
            <p className="text-sm leading-7 text-slate-600">
              Contato sobre este documento: <LegalContact />.
            </p>
            <Link
              to={document.relatedPath}
              className="mt-3 inline-flex items-center gap-2 text-sm underline underline-offset-4"
            >
              {document.relatedLabel}
              <ExternalLink className="size-3.5" aria-hidden="true" />
            </Link>
          </div>
        </article>
      </div>
    </>
  );
}
