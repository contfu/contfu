import type { RefTargets, CollectionSchema, EffectiveCollectionI18nConfig } from "@contfu/core";
import { applyComponentCatalog } from "./applyComponentCatalog";
import { db } from "../../infra/db/db";
import { collectionsTable, componentCatalogTable } from "../../infra/db/schema";

export function setCollection(
  name: string,
  displayName: string,
  schema: CollectionSchema,
  i18n: EffectiveCollectionI18nConfig | undefined = undefined,
  ctx = db,
  refTargets?: RefTargets,
  components?: import("@contfu/core").ComponentSchema[],
  catalogVersion?: import("@contfu/core").ComponentCatalogVersion,
): void {
  const updates: {
    displayName: string;
    schema: CollectionSchema;
    i18n: EffectiveCollectionI18nConfig | null;
    refTargets?: RefTargets;
    components?: import("@contfu/core").ComponentSchema[];
  } = { displayName, schema, i18n: i18n ?? null };
  if (refTargets !== undefined) updates.refTargets = refTargets;
  const versionedCatalog =
    catalogVersion ||
    ctx.select({ version: componentCatalogTable.version }).from(componentCatalogTable).get()
      ?.version;
  if (catalogVersion) applyComponentCatalog(catalogVersion, components, ctx);
  if (!versionedCatalog && components !== undefined) updates.components = components;

  ctx
    .insert(collectionsTable)
    .values({
      name,
      displayName,
      schema,
      components: versionedCatalog ? null : (components ?? []),
      refTargets: refTargets ?? {},
      i18n: i18n ?? null,
    })
    .onConflictDoUpdate({
      target: collectionsTable.name,
      set: updates,
    })
    .run();
}
