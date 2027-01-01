import { isItemIdentity, itemIdentityKey, type ItemIdentity } from "@contfu/core";
import { and, eq, gt, gte, like, lt, lte, ne, not, or, sql, type SQL } from "drizzle-orm";
import { internalLinkTable, itemsTable } from "../db/schema";
import { readableCollectionVersionSql } from "../db/collection-version";
import { basenameExpr, depthExpr, parentExpr } from "./path-helpers";
import type { FilterAST } from "./types";

const DIRECT_COLUMNS: Record<string, SQL> = {
  $collection: sql`${itemsTable.collection}`,
  $changedAt: sql`${itemsTable.changedAt}`,
  $id: sql`${itemsTable.identity}`,
  $locale: sql`${itemsTable.locale}`,
};

const FUNCTION_MAP: Record<string, (args: string[]) => SQL> = {
  parent: (args) =>
    parentExpr(args[0] ? (DIRECT_COLUMNS[args[0]] ?? jsonExtract(args[0])) : sql`''`),
  depth: (args) => depthExpr(args[0] ? (DIRECT_COLUMNS[args[0]] ?? jsonExtract(args[0])) : sql`''`),
  basename: (args) =>
    basenameExpr(args[0] ? (DIRECT_COLUMNS[args[0]] ?? jsonExtract(args[0])) : sql`''`),
};

function jsonExtract(field: string): SQL {
  return sql`json_extract(${itemsTable.props}, ${"$." + field})`;
}

function getColumn(field: string): SQL {
  if (field in DIRECT_COLUMNS) return DIRECT_COLUMNS[field];
  if (field === "$draft") return sql`coalesce(${jsonExtract(field)}, 0)`;
  return jsonExtract(field);
}

function compileValue(field: string, value: string | number | boolean | null | ItemIdentity): SQL {
  if (value === null) return sql`NULL`;
  if (field === "$id" || isItemIdentity(value)) {
    if (!isItemIdentity(value)) throw new Error("$id requires [collection, id]");
    return sql`${itemIdentityKey(value)}`;
  }
  if (typeof value === "boolean") return value ? sql`1` : sql`0`;
  return sql`${value}`;
}

export function compileFilter(
  ast: FilterAST,
  activeVersionByCollection?: ReadonlyMap<string, number>,
): SQL {
  switch (ast.kind) {
    case "comparison": {
      const col = getColumn(ast.field);
      return compileComparison(ast.field, col, ast.op, ast.value);
    }

    case "function": {
      if (ast.name === "linksTo") {
        if (!isItemIdentity(ast.value)) {
          throw new Error("linksTo requires a target item ID");
        }
        const prop = ast.args[0];
        const propCondition = prop
          ? sql`${internalLinkTable.prop} = ${prop}`
          : sql`${internalLinkTable.prop} IS NULL`;
        return sql`EXISTS (SELECT 1 FROM ${internalLinkTable} WHERE ${internalLinkTable.from} = ${itemsTable.identity} AND ${internalLinkTable.fromVersion} = ${itemsTable.version} AND ${propCondition} AND ${internalLinkTable.to} = ${itemIdentityKey(ast.value)})`;
      }
      if (ast.name === "linkedFrom") {
        if (!isItemIdentity(ast.value)) {
          throw new Error("linkedFrom requires a source item ID");
        }
        const prop = ast.args[0];
        const sourceCollection = ast.value[0];
        const sourceId = itemIdentityKey(ast.value);
        const propCondition = prop
          ? sql`${internalLinkTable.prop} = ${prop}`
          : sql`${internalLinkTable.prop} IS NULL`;
        const pinnedSourceVersion = activeVersionByCollection?.get(sourceCollection);
        const versionCondition =
          pinnedSourceVersion !== undefined
            ? sql`${internalLinkTable.fromVersion} = ${pinnedSourceVersion}`
            : sql`${internalLinkTable.fromVersion} = ${readableCollectionVersionSql(sourceCollection)}`;
        return sql`EXISTS (SELECT 1 FROM ${internalLinkTable} WHERE ${internalLinkTable.to} = ${itemsTable.identity} AND ${propCondition} AND ${internalLinkTable.from} = ${sourceId} AND ${versionCondition})`;
      }
      const fn = FUNCTION_MAP[ast.name];
      if (!fn) throw new Error(`Unknown function: ${ast.name}`);
      const expr = fn(ast.args);
      return compileComparison(ast.name, expr, ast.op, ast.value);
    }

    case "and":
      return and(
        compileFilter(ast.left, activeVersionByCollection),
        compileFilter(ast.right, activeVersionByCollection),
      )!;

    case "or":
      return or(
        compileFilter(ast.left, activeVersionByCollection),
        compileFilter(ast.right, activeVersionByCollection),
      )!;

    case "group":
      return compileFilter(ast.expr, activeVersionByCollection);
  }
}

function compileComparison(
  field: string,
  col: SQL,
  op: string,
  value: string | number | boolean | null | ItemIdentity,
): SQL {
  if (op === "?=") {
    return sql`EXISTS (SELECT 1 FROM json_each(${col}) WHERE json_each.value = ${compileValue(field, value)})`;
  }

  if (value === null) {
    if (op === "=") return sql`${col} IS NULL`;
    if (op === "!=") return sql`${col} IS NOT NULL`;
    throw new Error(`Operator '${op}' cannot be used with null`);
  }

  const val = compileValue(field, value);

  switch (op) {
    case "=":
      return eq(col, val);
    case "!=":
      return ne(col, val);
    case ">":
      return gt(col, val);
    case ">=":
      return gte(col, val);
    case "<":
      return lt(col, val);
    case "<=":
      return lte(col, val);
    case "~":
      return like(col, sql`${"%" + (value as string) + "%"}`);
    case "!~":
      return not(like(col, sql`${"%" + (value as string) + "%"}`))!;
    default:
      throw new Error(`Unknown operator: ${op}`);
  }
}
