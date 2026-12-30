import type { TypeGenerationInput } from "@contfu/core";
import { sql } from "drizzle-orm";
import { db } from "../../infra/db/db";
import { collectionsTable, componentCatalogTable } from "../../infra/db/schema";

export function getTypeGenerationInputs(ctx = db): TypeGenerationInput[] {
  const catalog = ctx.select().from(componentCatalogTable).get();
  return ctx
    .select({
      name: collectionsTable.name,
      displayName: collectionsTable.displayName,
      version: collectionsTable.version,
      schema: collectionsTable.schema,
      components: collectionsTable.components,
      refTargets: collectionsTable.refTargets,
      i18n: collectionsTable.i18n,
    })
    .from(collectionsTable)
    .where(
      sql`${collectionsTable.version} = (SELECT MAX(c2.version) FROM collections c2 WHERE c2.name = ${collectionsTable.name})`,
    )
    .all()
    .map((row) => ({
      name: row.name,
      displayName: row.displayName,
      schemaVersion: row.version,
      schema: row.schema,
      i18n: row.i18n ?? undefined,
      components: catalog?.version ? (catalog.components ?? []) : (row.components ?? undefined),
      refTargets: row.refTargets ?? undefined,
    }));
}
