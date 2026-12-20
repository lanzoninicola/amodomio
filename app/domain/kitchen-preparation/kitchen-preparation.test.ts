import { describe, expect, it, vi, beforeEach } from "vitest";
import {
  filterKitchenTasks,
  normalizeTaskName,
  isKitchenKind,
  type KitchenTask,
} from "./kitchen-preparation.shared";
import { renderKitchenPrint } from "./kitchen-preparation-print.server";
const { db, authenticated } = vi.hoisted(() => {
  const db: any = {
    item: { findUnique: vi.fn() },
    recipe: { findUnique: vi.fn() },
    kitchenPreparationTask: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    itemKitchenPreparation: { upsert: vi.fn(), deleteMany: vi.fn() },
    $transaction: vi.fn(),
  };
  return { db, authenticated: vi.fn() };
});
vi.mock("~/lib/prisma/client.server", () => ({ default: db }));
vi.mock("~/domain/auth/google.server", () => ({
  authenticator: { isAuthenticated: authenticated },
}));
import { saveKitchenPreparation } from "./kitchen-preparation.server";
const task: KitchenTask = {
  id: "task",
  kind: "pre_preparo",
  name: "Preparar molho",
  itemId: "molho",
  recipeId: "recipe",
  instructions: "Cozinhar",
  Item: { id: "molho", name: "Molho" },
  Recipe: { id: "recipe", name: "Molho da casa" },
  Links: [
    { itemId: "pizza1", Item: { id: "pizza1", name: "Margherita" } },
    { itemId: "pizza2", Item: { id: "pizza2", name: "Calabresa" } },
  ],
};
function request(values: Record<string, string>) {
  return new Request("http://localhost/test", {
    method: "POST",
    body: new URLSearchParams(values),
  });
}
beforeEach(() => {
  vi.clearAllMocks();
  authenticated.mockResolvedValue({ id: "user" });
  db.item.findUnique.mockResolvedValue({ id: "item" });
  db.recipe.findUnique.mockResolvedValue({ id: "recipe" });
  db.kitchenPreparationTask.findUnique.mockResolvedValue(task);
  db.kitchenPreparationTask.create.mockResolvedValue(task);
  db.kitchenPreparationTask.update.mockResolvedValue(task);
  db.$transaction.mockImplementation((fn: any) => fn(db));
});
describe("listas da cozinha", () => {
  it("normaliza acentos, espaços e maiúsculas para evitar duplicação", () => {
    expect(normalizeTaskName("  FATIAR   Cebóla ")).toBe("fatiar cebola");
    expect(isKitchenKind("toString")).toBe(false);
  });
  it("agrupa uma tarefa compartilhada e mantém as listas separadas", () => {
    expect(filterKitchenTasks([task], "pre_preparo")).toHaveLength(1);
    expect(filterKitchenTasks([task], "mise_en_place")).toEqual([]);
    expect(filterKitchenTasks([task], "pre_preparo", "pizza2")).toEqual([task]);
  });
  it("busca por produto, receita e tarefa sem acentos", () => {
    expect(filterKitchenTasks([task], "pre_preparo", "", "MARGHERITA")).toEqual(
      [task]
    );
    expect(
      filterKitchenTasks([task], "pre_preparo", "", "inexistente")
    ).toEqual([]);
  });
  it("imprime somente os dados recebidos e escapa conteúdo HTML", () => {
    const html = renderKitchenPrint("pre_preparo", [
      { ...task, name: '<script>alert("x")</script>' },
    ]);
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>alert");
    expect(html).toContain("Margherita, Calabresa");
    expect(html).not.toContain("<h1>Mise en place");
  });
  it("exige autenticação antes de qualquer escrita", async () => {
    authenticated.mockResolvedValue(null);
    await expect(
      saveKitchenPreparation(request({ intent: "save" }))
    ).rejects.toMatchObject({ status: 401 });
    expect(db.$transaction).not.toHaveBeenCalled();
  });
  it("cria tarefa e vínculo juntos sem receita obrigatória", async () => {
    const result = await saveKitchenPreparation(
      request({
        intent: "save",
        kind: "mise_en_place",
        name: " Fatiar  cebola ",
        itemId: "cebola",
        recipeId: "none",
      }),
      "pizza1"
    );
    expect(result.status).toBe(200);
    expect(db.kitchenPreparationTask.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        name: "Fatiar cebola",
        normalizedName: "fatiar cebola",
        recipeId: null,
      }),
    });
    expect(db.itemKitchenPreparation.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ create: { itemId: "pizza1", taskId: "task" } })
    );
  });
  it("reutiliza sem duplicar nem modificar a tarefa", async () => {
    await saveKitchenPreparation(
      request({ intent: "link", taskId: "task" }),
      "pizza1"
    );
    expect(db.itemKitchenPreparation.upsert).toHaveBeenCalled();
    expect(db.kitchenPreparationTask.create).not.toHaveBeenCalled();
    expect(db.kitchenPreparationTask.update).not.toHaveBeenCalled();
  });
  it("remove apenas o vínculo do item atual", async () => {
    await saveKitchenPreparation(
      request({ intent: "unlink", taskId: "task" }),
      "pizza2"
    );
    expect(db.itemKitchenPreparation.deleteMany).toHaveBeenCalledWith({
      where: { itemId: "pizza2", taskId: "task" },
    });
  });
  it("edita o cadastro compartilhado pelo identificador", async () => {
    await saveKitchenPreparation(
      request({
        intent: "save",
        taskId: "task",
        kind: "pre_preparo",
        editName: "Preparar molho novo",
        itemId: "molho",
      })
    );
    expect(db.kitchenPreparationTask.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "task" },
        data: expect.objectContaining({ name: "Preparar molho novo" }),
      })
    );
  });
  it("rejeita tarefa sem item ou tipo inválido", async () => {
    for (const values of [
      { kind: "other", itemId: "item" },
      { kind: "pre_preparo", itemId: "" },
    ]) {
      const result = await saveKitchenPreparation(
        request({ intent: "save", name: "Fatiar", ...values })
      );
      expect(result.status).toBe(400);
    }
    expect(db.$transaction).not.toHaveBeenCalled();
  });
  it("orienta reutilizar quando o nome já existe na lista", async () => {
    db.$transaction.mockRejectedValueOnce({ code: "P2002" });
    const result = await saveKitchenPreparation(
      request({
        intent: "save",
        name: "Fatiar",
        kind: "pre_preparo",
        itemId: "item",
      })
    );
    expect(result.status).toBe(400);
    expect((await result.json()).message).toContain("Selecione a sugestão");
  });
});
