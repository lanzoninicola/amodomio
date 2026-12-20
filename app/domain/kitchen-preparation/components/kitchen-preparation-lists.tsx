import { Link, useActionData } from "@remix-run/react";
import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "~/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import {
  KitchenPreparationEditor,
  type KitchenEditorData,
} from "./kitchen-preparation-editor";
import {
  filterKitchenTasks,
  KITCHEN_KINDS,
  type KitchenKind,
} from "../kitchen-preparation.shared";
export function KitchenLists({
  data,
  kind,
}: {
  data: KitchenEditorData;
  kind: KitchenKind;
}) {
  const [editor, setEditor] = useState<{ taskId: string } | null>(null);
  const result = useActionData<{ ok: boolean; message: string }>();
  const [itemId, setItemId] = useState("all");
  const [query, setQuery] = useState("");
  const tasks = filterKitchenTasks(
    data.tasks,
    kind,
    itemId === "all" ? "" : itemId,
    query
  ).filter((task) => task.Links.length);
  const printQuery = new URLSearchParams({
    kind,
    itemId: itemId === "all" ? "" : itemId,
    q: query,
  });
  return (
    <Dialog
      open={editor !== null}
      onOpenChange={(open) => {
        if (!open) setEditor(null);
      }}
    >
      <div className="space-y-6">
        <div className="flex justify-end">
          <DialogTrigger asChild>
            <Button onClick={() => setEditor({ taskId: "" })}>
              <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
              Cadastrar ou editar tarefa
            </Button>
          </DialogTrigger>
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <div className="min-w-64 space-y-2">
            <Label htmlFor="kitchen-owner">Item vendido</Label>
            <Select value={itemId} onValueChange={setItemId}>
              <SelectTrigger id="kitchen-owner">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os itens vinculados</SelectItem>
                {data.items
                  .filter(
                    (item) =>
                      item.canSell ||
                      data.tasks.some((task) =>
                        task.Links.some((link) => link.itemId === item.id)
                      )
                  )
                  .map((item) => (
                    <SelectItem value={item.id} key={item.id}>
                      {item.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="kitchen-search">Buscar na lista</Label>
            <Input
              id="kitchen-search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Tarefa, item ou receita"
            />
          </div>
          <a
            className="inline-flex rounded-md border px-4 py-2 text-sm font-medium"
            href={`/admin/producao/preparacao/imprimir?${printQuery}`}
            target="_blank"
            rel="noreferrer"
          >
            Imprimir {KITCHEN_KINDS[kind]}
          </a>
        </div>
        <h2 className="text-xl font-semibold">
          {KITCHEN_KINDS[kind]} · {tasks.length} tarefa(s)
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b">
                <th className="p-3">O que fazer</th>
                <th className="p-3">Item vinculado</th>
                <th className="p-3">Receita</th>
                <th className="p-3">Orientação</th>
                <th className="p-3">Usado em</th>
                <th className="p-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {tasks.map((task) => (
                <tr key={task.id} className="border-b align-top">
                  <td className="p-3 font-medium">{task.name}</td>
                  <td className="p-3">{task.Item?.name || "Item removido"}</td>
                  <td className="p-3">
                    {task.Recipe ? (
                      <Link
                        className="text-blue-700 underline"
                        to={`/admin/recipes/${task.Recipe.id}`}
                      >
                        {task.Recipe.name}
                      </Link>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="whitespace-pre-wrap p-3">
                    {task.instructions || "—"}
                  </td>
                  <td className="p-3">
                    {task.Links.map((link) => (
                      <Link
                        key={link.itemId}
                        className="block text-blue-700 underline"
                        to={`/admin/items/${link.itemId}/preparacao`}
                      >
                        {link.Item.name}
                      </Link>
                    ))}
                  </td>
                  <td className="p-3 text-right">
                    <DialogTrigger asChild>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setEditor({ taskId: task.id })}
                      >
                        <Pencil className="mr-2 h-4 w-4" aria-hidden="true" />
                        Editar<span className="sr-only"> {task.name}</span>
                      </Button>
                    </DialogTrigger>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!tasks.length ? (
            <p className="p-4 text-slate-500">
              Nenhuma tarefa vinculada para estes filtros. Abra a aba
              “Preparação da cozinha” no cadastro de um item para começar.
            </p>
          ) : null}
        </div>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {editor?.taskId ? "Editar tarefa" : "Cadastrar ou editar tarefa"}{" "}
              — {KITCHEN_KINDS[kind]}
            </DialogTitle>
            <DialogDescription>
              A tarefa pode ser reutilizada por vários itens. Alterações são
              compartilhadas entre todos os vínculos.
            </DialogDescription>
          </DialogHeader>
          {result ? (
            <p
              role="status"
              className={result.ok ? "text-green-700" : "text-red-700"}
            >
              {result.message}
            </p>
          ) : null}
          {editor ? (
            <KitchenPreparationEditor
              key={`${kind}-${editor.taskId}`}
              data={data}
              initialKind={kind}
              initialTaskId={editor.taskId}
              singleKind
            />
          ) : null}
        </DialogContent>
      </div>
    </Dialog>
  );
}
