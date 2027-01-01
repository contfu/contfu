import { countDistinct } from "drizzle-orm";
import { db } from "../../infra/db/db";
import { collectionsTable } from "../../infra/db/schema";

export function countCollections(ctx = db) {
  const { value } = ctx
    .select({ value: countDistinct(collectionsTable.name) })
    .from(collectionsTable)
    .get()!;
  return value;
}
