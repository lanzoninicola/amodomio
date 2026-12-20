import { useState } from "react";
import { Form, Link, useNavigation } from "@remix-run/react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "~/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import {
  KITCHEN_KINDS,
  normalizeTaskName,
  type KitchenKind,
  type KitchenTask,
} from "../kitchen-preparation.shared";

type Choice = { id: string; name: string };
export type KitchenEditorData = {
  tasks: KitchenTask[];
  items: (Choice & { canSell: boolean })[];
  recipes: Choice[];
};
function ChoiceField({
  name,
  label,
  value,
  choices,
  optional = false,
}: {
  name: string;
  label: string;
  value?: string | null;
  choices: Choice[];
  optional?: boolean;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={`kitchen-${name}`}>{label}</Label>
      <Select
        name={name}
        defaultValue={value || (optional ? "none" : undefined)}
        required={!optional}
      >
        <SelectTrigger id={`kitchen-${name}`}>
          <SelectValue placeholder="Selecione" />
        </SelectTrigger>
        <SelectContent>
          {optional ? <SelectItem value="none">Sem receita</SelectItem> : null}
          {choices.map((choice) => (
            <SelectItem key={choice.id} value={choice.id}>
              {choice.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
export function KitchenPreparationEditor({
  data,
  ownerId,
  initialKind = "pre_preparo",
  initialTaskId = "",
  singleKind = false,
}: {
  data: KitchenEditorData;
  ownerId?: string;
  initialKind?: KitchenKind;
  initialTaskId?: string;
  singleKind?: boolean;
}) {
  const [kind, setKind] = useState<KitchenKind>(initialKind);
  const [name, setName] = useState(
    data.tasks.find((task) => task.id === initialTaskId)?.name || ""
  );
  const [selectedId, setSelectedId] = useState(initialTaskId);
  const [editing, setEditing] = useState(Boolean(initialTaskId));
  const navigation = useNavigation();
  const busy = navigation.state !== "idle";
  const selected = data.tasks.find((task) => task.id === selectedId);
  const suggestions = data.tasks.filter(
    (task) =>
      task.kind === kind &&
      normalizeTaskName(task.name).includes(normalizeTaskName(name))
  );
  function choose(task: KitchenTask) {
    setSelectedId(task.id);
    setName(task.name);
    setEditing(false);
  }
  function reset() {
    setSelectedId("");
    setName("");
    setEditing(false);
  }
  const content = (
    <div className="space-y-5">
      <div className="space-y-2">
        <Label htmlFor="kitchen-task-name">O que fazer</Label>
        <Input
          id="kitchen-task-name"
          value={name}
          maxLength={160}
          onChange={(event) => {
            setName(event.target.value);
            if (!editing) setSelectedId("");
          }}
          placeholder="Digite para buscar ou cadastrar uma tarefa"
        />
      </div>
      {!selected && suggestions.length ? (
        <div
          className="max-h-56 overflow-auto border-y border-slate-200 py-2"
          aria-label="Tarefas sugeridas"
        >
          <p className="px-2 text-sm text-slate-500">
            Reutilizar tarefa cadastrada
          </p>
          {suggestions.map((task) => (
            <button
              className="block w-full rounded p-2 text-left hover:bg-slate-100 focus:bg-slate-100"
              type="button"
              key={task.id}
              onClick={() => choose(task)}
            >
              <span className="font-medium">{task.name}</span>
              <span className="block text-sm text-slate-500">
                {task.Item?.name || "Sem item"}
                {task.Recipe ? ` · ${task.Recipe.name}` : ""}
              </span>
            </button>
          ))}
        </div>
      ) : null}
      {selected && !editing ? (
        <div className="space-y-3 border-y border-slate-200 py-4">
          <p>
            <strong>{selected.name}</strong>
          </p>
          <p>Item: {selected.Item?.name || "Item removido"}</p>
          {selected.Recipe ? (
            <Link
              className="text-blue-700 underline"
              to={`/admin/recipes/${selected.Recipe.id}`}
            >
              Receita: {selected.Recipe.name}
            </Link>
          ) : null}
          <p className="whitespace-pre-wrap text-sm">{selected.instructions}</p>
          <div className="flex flex-wrap gap-2">
            {ownerId ? (
              <Form method="post">
                <input type="hidden" name="intent" value="link" />
                <input type="hidden" name="taskId" value={selected.id} />
                <Button disabled={busy}>Vincular ao item vendido</Button>
              </Form>
            ) : null}
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditing(true)}
            >
              Editar tarefa
            </Button>
            <Button type="button" variant="ghost" onClick={reset}>
              Limpar seleção
            </Button>
          </div>
        </div>
      ) : name.trim() ? (
        <Form
          method="post"
          key={selectedId || `new-${kind}`}
          className="space-y-4 border-y border-slate-200 py-4"
        >
          <input type="hidden" name="intent" value="save" />
          <input type="hidden" name="taskId" value={selectedId} />
          <input type="hidden" name="kind" value={kind} />
          <input type="hidden" name="name" value={name} />
          {editing ? (
            <input type="hidden" name="editName" value={name} />
          ) : null}
          {editing ? (
            <p className="text-sm text-amber-800">
              A edição será aplicada a todos os itens que usam esta tarefa.
            </p>
          ) : null}
          <ChoiceField
            name="itemId"
            label="Item vinculado"
            choices={data.items}
            value={selected?.itemId}
          />
          <ChoiceField
            name="recipeId"
            label="Receita vinculada (opcional)"
            choices={data.recipes}
            value={selected?.recipeId}
            optional
          />
          <div className="space-y-2">
            <Label htmlFor="kitchen-instructions">Orientação (opcional)</Label>
            <textarea
              id="kitchen-instructions"
              name="instructions"
              defaultValue={selected?.instructions || ""}
              rows={3}
              className="w-full rounded-md border p-2"
            />
          </div>
          <div className="flex gap-2">
            <Button disabled={busy}>
              {editing
                ? "Salvar alterações"
                : ownerId
                ? "Cadastrar e vincular"
                : "Cadastrar tarefa"}
            </Button>
            <Button type="button" variant="outline" onClick={reset}>
              Cancelar
            </Button>
          </div>
        </Form>
      ) : null}
      {ownerId ? (
        <div className="space-y-3">
          <h3 className="font-semibold">{KITCHEN_KINDS[kind]} deste item</h3>
          {data.tasks
            .filter(
              (task) =>
                task.kind === kind &&
                task.Links.some((link) => link.itemId === ownerId)
            )
            .map((task) => (
              <div
                key={task.id}
                className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 py-3"
              >
                <div>
                  <button
                    type="button"
                    className="font-medium text-blue-700 underline"
                    onClick={() => choose(task)}
                  >
                    {task.name}
                  </button>
                  <p className="text-sm text-slate-500">
                    {task.Item?.name || "Item removido"}
                    {task.Recipe ? ` · ${task.Recipe.name}` : ""}
                  </p>
                </div>
                <Form method="post">
                  <input type="hidden" name="intent" value="unlink" />
                  <input type="hidden" name="taskId" value={task.id} />
                  <Button disabled={busy} variant="outline" size="sm">
                    Remover vínculo
                  </Button>
                </Form>
              </div>
            ))}
          {!data.tasks.some(
            (task) =>
              task.kind === kind &&
              task.Links.some((link) => link.itemId === ownerId)
          ) ? (
            <p className="text-sm text-slate-500">
              Nenhuma tarefa vinculada nesta lista.
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
  if (singleKind) return content;
  return (
    <Tabs
      value={kind}
      onValueChange={(value) => {
        setKind(value as KitchenKind);
        reset();
      }}
      className="space-y-5"
    >
      <TabsList
        aria-label="Listas de preparação da cozinha"
        className="h-auto w-full justify-start rounded-none border-b border-slate-200 bg-transparent p-0"
      >
        {Object.entries(KITCHEN_KINDS).map(([value, label]) => (
          <TabsTrigger
            key={value}
            value={value}
            className="rounded-none border-b-2 border-transparent px-4 py-3 text-slate-400 shadow-none data-[state=active]:border-slate-900 data-[state=active]:bg-transparent data-[state=active]:text-slate-950 data-[state=active]:shadow-none"
          >
            {label}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent key={kind} value={kind} className="space-y-5">
        {content}
      </TabsContent>
    </Tabs>
  );
}
