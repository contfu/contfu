import type { TypeGenerationInput } from "@contfu/core";
import { db } from "../../infra/db/db";
import { collectionsTable, componentCatalogTable } from "../../infra/db/schema";

export function getTypeGenerationInputs(ctx = db): TypeGenerationInput[] {
  const catalog = ctx.select().from(componentCatalogTable).get();
  return ctx
    .select({
      name: collectionsTable.name,
      displayName: collectionsTable.displayName,
      schema: collectionsTable.schema,
      components: collectionsTable.components,
      refTargets: collectionsTable.refTargets,
      i18n: collectionsTable.i18n,
    })
    .from(collectionsTable)
    .all()
    .map((row) => ({
      ...row,
      i18n: row.i18n ?? undefined,
      components: catalog?.version ? (catalog.components ?? []) : (row.components ?? undefined),
      refTargets: row.refTargets ?? undefined,
    }));
}
