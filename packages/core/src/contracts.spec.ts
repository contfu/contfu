import { describe, expect, test } from "bun:test";
import {
  defineContract,
  isBreakingSchemaChange,
  isContfuContract,
  parseContractHeader,
  serializeContractHeader,
} from "./contracts";
import { PropertyType } from "./schemas";

describe("contracts", () => {
  test("defineContract normalizes keys and freezes", () => {
    const contract = defineContract<{ b: { title: string }; a: { slug: string } }>({
      b: 2,
      a: 1,
    });
    expect(Object.keys(contract.collections)).toEqual(["a", "b"]);
    expect(contract.collections).toEqual({ a: 1, b: 2 });
    expect(Object.isFrozen(contract)).toBe(true);
    expect(Object.isFrozen(contract.collections)).toBe(true);
    expect(isContfuContract(contract)).toBe(true);
  });

  test("serializeContractHeader and parseContractHeader round-trip", () => {
    const raw = serializeContractHeader({ posts: 3, authors: 1 });
    expect(raw).toBe('{"authors":1,"posts":3}');
    expect(parseContractHeader(raw)).toEqual({ authors: 1, posts: 3 });
    expect(parseContractHeader("not-json")).toBeUndefined();
    expect(parseContractHeader('{"posts":0}')).toBeUndefined();
    expect(parseContractHeader('{"posts":1.5}')).toBeUndefined();
    expect(parseContractHeader("[1,2]")).toBeUndefined();
    expect(parseContractHeader('{"__proto__":1}')).toBeUndefined();
  });

  describe("isBreakingSchemaChange", () => {
    test("initial schema population is never breaking", () => {
      expect(isBreakingSchemaChange({}, { title: PropertyType.STRING })).toBe(false);
    });

    test("additive changes are safe", () => {
      const prev = {
        title: PropertyType.STRING,
        subtitle: PropertyType.STRING | PropertyType.OPTIONAL,
        mixed: PropertyType.STRING | PropertyType.NUMBER,
      };
      expect(
        isBreakingSchemaChange(prev, {
          ...prev,
          // Adding new properties (optional or required) does not break readers
          excerpt: PropertyType.STRING | PropertyType.OPTIONAL,
          views: PropertyType.NUMBER,
          // Optional -> required is safe for readers
          subtitle: PropertyType.STRING,
          // Narrowing union to subset is safe for readers
          mixed: PropertyType.STRING,
        }),
      ).toBe(false);
    });

    test("removing or renaming a property is breaking", () => {
      expect(
        isBreakingSchemaChange(
          { title: PropertyType.STRING, summary: PropertyType.STRING },
          { title: PropertyType.STRING, description: PropertyType.STRING },
        ),
      ).toBe(true);
    });

    test("required -> optional is breaking", () => {
      expect(
        isBreakingSchemaChange(
          { title: PropertyType.STRING },
          { title: PropertyType.STRING | PropertyType.OPTIONAL },
        ),
      ).toBe(true);
    });

    test("incompatible type change or widening union is breaking", () => {
      expect(
        isBreakingSchemaChange({ views: PropertyType.NUMBER }, { views: PropertyType.STRING }),
      ).toBe(true);
      expect(
        isBreakingSchemaChange(
          { views: PropertyType.NUMBER },
          { views: PropertyType.NUMBER | PropertyType.STRING },
        ),
      ).toBe(true);
    });

    test("toggling localization is breaking", () => {
      const schema = { title: PropertyType.STRING };
      expect(
        isBreakingSchemaChange(schema, schema, {
          previousI18n: { localized: false, locales: [] },
          nextI18n: { localized: true, locales: ["en", "de"] },
        }),
      ).toBe(true);
    });

    test("narrowing enum values is safe while adding new enum values is breaking", () => {
      expect(
        isBreakingSchemaChange(
          { status: [PropertyType.ENUM, ["draft", "published"]] },
          { status: [PropertyType.ENUM, ["published"]] },
        ),
      ).toBe(false);
      expect(
        isBreakingSchemaChange(
          { status: [PropertyType.ENUM, ["draft", "published"]] },
          { status: [PropertyType.ENUM, ["draft", "published", "archived"]] },
        ),
      ).toBe(true);
    });

    test("identical schema containing $content: 0 is not breaking", () => {
      const schema = {
        key: PropertyType.STRING | PropertyType.OPTIONAL,
        de: PropertyType.STRING | PropertyType.OPTIONAL,
        en: PropertyType.STRING | PropertyType.OPTIONAL,
        $content: 0,
        $createdAt: PropertyType.DATE,
      };
      expect(isBreakingSchemaChange(schema, schema)).toBe(false);
    });

    test("transitioning a typed property to empty base type 0 is still breaking", () => {
      expect(isBreakingSchemaChange({ title: PropertyType.STRING }, { title: 0 })).toBe(true);
    });

    test("multi-schema component prop breaking changes are detected", () => {
      const schema = { title: PropertyType.STRING };
      expect(
        isBreakingSchemaChange(schema, schema, {
          previousComponents: [{ name: "hero", props: [{ heading: PropertyType.STRING }] }],
          nextComponents: [
            {
              name: "hero",
              props: [{ heading: PropertyType.STRING }, { heading: PropertyType.NUMBER }],
            },
          ],
        }),
      ).toBe(true);
    });
  });
});
