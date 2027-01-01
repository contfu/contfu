import { sql } from "drizzle-orm";
import { db } from "../../infra/db/db";
import { readableCollectionVersionSql } from "../../infra/db/collection-version";
import { collectionsTable } from "../../infra/db/schema";

export type ArchivedCollectionVersion = {
  name: string;
  version: number;
  lastAccessedAt: number;
};

/** List all non-latest historical collection versions currently stored locally. */
export function listArchivedCollectionVersions(ctx = db): ArchivedCollectionVersion[] {
  return ctx
    .select({
      name: collectionsTable.name,
      version: collectionsTable.version,
      lastAccessedAt: collectionsTable.lastAccessedAt,
    })
    .from(collectionsTable)
    .where(
      sql`${collectionsTable.version} < ${readableCollectionVersionSql(collectionsTable.name)}`,
    )
    .all();
}
