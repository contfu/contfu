ALTER TABLE "collections" ADD COLUMN "components" blob;
--> statement-breakpoint
CREATE TABLE "component_catalog" (
  "identity" blob,
  "key" integer PRIMARY KEY DEFAULT 1 NOT NULL,
  "version" blob,
  "components" blob,
  CONSTRAINT "component_catalog_singleton" CHECK ("key" = 1)
);
