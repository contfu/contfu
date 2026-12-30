import { and, count, isNull, sql } from "drizzle-orm";
import { db } from "../../infra/db/db";
import { itemsTable } from "../../infra/db/schema";

export function countItems(ctx = db) {
  const { value } = ctx
    .select({ value: count() })
    .from(itemsTable)
    .where(
      and(
        isNull(itemsTable.deletedAt),
        sql`${itemsTable.version} = (SELECT MAX(c.version) FROM collections c WHERE c.name = ${itemsTable.collection})`,
      ),
    )
    .get()!;
  return value;
}
