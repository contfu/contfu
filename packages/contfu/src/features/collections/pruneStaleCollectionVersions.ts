import { and, lt, sql } from "drizzle-orm";
import { db } from "../../infra/db/db";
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
        sql`${collectionsTable.version} < (SELECT MAX(c2.version) FROM collections c2 WHERE c2.name = ${collectionsTable.name})`,
        lt(collectionsTable.lastAccessedAt, cutoff),
      ),
    )
    .run();
  return result.changes;
}
