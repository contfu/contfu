import { sql } from "drizzle-orm";
import { db } from "../../infra/db/db";
import { collectionsTable } from "../../infra/db/schema";

export function countCollections(ctx = db) {
  const { value } = ctx
    .select({ value: sql<number>`COUNT(DISTINCT ${collectionsTable.name})` })
    .from(collectionsTable)
    .get()!;
  return value;
}
