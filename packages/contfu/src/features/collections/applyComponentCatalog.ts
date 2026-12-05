import {
  isComponentCatalogVersion,
  type ComponentCatalogVersion,
  type ComponentSchema,
} from "@contfu/core";
import { applyApplicationIdentity } from "./applyApplicationIdentity";
import { db } from "../../infra/db/db";
import { componentCatalogTable, collectionsTable } from "../../infra/db/schema";

export function applyComponentCatalog(
  version: ComponentCatalogVersion,
  components: ComponentSchema[] | undefined,
  ctx = db,
): void {
  ctx.transaction((tx) => {
    if (!isComponentCatalogVersion(version)) throw new Error("Invalid component catalog version");
    applyApplicationIdentity(version, tx);
    const current = tx.select().from(componentCatalogTable).get();
    if (current?.version && current.version.revision >= version.revision) return;
    // A structural stamp verifies identity only. It is not an empty catalog,
    // a revision acknowledgement, or proof of unknown legacy provenance.
    if (components === undefined) return;
    // The versioned application projection supersedes all legacy per-target
    // copies, including targets without a live structural publication.
    tx.update(collectionsTable).set({ components: null }).run();
    tx.insert(componentCatalogTable)
      .values({ key: 1, version, components })
      .onConflictDoUpdate({ target: componentCatalogTable.key, set: { version, components } })
      .run();
  });
}
