import { expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { runEmbeddedMigrations, type DrizzleMigrationExecutor } from "./db-shared";
import { migrations } from "./generated-migrations";
import { collectionsTable } from "./schema";
import { applyComponentCatalog } from "../../features/collections/applyComponentCatalog";
import { setCollection } from "../../features/collections/setCollection";

test("component metadata upgrade preserves existing collection, items, cursor and unrelated local data", async () => {
  const dir = await mkdtemp(join(tmpdir(), "component-metadata-migration-"));
  const raw = new Database(join(dir, "store.sqlite"));
  try {
    const legacy = drizzle({ client: raw });
    runEmbeddedMigrations(
      legacy as unknown as DrizzleMigrationExecutor,
      migrations.filter((m) => m.timestamp < 20261120181000),
    );
    raw.run("INSERT INTO collections (name, displayName, schema) VALUES ('pages','Pages','{}')");
    raw.run("INSERT INTO items (id, collection, changedAt) VALUES (7,'pages',1)");
    raw.run('INSERT INTO sync ("index") VALUES (42)');
    raw.run("CREATE TABLE user_data (value TEXT)");
    raw.run("INSERT INTO user_data VALUES ('retained')");
    runEmbeddedMigrations(legacy as unknown as DrizzleMigrationExecutor, migrations);
    runEmbeddedMigrations(legacy as unknown as DrizzleMigrationExecutor, migrations);
    expect(raw.query("SELECT components FROM collections").get()).toEqual({ components: null });
    expect(raw.query("SELECT id FROM items").all()).toEqual([{ id: 7 }]);
    expect(raw.query('SELECT "index" FROM sync').get()).toEqual({ index: 42 });
    expect(raw.query("SELECT value FROM user_data").get()).toEqual({ value: "retained" });
    const ctx = drizzle({ client: raw });
    setCollection("pages", "Pages", {}, undefined, ctx, undefined, []);
    expect(ctx.select().from(collectionsTable).get()?.components).toEqual([]);
    // Unknown legacy provenance is preserved; identity is adopted only from
    // authenticated server metadata, never inferred from credential bytes.
    expect(raw.query("SELECT version FROM component_catalog").get()).toBeNull();
    raw.run(
      "CREATE TRIGGER reject_catalog BEFORE INSERT ON component_catalog BEGIN SELECT RAISE(ABORT, 'catalog write failed'); END",
    );
    expect(() =>
      applyComponentCatalog({ namespace: "1:42", epoch: "upgrade", revision: 1 }, [], ctx),
    ).toThrow(
      expect.objectContaining({
        cause: expect.objectContaining({
          message: expect.stringContaining("catalog write failed"),
        }),
      }),
    );
    // Clearing legacy copies and replacing the singleton must be one atomic write.
    expect(ctx.select().from(collectionsTable).get()?.components).toEqual([]);
    expect(raw.query("SELECT version FROM component_catalog").get()).toBeNull();
    expect(raw.query("SELECT id FROM items").all()).toEqual([{ id: 7 }]);
    expect(raw.query('SELECT "index" FROM sync').get()).toEqual({ index: 42 });
    expect(raw.query("SELECT value FROM user_data").get()).toEqual({ value: "retained" });
    // Independently start with a PRE-FEATURE disk store. The exported runtime
    // itself performs migration, adopts authenticated metadata and rotates keys.
    const filename = join(dir, "legacy-runtime.sqlite");
    const oldStore = new Database(filename);
    runEmbeddedMigrations(
      drizzle({ client: oldStore }) as unknown as DrizzleMigrationExecutor,
      migrations.filter((m) => m.timestamp < 20261120181000),
    );
    oldStore.run(
      "INSERT INTO collections (name, displayName, schema) VALUES ('pages','Pages','{}')",
    );
    oldStore.run("INSERT INTO items (id, collection, changedAt) VALUES (7,'pages',1)");
    oldStore.run('INSERT INTO sync ("index") VALUES (42)');
    oldStore.run("CREATE TABLE user_data (value TEXT)");
    oldStore.run("INSERT INTO user_data VALUES ('retained')");
    oldStore.close();
    const script = `
      const { connect } = await import(${JSON.stringify(new URL("../../connect.ts", import.meta.url).pathname)});
      let frame = [0];
      globalThis.WebSocket = class { constructor() { throw Error("SSE fixture"); } };
      globalThis.fetch = async (_u, init) => init?.method === "POST" ? Response.json({}) : new Response(new ReadableStream({start(c) { c.enqueue(new TextEncoder().encode("data: " + JSON.stringify(frame) + "\\n\\n")); c.close(); }}), {headers: {"Content-Type":"text/event-stream"}});
      for await (const e of connect({key:Buffer.alloc(32,1),reconnect:false,localFiles:false})) {}
      for (const revision of [1,2]) {
        frame = [13,{namespace:"1:42",epoch:"authenticated-app",revision},[],999+revision];
        for await (const e of connect({key:Buffer.alloc(32,revision+1),reconnect:false,localFiles:false})) {}
      }
    `;
    const result = Bun.spawnSync([process.execPath, "--no-env-file", "--eval", script], {
      env: { ...process.env, DATABASE_URL: filename, NODE_ENV: "test" },
    });
    expect({ code: result.exitCode, errors: result.stderr.toString() }).toEqual({
      code: 0,
      errors: "",
    });
    const upgraded = new Database(filename, { readonly: true });
    try {
      expect(upgraded.query("SELECT id FROM items").all()).toEqual([{ id: 7 }]);
      expect(upgraded.query('SELECT "index" FROM sync').get()).toEqual({ index: 42 });
      expect(upgraded.query("SELECT value FROM user_data").get()).toEqual({ value: "retained" });
      expect(
        JSON.parse(
          (
            upgraded
              .query("SELECT CAST(version AS TEXT) AS version FROM component_catalog")
              .get() as { version: string }
          ).version,
        ),
      ).toEqual({ namespace: "1:42", epoch: "authenticated-app", revision: 2 });
    } finally {
      upgraded.close();
    }
  } finally {
    raw.close();
    await rm(dir, { recursive: true, force: true });
  }
});
