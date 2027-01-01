BEGIN;
CREATE TABLE "brands" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "normalized_name" TEXT NOT NULL,
  CONSTRAINT "brands_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "brands_normalized_name_key" ON "brands"("normalized_name");
CREATE TABLE "item_comparison_families" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "normalized_name" TEXT NOT NULL,
  "comparison_unit" TEXT NOT NULL,
  CONSTRAINT "item_comparison_families_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "item_comparison_families_unit_check" CHECK ("comparison_unit" IN ('KG', 'L', 'UN'))
);
CREATE UNIQUE INDEX "item_comparison_families_normalized_name_key" ON "item_comparison_families"("normalized_name");
ALTER TABLE "items" ADD COLUMN "brand_id" TEXT, ADD COLUMN "comparison_family_id" TEXT;
CREATE INDEX "items_brand_id_idx" ON "items"("brand_id");
CREATE INDEX "items_comparison_family_id_idx" ON "items"("comparison_family_id");
ALTER TABLE "items" ADD CONSTRAINT "items_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "items" ADD CONSTRAINT "items_comparison_family_id_fkey" FOREIGN KEY ("comparison_family_id") REFERENCES "item_comparison_families"("id") ON DELETE SET NULL ON UPDATE CASCADE;
COMMIT;
