import { useOutletContext } from "@remix-run/react";
import type { ActionFunctionArgs } from "@remix-run/node";
import { KitchenLists } from "~/domain/kitchen-preparation/components/kitchen-preparation-lists";
import type { KitchenEditorData } from "~/domain/kitchen-preparation/components/kitchen-preparation-editor";
import { saveKitchenPreparation } from "~/domain/kitchen-preparation/kitchen-preparation.server";
export function action({ request }: ActionFunctionArgs) {
  return saveKitchenPreparation(request);
}
export default function KitchenMiseEnPlace() {
  const data = useOutletContext<KitchenEditorData>();
  return <KitchenLists key="mise_en_place" data={data} kind="mise_en_place" />;
}
