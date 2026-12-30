import { describe, expect, it } from "bun:test";
import { IntegrationType } from "@contfu/core";
import {
  IdentifierFormat,
  formatIdentifier,
  getIntegrationIdentifierRules,
  isEligibleIdentifierFormat,
  resolveIdentifierFormat,
} from "./identifiers";

describe("identifiers", () => {
  it("restricts Contfu App integrations to TS/JS ergonomic formats", () => {
    const rules = getIntegrationIdentifierRules(IntegrationType.APP);
    expect(rules.defaultFormat).toBe(IdentifierFormat.CamelCase);
    expect(rules.eligible).toEqual([
      IdentifierFormat.CamelCase,
      IdentifierFormat.PascalCase,
      IdentifierFormat.SnakeCase,
    ]);
    expect(isEligibleIdentifierFormat(IntegrationType.APP, IdentifierFormat.TitleCase)).toBe(false);
    expect(isEligibleIdentifierFormat(IntegrationType.APP, IdentifierFormat.KebabCase)).toBe(false);
  });

  it("defaults Notion to TitleCase and allows all formats", () => {
    const rules = getIntegrationIdentifierRules(IntegrationType.NOTION);
    expect(rules.defaultFormat).toBe(IdentifierFormat.TitleCase);
    expect(isEligibleIdentifierFormat(IntegrationType.NOTION, IdentifierFormat.TitleCase)).toBe(
      true,
    );
    expect(isEligibleIdentifierFormat(IntegrationType.NOTION, IdentifierFormat.SnakeCase)).toBe(
      true,
    );
  });

  it("resolves collection override > integration default > integration-type default", () => {
    expect(
      resolveIdentifierFormat({
        integrationType: IntegrationType.APP,
        integrationFormat: IdentifierFormat.SnakeCase,
        collectionFormat: IdentifierFormat.PascalCase,
      }),
    ).toBe(IdentifierFormat.PascalCase);

    // Ignores ineligible override for App
    expect(
      resolveIdentifierFormat({
        integrationType: IntegrationType.APP,
        integrationFormat: IdentifierFormat.TitleCase,
        collectionFormat: IdentifierFormat.KebabCase,
      }),
    ).toBe(IdentifierFormat.CamelCase);
  });

  it("formats strings across conventions and transliterates accents for code formats", () => {
    expect(formatIdentifier("Veröffentlichungsdatum", IdentifierFormat.CamelCase)).toBe(
      "veroeffentlichungsdatum",
    );
    expect(formatIdentifier("published_at", IdentifierFormat.TitleCase)).toBe("Published At");
    expect(formatIdentifier("Published At", IdentifierFormat.SnakeCase)).toBe("published_at");
    expect(formatIdentifier("Published At", IdentifierFormat.PascalCase)).toBe("PublishedAt");
    expect(formatIdentifier("Published At", IdentifierFormat.KebabCase)).toBe("published-at");
    expect(formatIdentifier("2faEnabled", IdentifierFormat.CamelCase)).toBe("field2faEnabled");
    expect(formatIdentifier("$content", IdentifierFormat.SnakeCase)).toBe("$content");
  });
});
