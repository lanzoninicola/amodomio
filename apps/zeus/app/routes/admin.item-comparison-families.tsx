import { authenticator } from "~/domain/auth/google.server";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { defer, json, redirect } from "@remix-run/node";
import { Await, Form, Link, useActionData, useLoaderData, useNavigation } from "@remix-run/react";
import { Suspense } from "react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "~/components/ui/select";
import { COMPARISON_UNITS, normalizeComparisonName } from "~/domain/item/item-comparison";
import prismaClient from "~/lib/prisma/client.server";

export const meta = () => [{ title: "Admin | Famílias e marcas" }];

async function loadCatalogs() {
  const db = prismaClient as any;
  const [families, brands] = await Promise.all([
    db.itemComparisonFamily.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { Items: true } } } }),
    db.brand.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { Items: true } } } }),
  ]);
  return { families, brands };
}

export async function loader({ request }: LoaderFunctionArgs) {
  if (!await authenticator.isAuthenticated(request)) return redirect("/login");
  return defer({ payload: loadCatalogs() });
}

export async function action({ request }: ActionFunctionArgs) {
  if (!await authenticator.isAuthenticated(request)) return redirect("/login");
  const form = await request.formData();
  const kind = String(form.get("kind") || "");
  const id = String(form.get("id") || "");
  const name = String(form.get("name") || "").trim();
  const comparisonUnit = String(form.get("comparisonUnit") || "");
  if (!["family", "brand"].includes(kind) || !name || name.length > 120 || (kind === "family" && !COMPARISON_UNITS.includes(comparisonUnit as any))) {
    return json({ error: "Informe nome (até 120 caracteres) e unidade válidos." }, { status: 400 });
  }
  const model = kind === "family" ? (prismaClient as any).itemComparisonFamily : (prismaClient as any).brand;
  const data = { name, normalizedName: normalizeComparisonName(name), ...(kind === "family" ? { comparisonUnit } : {}) };
  try {
    if (id) await model.update({ where: { id }, data });
    else await model.create({ data });
    return json({ success: "Cadastro salvo." });
  } catch (error: any) {
    if (error.code === "P2002") return json({ error: "Já existe um cadastro com esse nome." }, { status: 400 });
    if (error.code === "P2025") return json({ error: "Cadastro não encontrado." }, { status: 404 });
    throw error;
  }
}

export default function ComparisonCatalogsPage() {
  const { payload } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  return <div className="space-y-5 p-4">
    <h1 className="text-2xl font-semibold">Famílias de comparação e marcas</h1>
    <p className="text-sm text-slate-600">Agrupe produtos para comparar compras. Cada item mantém seu estoque, custo e receitas. Vincule a família e a marca no cadastro do item.</p>
    <div className="flex gap-4 text-sm underline"><Link to="/admin/items">Itens</Link><Link to="/admin/cost-monitoring">Consultar custos</Link><Link to="/admin/mobile/pedido-compra/por-produtos/nova">Lista de compras</Link></div>
    {result && <p role="status" className="rounded border p-3">{"error" in result ? result.error : result.success}</p>}
    <Suspense fallback={<p>Carregando famílias e marcas...</p>}>
      <Await resolve={payload} errorElement={<p role="alert">Não foi possível carregar os cadastros.</p>}>
        {({ families, brands }) => <div className="grid gap-6 lg:grid-cols-2">
          {([{ kind: "family", title: "Famílias", rows: families }, { kind: "brand", title: "Marcas", rows: brands }] as const).map(group => <section key={group.kind} className="space-y-3">
            <h2 className="text-lg font-semibold">{group.title}</h2>
            <CatalogForm kind={group.kind} />
            {group.rows.map((row: any) => <div key={row.id} className="rounded-lg border p-3">
              <CatalogForm key={`${row.id}-${row.name}-${row.comparisonUnit}`} kind={group.kind} row={row} />
              <p className="mt-2 text-xs text-slate-500">{row._count.Items} item(ns) vinculado(s). <Link className="underline" to={`/admin/cost-monitoring?${group.kind === "family" ? "familyId" : "brandId"}=${row.id}`}>Consultar custos</Link></p>
            </div>)}
          </section>)}
        </div>}
      </Await>
    </Suspense>
  </div>;
}

function CatalogForm({ kind, row }: { kind: "family" | "brand"; row?: any }) {
  const navigation = useNavigation();
  const prefix = `${kind}-${row?.id || "new"}`;
  return <Form method="post" className="flex flex-wrap items-end gap-2">
    <input type="hidden" name="kind" value={kind} /><input type="hidden" name="id" value={row?.id || ""} />
    <div className="min-w-[10rem] flex-1"><Label htmlFor={`${prefix}-name`}>{row ? "Nome" : kind === "family" ? "Nova família" : "Nova marca"}</Label><Input id={`${prefix}-name`} name="name" defaultValue={row?.name || ""} required maxLength={120} /></div>
    {kind === "family" && <div><Label htmlFor={`${prefix}-unit`}>Comparar em</Label><Select name="comparisonUnit" defaultValue={row?.comparisonUnit || "KG"}><SelectTrigger id={`${prefix}-unit`}><SelectValue /></SelectTrigger><SelectContent>{COMPARISON_UNITS.map(unit => <SelectItem key={unit} value={unit}>{unit}</SelectItem>)}</SelectContent></Select></div>}
    <Button disabled={navigation.state !== "idle"}>{row ? "Salvar" : "Cadastrar"}</Button>
  </Form>;
}
