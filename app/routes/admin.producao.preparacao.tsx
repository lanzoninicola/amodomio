import {
  defer,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
} from "@remix-run/node";
import { Await, NavLink, Outlet, useLoaderData } from "@remix-run/react";
import { Suspense } from "react";
import {
  loadKitchenPreparation,
  requireKitchenUser,
  saveKitchenPreparation,
} from "~/domain/kitchen-preparation/kitchen-preparation.server";
export async function loader({ request }: LoaderFunctionArgs) {
  await requireKitchenUser(request);
  return defer({ payload: loadKitchenPreparation() });
}
export function action({ request }: ActionFunctionArgs) {
  return saveKitchenPreparation(request);
}
export default function KitchenPreparationPage() {
  const { payload } = useLoaderData<typeof loader>();
  return (
    <main className="space-y-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200">
        <h1 className="pb-3 text-2xl font-semibold">Listas da cozinha</h1>
        <nav className="ml-auto flex" aria-label="Listas da cozinha">
          {[
            { href: "pre-preparo", label: "Pré-preparo" },
            { href: "mise-en-place", label: "Mise en place" },
          ].map((tab) => (
            <NavLink
              key={tab.href}
              to={tab.href}
              className={({ isActive }) =>
                `border-b-2 px-4 py-3 text-sm font-medium ${
                  isActive
                    ? "border-slate-900 text-slate-950"
                    : "border-transparent text-slate-400 hover:text-slate-600"
                }`
              }
            >
              {tab.label}
            </NavLink>
          ))}
        </nav>
      </div>
      <Suspense fallback={<p>Carregando listas…</p>}>
        <Await
          resolve={payload}
          errorElement={
            <p role="alert">Não foi possível carregar as listas da cozinha.</p>
          }
        >
          {(data) => <Outlet context={data} />}
        </Await>
      </Suspense>
    </main>
  );
}
