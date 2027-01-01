import { and, lt, sql } from "drizzle-orm";
import { db } from "../../infra/db/db";
import { readableCollectionVersionSql } from "../../infra/db/collection-version";
import { collectionsTable } from "../../infra/db/schema";

/**
 * Server-mode grace-period GC: remove non-latest collection versions that have
 * not been queried by any client within `maxIdleMs`.
 */
export function pruneStaleCollectionVersions(
  maxIdleMs: number,
  ctx = db,
  now = Date.now(),
): number {
  const cutoff = now - Math.max(0, maxIdleMs);
  const result = ctx
    .delete(collectionsTable)
    .where(
      and(
        sql`${collectionsTable.version} < ${readableCollectionVersionSql(collectionsTable.name)}`,
        lt(collectionsTable.lastAccessedAt, cutoff),
      ),
    )
    .run();
  return result.changes;
}
