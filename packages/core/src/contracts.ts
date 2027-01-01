import type { EffectiveCollectionI18nConfig } from "./i18n";
import {
  PropertyType,
  propertyTypeBase,
  schemaEnumValues,
  schemaType,
  type CollectionSchema,
  type ComponentSchema,
} from "./schemas";

/** HTTP / WebSocket header carrying the consumer's active collection version contract. */
export const CONTFU_CONTRACT_HEADER = "X-Contfu-Contract";

/** Map of collection name -> positive integer schema version. */
export type ContractVersionMap = Record<string, number>;

/**
 * Typed contract token generated alongside `ContfuCollections`.
 * Passing it to `contfu({ contract })` or `contfuClient(url, key, { contract })`
 * infers `CMap` and pins reads to those exact collection versions.
 */
export type ContfuContract<CMap = unknown> = {
  readonly collections: Readonly<ContractVersionMap>;
  /** Phantom type carrier for TypeScript inference (always undefined at runtime). */
  readonly _types?: CMap;
};

/** Create an immutable typed contract token for a set of collection schema versions. */
export function defineContract<CMap>(
  collections: Readonly<ContractVersionMap>,
): ContfuContract<CMap> {
  const normalized: ContractVersionMap = {};
  for (const key of Object.keys(collections).sort()) {
    const version = collections[key];
    if (isValidSchemaVersion(version)) {
      normalized[key] = version;
    }
  }
  return Object.freeze({
    collections: Object.freeze(normalized),
  });
}

export function isValidSchemaVersion(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1;
}

export function isContfuContract(value: unknown): value is ContfuContract {
  if (!value || typeof value !== "object") return false;
  const collections = (value as { collections?: unknown }).collections;
  if (!collections || typeof collections !== "object" || Array.isArray(collections)) return false;
  return Object.values(collections).every(isValidSchemaVersion);
}

/** Serialize a collection version map into a canonical header value. */
export function serializeContractHeader(collections: Readonly<ContractVersionMap>): string {
  const sorted: ContractVersionMap = {};
  for (const key of Object.keys(collections).sort()) {
    const version = collections[key];
    if (isValidSchemaVersion(version)) {
      sorted[key] = version;
    }
  }
  return JSON.stringify(sorted);
}

const MAX_CONTRACT_HEADER_BYTES = 16_384;

/** Parse and validate a `X-Contfu-Contract` header or query parameter value. */
export function parseContractHeader(
  raw: string | null | undefined,
): ContractVersionMap | undefined {
  if (!raw || raw.length > MAX_CONTRACT_HEADER_BYTES) return undefined;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return undefined;
    const result: ContractVersionMap = Object.create(null) as ContractVersionMap;
    for (const [key, value] of Object.entries(parsed)) {
      if (
        !key ||
        key === "__proto__" ||
        key === "constructor" ||
        key === "prototype" ||
        !isValidSchemaVersion(value)
      ) {
        return undefined;
      }
      result[key] = value;
    }
    return { ...result };
  } catch {
    return undefined;
  }
}

export type SchemaCompatibilityOptions = {
  previousI18n?: EffectiveCollectionI18nConfig | null;
  nextI18n?: EffectiveCollectionI18nConfig | null;
  previousComponents?: ComponentSchema[] | null;
  nextComponents?: ComponentSchema[] | null;
};

/**
 * Determine whether transitioning a target collection from `previous` to `next`
 * is a breaking change for existing read consumers (covariant reader compatibility).
 *
 * Additive-safe (returns `false`):
 * - Initial schema population (`previous` is empty)
 * - Adding new properties (existing consumers do not read them)
 * - Narrowing optional -> required (existing consumers already handle `undefined`)
 * - Narrowing a union type to a non-empty subset of previous base types
 * - Adding or keeping enum values compatible with previous enum constraints
 *
 * Breaking (returns `true`):
 * - Removing or renaming any existing property
 * - Widening required -> optional (existing consumers expect a non-undefined value)
 * - Introducing a base `PropertyType` bit not previously present on an existing property
 * - Toggling collection localization (`i18n.localized`)
 * - Removing a component definition or breaking a component's prop schema
 */
export function isBreakingSchemaChange(
  previous: CollectionSchema,
  next: CollectionSchema,
  options: SchemaCompatibilityOptions = {},
): boolean {
  const prevKeys = Object.keys(previous);
  // Initial schema population for a brand-new collection should remain v1.
  if (prevKeys.length === 0) return false;

  if (
    options.previousI18n !== undefined &&
    options.nextI18n !== undefined &&
    Boolean(options.previousI18n?.localized) !== Boolean(options.nextI18n?.localized)
  ) {
    return true;
  }

  for (const key of prevKeys) {
    if (!Object.hasOwn(next, key)) return true;

    const prevVal = previous[key];
    const nextVal = next[key];
    const prevType = schemaType(prevVal);
    const nextType = schemaType(nextVal);

    const prevOptional = (prevType & PropertyType.OPTIONAL) !== 0;
    const nextOptional = (nextType & PropertyType.OPTIONAL) !== 0;
    // Required -> optional breaks readers that assume the property is always present.
    if (!prevOptional && nextOptional) return true;

    const prevBase = propertyTypeBase(prevType) & ~PropertyType.OPTIONAL;
    const nextBase = propertyTypeBase(nextType) & ~PropertyType.OPTIONAL;
    // Any newly introduced base type bit (or losing a non-empty base type) breaks readers.
    // Properties whose base type is 0 on both sides (e.g. `$content: 0`) are unchanged.
    if ((nextBase === 0 && prevBase !== 0) || (nextBase & ~prevBase) !== 0) return true;

    const prevEnums = schemaEnumValues(prevVal);
    const nextEnums = schemaEnumValues(nextVal);
    if ((prevBase & (PropertyType.ENUM | PropertyType.ENUMS)) !== 0 && prevEnums?.length) {
      if (!nextEnums || nextEnums.length === 0) {
        // Narrowed enum widened to unconstrained string can break exhaustive readers.
        return true;
      }
      const prevSet = new Set(prevEnums);
      if (nextEnums.some((val) => !prevSet.has(val))) {
        // Introducing an enum value outside the previous union widens the type.
        return true;
      }
    }
  }

  if (options.previousComponents && options.nextComponents) {
    const nextByName = new Map(options.nextComponents.map((c) => [c.name, c]));
    for (const prevComp of options.previousComponents) {
      const nextComp = nextByName.get(prevComp.name);
      if (!nextComp) return true;
      const prevSchemas = Array.isArray(prevComp.props) ? prevComp.props : [prevComp.props];
      const nextSchemas = Array.isArray(nextComp.props) ? nextComp.props : [nextComp.props];
      if (
        nextSchemas.some(
          (nextSchema) =>
            !prevSchemas.some((prevSchema) => !isBreakingSchemaChange(prevSchema, nextSchema)),
        )
      ) {
        return true;
      }
    }
  }

  return false;
}
