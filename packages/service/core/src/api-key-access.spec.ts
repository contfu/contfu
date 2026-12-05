import { describe, expect, test } from "bun:test";
import {
  API_KEY_PRESETS,
  ApiKeyAction,
  ApiKeyPreset,
  ApiKeyResource,
  apiKeyAllows,
  isUsableApiKeyAccess,
  matchApiKeyPreset,
  parseApiKeyPermissions,
  readApiKeyWorkspaceIds,
  readStoredApiKeyPermissions,
} from "./api-key-access";

const preset = (id: ApiKeyPreset) => API_KEY_PRESETS.find((item) => item.id === id)!.permissions;

describe("API key presets", () => {
  test("read-only grants read on every resource and nothing else", () => {
    for (const resource of Object.values(ApiKeyResource)) {
      expect(preset(ApiKeyPreset.READ_ONLY)[resource]).toEqual([ApiKeyAction.READ]);
    }
  });

  test("content management keeps credentials and account management read-only", () => {
    const permissions = preset(ApiKeyPreset.CONTENT);
    expect(apiKeyAllows(permissions, ApiKeyResource.COLLECTIONS, ApiKeyAction.WRITE)).toBe(true);
    expect(apiKeyAllows(permissions, ApiKeyResource.INTEGRATIONS, ApiKeyAction.READ)).toBe(true);
    expect(apiKeyAllows(permissions, ApiKeyResource.INTEGRATIONS, ApiKeyAction.WRITE)).toBe(false);
    expect(apiKeyAllows(permissions, ApiKeyResource.ORGANIZATIONS, ApiKeyAction.WRITE)).toBe(false);
    expect(apiKeyAllows(permissions, ApiKeyResource.WORKSPACES, ApiKeyAction.WRITE)).toBe(false);
  });

  test("every preset is recognized and edits turn it into custom", () => {
    for (const { id, permissions } of API_KEY_PRESETS) {
      expect(matchApiKeyPreset(permissions)).toBe(id);
    }
    expect(matchApiKeyPreset({ ...preset(ApiKeyPreset.FULL), flows: [ApiKeyAction.READ] })).toBe(
      "custom",
    );
  });
});

describe("readStoredApiKeyPermissions", () => {
  test("expands legacy api permissions to every resource", () => {
    expect(matchApiKeyPreset(readStoredApiKeyPermissions({ api: ["read", "write"] }))).toBe(
      ApiKeyPreset.FULL,
    );
    expect(matchApiKeyPreset(readStoredApiKeyPermissions('{"api":["read"]}'))).toBe(
      ApiKeyPreset.READ_ONLY,
    );
  });

  test("grants nothing for missing, malformed or unknown permissions", () => {
    for (const stored of [null, undefined, "not json", [], { unknown: ["write"] }]) {
      expect(readStoredApiKeyPermissions(stored)).toEqual({});
    }
  });

  test("ignores unknown actions", () => {
    expect(readStoredApiKeyPermissions({ flows: ["read", "delete"] })).toEqual({
      flows: [ApiKeyAction.READ],
    });
  });
});

describe("parseApiKeyPermissions", () => {
  test("accepts known resources and actions, dropping empty entries", () => {
    expect(parseApiKeyPermissions({ flows: ["write", "read"], incidents: [] })).toEqual({
      flows: [ApiKeyAction.READ, ApiKeyAction.WRITE],
    });
  });

  test.each([
    ["unknown resource", { secrets: ["read"] }],
    ["unknown action", { flows: ["admin"] }],
    ["non-array actions", { flows: "read" }],
    ["legacy api key", { api: ["read"] }],
    ["array", []],
    ["null", null],
  ])("rejects %s", (_name, value) => {
    expect(parseApiKeyPermissions(value)).toBeNull();
  });
});

describe("readApiKeyWorkspaceIds", () => {
  test("treats keys without a restriction as unrestricted", () => {
    expect(readApiKeyWorkspaceIds(null)).toBeNull();
    expect(readApiKeyWorkspaceIds({})).toBeNull();
    expect(readApiKeyWorkspaceIds("not json")).toBeNull();
  });

  test("reads ids from objects and JSON strings", () => {
    expect(readApiKeyWorkspaceIds({ workspaceIds: [1, 2] })).toEqual([1, 2]);
    expect(readApiKeyWorkspaceIds('{"workspaceIds":[3]}')).toEqual([3]);
  });

  test("a malformed restriction never widens access", () => {
    expect(readApiKeyWorkspaceIds({ workspaceIds: ["1", null] })).toEqual([]);
  });
});

describe("isUsableApiKeyAccess", () => {
  test("requires some permission and a non-empty workspace list when restricted", () => {
    expect(isUsableApiKeyAccess(preset(ApiKeyPreset.FULL), null)).toBe(true);
    expect(isUsableApiKeyAccess(preset(ApiKeyPreset.FULL), ["w"])).toBe(true);
    expect(isUsableApiKeyAccess(preset(ApiKeyPreset.FULL), [])).toBe(false);
    expect(isUsableApiKeyAccess({}, null)).toBe(false);
  });
});
