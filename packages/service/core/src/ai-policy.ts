import { defineStringEnum, type EnumValue } from "@contfu/core";

/**
 * All AI-assisted features in Contfu. Every feature obeys:
 * - Deterministic algorithm first, structured AI fallback only
 * - No free-text user prompts
 * - Schema/config/sanitized-error metadata only (never content items)
 */
export const AiFeatureKey = defineStringEnum({
  Mapping: "mapping",
  Filtering: "filtering",
  CollectionDerivation: "collection_derivation",
  AutoRenameDetection: "auto_rename_detection",
  FlowWiring: "flow_wiring",
  EnumValueMapping: "enum_value_mapping",
  I18nDetection: "i18n_detection",
  IncidentDiagnosis: "incident_diagnosis",
});

export type AiFeatureKey = EnumValue<typeof AiFeatureKey>;

export const ALL_AI_FEATURE_KEYS: readonly AiFeatureKey[] = Object.values(AiFeatureKey);

/**
 * Policy configured by an organization or workspace owner/admin.
 * - `allowed: false` forbids the feature (cannot be overridden at lower scopes).
 * - `defaultEnabled` controls whether the feature is on by default when allowed.
 */
export interface AiFeaturePolicy {
  allowed?: boolean;
  defaultEnabled?: boolean;
}

export interface AiPolicySettings {
  allowed?: boolean;
  defaultEnabled?: boolean;
  features?: Partial<Record<AiFeatureKey, AiFeaturePolicy>>;
}

/**
 * Override configured on an integration, collection, or flow.
 * Only effective when the organization & workspace policies allow the feature.
 */
export interface AiScopeOverride {
  enabled?: boolean;
  features?: Partial<Record<AiFeatureKey, boolean>>;
}

export interface ResolvedAiFeaturePolicy {
  feature: AiFeatureKey;
  /** Whether organization & workspace policies permit this feature. */
  allowed: boolean;
  /** Whether the feature is currently enabled at this scope. */
  enabled: boolean;
  /** Which scope determined the `allowed === false` block, if forbidden. */
  forbiddenBy?: "organization" | "workspace";
  /** Which scope determined the effective `enabled` value. */
  source: "default" | "organization" | "workspace" | "integration" | "collection" | "flow";
}

export type ResolvedAiPolicyMap = Record<AiFeatureKey, ResolvedAiFeaturePolicy>;

/**
 * Built-in defaults when no policy or override is set:
 * - Passive features (`auto_rename_detection`) default to `false` (explicit opt-in).
 * - Interactive on-demand features default to `true` (still gated by user GDPR consent).
 */
export function getBuiltInAiFeatureDefault(feature: AiFeatureKey): boolean {
  return feature !== AiFeatureKey.AutoRenameDetection;
}

export function isAiFeatureKey(value: unknown): value is AiFeatureKey {
  return typeof value === "string" && (ALL_AI_FEATURE_KEYS as readonly string[]).includes(value);
}

export interface ResolveAiPolicyInput {
  organization?: AiPolicySettings | null;
  workspace?: AiPolicySettings | null;
  integration?: AiScopeOverride | null;
  collection?: AiScopeOverride | null;
  flow?: AiScopeOverride | null;
}

export function resolveEffectiveAiFeaturePolicy(
  feature: AiFeatureKey,
  input: ResolveAiPolicyInput,
): ResolvedAiFeaturePolicy {
  const org = input.organization ?? undefined;
  const ws = input.workspace ?? undefined;

  if (org?.allowed === false || org?.features?.[feature]?.allowed === false) {
    return {
      feature,
      allowed: false,
      enabled: false,
      forbiddenBy: "organization",
      source: "organization",
    };
  }

  if (ws?.allowed === false || ws?.features?.[feature]?.allowed === false) {
    return {
      feature,
      allowed: false,
      enabled: false,
      forbiddenBy: "workspace",
      source: "workspace",
    };
  }

  // Allowed — resolve enabled state from most-specific scope outward.
  const scopeChain: Array<{
    scope: "flow" | "collection" | "integration";
    override?: AiScopeOverride | null;
  }> = [
    { scope: "flow", override: input.flow },
    { scope: "collection", override: input.collection },
    { scope: "integration", override: input.integration },
  ];

  for (const { scope, override } of scopeChain) {
    if (!override) continue;
    const specific = override.features?.[feature];
    if (typeof specific === "boolean") {
      return { feature, allowed: true, enabled: specific, source: scope };
    }
    if (typeof override.enabled === "boolean") {
      return { feature, allowed: true, enabled: override.enabled, source: scope };
    }
  }

  if (typeof ws?.features?.[feature]?.defaultEnabled === "boolean") {
    return {
      feature,
      allowed: true,
      enabled: ws.features[feature]!.defaultEnabled!,
      source: "workspace",
    };
  }
  if (typeof ws?.defaultEnabled === "boolean") {
    return {
      feature,
      allowed: true,
      enabled: ws.defaultEnabled,
      source: "workspace",
    };
  }

  if (typeof org?.features?.[feature]?.defaultEnabled === "boolean") {
    return {
      feature,
      allowed: true,
      enabled: org.features[feature]!.defaultEnabled!,
      source: "organization",
    };
  }
  if (typeof org?.defaultEnabled === "boolean") {
    return {
      feature,
      allowed: true,
      enabled: org.defaultEnabled,
      source: "organization",
    };
  }

  return {
    feature,
    allowed: true,
    enabled: getBuiltInAiFeatureDefault(feature),
    source: "default",
  };
}

export function resolveEffectiveAiPolicy(input: ResolveAiPolicyInput): ResolvedAiPolicyMap {
  const result = {} as ResolvedAiPolicyMap;
  for (const feature of ALL_AI_FEATURE_KEYS) {
    result[feature] = resolveEffectiveAiFeaturePolicy(feature, input);
  }
  return result;
}
