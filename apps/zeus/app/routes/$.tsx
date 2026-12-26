import { redirect, type LoaderFunctionArgs } from "@remix-run/node";

export function loader({ params }: LoaderFunctionArgs) {
  if (params["*"] === "admin/cardapio") {
    return redirect("/admin/gerenciamento/cardapio");
  }
  throw new Response("Página não encontrada", { status: 404 });
}
