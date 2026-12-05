import { isApplicationCatalogIdentity, type ApplicationCatalogIdentity } from "@contfu/core";
import { db } from "../../infra/db/db";
import { componentCatalogTable } from "../../infra/db/schema";
/** Bind authenticated application identity without claiming legacy provenance,
 * acknowledging a catalog revision, or replacing any component definitions.
 */
export function applyApplicationIdentity(identity: ApplicationCatalogIdentity, ctx = db): void {
  if (!isApplicationCatalogIdentity(identity))
    throw Error("Invalid authenticated application identity");
  const current = ctx.select().from(componentCatalogTable).get();
  for (const known of [current?.identity, current?.version]) {
    if (known && (known.namespace !== identity.namespace || known.epoch !== identity.epoch))
      throw Error(
        "Authenticated application catalog namespace/epoch mismatch; existing store was not changed. Use a separate Local Store for another application; do not reset this store to retry.",
      );
  }
  const boundIdentity = { namespace: identity.namespace, epoch: identity.epoch };
  ctx
    .insert(componentCatalogTable)
    .values({ key: 1, identity: boundIdentity })
    .onConflictDoUpdate({ target: componentCatalogTable.key, set: { identity: boundIdentity } })
    .run();
}
