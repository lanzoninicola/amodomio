import { redirect } from "@remix-run/node";
const destinations: Record<string, string> = {
  contacts: "contatos", playground: "testes", "import-logs": "importacoes",
};
export function redirectLegacyWhatsapp(request: Request) {
  const url = new URL(request.url);
  const suffix = url.pathname.replace(/^\/admin\/zapi\/?/, "");
  const destination = destinations[suffix] ?? suffix;
  return redirect(`/admin/whatsapp${destination ? `/${destination}` : ""}${url.search}`, request.method === "GET" || request.method === "HEAD" ? 302 : 307);
}
