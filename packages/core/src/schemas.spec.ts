import { describe, expect, it } from "bun:test";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  generateTypeScript,
  generateApplicationIntegrationTypes,
  PROPERTY_TYPE_MASK,
  PropertyType,
  propertyTypeBase,
  propertyTypeMetadata,
  schemaType,
  schemaEnumValues,
  mergeSchemaValues,
  type CollectionSchema,
} from "./schemas";

/**
 * Write generated TS code + assertion lines to a temp file
 * and run tsc --noEmit to verify it compiles.
 */
async function assertCompiles(code: string, description?: string): Promise<void> {
  const file = join(tmpdir(), `contfu-type-check-${Date.now()}.ts`);
  await Bun.write(file, code);
  try {
    const proc =
      await Bun.$`bunx tsc --noEmit --ignoreConfig --strict --target ESNext --moduleResolution bundler ${file}`.quiet();
    if (proc.exitCode !== 0) {
      throw new Error(
        `Type check failed${description ? ` (${description})` : ""}:\n${proc.stderr.toString()}`,
      );
    }
  } finally {
    if (await Bun.file(file).exists()) await Bun.$`rm ${file}`.quiet();
  }
}

/** Expect tsc to fail on the given code (negative type test). */
async function assertDoesNotCompile(code: string): Promise<void> {
  const file = join(tmpdir(), `contfu-type-check-${Date.now()}.ts`);
  await Bun.write(file, code);
  try {
    const proc =
      await Bun.$`bunx tsc --noEmit --ignoreConfig --strict --target ESNext --moduleResolution bundler ${file}`.quiet();
    if (proc.exitCode === 0) {
      throw new Error("Expected type check to fail, but it succeeded");
    }
  } catch {
    // expected
  } finally {
    if (await Bun.file(file).exists()) await Bun.$`rm ${file}`.quiet();
  }
}

describe("PropertyType flags", () => {
  it("exposes OBJECT at the persisted JSON bit without a JSON alias", () => {
    expect(PropertyType.OBJECT as number).toBe(16384);
    expect(Object.hasOwn(PropertyType, "JSON")).toBe(false);
  });

  it("allocates exact numeric types after PLAINDATE", () => {
    expect(PropertyType.PLAINDATE as number).toBe(1 << 17);
    expect(PropertyType.BIGINT as number).toBe(1 << 18);
    expect(PropertyType.DECIMAL as number).toBe(1 << 19);
    expect(PROPERTY_TYPE_MASK).toBe((1 << 20) - 1);
    expect(propertyTypeBase(PropertyType.PLAINDATE | PropertyType.IDENTITY)).toBe(
      PropertyType.PLAINDATE,
    );
  });

  it("keeps metadata outside base types", () => {
    expect(propertyTypeBase(PropertyType.LOCALE)).toBe(0);
    const type =
      PropertyType.STRING | PropertyType.LOCALE | PropertyType.IDENTITY | PropertyType.UPDATED_AT;
    expect(propertyTypeBase(type)).toBe(PropertyType.STRING);
    expect(propertyTypeMetadata(type)).toBe(
      PropertyType.LOCALE | PropertyType.IDENTITY | PropertyType.UPDATED_AT,
    );
  });
});

describe("generateTypeScript", () => {
  it("renders plain dates as public ISO strings in singleton and union schemas", () => {
    const ts = generateTypeScript([
      {
        name: "posts",
        displayName: "Posts",
        schema: {
          publishDate: PropertyType.PLAINDATE,
          flexible: PropertyType.PLAINDATE | PropertyType.NUMBER,
        },
      },
    ]);
    expect(ts).toContain("publishDate: string;");
    expect(ts).toContain("flexible: number | string;");
  });

  it("renders exact numeric values as JSON-safe strings", () => {
    const ts = generateTypeScript([
      {
        name: "ledger",
        displayName: "Ledger",
        schema: { id: PropertyType.BIGINT, price: PropertyType.DECIMAL },
      },
    ]);
    expect(ts).toContain("id: string;");
    expect(ts).toContain("price: string;");
  });

  it("renders locale properties as strings", () => {
    const ts = generateTypeScript([
      {
        name: "posts",
        displayName: "Posts",
        schema: { locale: PropertyType.STRING | PropertyType.LOCALE },
      },
    ]);
    expect(ts).toContain("locale: string;");
  });

  it("generates TypeScript unions for schema type bitmasks", () => {
    const ts = generateTypeScript([
      {
        name: "tasks",
        displayName: "Tasks",
        schema: {
          computed:
            PropertyType.STRING | PropertyType.NUMBER | PropertyType.BOOLEAN | PropertyType.DATE,
          summary:
            PropertyType.STRING | PropertyType.STRINGS | PropertyType.NUMBER | PropertyType.NUMBERS,
        },
      },
    ]);

    expect(ts).toContain("computed: string | number | boolean;");
    expect(ts).toContain("summary: string | string[] | number | number[];");
  });

  it("generates identity for REF without refTargets", () => {
    const ts = generateTypeScript([
      { name: "blogPosts", displayName: "Blog Posts", schema: { author: PropertyType.REF } },
    ]);
    expect(ts).toContain("author: [collection: string, id: number] | string;");
  });

  it("generates interface name for REF with single target", () => {
    const ts = generateTypeScript([
      {
        name: "blogPosts",
        displayName: "Blog Posts",
        schema: { author: PropertyType.REF },
        refTargets: { author: ["authors"] },
      },
    ]);
    expect(ts).toContain("author: [collection: string, id: number] | string;");
  });

  it("generates union for REF with multiple targets", () => {
    const ts = generateTypeScript([
      {
        name: "blogPosts",
        displayName: "Blog Posts",
        schema: { author: PropertyType.REF },
        refTargets: { author: ["authors", "editors"] },
      },
      { name: "authors", displayName: "Authors", schema: { name: PropertyType.STRING } },
      { name: "editors", displayName: "Editors", schema: { department: PropertyType.STRING } },
    ]);
    expect(ts).toContain("author: Authors | Editors | string;");
  });

  it("generates typed array for REFS with single target", () => {
    const ts = generateTypeScript([
      {
        name: "blogPosts",
        displayName: "Blog Posts",
        schema: { tags: PropertyType.REFS },
        refTargets: { tags: ["tags"] },
      },
    ]);
    expect(ts).toContain("tags: ([collection: string, id: number] | string)[];");
  });

  it("generates union array for REFS with multiple targets", () => {
    const ts = generateTypeScript([
      {
        name: "blogPosts",
        displayName: "Blog Posts",
        schema: { related: PropertyType.REFS },
        refTargets: { related: ["articles", "videos"] },
      },
      { name: "articles", displayName: "Articles", schema: { title: PropertyType.STRING } },
      { name: "videos", displayName: "Videos", schema: { duration: PropertyType.NUMBER } },
    ]);
    expect(ts).toContain("related: (Articles | Videos | string)[];");
  });

  it("generates enum union for ENUM with values", () => {
    const ts = generateTypeScript([
      {
        name: "posts",
        displayName: "Posts",
        schema: { status: [PropertyType.ENUM, ["draft", "published", "archived"]] },
      },
    ]);
    expect(ts).toContain(`status: "draft" | "published" | "archived";`);
  });

  it("generates string for ENUM without values", () => {
    const ts = generateTypeScript([
      { name: "posts", displayName: "Posts", schema: { status: PropertyType.ENUM } },
    ]);
    expect(ts).toContain("status: string;");
  });

  it("renders optional properties with question marks and void when no value type is set", () => {
    const ts = generateTypeScript([
      {
        name: "posts",
        displayName: "Posts",
        schema: { missing: PropertyType.OPTIONAL },
      },
    ]);
    expect(ts).toContain("missing?: void;");
  });

  it("generates enum array for ENUMS with values", () => {
    const ts = generateTypeScript([
      {
        name: "posts",
        displayName: "Posts",
        schema: { tags: [PropertyType.ENUMS, ["a", "b"]] },
      },
    ]);
    expect(ts).toContain(`tags: ("a" | "b")[];`);
  });

  it("generates string[] for ENUMS without values", () => {
    const ts = generateTypeScript([
      { name: "posts", displayName: "Posts", schema: { tags: PropertyType.ENUMS } },
    ]);
    expect(ts).toContain("tags: string[];");
  });

  it("generates Block[] for BLOCK", () => {
    const ts = generateTypeScript([
      { name: "posts", displayName: "Posts", schema: { body: PropertyType.BLOCK } },
    ]);
    expect(ts).toContain('import type { Block } from "@contfu/core";');
    expect(ts).toContain("body: Block[];");
  });

  it("imports Block for optional BLOCK bitmasks", () => {
    const ts = generateTypeScript([
      {
        name: "posts",
        displayName: "Posts",
        schema: { body: PropertyType.BLOCK | PropertyType.OPTIONAL },
      },
    ]);
    expect(ts).toContain('import type { Block } from "@contfu/core";');
    expect(ts).toContain("body?: Block[];");
  });

  it("generates Color imports for COLOR fields and bitmasks", () => {
    const ts = generateTypeScript([
      {
        name: "themes",
        displayName: "Themes",
        schema: {
          accent: PropertyType.COLOR,
          token: PropertyType.COLOR | PropertyType.STRING,
        },
      },
    ]);

    expect(ts).toContain('import type { Color } from "@contfu/core";');
    expect(ts).toContain("accent: Color;");
    expect(ts).toContain("token: string | Color;");
  });

  it("generates identities for REFS without refTargets", () => {
    const ts = generateTypeScript([
      { name: "blogPosts", displayName: "Blog Posts", schema: { tags: PropertyType.REFS } },
    ]);
    expect(ts).toContain("tags: ([collection: string, id: number] | string)[];");
  });

  it("generates FileMetadata for FILE", () => {
    const ts = generateTypeScript([
      { name: "assets", displayName: "Assets", schema: { hero: PropertyType.FILE } },
    ]);
    expect(ts).toContain('import type { FileMetadata } from "@contfu/core";');
    expect(ts).toContain("hero: FileMetadata;");
  });

  it("generates FileMetadata[] for FILES", () => {
    const ts = generateTypeScript([
      { name: "assets", displayName: "Assets", schema: { gallery: PropertyType.FILES } },
    ]);
    expect(ts).toContain('import type { FileMetadata } from "@contfu/core";');
    expect(ts).toContain("gallery: FileMetadata[];");
  });

  it("generates a string and FileMetadata union for mixed icon values", () => {
    const ts = generateTypeScript([
      {
        name: "pages",
        displayName: "Pages",
        schema: { icon: PropertyType.FILE | PropertyType.STRING | PropertyType.OPTIONAL },
      },
    ]);

    expect(ts).toContain('import type { FileMetadata } from "@contfu/core";');
    expect(ts).toContain("icon?: string | FileMetadata;");
  });

  it("generates any for OBJECT", () => {
    const ts = generateTypeScript([
      { name: "assets", displayName: "Assets", schema: { metadata: PropertyType.OBJECT } },
    ]);
    expect(ts).toContain("metadata: any;");
  });

  it("generates GeoPoint for GEOPOINT", () => {
    const ts = generateTypeScript([
      { name: "venues", displayName: "Venues", schema: { location: PropertyType.GEOPOINT } },
    ]);
    expect(ts).toContain('import type { GeoPoint } from "@contfu/core";');
    expect(ts).toContain("location: GeoPoint;");
  });

  it("generates typed component blocks from BLOCK schema metadata", () => {
    const ts = generateTypeScript([
      {
        name: "posts",
        displayName: "Posts",
        schema: { body: [PropertyType.BLOCK, ["shared.seo", "shared.hero"]] },
      },
    ]);
    expect(ts).toContain(
      'export type SharedSeoComponent = ["x", "shared.seo", Record<string, any>, Block[]];',
    );
    expect(ts).toContain(
      'export type SharedHeroComponent = ["x", "shared.hero", Record<string, any>, Block[]];',
    );
    expect(ts).toContain("body: (SharedSeoComponent | SharedHeroComponent)[];");
  });

  it("generates typed component blocks from optional BLOCK schema metadata", () => {
    const ts = generateTypeScript([
      {
        name: "posts",
        displayName: "Posts",
        schema: { body: [PropertyType.BLOCK | PropertyType.OPTIONAL, ["shared.hero"]] },
      },
    ]);
    expect(ts).toContain(
      'export type SharedHeroComponent = ["x", "shared.hero", Record<string, any>, Block[]];',
    );
    expect(ts).toContain("body?: (SharedHeroComponent)[];");
  });

  it("generates different component block unions per dynamic-zone field", () => {
    const ts = generateTypeScript([
      {
        name: "pages",
        displayName: "Pages",
        schema: {
          heroZone: [PropertyType.BLOCK, ["hero", "callToAction"]],
          sidebarZone: [PropertyType.BLOCK, ["teaser"]],
          seo: [PropertyType.BLOCK, ["seo"]],
        },
        components: [
          { name: "hero", props: { title: PropertyType.STRING } },
          { name: "callToAction", props: { label: PropertyType.STRING } },
          { name: "teaser", props: { eyebrow: PropertyType.STRING } },
          { name: "seo", props: { metaTitle: PropertyType.STRING } },
        ],
      },
    ]);

    expect(ts).toContain("heroZone: (HeroComponent | CallToActionComponent)[];");
    expect(ts).toContain("sidebarZone: (TeaserComponent)[];");
    expect(ts).toContain("seo: (SeoComponent)[];");
    expect(ts).toContain('export type HeroComponent = ["x", "hero", { title: string }, Block[]];');
  });
});

describe("generateApplicationIntegrationTypes", () => {
  it("quotes collection names that are not identifiers", () => {
    const ts = generateApplicationIntegrationTypes([
      {
        name: "Test Consumer",
        displayName: "Test Consumer",
        schema: { title: PropertyType.STRING },
      },
    ]);

    expect(ts).toContain('  "Test Consumer": {');
  });

  it("imports Color for custom block props", () => {
    const ts = generateApplicationIntegrationTypes([
      {
        name: "pages",
        displayName: "Pages",
        schema: { body: [PropertyType.BLOCK, ["hero"]] },
        components: [{ name: "hero", props: { background: PropertyType.COLOR } }],
      },
    ]);

    expect(ts).toContain('import type { Block, Color } from "@contfu/core";');
    expect(ts).toContain(
      'export type HeroComponent = ["x", "hero", { background: Color }, Block[]];',
    );
  });

  it("uses self-referencing lookup for refTargets", () => {
    const ts = generateApplicationIntegrationTypes([
      {
        name: "blogPosts",
        displayName: "Blog Posts",
        schema: { author: PropertyType.REF },
        refTargets: { author: ["authors"] },
      },
    ]);
    expect(ts).toContain("author: [collection: string, id: number] | string;");
  });

  it("uses lookup union for multiple targets", () => {
    const ts = generateApplicationIntegrationTypes([
      {
        name: "blogPosts",
        displayName: "Blog Posts",
        schema: { creator: PropertyType.REF, related: PropertyType.REFS },
        refTargets: { creator: ["authors", "editors"], related: ["authors", "editors"] },
      },
      { name: "authors", displayName: "Authors", schema: { name: PropertyType.STRING } },
      { name: "editors", displayName: "Editors", schema: { department: PropertyType.STRING } },
    ]);
    expect(ts).toContain(
      'creator: ContfuCollections["authors"] | ContfuCollections["editors"] | string;',
    );
    expect(ts).toContain(
      'related: (ContfuCollections["authors"] | ContfuCollections["editors"] | string)[];',
    );
  });

  it("uses lookup array for REFS", () => {
    const ts = generateApplicationIntegrationTypes([
      {
        name: "blogPosts",
        displayName: "Blog Posts",
        schema: { tags: PropertyType.REFS },
        refTargets: { tags: ["tags"] },
      },
    ]);
    expect(ts).toContain("tags: ([collection: string, id: number] | string)[];");
  });

  it("imports GeoPoint for collection, inflow, and component block props", () => {
    const ts = generateApplicationIntegrationTypes([
      {
        name: "venues",
        displayName: "Venues",
        schema: { location: PropertyType.GEOPOINT },
        inflowSchemas: [
          { title: PropertyType.STRING },
          { title: PropertyType.STRING, location: PropertyType.GEOPOINT },
        ],
        components: [{ name: "map", props: { center: PropertyType.GEOPOINT } }],
      },
    ]);

    expect(ts).toContain('import type { Block, GeoPoint } from "@contfu/core";');
    expect(ts).toContain('export type MapComponent = ["x", "map", { center: GeoPoint }, Block[]];');
    expect(ts).toContain("location: GeoPoint;");
  });

  it("generates FileMetadata for real-world single and multi-file fields", () => {
    const ts = generateApplicationIntegrationTypes([
      {
        name: "ys1AZB",
        displayName: "Reported Media Collection",
        schema: {
          image: PropertyType.FILES,
          img: PropertyType.FILE,
          cover: PropertyType.FILE,
          icon: PropertyType.FILE,
          file: PropertyType.FILES,
        },
      },
    ]);

    expect(ts).toContain('import type { FileMetadata } from "@contfu/core";');
    expect(ts).toContain("image: FileMetadata[];");
    expect(ts).toContain("img: FileMetadata;");
    expect(ts).toContain("cover: FileMetadata;");
    expect(ts).toContain("icon: FileMetadata;");
    expect(ts).toContain("file: FileMetadata[];");
    expect(ts).not.toContain("image: string[];");
    expect(ts).not.toContain("img: string;");
    expect(ts).not.toContain("cover: string;");
    expect(ts).not.toContain("icon: string;");
    expect(ts).not.toContain("file: string[];");
  });

  it("generates FileMetadata for optional file bitmasks in integration types", () => {
    const ts = generateApplicationIntegrationTypes([
      {
        name: "assets",
        displayName: "Assets",
        schema: {
          cover: PropertyType.FILE | PropertyType.OPTIONAL,
          gallery: PropertyType.FILES | PropertyType.OPTIONAL,
        },
      },
    ]);

    expect(ts).toContain('import type { FileMetadata } from "@contfu/core";');
    expect(ts).toContain("cover?: FileMetadata;");
    expect(ts).toContain("gallery?: FileMetadata[];");
  });
});

describe("generated types compile-time checks", () => {
  for (const generate of [generateTypeScript, generateApplicationIntegrationTypes]) {
    for (const variant of ["empty", "configured", "mixed", "nonlocalized", "inflow"] as const) {
      it(`${generate.name} compiles ${variant} localization`, async () => {
        const localized = variant !== "nonlocalized";
        const collections: import("./schemas").TypeGenerationInput[] = [
          {
            name: "article",
            displayName: "Article",
            schema: { title: PropertyType.STRING },
            i18n: { localized, locales: variant === "configured" ? ["en-US", "de"] : [] },
            ...(variant === "inflow"
              ? { inflowSchemas: [{ title: PropertyType.STRING }, { body: PropertyType.STRING }] }
              : {}),
          },
        ];
        if (variant === "mixed") {
          collections.push({
            name: "tag",
            displayName: "Tag",
            schema: { title: PropertyType.STRING },
            i18n: { localized: true, locales: ["en-US", "de"] },
          });
        }
        const generated = generate(collections);
        if (!localized) {
          expect(generated).not.toContain("Locale");
          await assertCompiles(generated);
        } else if (variant === "configured") {
          expect(generated).toContain('export type Locale = "de" | "en-US";');
          await assertCompiles(
            `${generated}\nconst locale: Locale = "de";\n// @ts-expect-error unconfigured locale\nconst invalid: Locale = "fr";`,
          );
        } else {
          expect(generated).toContain("export type Locale = string;");
          expect(generated).toContain("// Effective locales are not configured");
          expect(generated).toContain("$locale: Locale;");
          await assertCompiles(`${generated}\nconst locale: Locale = "fr";`);
        }
      });
    }
  }

  it("keeps standalone output self-contained and resolves only emitted relation names", async () => {
    const article = {
      name: "article",
      displayName: "Article",
      schema: {
        tags: PropertyType.REFS,
        missing: PropertyType.REF,
        mixed: PropertyType.REFS,
      },
      refTargets: {
        tags: ["relationTag"],
        missing: ["api::missing-tag.missing-tag"],
        mixed: ["relationTag", "api::missing-tag.missing-tag"],
      },
    };
    const tag = {
      name: "relationTag",
      displayName: "Relation tag",
      schema: { label: PropertyType.STRING },
    };
    const standalone = generateTypeScript([article]);
    expect(standalone).toContain("tags: ([collection: string, id: number] | string)[];");
    expect(standalone).not.toContain("api::");
    await assertCompiles(standalone, "standalone relation fallback");

    const combined = generateTypeScript([article, tag]);
    expect(combined).toContain("tags: (RelationTag | string)[];");
    expect(combined).toContain(
      "mixed: (RelationTag | [collection: string, id: number] | string)[];",
    );
    await assertCompiles(combined, "combined relation types");

    const integration = generateApplicationIntegrationTypes([article, tag]);
    expect(integration).toContain('tags: (ContfuCollections["relationTag"] | string)[];');
    expect(integration).toContain(
      'mixed: (ContfuCollections["relationTag"] | [collection: string, id: number] | string)[];',
    );
    expect(integration).not.toContain("api::");
    await assertCompiles(integration, "integration relation types");
  });
  it("REF with target compiles: property is typed as the target interface", async () => {
    const generated = generateTypeScript([
      {
        name: "authors",
        displayName: "Authors",
        schema: { name: PropertyType.STRING },
      },
      {
        name: "blogPosts",
        displayName: "Blog Posts",
        schema: { title: PropertyType.STRING, author: PropertyType.REF },
        refTargets: { author: ["authors"] },
      },
    ]);

    await assertCompiles(
      generated +
        `
        const post: BlogPosts = {} as BlogPosts;
        // URI references must be narrowed before accessing the managed target.
        const authorName: string = typeof post.author === "string" ? post.author : post.author.name;
        post.author = "mailto:author@example.com";
      `,
      "REF property typed as target interface",
    );
  });

  it("REF with target rejects: accessing non-existent property on target", async () => {
    const generated = generateTypeScript([
      {
        name: "authors",
        displayName: "Authors",
        schema: { name: PropertyType.STRING },
      },
      {
        name: "blogPosts",
        displayName: "Blog Posts",
        schema: { title: PropertyType.STRING, author: PropertyType.REF },
        refTargets: { author: ["authors"] },
      },
    ]);

    await assertDoesNotCompile(
      generated +
        `
        const post: BlogPosts = {} as BlogPosts;
        if (typeof post.author === "string") throw new Error("Expected managed target");
        const email: string = post.author.email;
      `,
    );
  });

  it("REFS with target compiles: property is typed as target array", async () => {
    const generated = generateTypeScript([
      {
        name: "tags",
        displayName: "Tags",
        schema: { label: PropertyType.STRING },
      },
      {
        name: "blogPosts",
        displayName: "Blog Posts",
        schema: { title: PropertyType.STRING, tags: PropertyType.REFS },
        refTargets: { tags: ["tags"] },
      },
    ]);

    await assertCompiles(
      generated +
        `
        const post: BlogPosts = {} as BlogPosts;
        const first = post.tags[0];
        const firstLabel: string = typeof first === "string" ? first : first.label;
        post.tags.push("https://public.example/tag");
      `,
      "REFS property typed as target array",
    );
  });

  it("REF union compiles: property accepts any of the union members", async () => {
    const generated = generateTypeScript([
      {
        name: "authors",
        displayName: "Authors",
        schema: { name: PropertyType.STRING },
      },
      {
        name: "editors",
        displayName: "Editors",
        schema: { department: PropertyType.STRING },
      },
      {
        name: "blogPosts",
        displayName: "Blog Posts",
        schema: { creator: PropertyType.REF, related: PropertyType.REFS },
        refTargets: { creator: ["authors", "editors"], related: ["authors", "editors"] },
      },
    ]);

    await assertCompiles(
      generated +
        `
        const post: BlogPosts = {} as BlogPosts;
        // Managed targets and preserved URIs share the reference contract.
        const creator: Authors | Editors | string = post.creator;
        const related: (Authors | Editors | string)[] = post.related;
      `,
      "REF union type",
    );
  });

  it("REF without target compiles: property is scoped identity", async () => {
    const generated = generateTypeScript([
      {
        name: "blogPosts",
        displayName: "Blog Posts",
        schema: { externalRef: PropertyType.REF },
      },
    ]);

    await assertCompiles(
      generated +
        `
        const post: BlogPosts = {} as BlogPosts;
        const ref: [string, number] | string = post.externalRef;
      `,
      "REF without target is scoped identity",
    );
  });

  it("REF without target rejects: accessing properties on string", async () => {
    const generated = generateTypeScript([
      {
        name: "blogPosts",
        displayName: "Blog Posts",
        schema: { externalRef: PropertyType.REF },
      },
    ]);

    await assertDoesNotCompile(
      generated +
        `
        const post: BlogPosts = {} as BlogPosts;
        // string doesn't have .name
        const name: string = post.externalRef.name;
      `,
    );
  });

  it("FILE and FILES compile as metadata with url", async () => {
    const generated = generateApplicationIntegrationTypes([
      {
        name: "assets",
        displayName: "Assets",
        schema: { cover: PropertyType.FILE, gallery: PropertyType.FILES },
      },
    ]).replace(
      'import type { FileMetadata } from "@contfu/core";',
      "type FileMetadata = { url: string };",
    );

    await assertCompiles(
      generated +
        `
        type CMap = ContfuCollections;
        const asset: CMap["assets"] = {} as CMap["assets"];
        const coverUrl: string = asset.cover.url;
        const galleryUrl: string = asset.gallery[0].url;
      `,
      "FILE and FILES expose FileMetadata url",
    );
  });

  it("FILE rejects string-only handling", async () => {
    const generated = generateApplicationIntegrationTypes([
      {
        name: "assets",
        displayName: "Assets",
        schema: { cover: PropertyType.FILE },
      },
    ]).replace(
      'import type { FileMetadata } from "@contfu/core";',
      "type FileMetadata = { url: string };",
    );

    await assertDoesNotCompile(
      generated +
        `
        const asset: ContfuCollections["assets"] = {} as ContfuCollections["assets"];
        const cover: string = asset.cover;
      `,
    );
  });

  it("consumer types with refTargets compile with typed query client pattern", async () => {
    const generated = generateApplicationIntegrationTypes([
      {
        name: "authors",
        displayName: "Authors",
        schema: { name: PropertyType.STRING },
      },
      {
        name: "blogPosts",
        displayName: "Blog Posts",
        schema: {
          title: PropertyType.STRING,
          author: PropertyType.REF,
          tags: PropertyType.REFS,
        },
        refTargets: {
          author: ["authors"],
          tags: ["tags"],
        },
      },
      {
        name: "tags",
        displayName: "Tags",
        schema: { label: PropertyType.STRING },
      },
    ]);

    await assertCompiles(
      generated +
        `
        // Simulate the query client pattern: CMap = ContfuCollections
        type CMap = ContfuCollections;

        // References can also be preserved URIs.
        type AuthorType = CMap["blogPosts"]["author"];
        const a: AuthorType = {} as AuthorType;
        const authorName: string = typeof a === "string" ? a : a.name;

        // Narrow each mixed reference entry before reading managed properties.
        type TagsType = CMap["blogPosts"]["tags"];
        const tags: TagsType = [] as TagsType;
        const first = tags[0];
        const firstLabel: string = typeof first === "string" ? first : first.label;
      `,
      "consumer types with query client pattern",
    );
  });
});

describe("generateTypeScript with inflowSchemas", () => {
  it("single inflow still emits interface", () => {
    const ts = generateTypeScript([
      {
        name: "posts",
        displayName: "Posts",
        schema: { title: PropertyType.STRING },
        inflowSchemas: [{ title: PropertyType.STRING }],
      },
    ]);
    expect(ts).toContain("export interface Posts {");
    expect(ts).toContain("title: string;");
  });

  it("two distinct inflows emit union type", () => {
    const ts = generateTypeScript([
      {
        name: "posts",
        displayName: "Posts",
        schema: { title: PropertyType.STRING },
        inflowSchemas: [
          { title: PropertyType.STRING },
          { title: PropertyType.STRING, category: PropertyType.STRING },
        ],
      },
    ]);
    expect(ts).toContain("export type Posts =");
    expect(ts).toContain("  | {");
    expect(ts).toContain("    title: string;");
    expect(ts).toContain("  };");
    expect(ts).not.toContain("export interface Posts");
  });

  it("duplicate inflows deduplicate to single member, still emits interface", () => {
    const ts = generateTypeScript([
      {
        name: "posts",
        displayName: "Posts",
        schema: { title: PropertyType.STRING },
        inflowSchemas: [{ title: PropertyType.STRING }, { title: PropertyType.STRING }],
      },
    ]);
    expect(ts).toContain("export interface Posts {");
    expect(ts).not.toContain("export type Posts =");
  });
});

describe("generateApplicationIntegrationTypes with inflowSchemas", () => {
  it("single inflow still emits block object", () => {
    const ts = generateApplicationIntegrationTypes([
      {
        name: "posts",
        displayName: "Posts",
        schema: { title: PropertyType.STRING },
        inflowSchemas: [{ title: PropertyType.STRING }],
      },
    ]);
    expect(ts).toContain("posts: {");
    expect(ts).toContain("title: string;");
  });

  it("two distinct inflows emit multi-line union", () => {
    const ts = generateApplicationIntegrationTypes([
      {
        name: "posts",
        displayName: "Posts",
        schema: { title: PropertyType.STRING },
        inflowSchemas: [
          { title: PropertyType.STRING },
          { title: PropertyType.STRING, category: PropertyType.STRING },
        ],
      },
    ]);
    expect(ts).toContain("posts:");
    expect(ts).toContain("    | {");
    expect(ts).toContain("        title: string;");
    expect(ts).toContain("      };");
  });

  it("duplicate inflows deduplicate to single member, still emits block object", () => {
    const ts = generateApplicationIntegrationTypes([
      {
        name: "posts",
        displayName: "Posts",
        schema: { title: PropertyType.STRING },
        inflowSchemas: [{ title: PropertyType.STRING }, { title: PropertyType.STRING }],
      },
    ]);
    expect(ts).toContain("posts: {");
    expect(ts).not.toContain("posts: { title: string } | {");
  });
});

describe("$createdAt system schema key", () => {
  it("emits normalized and explicit Notion creation timestamps independently", () => {
    const ts = generateTypeScript([
      {
        name: "notionPages",
        displayName: "Notion Pages",
        schema: {
          $createdAt: PropertyType.NUMBER,
          createdAt: PropertyType.DATE,
        },
      },
    ]);

    expect(ts).toContain("$createdAt: number;");
    expect(ts).toContain("createdAt: number;");
  });
});

describe("$content system schema key", () => {
  it("generateTypeScript maps $content to content: Block[] and prepends Block import", () => {
    const ts = generateTypeScript([
      {
        name: "blogPosts",
        displayName: "Blog Posts",
        schema: { title: PropertyType.STRING, $content: 0 },
      },
    ]);
    expect(ts).toContain(`import type { Block } from "@contfu/core";`);
    expect(ts).toContain("content: Block[];");
    expect(ts).not.toContain("$content");
  });

  it("generateTypeScript omits Block import when no collection uses $content", () => {
    const ts = generateTypeScript([
      {
        name: "blogPosts",
        displayName: "Blog Posts",
        schema: { title: PropertyType.STRING },
      },
    ]);
    expect(ts).not.toContain("import type { Block }");
    expect(ts).not.toContain("Block[]");
  });

  it("generateApplicationIntegrationTypes maps $content to content: Block[] and prepends Block import", () => {
    const ts = generateApplicationIntegrationTypes([
      {
        name: "blogPosts",
        displayName: "Blog Posts",
        schema: { title: PropertyType.STRING, $content: 0 },
      },
    ]);
    expect(ts).toContain(`import type { Block } from "@contfu/core";`);
    expect(ts).toContain("content: Block[];");
  });

  it("generateTypeScript emits content: Block[] in union members from inflow schemas", () => {
    const ts = generateTypeScript([
      {
        name: "posts",
        displayName: "Posts",
        schema: { title: PropertyType.STRING, $content: 0 },
        inflowSchemas: [
          { title: PropertyType.STRING, $content: 0 },
          { title: PropertyType.STRING, category: PropertyType.STRING, $content: 0 },
        ],
      },
    ]);
    expect(ts).toContain(`import type { Block } from "@contfu/core";`);
    expect(ts).toContain("content: Block[];");
    expect(ts).not.toContain("$content");
  });

  it("generateApplicationIntegrationTypes renders $locale only once for localized collections", () => {
    const ts = generateApplicationIntegrationTypes([
      {
        name: "posts",
        displayName: "Posts",
        schema: {
          title: PropertyType.STRING,
          $content: PropertyType.OPTIONAL,
          $locale: [PropertyType.ENUM, ["en", "de"]],
        },
        inflowSchemas: [
          {
            title: PropertyType.STRING,
            $content: PropertyType.OPTIONAL,
            $locale: [PropertyType.ENUM, ["en", "de"]],
          },
          {
            title: PropertyType.STRING,
            category: PropertyType.STRING,
            $content: PropertyType.OPTIONAL,
            $locale: [PropertyType.ENUM, ["en", "de"]],
          },
        ],
        i18n: { localized: true, locales: ["en", "de"] },
      },
    ]);

    expect(ts).toContain("content?: Block[];");
    expect(ts.match(/\$locale: Locale;/g)).toHaveLength(2);
    expect(ts).not.toContain('$locale: "en" | "de";');
  });

  it("generateApplicationIntegrationTypes keeps localized content unions free of raw $locale enum members", () => {
    const ts = generateApplicationIntegrationTypes([
      {
        name: "posts",
        displayName: "Posts",
        schema: {
          title: PropertyType.STRING,
          $content: PropertyType.OPTIONAL,
          $locale: [PropertyType.ENUM, ["en", "de"]],
        },
        inflowSchemas: [
          {
            title: PropertyType.STRING,
            $content: PropertyType.OPTIONAL,
            $locale: [PropertyType.ENUM, ["en", "de"]],
          },
          {
            title: PropertyType.STRING,
            category: PropertyType.STRING,
            $content: PropertyType.OPTIONAL,
            $locale: [PropertyType.ENUM, ["en", "de"]],
          },
        ],
        i18n: { localized: true, locales: ["en", "de"] },
      },
    ]);

    expect(ts).toContain("posts:");
    expect(ts).toContain("$locale: Locale;");
    expect(ts).not.toContain('$locale: "en" | "de";');
  });
});

describe("generateTypeScript with merged enum schemas", () => {
  it("emits union of all values when two ENUM schemas are merged before generation", () => {
    const schemaA: CollectionSchema = {
      status: [PropertyType.ENUM | PropertyType.OPTIONAL, ["draft", "published"]],
    };
    const schemaB: CollectionSchema = {
      status: [PropertyType.ENUM | PropertyType.OPTIONAL, ["active", "inactive"]],
    };

    // Simulate what broadcastSchemaChanges does: merge per-property
    const merged: CollectionSchema = {};
    for (const [prop, value] of Object.entries(schemaA)) {
      merged[prop] = mergeSchemaValues(merged[prop] ?? 0, value);
    }
    for (const [prop, value] of Object.entries(schemaB)) {
      merged[prop] = mergeSchemaValues(merged[prop] ?? 0, value);
    }

    const ts = generateTypeScript([{ name: "posts", displayName: "Posts", schema: merged }]);
    expect(ts).toContain(`status?: "draft" | "published" | "active" | "inactive"`);
  });
});

describe("schemaType", () => {
  it("returns number as-is", () => {
    expect(schemaType(PropertyType.STRING)).toBe(PropertyType.STRING);
    expect(schemaType(0)).toBe(0);
  });

  it("extracts number from tuple", () => {
    expect(schemaType([PropertyType.ENUM, ["a", "b"]])).toBe(PropertyType.ENUM);
  });
});

describe("schemaEnumValues", () => {
  it("returns undefined for plain number", () => {
    expect(schemaEnumValues(PropertyType.STRING)).toBeUndefined();
  });

  it("returns array from tuple", () => {
    expect(schemaEnumValues([PropertyType.ENUM, ["x", "y"]])).toEqual(["x", "y"]);
  });
});

describe("mergeSchemaValues", () => {
  it("ORs two plain numbers", () => {
    expect(mergeSchemaValues(PropertyType.ENUM, PropertyType.OPTIONAL)).toBe(
      PropertyType.ENUM | PropertyType.OPTIONAL,
    );
  });

  it("merges a number with a tuple — produces tuple", () => {
    const result = mergeSchemaValues(0, [PropertyType.ENUM, ["a", "b"]]);
    expect(Array.isArray(result)).toBe(true);
    expect(schemaType(result)).toBe(PropertyType.ENUM);
    expect(schemaEnumValues(result)).toEqual(["a", "b"]);
  });

  it("unions enum values from two tuples", () => {
    const result = mergeSchemaValues(
      [PropertyType.ENUM, ["a", "b"]],
      [PropertyType.ENUM, ["b", "c"]],
    );
    expect(Array.isArray(result)).toBe(true);
    expect(schemaEnumValues(result)).toEqual(["a", "b", "c"]);
  });

  it("ORs types when merging tuples", () => {
    const result = mergeSchemaValues([PropertyType.ENUM, ["a"]], [PropertyType.OPTIONAL, []]);
    expect(schemaType(result)).toBe(PropertyType.ENUM | PropertyType.OPTIONAL);
  });
});

describe("$scheduledAt system schema key", () => {
  it("emits optional numeric scheduled publication metadata", () => {
    const collections = [
      {
        name: "posts",
        displayName: "Posts",
        schema: {
          $scheduledAt: PropertyType.NUMBER | PropertyType.OPTIONAL,
        },
      },
    ];
    expect(generateTypeScript(collections)).toContain("$scheduledAt?: number;");
    expect(generateApplicationIntegrationTypes(collections)).toContain("$scheduledAt?: number;");
  });
});

describe("scope system types", () => {
  it("emits optional source scope once for each single or multiple inflow member", () => {
    const collections: import("./schemas").TypeGenerationInput[] = [
      {
        name: "posts",
        displayName: "Posts",
        schema: { title: PropertyType.STRING, $scope: PropertyType.STRING },
      },
      {
        name: "mixed",
        displayName: "Mixed",
        schema: {},
        inflowSchemas: [{ title: PropertyType.STRING }, { count: PropertyType.NUMBER }],
      },
    ];
    const generated = generateApplicationIntegrationTypes(collections);
    expect(generated.match(/\$scope\?: string;/g)).toHaveLength(3);
    expect(generated).not.toContain("$scope: string;");
  });
});
