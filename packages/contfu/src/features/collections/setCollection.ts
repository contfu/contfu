import {
  isBreakingSchemaChange,
  isValidSchemaVersion,
  type CollectionSchema,
  type ComponentSchema,
  type ComponentCatalogVersion,
  type EffectiveCollectionI18nConfig,
  type RefTargets,
} from "@contfu/core";
import { and, desc, eq, gt, sql } from "drizzle-orm";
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
  components?: ComponentSchema[],
  catalogVersion?: ComponentCatalogVersion,
  schemaVersion?: number,
): void {
  const versionedCatalog =
    catalogVersion ||
    ctx.select({ version: componentCatalogTable.version }).from(componentCatalogTable).get()
      ?.version;
  if (catalogVersion) applyComponentCatalog(catalogVersion, components, ctx);

  const existing = ctx
    .select()
    .from(collectionsTable)
    .where(eq(collectionsTable.name, name))
    .orderBy(desc(collectionsTable.version))
    .limit(1)
    .get();

  const existingVersion = existing?.version ?? 1;
  let nextVersion = isValidSchemaVersion(schemaVersion) ? schemaVersion : existingVersion;
  if (
    existing &&
    !isValidSchemaVersion(schemaVersion) &&
    isBreakingSchemaChange(existing.schema, schema, {
      previousI18n: existing.i18n,
      nextI18n: i18n ?? null,
    })
  ) {
    nextVersion = existingVersion + 1;
  } else if (existing && isValidSchemaVersion(schemaVersion) && nextVersion < existingVersion) {
    // Authoritative server schemaVersion is lower than the local MAX(version).
    // Prune stale unpopulated higher collection versions so the collection recovers
    // cleanly instead of staying ratcheted to an empty version.
    ctx
      .delete(collectionsTable)
      .where(
        and(
          eq(collectionsTable.name, name),
          gt(collectionsTable.version, nextVersion),
          sql`NOT EXISTS (SELECT 1 FROM items i WHERE i.collection = ${collectionsTable.name} AND i.version = ${collectionsTable.version})`,
        ),
      )
      .run();

    const remainingHighest = ctx
      .select({ version: collectionsTable.version })
      .from(collectionsTable)
      .where(eq(collectionsTable.name, name))
      .orderBy(desc(collectionsTable.version))
      .limit(1)
      .get();
    if (remainingHighest && remainingHighest.version > nextVersion) {
      nextVersion = remainingHighest.version;
    }
  }

  const now = Date.now();
  if (existing && nextVersion > existingVersion) {
    // Seed lastAccessedAt on the now-frozen version so server grace-period GC starts now.
    ctx
      .update(collectionsTable)
      .set({ lastAccessedAt: now })
      .where(eq(collectionsTable.name, name))
      .run();
  }

  const updates: {
    displayName: string;
    schema: CollectionSchema;
    i18n: EffectiveCollectionI18nConfig | null;
    refTargets?: RefTargets;
    components?: ComponentSchema[];
  } = { displayName, schema, i18n: i18n ?? null };
  if (refTargets !== undefined) updates.refTargets = refTargets;
  if (!versionedCatalog && components !== undefined) updates.components = components;

  ctx
    .insert(collectionsTable)
    .values({
      name,
      version: nextVersion,
      displayName,
      schema,
      components: versionedCatalog ? null : (components ?? []),
      refTargets: refTargets ?? {},
      i18n: i18n ?? null,
      lastAccessedAt: now,
    })
    .onConflictDoUpdate({
      target: [collectionsTable.name, collectionsTable.version],
      set: updates,
    })
    .run();
}
