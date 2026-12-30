import type { ItemIdentity } from "@contfu/core";
import { and, eq, sql } from "drizzle-orm";
import { db } from "../../infra/db/db";
import { fileTable, itemFileTable } from "../../infra/db/schema";

export function deleteFilesByItem(itemId: ItemIdentity, ctx = db, itemVersion?: number): void {
  const scope =
    itemVersion !== undefined
      ? and(eq(itemFileTable.itemId, itemId), eq(itemFileTable.itemVersion, itemVersion))
      : eq(itemFileTable.itemId, itemId);

  const linkedFiles = ctx
    .select({ fileId: itemFileTable.fileId })
    .from(itemFileTable)
    .where(scope)
    .all();

  ctx.delete(itemFileTable).where(scope).run();

  for (const { fileId } of linkedFiles) {
    const remaining = ctx
      .select({ count: sql<number>`count(*)` })
      .from(itemFileTable)
      .where(eq(itemFileTable.fileId, fileId))
      .all();

    if (remaining[0].count === 0) {
      ctx.delete(fileTable).where(eq(fileTable.id, fileId)).run();
    }
  }
}
