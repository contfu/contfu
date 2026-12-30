import type { ItemIdentity } from "@contfu/core";
import { and, eq, isNull, ne, or } from "drizzle-orm";
import { db } from "../../infra/db/db";
import { internalLinkTable, itemsTable } from "../../infra/db/schema";

export function deleteItemLinksByRef(id: ItemIdentity, ctx = db, version?: number): void {
  if (version === undefined) {
    ctx
      .delete(internalLinkTable)
      .where(or(eq(internalLinkTable.from, id), eq(internalLinkTable.to, id)))
      .run();
    return;
  }

  // Always remove outgoing links for this exact item version.
  ctx
    .delete(internalLinkTable)
    .where(and(eq(internalLinkTable.from, id), eq(internalLinkTable.fromVersion, version)))
    .run();

  // Only remove incoming links pointing to `id` if no other active version of
  // this item still exists (so frozen archived versions keep their links intact).
  const otherVersion = ctx
    .select({ version: itemsTable.version })
    .from(itemsTable)
    .where(
      and(
        eq(itemsTable.identity, id),
        ne(itemsTable.version, version),
        isNull(itemsTable.deletedAt),
      ),
    )
    .limit(1)
    .get();
  if (!otherVersion) {
    ctx.delete(internalLinkTable).where(eq(internalLinkTable.to, id)).run();
  }
}
