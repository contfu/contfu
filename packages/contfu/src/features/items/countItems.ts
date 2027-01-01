import { and, count, isNull, sql } from "drizzle-orm";
import { db } from "../../infra/db/db";
import { readableCollectionVersionSql } from "../../infra/db/collection-version";
import { itemsTable } from "../../infra/db/schema";

export function countItems(ctx = db) {
  const { value } = ctx
    .select({ value: count() })
    .from(itemsTable)
    .where(
      and(
        isNull(itemsTable.deletedAt),
        sql`${itemsTable.version} = ${readableCollectionVersionSql(itemsTable.collection)}`,
      ),
    )
    .get()!;
  return value;
}
