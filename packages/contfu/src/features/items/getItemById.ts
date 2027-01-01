import type { ContractVersionMap, ItemIdentity } from "@contfu/core";
import { and, asc, desc, eq, isNotNull, isNull, type SQL } from "drizzle-orm";
import { db as defaultDb } from "../../infra/db/db";
import {
  getReadableCollectionVersion,
  getReadableCollectionVersions,
} from "../../infra/db/collection-version";
import { propsWithLocale } from "../../infra/db/mappers";
import { resolveIncludes } from "../../infra/db/resolve-includes";
import { resolveRelations } from "../../infra/db/resolve-relations";
import { collectionsTable, itemsTable } from "../../infra/db/schema";
import { findItems } from "./findItems";
import {
  formatPlainDateResults,
  isValidSchemaVersion,
  type CollectionSchema,
  type IncludeOption,
  type PlainDateOutput,
  type QueryOptions,
  type WithClause,
} from "@contfu/core";
import type { ItemWithRelations } from "../../domain/query-types";

export function getItemById(
  id: ItemIdentity,
  options?: {
    include?: IncludeOption[];
    with?: WithClause;
    includeDeleted?: boolean;
    onlyDeleted?: boolean;
    plainDatesAs?: PlainDateOutput;
    contract?: Readonly<ContractVersionMap>;
  },
  ctx = defaultDb,
): ItemWithRelations | null {
  const collection = id[0];
  const requested = options?.contract?.[collection];
  let targetVersion: number | undefined;
  const latest = ctx
    .select({ version: collectionsTable.version })
    .from(collectionsTable)
    .where(eq(collectionsTable.name, collection))
    .orderBy(desc(collectionsTable.version))
    .limit(1)
    .get();
  if (latest) {
    if (isValidSchemaVersion(requested)) {
      const pinned = ctx
        .select({ version: collectionsTable.version })
        .from(collectionsTable)
        .where(and(eq(collectionsTable.name, collection), eq(collectionsTable.version, requested)))
        .get();
      if (pinned) {
        targetVersion = requested;
        if (requested < latest.version) {
          try {
            ctx
              .update(collectionsTable)
              .set({ lastAccessedAt: Date.now() })
              .where(
                and(eq(collectionsTable.name, collection), eq(collectionsTable.version, requested)),
              )
              .run();
          } catch {
            // Read-only SQLite replicas cannot update lastAccessedAt; reads still succeed.
          }
        }
      } else {
        targetVersion = getReadableCollectionVersion(collection, ctx) ?? latest.version;
      }
    } else {
      targetVersion = getReadableCollectionVersion(collection, ctx) ?? latest.version;
    }
  }

  const conditions: SQL[] = [eq(itemsTable.identity, id)];
  if (targetVersion !== undefined) {
    conditions.push(eq(itemsTable.version, targetVersion));
  }
  if (options?.onlyDeleted) {
    conditions.push(isNotNull(itemsTable.deletedAt));
  } else if (!options?.includeDeleted) {
    conditions.push(isNull(itemsTable.deletedAt));
  }

  const row = ctx
    .select({
      id: itemsTable.id,
      collectionName: itemsTable.collection,
      props: itemsTable.props,
      locale: itemsTable.locale,
      content: itemsTable.content,
      changedAt: itemsTable.changedAt,
      deletedAt: itemsTable.deletedAt,
    })
    .from(itemsTable)
    .where(and(...conditions))
    .orderBy(desc(itemsTable.version))
    .limit(1)
    .get();

  if (!row) return null;

  const props = propsWithLocale(
    row.props && typeof row.props === "object" && !Array.isArray(row.props) ? row.props : {},
    row.locale,
  );

  const item: ItemWithRelations = {
    $id: [row.collectionName, row.id],
    $collection: row.collectionName,
    $changedAt: row.changedAt,
    ...(row.deletedAt != null ? { $deletedAt: row.deletedAt } : {}),
    ...props,
    content: Array.isArray(row.content) ? row.content : undefined,
    links: [],
  };

  const includes = options?.include?.filter((i) => i !== "content") ?? [];
  if (includes.length > 0) {
    resolveIncludes([item], includes, ctx, { contract: options?.contract });
  }

  if (options?.with && Object.keys(options.with).length > 0) {
    const findRelationItems = (relOpts: QueryOptions, relCtx = ctx) =>
      findItems(relOpts, relCtx, undefined, undefined, options.contract);
    resolveRelations(
      [item],
      options.with,
      findRelationItems,
      ctx,
      0,
      [],
      options.plainDatesAs,
      options.contract,
    );
  }

  const schemas = new Map<string, CollectionSchema>();
  const readableVersionByCollection = getReadableCollectionVersions(ctx);
  const schemaRows = ctx
    .select({
      name: collectionsTable.name,
      version: collectionsTable.version,
      schema: collectionsTable.schema,
    })
    .from(collectionsTable)
    .orderBy(asc(collectionsTable.version))
    .all();
  const availableVersionsByCollection = new Map<string, Set<number>>();
  for (const entry of schemaRows) {
    let versions = availableVersionsByCollection.get(entry.name);
    if (!versions) {
      versions = new Set();
      availableVersionsByCollection.set(entry.name, versions);
    }
    versions.add(entry.version);
  }
  for (const entry of schemaRows) {
    const pinned = options?.contract?.[entry.name];
    const hasPinned =
      isValidSchemaVersion(pinned) &&
      (availableVersionsByCollection.get(entry.name)?.has(pinned) ?? false);
    const targetVer = hasPinned ? pinned : readableVersionByCollection.get(entry.name);
    if (targetVer !== undefined && entry.version > targetVer) continue;
    schemas.set(entry.name, entry.schema);
  }
  return formatPlainDateResults(item, schemas, options?.plainDatesAs ?? "string");
}
