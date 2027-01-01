import { and, asc, count, eq, isNull, sql } from "drizzle-orm";
import { db } from "../../infra/db/db";
import { readableCollectionVersionSql } from "../../infra/db/collection-version";
import { collectionsTable, itemsTable } from "../../infra/db/schema";

import type { EffectiveCollectionI18nConfig } from "@contfu/core";

export type CollectionSummary = {
  name: string;
  displayName: string;
  ref: string;
  schemaVersion: number;
  itemCount: number;
  i18n?: EffectiveCollectionI18nConfig | null;
};

export function listCollections(ctx = db): CollectionSummary[] {
  const rows = ctx
    .select({
      name: collectionsTable.name,
      displayName: collectionsTable.displayName,
      version: collectionsTable.version,
      i18n: collectionsTable.i18n,
      itemCount: count(itemsTable.id),
    })
    .from(collectionsTable)
    .leftJoin(
      itemsTable,
      and(
        eq(itemsTable.collection, collectionsTable.name),
        eq(itemsTable.version, collectionsTable.version),
        isNull(itemsTable.deletedAt),
      ),
    )
    .where(
      sql`${collectionsTable.version} = ${readableCollectionVersionSql(collectionsTable.name)}`,
    )
    .groupBy(collectionsTable.name, collectionsTable.version)
    .orderBy(asc(collectionsTable.name))
    .all();

  return rows.map((row) => ({
    name: row.name,
    displayName: row.displayName,
    ref: row.name,
    schemaVersion: row.version,
    itemCount: row.itemCount,
    i18n: row.i18n,
  }));
}
