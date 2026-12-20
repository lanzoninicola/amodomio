export const KITCHEN_KINDS = {
  pre_preparo: "Pré-preparo",
  mise_en_place: "Mise en place",
} as const;
export type KitchenKind = keyof typeof KITCHEN_KINDS;
export function isKitchenKind(value: string): value is KitchenKind {
  return Object.prototype.hasOwnProperty.call(KITCHEN_KINDS, value);
}
export function normalizeTaskName(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim()
    .replace(/\s+/g, " ");
}
export type KitchenTask = {
  id: string;
  kind: string;
  name: string;
  itemId: string | null;
  recipeId: string | null;
  instructions: string | null;
  Item: { id: string; name: string } | null;
  Recipe: { id: string; name: string } | null;
  Links: { itemId: string; Item: { id: string; name: string } }[];
};
export function filterKitchenTasks(
  tasks: KitchenTask[],
  kind: string,
  itemId = "",
  query = ""
) {
  const term = normalizeTaskName(query);
  return tasks.filter(
    (task) =>
      task.kind === kind &&
      (!itemId || task.Links.some((link) => link.itemId === itemId)) &&
      (!term ||
        normalizeTaskName(
          [
            task.name,
            task.Item?.name,
            task.Recipe?.name,
            ...task.Links.map((link) => link.Item.name),
          ].join(" ")
        ).includes(term))
  );
}
