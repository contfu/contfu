import { describe, expect, it } from "bun:test";
import { PropertyType, generateApplicationIntegrationTypes } from "./schemas";

describe("component block type generation", () => {
  it("retains only an opaque structural placeholder for a still-referenced removed definition", () => {
    const components = [{ name: "devHero", props: { text: PropertyType.STRING } }];
    const out = generateApplicationIntegrationTypes([
      {
        name: "pages",
        displayName: "Pages",
        schema: { body: [PropertyType.BLOCK, ["hero"]] },
        components,
      },
    ]);
    expect(components.map((component) => component.name)).toEqual(["devHero"]);
    expect(out).toContain(
      'export type HeroComponent = ["x", "hero", Record<string, any>, Block[]];',
    );
    expect(out).toContain("DevHeroComponent");
    expect(out).not.toContain("title: string");
  });
  it("collapses equal component prop schemas and unions differing schemas", () => {
    const out = generateApplicationIntegrationTypes([
      {
        name: "pages",
        displayName: "Pages",
        schema: { body: [PropertyType.BLOCK, ["hero"]] },
        components: [
          { name: "hero", props: { title: PropertyType.STRING } },
          { name: "hero", props: { title: PropertyType.STRING } },
          { name: "hero", props: { image: PropertyType.FILE } },
        ],
      },
    ]);

    expect(out).toContain('import type { Block, FileMetadata } from "@contfu/core";');
    expect(out).toContain(
      'export type HeroComponent = ["x", "hero", { title: string } | { image: FileMetadata }, Block[]];',
    );
    expect(out).toContain("body: (HeroComponent)[];");
  });
});
