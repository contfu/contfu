import { and, asc, count, desc, eq, inArray, isNotNull, isNull, sql, type SQL } from "drizzle-orm";
import { db as defaultDb } from "../../infra/db/db";
import {
  getReadableCollectionVersion,
  getReadableCollectionVersions,
  readableCollectionVersionSql,
} from "../../infra/db/collection-version";
import { collectionsTable, itemsTable } from "../../infra/db/schema";
import { propsWithLocale } from "../../infra/db/mappers";
import { resolveIncludes } from "../../infra/db/resolve-includes";
import { resolveRelations } from "../../infra/db/resolve-relations";
import { compileFilter } from "../../infra/filter/compiler";
import { tokenize } from "../../infra/filter/lexer";
import { parse } from "../../infra/filter/parser";
import {
  QueryResultArray,
  formatPlainDateResults,
  isValidSchemaVersion,
  type CollectionSchema,
  type ContractVersionMap,
  type QueryOptions,
  type SortOption,
} from "@contfu/core";
import type { ItemWithRelations, QueryResult, QuerySystemFields } from "../../domain/query-types";
import {
  buildI18nQueryPlan,
  filterReferencesLocale,
  type ClientI18nConfig,
  type I18nQueryPlan,
  type LocaleScope,
} from "../../domain/i18n";

const DEFAULT_LIMIT = 20;

type SelectableFieldMap = QuerySystemFields & Record<string, unknown>;

type DbRow = {
  id: number;
  collectionName: string;
  version: number;
  props: unknown;
  locale: string | null;
  changedAt: number;
  deletedAt: number | null;
  content?: unknown;
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function flattenProps(
  props: Record<string, unknown>,
  prefix = "",
  result: Record<string, unknown> = {},
): Record<string, unknown> {
  for (const [key, value] of Object.entries(props)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (isPlainObject(value)) {
      flattenProps(value, path, result);
    } else {
      result[path] = value;
    }
  }
  return result;
}

function toSelectableFields(row: DbRow, flat = false) {
  const props = propsWithLocale(isPlainObject(row.props) ? row.props : {}, row.locale);

  return {
    $id: [row.collectionName, row.id] as [string, number],
    $collection: row.collectionName,
    $changedAt: row.changedAt,
    ...(row.deletedAt != null ? { $deletedAt: row.deletedAt } : {}),
    ...(flat ? flattenProps(props) : props),
  };
}

function localeColumnExpr(): SQL {
  return sql`${itemsTable.locale}`;
}

function keyJsonExpr(keyField: string): SQL {
  return sql`json_extract(${itemsTable.props}, ${"$." + keyField})`;
}

function extractCollectionNameFromAst(
  ast: ReturnType<typeof parse> | undefined,
): string | undefined {
  if (!ast) return undefined;
  switch (ast.kind) {
    case "comparison":
      if (ast.field === "$collection" && ast.op === "=" && typeof ast.value === "string") {
        return ast.value;
      }
      return undefined;
    case "group":
      return extractCollectionNameFromAst(ast.expr);
    case "and":
      return extractCollectionNameFromAst(ast.left) ?? extractCollectionNameFromAst(ast.right);
    case "or":
    case "function":
      return undefined;
  }
}

function resolveCollectionVersion(
  collection: string | undefined,
  contract: Readonly<ContractVersionMap> | undefined,
  ctx: typeof defaultDb,
): number | undefined {
  if (!collection) return undefined;
  const requested = contract?.[collection];
  const latest = ctx
    .select({ version: collectionsTable.version })
    .from(collectionsTable)
    .where(eq(collectionsTable.name, collection))
    .orderBy(desc(collectionsTable.version))
    .limit(1)
    .get();
  if (!latest) return undefined;
  if (!isValidSchemaVersion(requested)) {
    return getReadableCollectionVersion(collection, ctx) ?? latest.version;
  }

  const pinned = ctx
    .select({ version: collectionsTable.version })
    .from(collectionsTable)
    .where(and(eq(collectionsTable.name, collection), eq(collectionsTable.version, requested)))
    .get();
  if (!pinned) {
    return getReadableCollectionVersion(collection, ctx) ?? latest.version;
  }

  if (requested < latest.version) {
    try {
      ctx
        .update(collectionsTable)
        .set({ lastAccessedAt: Date.now() })
        .where(and(eq(collectionsTable.name, collection), eq(collectionsTable.version, requested)))
        .run();
    } catch {
      // Read-only SQLite replicas cannot update lastAccessedAt; reads still succeed.
    }
  }
  return requested;
}

function resolveI18nPlan(
  options: QueryOptions,
  ctx: typeof defaultDb,
  ast: ReturnType<typeof parse> | undefined,
  collection: string | undefined,
  appI18n?: ClientI18nConfig,
  scope?: LocaleScope,
  resolvedVersion?: number,
): I18nQueryPlan | undefined {
  const suppressImplicit = ast ? filterReferencesLocale(ast) : false;

  if (!collection) return undefined;

  const row =
    resolvedVersion !== undefined
      ? ctx
          .select({ i18n: collectionsTable.i18n })
          .from(collectionsTable)
          .where(
            and(
              eq(collectionsTable.name, collection),
              eq(collectionsTable.version, resolvedVersion),
            ),
          )
          .get()
      : ctx
          .select({ i18n: collectionsTable.i18n })
          .from(collectionsTable)
          .where(eq(collectionsTable.name, collection))
          .orderBy(desc(collectionsTable.version))
          .limit(1)
          .get();

  return buildI18nQueryPlan({
    collection,
    collectionI18n: row?.i18n ?? undefined,
    appI18n,
    scope,
    locale: options.locale,
    fallback: options.fallback,
    suppressImplicit,
  });
}

function buildWhere(
  options: QueryOptions,
  ast?: ReturnType<typeof parse>,
  i18nPlan?: I18nQueryPlan,
  resolvedVersion?: number,
  activeVersionByCollection?: ReadonlyMap<string, number>,
  pinnedCollections?: ReadonlyMap<string, number>,
): SQL | undefined {
  const conditions: SQL[] = [];

  if (resolvedVersion !== undefined) {
    conditions.push(eq(itemsTable.version, resolvedVersion));
  } else if (pinnedCollections && pinnedCollections.size > 0) {
    const cases = [...pinnedCollections.entries()].map(
      ([name, version]) => sql`WHEN ${name} THEN ${version}`,
    );
    conditions.push(
      sql`${itemsTable.version} = CASE ${itemsTable.collection} ${sql.join(cases, sql` `)} ELSE ${readableCollectionVersionSql(itemsTable.collection)} END`,
    );
  } else {
    conditions.push(
      sql`${itemsTable.version} = ${readableCollectionVersionSql(itemsTable.collection)}`,
    );
  }

  if (options.onlyDeleted) {
    conditions.push(isNotNull(itemsTable.deletedAt));
  } else if (!options.includeDeleted) {
    conditions.push(isNull(itemsTable.deletedAt));
  }

  if (ast) {
    conditions.push(compileFilter(ast, activeVersionByCollection));
  }

  if (options.search) {
    const pattern = `%${options.search}%`;
    conditions.push(sql`json_extract(${itemsTable.props}, '$.title') LIKE ${pattern}`);
  }

  if (i18nPlan?.wantedLocale) {
    const localeCol = localeColumnExpr();
    if (i18nPlan.fallbackLocale && i18nPlan.fallbackLocale !== i18nPlan.wantedLocale) {
      conditions.push(inArray(localeCol, [i18nPlan.wantedLocale, i18nPlan.fallbackLocale]));
    } else {
      conditions.push(eq(localeCol, i18nPlan.wantedLocale));
    }
  }

  if (conditions.length === 0) return undefined;
  if (conditions.length === 1) return conditions[0];
  return and(...conditions);
}

function buildOrderBy(sort: SortOption | SortOption[] | undefined) {
  if (!sort) return [desc(itemsTable.changedAt), asc(itemsTable.id)];

  const sorts = Array.isArray(sort) ? sort : [sort];
  const clauses = sorts.flatMap((s) => {
    const field = typeof s === "string" ? s.replace(/^-/, "") : s.field;
    const descending = typeof s === "string" ? s.startsWith("-") : s.direction === "desc";
    if (field === "$id") {
      const order = descending ? desc : asc;
      return [order(itemsTable.collection), order(itemsTable.id)];
    }
    if (typeof s === "string") {
      if (s.startsWith("-")) {
        return descColumn(s.slice(1));
      }
      return ascColumn(s);
    }
    return s.direction === "desc" ? descColumn(s.field) : ascColumn(s.field);
  });

  clauses.push(asc(itemsTable.id));
  return clauses;
}

function ascColumn(field: string) {
  return asc(resolveColumn(field));
}

function descColumn(field: string) {
  return desc(resolveColumn(field));
}

function resolveColumn(field: string) {
  if (field === "$collection") return itemsTable.collection;
  if (field === "$changedAt") return itemsTable.changedAt;
  if (field === "$id") return itemsTable.identity;
  if (field === "$locale") return localeColumnExpr();
  return sql`json_extract(${itemsTable.props}, ${"$." + field})`;
}

function pickRequestedFields(
  rawItem: SelectableFieldMap,
  resolvedItem: ItemWithRelations,
  fields: string[] | undefined,
): ItemWithRelations {
  const projected: Record<string, unknown> = {};

  if (fields === undefined) {
    Object.assign(projected, rawItem);
  } else {
    for (const field of fields) {
      if (field in rawItem) {
        projected[field] = rawItem[field];
      }
    }
  }

  for (const [key, value] of Object.entries(resolvedItem)) {
    if (!(key in rawItem) || rawItem[key] !== value) {
      projected[key] = value;
    }
  }

  return projected as ItemWithRelations;
}

export function findItems(
  options: QueryOptions = {},
  ctx = defaultDb,
  appI18n?: ClientI18nConfig,
  scope?: LocaleScope,
  contract?: Readonly<ContractVersionMap>,
): QueryResult {
  const limit = Math.max(1, options.limit ?? DEFAULT_LIMIT);
  const offset = Math.max(0, options.offset ?? 0);

  const ast = options.filter ? parse(tokenize(options.filter)) : undefined;
  const collectionName = extractCollectionNameFromAst(ast);
  const resolvedVersion = resolveCollectionVersion(collectionName, contract, ctx);

  const explicitIncludeContent = options.include?.includes("content");

  const contentCollections = new Set<string>();
  const schemas = new Map<string, CollectionSchema>();
  const activeVersionByCollection = new Map<string, number>();
  const readableVersionByCollection = getReadableCollectionVersions(ctx);
  const schemaRows = ctx
    .select({
      name: collectionsTable.name,
      version: collectionsTable.version,
      schema: collectionsTable.schema,
    })
    .from(collectionsTable)
    .orderBy(asc(collectionsTable.version))
    .all();
  const availableVersionsByCollection = new Map<string, Set<number>>();
  for (const row of schemaRows) {
    let versions = availableVersionsByCollection.get(row.name);
    if (!versions) {
      versions = new Set();
      availableVersionsByCollection.set(row.name, versions);
    }
    versions.add(row.version);
  }
  for (const row of schemaRows) {
    const pinned = contract?.[row.name];
    const hasPinned =
      isValidSchemaVersion(pinned) &&
      (availableVersionsByCollection.get(row.name)?.has(pinned) ?? false);
    const targetVersion = hasPinned ? pinned : readableVersionByCollection.get(row.name);
    if (targetVersion !== undefined && row.version > targetVersion) continue;
    activeVersionByCollection.set(row.name, row.version);
    if (row.schema && typeof row.schema === "object") schemas.set(row.name, row.schema);
    if (row.schema && typeof row.schema === "object" && "$content" in row.schema) {
      contentCollections.add(row.name);
    } else {
      contentCollections.delete(row.name);
    }
  }

  const pinnedCollections = new Map<string, number>();
  if (contract && resolvedVersion === undefined) {
    for (const [name, pinned] of Object.entries(contract)) {
      if (!isValidSchemaVersion(pinned)) continue;
      const resolved = activeVersionByCollection.get(name);
      if (resolved === pinned) {
        pinnedCollections.set(name, pinned);
      }
    }
  }

  const i18nPlan = resolveI18nPlan(
    options,
    ctx,
    ast,
    collectionName,
    appI18n,
    scope,
    resolvedVersion,
  );
  const where = buildWhere(
    options,
    ast,
    i18nPlan,
    resolvedVersion,
    activeVersionByCollection,
    pinnedCollections,
  );
  const orderBy = buildOrderBy(options.sort);

  const includeContentColumn = explicitIncludeContent || contentCollections.size > 0;
  const selectColumns = {
    id: itemsTable.id,
    collectionName: itemsTable.collection,
    version: itemsTable.version,
    props: itemsTable.props,
    locale: itemsTable.locale,
    changedAt: itemsTable.changedAt,
    deletedAt: itemsTable.deletedAt,
    ...(includeContentColumn ? { content: itemsTable.content } : {}),
  };

  const fallbackApplies = Boolean(
    i18nPlan?.wantedLocale &&
    i18nPlan.fallbackLocale &&
    i18nPlan.fallbackLocale !== i18nPlan.wantedLocale,
  );
  if (fallbackApplies && !i18nPlan?.key) {
    throw new Error(
      `Cannot apply i18n fallback for collection '${i18nPlan?.collection}': missing fallback grouping key`,
    );
  }

  const useFallbackGroup = Boolean(fallbackApplies && i18nPlan?.key);

  let rows: DbRow[];
  let total: number;

  if (useFallbackGroup && i18nPlan?.key) {
    const localeCol = localeColumnExpr();
    const keyCol = keyJsonExpr(i18nPlan.key);
    const wantedLocale = i18nPlan.wantedLocale!;
    const fallbackLocale = i18nPlan.fallbackLocale!;
    const prefExpr = sql`MIN(CASE ${localeCol} WHEN ${wantedLocale} THEN 0 WHEN ${fallbackLocale} THEN 1 ELSE 2 END)`;
    const query = ctx.select({ ...selectColumns, _pref: prefExpr }).from(itemsTable);

    rows = (where ? query.where(where) : query)
      .groupBy(keyCol)
      .orderBy(...orderBy)
      .limit(limit)
      .offset(offset)
      .all() as unknown as DbRow[];

    const countRow = ctx
      .select({ value: sql<number>`COUNT(DISTINCT ${keyCol})`.mapWith(Number) })
      .from(itemsTable)
      .where(where)
      .get();
    total = countRow?.value ?? 0;
  } else {
    const query = ctx.select(selectColumns).from(itemsTable);
    rows = (
      where
        ? query
            .where(where)
            .orderBy(...orderBy)
            .limit(limit)
            .offset(offset)
            .all()
        : query
            .orderBy(...orderBy)
            .limit(limit)
            .offset(offset)
            .all()
    ) as DbRow[];

    const countQuery = ctx.select({ value: count() }).from(itemsTable);
    total = (where ? countQuery.where(where).get() : countQuery.get())?.value ?? 0;
  }

  const rawItems = rows.map((row) => toSelectableFields(row, options.flat));

  const data: ItemWithRelations[] = rows.map((row, index) => {
    const shouldEmitContent =
      "content" in row &&
      row.content &&
      (explicitIncludeContent || contentCollections.has(row.collectionName));
    return {
      ...rawItems[index],
      ...(shouldEmitContent
        ? { content: Array.isArray(row.content) ? row.content : undefined }
        : {}),
      links: [],
    };
  });

  const includes = options.include?.filter((i) => i !== "content") ?? [];
  if (includes.length > 0) {
    resolveIncludes(data, includes, ctx, {
      filesBasePath: options.filesBasePath,
      contract,
    });
  }

  if (options.with && Object.keys(options.with).length > 0) {
    const findRelationItems = (relOpts: QueryOptions, relCtx = ctx) =>
      findItems(relOpts, relCtx, appI18n, scope, contract);
    resolveRelations(
      data,
      options.with,
      findRelationItems,
      ctx,
      0,
      [],
      options.plainDatesAs,
      contract,
    );
  }

  const projected = data.map((item, index) =>
    pickRequestedFields(rawItems[index] as SelectableFieldMap, item, options.fields),
  );
  const temporaryCollections = new Set<Record<string, unknown>>();
  for (let index = 0; index < projected.length; index++) {
    const item = projected[index] as unknown as Record<string, unknown>;
    if (!("$collection" in item)) {
      item.$collection = rawItems[index].$collection;
      temporaryCollections.add(item);
    }
  }
  formatPlainDateResults(projected, schemas, options.plainDatesAs ?? "string");
  for (const item of temporaryCollections) delete item.$collection;

  return new QueryResultArray(projected, { total, limit, offset });
}
