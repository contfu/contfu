import { defineStringEnum, type EnumValue } from "@contfu/core";

/**
 * Resource areas an API key can be granted access to. The strings are persisted in the
 * Better Auth `permissions` column, so they are a stable textual contract.
 */
export const ApiKeyResource = defineStringEnum({
  COLLECTIONS: "collections",
  FLOWS: "flows",
  COMPONENTS: "components",
  INTEGRATIONS: "integrations",
  INCIDENTS: "incidents",
  DELIVERIES: "deliveries",
  STATUS: "status",
  WORKSPACES: "workspaces",
  ORGANIZATIONS: "organizations",
});
export type ApiKeyResource = EnumValue<typeof ApiKeyResource>;

export const ApiKeyAction = defineStringEnum({
  READ: "read",
  WRITE: "write",
});
export type ApiKeyAction = EnumValue<typeof ApiKeyAction>;

/** Granted actions per resource. A missing resource grants nothing. */
export type ApiKeyPermissions = Partial<Record<ApiKeyResource, ApiKeyAction[]>>;

/**
 * What an authenticated API key may do. `workspaceIds` is `null` for keys that are not
 * restricted to specific workspaces.
 */
export type ApiKeyAccess = {
  permissions: ApiKeyPermissions;
  workspaceIds: number[] | null;
};

export const API_KEY_RESOURCES: readonly {
  key: ApiKeyResource;
  label: string;
  description: string;
}[] = [
  {
    key: ApiKeyResource.COLLECTIONS,
    label: "collections",
    description: "Collections, their schemas and sync operations",
  },
  { key: ApiKeyResource.FLOWS, label: "flows", description: "Flows between collections" },
  {
    key: ApiKeyResource.COMPONENTS,
    label: "components",
    description: "Reusable content components",
  },
  {
    key: ApiKeyResource.INTEGRATIONS,
    label: "integrations",
    description: "Integrations, including their credentials and push keys",
  },
  {
    key: ApiKeyResource.INCIDENTS,
    label: "incidents",
    description: "Incident review and resolution",
  },
  {
    key: ApiKeyResource.DELIVERIES,
    label: "deliveries",
    description: "Failed target deliveries and their retries",
  },
  { key: ApiKeyResource.STATUS, label: "status", description: "Account and sync status" },
  {
    key: ApiKeyResource.WORKSPACES,
    label: "workspaces",
    description: "Workspace management, members and invitations",
  },
  {
    key: ApiKeyResource.ORGANIZATIONS,
    label: "organizations",
    description: "Organization management, members, invitations and usage",
  },
];

const RESOURCES = new Set<string>(Object.values(ApiKeyResource));
const ACTIONS = new Set<string>(Object.values(ApiKeyAction));

/** Resources that manage the account itself rather than the content of a workspace. */
export const ACCOUNT_LEVEL_API_KEY_RESOURCES: readonly ApiKeyResource[] = [
  ApiKeyResource.WORKSPACES,
  ApiKeyResource.ORGANIZATIONS,
];

const CONTENT_RESOURCES: readonly ApiKeyResource[] = [
  ApiKeyResource.COLLECTIONS,
  ApiKeyResource.FLOWS,
  ApiKeyResource.COMPONENTS,
  ApiKeyResource.INCIDENTS,
  ApiKeyResource.DELIVERIES,
];

function grant(
  resources: readonly ApiKeyResource[],
  actions: readonly ApiKeyAction[],
): ApiKeyPermissions {
  return Object.fromEntries(resources.map((resource) => [resource, [...actions]]));
}

const READ_WRITE = [ApiKeyAction.READ, ApiKeyAction.WRITE] as const;
const READ_ONLY = [ApiKeyAction.READ] as const;

export const ApiKeyPreset = defineStringEnum({
  READ_ONLY: "read-only",
  CONTENT: "content",
  FULL: "full",
});
export type ApiKeyPreset = EnumValue<typeof ApiKeyPreset>;

export const API_KEY_PRESETS: readonly {
  id: ApiKeyPreset;
  label: string;
  description: string;
  permissions: ApiKeyPermissions;
}[] = [
  {
    id: ApiKeyPreset.READ_ONLY,
    label: "read-only",
    description: "View everything, change nothing. Suited to dashboards and type generation.",
    permissions: grant(Object.values(ApiKeyResource), READ_ONLY),
  },
  {
    id: ApiKeyPreset.CONTENT,
    label: "content management",
    description:
      "Manage collections, flows and components. Integration credentials, workspaces and organizations stay read-only.",
    permissions: {
      ...grant(Object.values(ApiKeyResource), READ_ONLY),
      ...grant(CONTENT_RESOURCES, READ_WRITE),
    },
  },
  {
    id: ApiKeyPreset.FULL,
    label: "full access",
    description: "Read and write everything the account can, including members and credentials.",
    permissions: grant(Object.values(ApiKeyResource), READ_WRITE),
  },
];

export function isApiKeyResource(value: unknown): value is ApiKeyResource {
  return typeof value === "string" && RESOURCES.has(value);
}

/** Orders actions canonically so equal grants compare equal. */
function canonicalActions(actions: Iterable<ApiKeyAction>): ApiKeyAction[] {
  const set = new Set(actions);
  return [ApiKeyAction.READ, ApiKeyAction.WRITE].filter((action) => set.has(action));
}

/**
 * Validates permissions supplied by a client. Returns `null` for unknown resources or actions,
 * so an unrecognized grant is rejected instead of silently narrowed.
 */
export function parseApiKeyPermissions(value: unknown): ApiKeyPermissions | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const permissions: ApiKeyPermissions = {};
  for (const [resource, actions] of Object.entries(value)) {
    if (!isApiKeyResource(resource) || !Array.isArray(actions)) return null;
    if (!actions.every((action) => typeof action === "string" && ACTIONS.has(action))) return null;
    const canonical = canonicalActions(actions as ApiKeyAction[]);
    if (canonical.length > 0) permissions[resource] = canonical;
  }
  return permissions;
}

/**
 * Reads permissions as stored by Better Auth (a JSON string or an object). Keys created before
 * resource permissions existed carry `{ api: [...] }`, which applies to every resource.
 */
export function readStoredApiKeyPermissions(stored: unknown): ApiKeyPermissions {
  let value = stored;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return {};
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const record = value as Record<string, unknown>;
  const legacy = Array.isArray(record.api)
    ? canonicalActions(record.api.filter((a): a is ApiKeyAction => ACTIONS.has(a as string)))
    : [];
  const permissions: ApiKeyPermissions = {};
  for (const resource of Object.values(ApiKeyResource)) {
    const actions = Array.isArray(record[resource])
      ? canonicalActions(
          (record[resource] as unknown[]).filter((a): a is ApiKeyAction =>
            ACTIONS.has(a as string),
          ),
        )
      : [];
    const merged = canonicalActions([...legacy, ...actions]);
    if (merged.length > 0) permissions[resource] = merged;
  }
  return permissions;
}

export function apiKeyAllows(
  permissions: ApiKeyPermissions,
  resource: ApiKeyResource,
  action: ApiKeyAction,
): boolean {
  return permissions[resource]?.includes(action) ?? false;
}

/** Identifies which preset a grant equals, or `"custom"` when it matches none. */
export function matchApiKeyPreset(permissions: ApiKeyPermissions): ApiKeyPreset | "custom" {
  const normalized = readStoredApiKeyPermissions(permissions);
  const key = (value: ApiKeyPermissions) =>
    Object.values(ApiKeyResource)
      .map((resource) => value[resource]?.join(",") ?? "")
      .join("|");
  const target = key(normalized);
  return API_KEY_PRESETS.find((preset) => key(preset.permissions) === target)?.id ?? "custom";
}

/** Reads the workspace restriction from key metadata. `null` means unrestricted. */
export function readApiKeyWorkspaceIds(metadata: unknown): number[] | null {
  let value = metadata;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== "object") return null;
  const ids = (value as { workspaceIds?: unknown }).workspaceIds;
  if (!Array.isArray(ids)) return null;
  // A malformed restriction must never widen access: keep only valid ids, which may leave the
  // key restricted to no workspace at all.
  return ids.filter((id): id is number => Number.isInteger(id));
}

/** An API key must grant something and, when workspace-restricted, at least one workspace. */
export function isUsableApiKeyAccess(
  permissions: ApiKeyPermissions,
  workspaceIds: readonly unknown[] | null,
): boolean {
  return (
    Object.values(permissions).some((actions) => actions && actions.length > 0) &&
    (workspaceIds === null || workspaceIds.length > 0)
  );
}
