CREATE TABLE "kitchen_preparation_tasks" (
  "id" TEXT NOT NULL,
  "kind" TEXT NOT NULL CHECK ("kind" IN ('pre_preparo', 'mise_en_place')),
  "name" TEXT NOT NULL,
  "normalized_name" TEXT NOT NULL,
  "item_id" TEXT,
  "recipe_id" TEXT,
  "instructions" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "kitchen_preparation_tasks_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "kitchen_preparation_tasks_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "kitchen_preparation_tasks_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "recipes"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "kitchen_preparation_tasks_kind_normalized_name_key" ON "kitchen_preparation_tasks"("kind", "normalized_name");
CREATE INDEX "kitchen_preparation_tasks_item_id_idx" ON "kitchen_preparation_tasks"("item_id");
CREATE INDEX "kitchen_preparation_tasks_recipe_id_idx" ON "kitchen_preparation_tasks"("recipe_id");
CREATE TABLE "item_kitchen_preparations" (
  "item_id" TEXT NOT NULL,
  "task_id" TEXT NOT NULL,
  CONSTRAINT "item_kitchen_preparations_pkey" PRIMARY KEY ("item_id", "task_id"),
  CONSTRAINT "item_kitchen_preparations_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "item_kitchen_preparations_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "kitchen_preparation_tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "item_kitchen_preparations_task_id_idx" ON "item_kitchen_preparations"("task_id");
