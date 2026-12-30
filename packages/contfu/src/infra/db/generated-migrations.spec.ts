import { describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { collectionsTable, itemsTable } from "./schema";
import { createBunDatabaseClient } from "./db-bun";
import {
  buildDrizzleMigrations,
  runEmbeddedMigrations,
  type DrizzleMigrationExecutor,
} from "./db-shared";
import { migrations } from "./generated-migrations";

describe("generated migrations", () => {
  test("derive Drizzle migrations from embedded SQL", () => {
    const drizzleMigrations = buildDrizzleMigrations(migrations);

    expect(drizzleMigrations).toHaveLength(migrations.length);
    expect(drizzleMigrations[0]?.name).toBe(migrations[0]?.name);
    expect(drizzleMigrations[0]?.sql.length).toBeGreaterThan(1);
  });

  test("apply embedded migrations when creating a database", async () => {
    const db = await createBunDatabaseClient(":memory:");

    db.insert(collectionsTable)
      .values({
        name: "articles",
        displayName: "Articles",
        schema: {},
      })
      .run();

    const rows = db.select().from(collectionsTable).all();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.name).toBe("articles");
  });

  test("upgrades a populated v1 database cleanly to versioned collection contracts", async () => {
    const dir = await mkdtemp(join(tmpdir(), "contfu-migrate-v1-"));
    const dbPath = join(dir, "store.sqlite");
    try {
      const legacyClient = new Database(dbPath);
      const legacyDb = drizzle({ client: legacyClient });
      runEmbeddedMigrations(legacyDb as unknown as DrizzleMigrationExecutor, [migrations[0]!]);
      legacyClient.run("PRAGMA foreign_keys = ON");
      legacyClient.run(
        `INSERT INTO collections (name, displayName, schema) VALUES ('posts', 'Posts', X'7B7D')`,
      );
      legacyClient.run(
        `INSERT INTO items (id, collection, props, changedAt) VALUES (1, 'posts', X'7B7D', 100)`,
      );
      legacyClient.run(
        `INSERT INTO files (id, status, mediaType, meta, createdAt) VALUES (X'01', 1, 'image', X'7B7D', 100)`,
      );
      legacyClient.run(`INSERT INTO item_files (itemId, fileId) VALUES ('["posts",1]', X'01')`);
      legacyClient.run(
        `INSERT INTO internal_links (id, prop, "from", "to") VALUES (1, 'author', '["posts",1]', '["posts",1]')`,
      );
      legacyClient.run(
        `INSERT INTO external_links (id, "from", url) VALUES (-1, '["posts",1]', 'https://example.com')`,
      );
      legacyClient.close();

      const upgraded = await createBunDatabaseClient(dbPath);
      const collections = upgraded.select().from(collectionsTable).all();
      const items = upgraded.select().from(itemsTable).all();
      expect(collections).toHaveLength(1);
      expect(collections[0]?.version).toBe(1);
      expect(items).toHaveLength(1);
      expect(items[0]?.version).toBe(1);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test("resets a legacy pre-Drizzle database without __drizzle_migrations instead of crashing", async () => {
    const dir = await mkdtemp(join(tmpdir(), "contfu-migrate-legacy-"));
    const dbPath = join(dir, "store.sqlite");
    try {
      const legacyClient = new Database(dbPath);
      legacyClient.run("PRAGMA foreign_keys = ON");
      legacyClient.run(
        `CREATE TABLE "collections" ("name" text PRIMARY KEY, "displayName" text NOT NULL, "schema" blob NOT NULL)`,
      );
      legacyClient.run(
        `CREATE TABLE "items" ("id" integer NOT NULL, "collection" text NOT NULL REFERENCES "collections"("name"))`,
      );
      legacyClient.run(`CREATE TABLE "sync" ("key" integer PRIMARY KEY, "index" integer NOT NULL)`);
      legacyClient.run(
        `INSERT INTO collections (name, displayName, schema) VALUES ('posts', 'Posts', X'7B7D')`,
      );
      legacyClient.run(`INSERT INTO items (id, collection) VALUES (1, 'posts')`);
      legacyClient.run(`INSERT INTO sync (key, "index") VALUES (1, 42)`);
      legacyClient.close();

      const upgraded = await createBunDatabaseClient(dbPath);
      expect(upgraded.select().from(collectionsTable).all()).toEqual([]);
      upgraded
        .insert(collectionsTable)
        .values({ name: "articles", displayName: "Articles", schema: {} })
        .run();
      expect(upgraded.select().from(collectionsTable).all()).toHaveLength(1);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
