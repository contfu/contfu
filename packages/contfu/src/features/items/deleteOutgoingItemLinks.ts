import type { ItemIdentity } from "@contfu/core";
import { and, eq } from "drizzle-orm";
import { db } from "../../infra/db/db";
import { externalLinkTable, internalLinkTable } from "../../infra/db/schema";

export function deleteOutgoingItemLinks(from: ItemIdentity, ctx = db, version = 1): void {
  ctx
    .delete(internalLinkTable)
    .where(and(eq(internalLinkTable.from, from), eq(internalLinkTable.fromVersion, version)))
    .run();
  ctx
    .delete(externalLinkTable)
    .where(and(eq(externalLinkTable.from, from), eq(externalLinkTable.fromVersion, version)))
    .run();
}
