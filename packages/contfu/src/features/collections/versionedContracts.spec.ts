import { beforeEach, describe, expect, test } from "bun:test";
import { defineContract, PropertyType } from "@contfu/core";
import { truncateAllTables } from "../../../test/setup";
import { db } from "../../infra/db/db";
import { collectionsTable, externalLinkTable, internalLinkTable } from "../../infra/db/schema";
import { setCollection } from "./setCollection";
import { renameCollection } from "./renameCollection";
import { createOrUpdateItem } from "../items/createOrUpdateItem";
import { countItems } from "../items/countItems";
import { deleteItem } from "../items/deleteItem";
import { findItems } from "../items/findItems";
import { getItemById } from "../items/getItemById";
import { queryItems } from "../items/queryItems";
import { listArchivedCollectionVersions } from "./listArchivedCollectionVersions";
import { pruneCollectionVersionsForContract } from "./pruneCollectionVersionsForContract";
import { pruneStaleCollectionVersions } from "./pruneStaleCollectionVersions";
import { contfu } from "../../contfu";

describe("versioned collection contracts in SQLite", () => {
  beforeEach(() => {
    truncateAllTables();
  });

  test("additive schema update keeps v1 in place without archiving", () => {
    setCollection("posts", "Posts", { title: PropertyType.STRING }, undefined, db);
    createOrUpdateItem(
      { id: 1, collection: "posts", changedAt: 100, props: { title: "Hello" } },
      db,
    );

    // Adding a new property is additive-safe -> stays v1
    setCollection(
      "posts",
      "Posts",
      {
        title: PropertyType.STRING,
        subtitle: PropertyType.STRING | PropertyType.OPTIONAL,
      },
      undefined,
      db,
    );

    expect(listArchivedCollectionVersions(db)).toEqual([]);
    const items = findItems({ filter: '$collection = "posts"' }, db);
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe("Hello");
  });

  test("breaking rename (a -> b, c -> a) freezes v1 and serves v1 and v2 concurrently", async () => {
    // v1: { a, c }
    setCollection(
      "posts",
      "Posts",
      { a: PropertyType.STRING, c: PropertyType.STRING },
      undefined,
      db,
      undefined,
      undefined,
      undefined,
      1,
    );
    createOrUpdateItem(
      { id: 1, collection: "posts", changedAt: 100, props: { a: "old-a", c: "old-c" } },
      db,
    );

    // Breaking rename to v2: a -> b, c -> a
    setCollection(
      "posts",
      "Posts",
      { b: PropertyType.STRING, a: PropertyType.STRING },
      undefined,
      db,
      undefined,
      undefined,
      undefined,
      2,
    );
    createOrUpdateItem(
      {
        id: 1,
        collection: "posts",
        version: 2,
        changedAt: 200,
        props: { b: "old-a", a: "new-a-from-c" },
      },
      db,
    );

    expect(listArchivedCollectionVersions(db)).toHaveLength(1);

    const v1Contract = defineContract<{ posts: { a: string; c: string } }>({ posts: 1 });
    const v2Contract = defineContract<{ posts: { b: string; a: string } }>({ posts: 2 });

    // Query v1 through findItems directly (simulating @contfu/server serving old client)
    const v1Items = findItems(
      { filter: '$collection = "posts" && a = "old-a"' },
      db,
      undefined,
      undefined,
      v1Contract.collections,
    );
    expect(v1Items).toHaveLength(1);
    expect(v1Items[0].a).toBe("old-a");
    expect(v1Items[0].c).toBe("old-c");

    // Query v2 through findItems (simulating new client)
    const v2Items = findItems(
      { filter: '$collection = "posts" && a = "new-a-from-c"' },
      db,
      undefined,
      undefined,
      v2Contract.collections,
    );
    expect(v2Items).toHaveLength(1);
    expect(v2Items[0].b).toBe("old-a");
    expect(v2Items[0].a).toBe("new-a-from-c");

    // Embedded contfu({ contract: v2Contract }) reads v2 and auto-prunes v1 on startup
    const instance = contfu({ database: db, offline: true, contract: v2Contract });
    const embeddedV2 = await instance.query("posts");
    expect(embeddedV2).toHaveLength(1);
    expect(embeddedV2[0].b).toBe("old-a");
    expect(listArchivedCollectionVersions(db)).toEqual([]);
  });

  test("pruneStaleCollectionVersions removes idle archived versions after grace period", () => {
    setCollection("posts", "Posts", { summary: PropertyType.STRING }, undefined, db);
    createOrUpdateItem(
      { id: 1, collection: "posts", changedAt: 100, props: { summary: "v1" } },
      db,
    );
    setCollection("posts", "Posts", { description: PropertyType.STRING }, undefined, db);

    const archived = listArchivedCollectionVersions(db);
    expect(archived).toHaveLength(1);

    // Still within grace period
    expect(pruneStaleCollectionVersions(60_000, db, archived[0].lastAccessedAt + 1_000)).toBe(0);
    expect(listArchivedCollectionVersions(db)).toHaveLength(1);

    // Past grace period
    expect(pruneStaleCollectionVersions(60_000, db, archived[0].lastAccessedAt + 120_000)).toBe(1);
    expect(listArchivedCollectionVersions(db)).toEqual([]);
  });

  test("pruneCollectionVersionsForContract keeps current version and prunes older ones", () => {
    setCollection(
      "posts",
      "Posts",
      { a: PropertyType.STRING },
      undefined,
      db,
      undefined,
      undefined,
      undefined,
      1,
    );
    setCollection(
      "posts",
      "Posts",
      { b: PropertyType.STRING },
      undefined,
      db,
      undefined,
      undefined,
      undefined,
      2,
    );
    setCollection(
      "posts",
      "Posts",
      { c: PropertyType.STRING },
      undefined,
      db,
      undefined,
      undefined,
      undefined,
      3,
    );

    expect(
      listArchivedCollectionVersions(db)
        .map((v) => v.version)
        .sort(),
    ).toEqual([1, 2]);
    expect(pruneCollectionVersionsForContract({ posts: 2 }, db)).toBe(1);
    expect(listArchivedCollectionVersions(db).map((v) => v.version)).toEqual([2]);
  });

  test("multi-collection queries, includes, relations, and helpers respect collection versions", () => {
    setCollection(
      "authors",
      "Authors",
      { name: PropertyType.STRING },
      undefined,
      db,
      {},
      undefined,
      undefined,
      1,
    );
    createOrUpdateItem(
      { id: 1, collection: "authors", version: 1, changedAt: 100, props: { name: "Ada v1" } },
      db,
    );
    setCollection(
      "authors",
      "Authors",
      { fullName: PropertyType.STRING },
      undefined,
      db,
      {},
      undefined,
      undefined,
      2,
    );
    createOrUpdateItem(
      { id: 1, collection: "authors", version: 2, changedAt: 200, props: { fullName: "Ada v2" } },
      db,
    );

    setCollection(
      "posts",
      "Posts",
      { title: PropertyType.STRING, author: PropertyType.REF },
      undefined,
      db,
      { author: ["authors"] },
      undefined,
      undefined,
      1,
    );
    createOrUpdateItem(
      { id: 10, collection: "posts", version: 1, changedAt: 100, props: { title: "Post v1" } },
      db,
    );
    setCollection(
      "posts",
      "Posts",
      { headline: PropertyType.STRING, author: PropertyType.REF },
      undefined,
      db,
      { author: ["authors"] },
      undefined,
      undefined,
      2,
    );
    createOrUpdateItem(
      { id: 10, collection: "posts", version: 2, changedAt: 200, props: { headline: "Post v2" } },
      db,
    );

    const v1Link = db
      .insert(internalLinkTable)
      .values({ prop: null, from: ["posts", 10], fromVersion: 1, to: ["authors", 1] })
      .returning({ id: internalLinkTable.id })
      .get();
    db.insert(externalLinkTable)
      .values({ id: -1, from: ["posts", 10], fromVersion: 1, url: "https://v1.example" })
      .run();
    db.insert(externalLinkTable)
      .values({ id: -2, from: ["posts", 10], fromVersion: 2, url: "https://v2.example" })
      .run();

    // Multi-collection OR query respects pinned contract versions per collection
    const mixed = findItems(
      { filter: '$collection = "posts" || $collection = "authors"' },
      db,
      undefined,
      undefined,
      { posts: 1, authors: 2 },
    );
    expect(mixed).toHaveLength(2);
    expect(mixed.find((i) => i.$collection === "posts")?.title).toBe("Post v1");
    expect(mixed.find((i) => i.$collection === "authors")?.fullName).toBe("Ada v2");

    // include: ["links"] isolates v1 vs v2 links and resolves target version per contract
    const v1WithLinks = findItems(
      { filter: '$collection = "posts"', include: ["links"] },
      db,
      undefined,
      undefined,
      { posts: 1, authors: 1 },
    );
    expect(v1WithLinks[0]?.links).toHaveLength(2);
    expect(v1WithLinks[0]?.links).toContainEqual(expect.objectContaining({ name: "Ada v1" }));
    expect(v1WithLinks[0]?.links).toContain("https://v1.example");

    const v2WithLinks = findItems(
      { filter: '$collection = "posts"', include: ["links"] },
      db,
      undefined,
      undefined,
      { posts: 2, authors: 2 },
    );
    expect(v2WithLinks[0]?.links).toEqual(["https://v2.example"]);

    // countItems, queryItems, and getItemById do not double-count archived versions
    expect(countItems(db)).toBe(2);
    expect(queryItems({}, db).total).toBe(2);
    expect(getItemById(["authors", 1], undefined, db)?.fullName).toBe("Ada v2");
    expect(getItemById(["authors", 1], { contract: { authors: 1 } }, db)?.name).toBe("Ada v1");

    // Deleting v2 author keeps frozen v1 incoming link intact
    deleteItem(["authors", 1], db, 2);
    const remainingLinks = db.select().from(internalLinkTable).all();
    expect(remainingLinks.some((l) => l.id === v1Link.id)).toBe(true);
  });

  test("renameCollection preserves per-version refTargets", () => {
    setCollection(
      "authors",
      "Authors",
      { name: PropertyType.STRING },
      undefined,
      db,
      {},
      undefined,
      undefined,
      1,
    );
    setCollection(
      "posts",
      "Posts",
      { author: PropertyType.REF },
      undefined,
      db,
      { author: ["authors"] },
      undefined,
      undefined,
      1,
    );
    setCollection(
      "posts",
      "Posts",
      { writer: PropertyType.REF },
      undefined,
      db,
      { writer: ["authors"] },
      undefined,
      undefined,
      2,
    );

    renameCollection("authors", "writers", "Writers", db);

    const postVersions = db
      .select()
      .from(collectionsTable)
      .all()
      .filter((row) => row.name === "posts")
      .sort((a, b) => a.version - b.version);
    expect(postVersions[0]?.refTargets).toEqual({ author: ["writers"] });
    expect(postVersions[1]?.refTargets).toEqual({ writer: ["writers"] });
  });
});
