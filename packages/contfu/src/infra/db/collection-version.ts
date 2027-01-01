import { desc, eq, sql, type SQL, type SQLWrapper } from "drizzle-orm";
import { db } from "./db";
import { collectionsTable } from "./schema";

export function getLatestCollectionVersion(name: string, ctx = db): number | null {
  const row = ctx
    .select({ version: collectionsTable.version })
    .from(collectionsTable)
    .where(eq(collectionsTable.name, name))
    .orderBy(desc(collectionsTable.version))
    .limit(1)
    .get();
  return row?.version ?? null;
}

/**
 * SQL scalar subquery resolving the active readable version for a collection:
 * the highest `collections.version` that has at least one row in `items`,
 * falling back to `MAX(collections.version)` when no version has any items yet.
 */
export function readableCollectionVersionSql(collectionExpr: SQLWrapper | string): SQL<number> {
  return sql<number>`COALESCE((SELECT MAX(c.version) FROM collections c WHERE c.name = ${collectionExpr} AND EXISTS (SELECT 1 FROM items i WHERE i.collection = c.name AND i.version = c.version)), (SELECT MAX(c.version) FROM collections c WHERE c.name = ${collectionExpr}))`;
}

/**
 * Resolve the active readable version for a single collection:
 * highest `collections.version` with at least one item row, falling back to `MAX(version)`.
 */
export function getReadableCollectionVersion(name: string, ctx = db): number | null {
  const populated = ctx
    .select({ version: collectionsTable.version })
    .from(collectionsTable)
    .where(
      sql`${collectionsTable.name} = ${name} AND EXISTS (SELECT 1 FROM items i WHERE i.collection = ${collectionsTable.name} AND i.version = ${collectionsTable.version})`,
    )
    .orderBy(desc(collectionsTable.version))
    .limit(1)
    .get();
  if (populated) return populated.version;
  return getLatestCollectionVersion(name, ctx);
}

/**
 * Resolve the active readable version for every collection in the database.
 */
export function getReadableCollectionVersions(ctx = db): Map<string, number> {
  const rows = ctx
    .select({
      name: collectionsTable.name,
      version: sql<number>`${readableCollectionVersionSql(collectionsTable.name)}`
        .mapWith(Number)
        .as("version"),
    })
    .from(collectionsTable)
    .groupBy(collectionsTable.name)
    .all();
  const map = new Map<string, number>();
  for (const row of rows) {
    if (Number.isSafeInteger(row.version)) {
      map.set(row.name, row.version);
    }
  }
  return map;
}
