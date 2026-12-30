import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { sql } from "drizzle-orm";
import { migrateSync } from "drizzle-orm/sqlite-core";

export const dbUrl: string =
  process.env.DATABASE_URL ?? (process.env.NODE_ENV === "test" ? ":memory:" : "data/contfu.sqlite");

export type GeneratedMigration = {
  name: string;
  sql: string;
  timestamp: number;
};

export type DrizzleMigrationExecutor = {
  session: Parameters<typeof migrateSync>[1];
  all?: <T = unknown>(query: ReturnType<typeof sql.raw>) => T[];
  run?: (query: ReturnType<typeof sql.raw>) => unknown;
};

const LEGACY_CONTFU_TABLES = [
  "media_variants",
  "media_masters",
  "item_files",
  "internal_links",
  "external_links",
  "items",
  "files",
  "collections",
  "component_catalog",
  "sync",
] as const;

export function buildDrizzleMigrations(migrations: GeneratedMigration[]) {
  return migrations.map((migration) => ({
    sql: migration.sql.split("--> statement-breakpoint"),
    folderMillis: migration.timestamp,
    hash: "",
    bps: true,
    name: migration.name,
  }));
}

function resetLegacyUnledgeredStore(db: DrizzleMigrationExecutor): void {
  if (!db.all || !db.run) return;
  const rows = db.all<{ name: string }>(
    sql.raw(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('collections', '__drizzle_migrations')`,
    ),
  );
  const names = new Set(rows.map((r) => r.name));
  if (names.has("collections") && !names.has("__drizzle_migrations")) {
    db.run(sql.raw("PRAGMA foreign_keys = OFF"));
    for (const table of LEGACY_CONTFU_TABLES) {
      db.run(sql.raw(`DROP TABLE IF EXISTS "${table}"`));
    }
  }
}

export function runEmbeddedMigrations(
  db: DrizzleMigrationExecutor,
  migrations: GeneratedMigration[],
): void {
  resetLegacyUnledgeredStore(db);
  const result = migrateSync(buildDrizzleMigrations(migrations), db.session);
  if (result) throw new Error(`Embedded migration failed: ${JSON.stringify(result)}`);
}

export async function ensureDbDir(url: string) {
  if (url !== ":memory:") {
    await mkdir(dirname(url), { recursive: true });
  }
}

/** Read replicas must never migrate or change SQLite journal mode on startup. */
export const defaultDatabaseOptions = {
  readonly: process.env.CONTFU_DATABASE_READONLY === "true",
  journalMode: process.env.CONTFU_DATABASE_JOURNAL_MODE === "delete" ? "delete" : "wal",
} as const;

export type DatabaseOptions = { readonly?: boolean; journalMode?: "wal" | "delete" };
