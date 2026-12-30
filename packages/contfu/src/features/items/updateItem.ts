import type { ItemData } from "../../infra/types/content-types";
import { and, eq } from "drizzle-orm";
import { db } from "../../infra/db/db";
import { itemToDb } from "../../infra/db/mappers";
import { itemsTable } from "../../infra/db/schema";
import { getLatestCollectionVersion } from "../../infra/db/collection-version";

export function updateItem<T extends Omit<ItemData, "links"> & { version?: number }>(
  item: T,
  ctx = db,
): T {
  const version = item.version ?? getLatestCollectionVersion(item.collection, ctx) ?? 1;
  ctx
    .update(itemsTable)
    .set(itemToDb({ ...item, version }, ctx))
    .where(
      and(
        eq(itemsTable.id, item.id),
        eq(itemsTable.collection, item.collection),
        eq(itemsTable.version, version),
      ),
    )
    .run();

  return item;
}
