import type { CollectionSchema } from "@contfu/core";
import { and, desc, eq } from "drizzle-orm";
import { db } from "../../infra/db/db";
import { collectionsTable } from "../../infra/db/schema";

export function getCollectionSchemaByName(
  name: string,
  ctx = db,
  version?: number,
): CollectionSchema | null {
  const row =
    version !== undefined
      ? ctx
          .select({ schema: collectionsTable.schema })
          .from(collectionsTable)
          .where(and(eq(collectionsTable.name, name), eq(collectionsTable.version, version)))
          .get()
      : ctx
          .select({ schema: collectionsTable.schema })
          .from(collectionsTable)
          .where(eq(collectionsTable.name, name))
          .orderBy(desc(collectionsTable.version))
          .limit(1)
          .get();
  return row?.schema ?? null;
}
