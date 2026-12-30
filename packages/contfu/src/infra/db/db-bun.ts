import { AsyncLocalStorage } from "node:async_hooks";
import type { EmptyRelations } from "drizzle-orm";
import type { SQLiteBunDatabase } from "drizzle-orm/bun-sqlite";
import { migrations } from "./generated-migrations";
import {
  dbUrl,
  defaultDatabaseOptions,
  type DatabaseOptions,
  ensureDbDir,
  runEmbeddedMigrations,
  type DrizzleMigrationExecutor,
} from "./db-shared";

export type Database = SQLiteBunDatabase<EmptyRelations>;
export type DbCtx = Parameters<Parameters<Database["transaction"]>[0]>[0] | Database;

export async function createBunDatabaseClient(
  url: string,
  options: DatabaseOptions = defaultDatabaseOptions,
): Promise<Database> {
  if (!options.readonly) await ensureDbDir(url);

  const { Database } = await import("bun:sqlite");
  const { drizzle } = await import("drizzle-orm/bun-sqlite");

  const client = new Database(url, options.readonly ? { readonly: true } : undefined);
  if (url !== ":memory:" && !options.readonly) {
    client.run(`PRAGMA journal_mode = ${options.journalMode === "delete" ? "DELETE" : "WAL"}`);
  }

  const db = drizzle({ client });
  if (!options.readonly)
    runEmbeddedMigrations(db as unknown as DrizzleMigrationExecutor, migrations);
  // Enable foreign keys after migrations: SQLite ignores PRAGMA foreign_keys=OFF
  // inside migration transactions, which breaks table-rebuild migrations on
  // existing populated databases.
  client.run("PRAGMA foreign_keys = ON");
  return db;
}

const defaultDb = await createBunDatabaseClient(dbUrl);
const databaseContext = new AsyncLocalStorage<Database>();

function createDatabaseProxy(getActiveDb: () => Database): Database {
  return new Proxy({} as Database, {
    get(_target, prop, receiver) {
      const activeDb = getActiveDb() as unknown as Record<PropertyKey, unknown>;
      const value = Reflect.get(activeDb, prop, receiver);
      return typeof value === "function" ? value.bind(activeDb) : value;
    },
  });
}

/**
 * Bind Contfu runtime database calls to one server request. Calls outside this scope
 * retain the default database selected when this module was initialized.
 */
export function withBunDatabase<T>(database: Database, fn: () => T): T {
  return databaseContext.run(database, fn);
}

export const createDatabaseClient = createBunDatabaseClient;
export const withDatabase = withBunDatabase;

// Preserve existing query ergonomics while allowing Server instances to scope requests.
export const db: DbCtx = createDatabaseProxy(() => databaseContext.getStore() ?? defaultDb);
