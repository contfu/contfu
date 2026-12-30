import type { ContractVersionMap } from "@contfu/core";
import { and, eq, lt } from "drizzle-orm";
import { db } from "../../infra/db/db";
import { collectionsTable } from "../../infra/db/schema";

/**
 * Embedded-mode GC: remove historical collection versions strictly older than
 * what the active application contract pins for each collection.
 * Cascading foreign keys remove the old items, links, and item_files rows
 * while leaving shared files and media masters intact.
 */
export function pruneCollectionVersionsForContract(
  contract: Readonly<ContractVersionMap>,
  ctx = db,
): number {
  let deleted = 0;
  for (const [name, version] of Object.entries(contract)) {
    const result = ctx
      .delete(collectionsTable)
      .where(and(eq(collectionsTable.name, name), lt(collectionsTable.version, version)))
      .run();
    deleted += result.changes;
  }
  return deleted;
}
