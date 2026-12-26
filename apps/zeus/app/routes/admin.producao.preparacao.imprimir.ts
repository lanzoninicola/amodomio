import type { LoaderFunctionArgs } from "@remix-run/node";
import {
  loadKitchenPreparation,
  requireKitchenUser,
} from "~/domain/kitchen-preparation/kitchen-preparation.server";
import {
  filterKitchenTasks,
  isKitchenKind,
} from "~/domain/kitchen-preparation/kitchen-preparation.shared";
import { renderKitchenPrint } from "~/domain/kitchen-preparation/kitchen-preparation-print.server";
export async function loader({ request }: LoaderFunctionArgs) {
  await requireKitchenUser(request);
  const search = new URL(request.url).searchParams;
  const kind = search.get("kind") || "pre_preparo";
  if (!isKitchenKind(kind))
    throw new Response("Lista inválida", { status: 400 });
  const { tasks, items } = await loadKitchenPreparation();
  const itemId = search.get("itemId") || "";
  const query = search.get("q") || "";
  const rows = filterKitchenTasks(tasks, kind, itemId, query).filter(
    (task) => task.Links.length
  );
  const filterLabel = [items.find((item) => item.id === itemId)?.name, query]
    .filter(Boolean)
    .join(" · ");
  return new Response(renderKitchenPrint(kind, rows, filterLabel), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
    },
  });
}
