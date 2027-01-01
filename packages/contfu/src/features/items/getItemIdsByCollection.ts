import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "../../infra/db/db";
import { readableCollectionVersionSql } from "../../infra/db/collection-version";
import { itemsTable } from "../../infra/db/schema";

export function getItemIdsByCollection(collection: string, ctx = db): number[] {
  const dbos = ctx
    .select()
    .from(itemsTable)
    .where(
      and(
        eq(itemsTable.collection, collection),
        isNull(itemsTable.deletedAt),
        sql`${itemsTable.version} = ${readableCollectionVersionSql(itemsTable.collection)}`,
      ),
    )
    .all();

  return dbos.map((dbo) => dbo.id);
}
