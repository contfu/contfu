import type { ItemIdentity } from "@contfu/core";
import { and, eq } from "drizzle-orm";
import { db } from "../../infra/db/db";
import { itemsTable } from "../../infra/db/schema";
import { deleteItemLinksByRef } from "./deleteItemLinksByRef";

export function deleteItem(id: ItemIdentity, ctx = db, version?: number): void {
  deleteItemLinksByRef(id, ctx, version);
  ctx
    .update(itemsTable)
    .set({ deletedAt: Date.now() })
    .where(
      version !== undefined
        ? and(eq(itemsTable.identity, id), eq(itemsTable.version, version))
        : eq(itemsTable.identity, id),
    )
    .run();
}
