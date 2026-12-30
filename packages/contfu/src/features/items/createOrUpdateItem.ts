import type { ItemData } from "../../infra/types/content-types";
import { and, eq } from "drizzle-orm";
import { db } from "../../infra/db/db";
import { itemsTable } from "../../infra/db/schema";
import { getLatestCollectionVersion } from "../../infra/db/collection-version";
import { createItem } from "./createItem";
import { updateItem } from "./updateItem";

export function createOrUpdateItem<T extends Omit<ItemData, "links"> & { version?: number }>(
  item: T,
  ctx = db,
): T {
  const version = item.version ?? getLatestCollectionVersion(item.collection, ctx) ?? 1;
  const existing = ctx
    .select()
    .from(itemsTable)
    .where(
      and(
        eq(itemsTable.id, item.id),
        eq(itemsTable.collection, item.collection),
        eq(itemsTable.version, version),
      ),
    )
    .limit(1)
    .all();

  if (existing.length > 0) {
    updateItem({ ...item, version }, ctx);
    return item;
  }

  return createItem({ ...item, version }, ctx);
}
