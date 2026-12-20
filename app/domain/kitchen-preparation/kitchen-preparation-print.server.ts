import {
  KITCHEN_KINDS,
  type KitchenKind,
  type KitchenTask,
} from "./kitchen-preparation.shared";
export function escapeKitchenHtml(value: string) {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[
        character
      ]!)
  );
}
export function renderKitchenPrint(
  kind: KitchenKind,
  tasks: KitchenTask[],
  filterLabel = ""
) {
  const escape = (value: string | null | undefined) =>
    escapeKitchenHtml(value || "—");
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${
    KITCHEN_KINDS[kind]
  } — Cozinha</title><style>
  body{font:14px Arial,sans-serif;color:#111;margin:24px}h1{font-size:24px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #bbb;padding:10px;text-align:left;vertical-align:top;white-space:pre-wrap}th{background:#eee}tr{break-inside:avoid}button{padding:10px 16px;margin-bottom:20px}thead{display:table-header-group}@page{size:A4 landscape;margin:12mm}@media print{button{display:none}body{margin:0;font-size:11px}h1{font-size:20px}}
  </style></head><body><button type="button" onclick="window.print()">Imprimir esta lista</button><h1>${
    KITCHEN_KINDS[kind]
  }</h1>${
    filterLabel ? `<p>Filtro: ${escape(filterLabel)}</p>` : ""
  }<table><thead><tr><th>O que fazer</th><th>Item vinculado</th><th>Receita</th><th>Orientação</th><th>Usado em</th></tr></thead><tbody>${tasks
    .map(
      (task) =>
        `<tr><td>☐ ${escape(task.name)}</td><td>${escape(
          task.Item?.name
        )}</td><td>${escape(task.Recipe?.name)}</td><td>${escape(
          task.instructions
        )}</td><td>${escape(
          task.Links.map((link) => link.Item.name).join(", ")
        )}</td></tr>`
    )
    .join("")}</tbody></table>${
    tasks.length ? "" : "<p>Nenhuma tarefa para estes filtros.</p>"
  }</body></html>`;
}
