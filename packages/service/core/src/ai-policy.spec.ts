import { describe, expect, it } from "bun:test";
import {
  AiFeatureKey,
  resolveEffectiveAiFeaturePolicy,
  resolveEffectiveAiPolicy,
} from "./ai-policy";

describe("ai-policy", () => {
  it("defaults interactive features to enabled and passive auto_rename_detection to disabled", () => {
    const resolved = resolveEffectiveAiPolicy({});
    expect(resolved[AiFeatureKey.Mapping]).toEqual({
      feature: AiFeatureKey.Mapping,
      allowed: true,
      enabled: true,
      source: "default",
    });
    expect(resolved[AiFeatureKey.AutoRenameDetection]).toEqual({
      feature: AiFeatureKey.AutoRenameDetection,
      allowed: true,
      enabled: false,
      source: "default",
    });
  });

  it("enforces organization and workspace forbid over lower-scope overrides", () => {
    const orgBlocked = resolveEffectiveAiFeaturePolicy(AiFeatureKey.AutoRenameDetection, {
      organization: { features: { [AiFeatureKey.AutoRenameDetection]: { allowed: false } } },
      flow: { features: { [AiFeatureKey.AutoRenameDetection]: true } },
    });
    expect(orgBlocked.allowed).toBe(false);
    expect(orgBlocked.enabled).toBe(false);
    expect(orgBlocked.forbiddenBy).toBe("organization");

    const wsBlocked = resolveEffectiveAiFeaturePolicy(AiFeatureKey.Mapping, {
      organization: { allowed: true },
      workspace: { allowed: false },
      integration: { enabled: true },
    });
    expect(wsBlocked.allowed).toBe(false);
    expect(wsBlocked.forbiddenBy).toBe("workspace");
  });

  it("lets integration/collection/flow override defaults when allowed", () => {
    const result = resolveEffectiveAiFeaturePolicy(AiFeatureKey.AutoRenameDetection, {
      organization: { allowed: true, defaultEnabled: false },
      workspace: {
        features: { [AiFeatureKey.AutoRenameDetection]: { allowed: true, defaultEnabled: true } },
      },
      collection: { features: { [AiFeatureKey.AutoRenameDetection]: false } },
      flow: { features: { [AiFeatureKey.AutoRenameDetection]: true } },
    });
    expect(result).toEqual({
      feature: AiFeatureKey.AutoRenameDetection,
      allowed: true,
      enabled: true,
      source: "flow",
    });
  });
});
