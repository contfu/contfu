import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { migrateSync } from "drizzle-orm/sqlite-core/async/session";

export const dbUrl: string =
  process.env.DATABASE_URL ?? (process.env.NODE_ENV === "test" ? ":memory:" : "data/contfu.sqlite");

export type GeneratedMigration = {
  name: string;
  sql: string;
  timestamp: number;
};

export type DrizzleMigrationExecutor = {
  session: Parameters<typeof migrateSync>[1];
};

export function buildDrizzleMigrations(migrations: GeneratedMigration[]) {
  return migrations.map((migration) => ({
    sql: migration.sql.split("--> statement-breakpoint"),
    folderMillis: migration.timestamp,
    hash: "",
    bps: true,
    name: migration.name,
  }));
}

export function runEmbeddedMigrations(
  db: DrizzleMigrationExecutor,
  migrations: GeneratedMigration[],
): void {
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
