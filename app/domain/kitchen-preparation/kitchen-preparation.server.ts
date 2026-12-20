import { json } from "@remix-run/node";
import prisma from "~/lib/prisma/client.server";
import { authenticator } from "~/domain/auth/google.server";
import { isKitchenKind, normalizeTaskName } from "./kitchen-preparation.shared";

export async function requireKitchenUser(request: Request) {
  if (!(await authenticator.isAuthenticated(request)))
    throw new Response("Não autorizado", { status: 401 });
}
export async function requireKitchenItem(itemId: string) {
  const item = await prisma.item.findUnique({
    where: { id: itemId },
    select: { id: true, name: true, canSell: true },
  });
  if (!item) throw new Response("Item não encontrado", { status: 404 });
  return item;
}
export async function loadKitchenPreparation() {
  const [tasks, items, recipes] = await Promise.all([
    prisma.kitchenPreparationTask.findMany({
      orderBy: { name: "asc" },
      include: {
        Item: { select: { id: true, name: true } },
        Recipe: { select: { id: true, name: true } },
        Links: {
          include: { Item: { select: { id: true, name: true } } },
          orderBy: { Item: { name: "asc" } },
        },
      },
    }),
    prisma.item.findMany({
      where: { archivedAt: null, active: true },
      select: { id: true, name: true, canSell: true },
      orderBy: { name: "asc" },
    }),
    prisma.recipe.findMany({
      where: { archivedAt: null },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
  ]);
  return { tasks, items, recipes };
}
export async function saveKitchenPreparation(
  request: Request,
  ownerId?: string
) {
  await requireKitchenUser(request);
  if (ownerId) await requireKitchenItem(ownerId);
  const form = await request.formData();
  const get = (key: string) => String(form.get(key) || "").trim();
  const intent = get("intent");
  const taskId = get("taskId");
  const fail = (message: string) =>
    json({ ok: false, message }, { status: 400 });
  if (intent === "link" || intent === "unlink") {
    if (!ownerId || !taskId) return fail("Escolha um item e uma tarefa.");
    if (
      !(await prisma.kitchenPreparationTask.findUnique({
        where: { id: taskId },
      }))
    )
      return fail("Tarefa não encontrada.");
    if (intent === "link")
      await prisma.itemKitchenPreparation.upsert({
        where: { itemId_taskId: { itemId: ownerId, taskId } },
        create: { itemId: ownerId, taskId },
        update: {},
      });
    else
      await prisma.itemKitchenPreparation.deleteMany({
        where: { itemId: ownerId, taskId },
      });
    return json({
      ok: true,
      message: intent === "link" ? "Tarefa vinculada." : "Vínculo removido.",
    });
  }
  if (intent !== "save") return fail("Ação inválida.");
  const kind = get("kind");
  const name = (taskId ? get("editName") : get("name")).replace(/\s+/g, " ");
  const itemId = get("itemId");
  const recipeId = get("recipeId") === "none" ? null : get("recipeId") || null;
  const instructions = get("instructions") || null;
  if (!isKitchenKind(kind) || !name || name.length > 160 || !itemId)
    return fail(
      "Informe o tipo, a tarefa (até 160 caracteres) e o item vinculado."
    );
  if (!(await prisma.item.findUnique({ where: { id: itemId } })))
    return fail("Item vinculado não encontrado.");
  if (
    recipeId &&
    !(await prisma.recipe.findUnique({ where: { id: recipeId } }))
  )
    return fail("Receita não encontrada.");
  if (
    taskId &&
    !(await prisma.kitchenPreparationTask.findUnique({ where: { id: taskId } }))
  )
    return fail("Tarefa não encontrada.");
  const data = {
    kind,
    name,
    normalizedName: normalizeTaskName(name),
    itemId,
    recipeId,
    instructions,
  };
  try {
    await prisma.$transaction(async (tx) => {
      const task = taskId
        ? await tx.kitchenPreparationTask.update({
            where: { id: taskId },
            data,
          })
        : await tx.kitchenPreparationTask.create({ data });
      if (ownerId)
        await tx.itemKitchenPreparation.upsert({
          where: { itemId_taskId: { itemId: ownerId, taskId: task.id } },
          create: { itemId: ownerId, taskId: task.id },
          update: {},
        });
    });
  } catch (error) {
    if ((error as { code?: string }).code === "P2002")
      return fail(
        "Já existe uma tarefa com esse nome nesta lista. Selecione a sugestão para reutilizá-la."
      );
    throw error;
  }
  return json({
    ok: true,
    message: taskId
      ? "Tarefa atualizada em todos os itens vinculados."
      : "Tarefa cadastrada.",
  });
}
