import { desc, eq } from "drizzle-orm";
import { db } from "./db";
import { collectionsTable } from "./schema";

export function getLatestCollectionVersion(name: string, ctx = db): number | null {
  const row = ctx
    .select({ version: collectionsTable.version })
    .from(collectionsTable)
    .where(eq(collectionsTable.name, name))
    .orderBy(desc(collectionsTable.version))
    .limit(1)
    .get();
  return row?.version ?? null;
}
