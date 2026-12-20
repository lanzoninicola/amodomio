import {
  defer,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
} from "@remix-run/node";
import { Await, Link, useActionData, useLoaderData } from "@remix-run/react";
import { Suspense } from "react";
import { Printer } from "lucide-react";
import { Button } from "~/components/ui/button";
import { KitchenPreparationEditor } from "~/domain/kitchen-preparation/components/kitchen-preparation-editor";
import {
  loadKitchenPreparation,
  requireKitchenItem,
  requireKitchenUser,
  saveKitchenPreparation,
} from "~/domain/kitchen-preparation/kitchen-preparation.server";
export async function loader({ request, params }: LoaderFunctionArgs) {
  await requireKitchenUser(request);
  const item = await requireKitchenItem(params.id!);
  return defer({ item, payload: loadKitchenPreparation() });
}
export function action({ request, params }: ActionFunctionArgs) {
  return saveKitchenPreparation(request, params.id!);
}
export default function ItemKitchenPreparation() {
  const { item, payload } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  return (
    <div className="space-y-5">
      <div className="flex justify-end">
        <Button asChild variant="outline" size="sm" className="shrink-0">
          <Link to="/admin/producao/preparacao">
            <Printer className="mr-2 h-4 w-4" aria-hidden="true" />
            Consultar e imprimir listas
          </Link>
        </Button>
      </div>
      {result ? (
        <p
          role="status"
          className={result.ok ? "text-green-700" : "text-red-700"}
        >
          {result.message}
        </p>
      ) : null}
      <Suspense fallback={<p>Carregando tarefas…</p>}>
        <Await
          resolve={payload}
          errorElement={
            <p role="alert">
              Não foi possível carregar as tarefas. Verifique se a migração de
              preparação da cozinha foi aplicada.
            </p>
          }
        >
          {(data) => <KitchenPreparationEditor data={data} ownerId={item.id} />}
        </Await>
      </Suspense>
    </div>
  );
}
