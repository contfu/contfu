import type { ItemData } from "../../infra/types/content-types";
import { db } from "../../infra/db/db";
import { itemToDb } from "../../infra/db/mappers";
import { itemsTable, type NewItem } from "../../infra/db/schema";
import { getLatestCollectionVersion } from "../../infra/db/collection-version";

export function createItem<T extends Omit<ItemData, "links"> & { version?: number }>(
  item: T,
  ctx = db,
): T {
  const version = item.version ?? getLatestCollectionVersion(item.collection, ctx) ?? 1;
  ctx
    .insert(itemsTable)
    .values(itemToDb({ ...item, version }, ctx) as NewItem)
    .run();
  return item;
}
