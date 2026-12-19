import { describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createDatabaseClient } from "./db";
import { collectionsTable, itemsTable } from "./schema";
import { createOrUpdateItem } from "../../features/items/createOrUpdateItem";
import { getItemById } from "../../features/items/getItemById";

describe("collection identity storage", () => {
  test("stores and replays duplicate numeric IDs across collections durably", async () => {
    const dir = await mkdtemp(join(tmpdir(), "contfu-scoped-"));
    const path = join(dir, "cache.sqlite");
    try {
      const db = await createDatabaseClient(path);
      db.insert(collectionsTable)
        .values([
          { name: "first", displayName: "First", schema: {} },
          { name: "second", displayName: "Second", schema: {} },
        ])
        .run();
      for (const collection of ["first", "second"]) {
        createOrUpdateItem({ id: 30, collection, changedAt: 1, props: { title: "Created" } }, db);
        createOrUpdateItem(
          { id: 30, collection, changedAt: 2, props: { title: "Native edit" } },
          db,
        );
      }
      const reconnected = await createDatabaseClient(path);
      for (const collection of ["first", "second"]) {
        expect(getItemById([collection, 30], undefined, reconnected)).toMatchObject({
          $id: [collection, 30],
          title: "Native edit",
        });
      }
      expect(reconnected.select().from(itemsTable).all()).toHaveLength(2);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
