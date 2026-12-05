import { afterEach, beforeEach, expect, test } from "bun:test";
import {
  EventType,
  PropertyType,
  generateApplicationIntegrationTypes,
  type WireSchemaEvent,
  type WireEvent,
} from "@contfu/core";
import { connect } from "../../src/connect";
import { getTypeGenerationInputs } from "../../src/features/collections/getTypeGenerationInputs";
import { truncateAllTables } from "../setup";

const originalFetch = globalThis.fetch;
const originalWebSocket = globalThis.WebSocket;
beforeEach(() => {
  truncateAllTables();
});
afterEach(() => {
  globalThis.fetch = originalFetch;
  globalThis.WebSocket = originalWebSocket;
});

test("identity-only unavailable payload preserves legacy definitions, same-app rotation and zero-target stores", async () => {
  const { setCollection } = await import("../../src/features/collections/setCollection");
  const { db } = await import("../../src/infra/db/db");
  const { componentCatalogTable } = await import("../../src/infra/db/schema");
  const identity = { namespace: "1:42", epoch: "server-owned" };
  const definitions = [{ name: "hero", props: { title: PropertyType.STRING } }];
  setCollection("pages", "Pages", { title: PropertyType.STRING }, undefined, db, {}, definitions);
  const before = getTypeGenerationInputs();
  let opens = 0,
    acks = 0;
  globalThis.WebSocket = class {
    constructor() {
      throw Error("SSE fixture");
    }
  } as never;
  globalThis.fetch = ((_input, init) => {
    if (init?.method === "POST") {
      acks++;
      return Promise.resolve(Response.json({}));
    }
    opens++;
    return Promise.resolve(
      new Response(`data: ${JSON.stringify([EventType.PING, identity])}\n\n`, {
        headers: { "Content-Type": "text/event-stream" },
      }),
    );
  }) as typeof fetch;
  for (const key of [1, 2, 3])
    for await (const _event of connect({
      key: Buffer.alloc(32, key),
      reconnect: false,
      localFiles: false,
    }))
      throw Error("Identity prelude fabricated a public item event");
  expect(opens).toBe(3);
  expect(acks).toBe(0);
  expect(getTypeGenerationInputs()).toEqual(before);
  const stored = db.select().from(componentCatalogTable).get();
  expect(stored?.identity).toEqual(identity);
  expect(stored?.version).toBeNull();
  expect(stored?.components).toBeNull();
});

test("identity-authenticated payload outage retains original catalog, items and cursor in the same populated store", async () => {
  const { db } = await import("../../src/infra/db/db");
  const { componentCatalogTable, itemsTable, syncTable } =
    await import("../../src/infra/db/schema");
  const identity = { namespace: "1:42", epoch: "persistent-server-identity" };
  const version = { ...identity, revision: 3 };
  let frames: WireEvent[] = [
    [EventType.PING, identity],
    [
      EventType.COMPONENT_CATALOG,
      version,
      [{ name: "hero", props: { title: PropertyType.STRING } }],
    ],
    [EventType.COLLECTION_SCHEMA, "pages", "Pages", { title: PropertyType.STRING }, null, "v", 10],
    [EventType.ITEM_CHANGED, [7, "pages", 1, { title: "original" }], 42],
  ];
  globalThis.WebSocket = class {
    constructor() {
      throw Error("SSE fixture");
    }
  } as never;
  globalThis.fetch = ((_input, init) =>
    init?.method === "POST"
      ? Promise.resolve(Response.json({}))
      : Promise.resolve(
          new Response(frames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join(""), {
            headers: { "Content-Type": "text/event-stream" },
          }),
        )) as typeof fetch;
  for await (const _event of connect({
    key: Buffer.alloc(32, 1),
    reconnect: false,
    localFiles: false,
  })) {
  }
  const before = {
    catalog: db.select().from(componentCatalogTable).all(),
    items: db.select().from(itemsTable).all(),
    cursor: db.select().from(syncTable).all(),
    types: getTypeGenerationInputs(),
  };
  frames = [[EventType.PING, identity]];
  for (const key of [2, 3])
    for await (const _event of connect({
      key: Buffer.alloc(32, key),
      reconnect: false,
      localFiles: false,
    }))
      throw Error("Unavailable payload fabricated data");
  expect({
    catalog: db.select().from(componentCatalogTable).all(),
    items: db.select().from(itemsTable).all(),
    cursor: db.select().from(syncTable).all(),
    types: getTypeGenerationInputs(),
  }).toEqual(before);
  frames = [
    [EventType.PING, identity],
    [
      EventType.COLLECTION_SCHEMA,
      "pages",
      "Pages",
      { title: PropertyType.STRING },
      null,
      "unchanged",
      43,
      {},
      undefined,
      version,
    ],
    [EventType.ITEM_CHANGED, [7, "pages", 2, { title: "ordinary delivery continues" }], 44],
  ];
  for await (const _event of connect({
    key: Buffer.alloc(32, 4),
    reconnect: false,
    localFiles: false,
  })) {
  }
  expect(db.select().from(componentCatalogTable).all()).toEqual(before.catalog);
  expect(db.select().from(itemsTable).get()?.props).toEqual({
    title: "ordinary delivery continues",
  });
  expect(db.select().from(syncTable).all()).not.toEqual(before.cursor);
});

test("identity conflict is fatal before schema/items even with reconnect enabled", async () => {
  const { applyComponentCatalog } =
    await import("../../src/features/collections/applyComponentCatalog");
  const { db } = await import("../../src/infra/db/db");
  const { componentCatalogTable, collectionsTable, itemsTable } =
    await import("../../src/infra/db/schema");
  const version = { namespace: "1:42", epoch: "known", revision: 4 };
  applyComponentCatalog(version, [{ name: "hero", props: { title: PropertyType.STRING } }]);
  const before = db.select().from(componentCatalogTable).get();
  let opens = 0;
  globalThis.WebSocket = class {
    constructor() {
      throw Error("SSE fixture");
    }
  } as never;
  for (const conflicting of [
    { namespace: "1:43", epoch: "known" },
    { namespace: "1:42", epoch: "different" },
  ]) {
    globalThis.fetch = ((_input, init) => {
      if (init?.method === "POST") throw Error("Identity conflict was ACKed");
      opens++;
      const frames = [
        [EventType.PING, conflicting],
        [EventType.COLLECTION_SCHEMA, "wrong", "Wrong", {}, null, "bad", 1],
        [EventType.ITEM_CHANGED, [7, "wrong", 1, { wrong: true }], 2],
      ];
      return Promise.resolve(
        new Response(frames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join(""), {
          headers: { "Content-Type": "text/event-stream" },
        }),
      );
    }) as typeof fetch;
    const consume = async () => {
      for await (const _event of connect({
        key: Buffer.alloc(32, 1),
        reconnect: true,
        localFiles: false,
      }))
        throw Error("Conflicting identity yielded data");
    };
    const error = await consume().then(
      () => undefined,
      (error) => error,
    );
    expect(String(error)).toContain("namespace/epoch mismatch");
    expect(db.select().from(componentCatalogTable).get()).toEqual(before);
    expect(db.select().from(collectionsTable).all()).toEqual([]);
    expect(db.select().from(itemsTable).all()).toEqual([]);
  }
  expect(opens).toBe(2);
});

test("stamp-only schemas validate known identity without adopting, clearing, or advancing catalog metadata", async () => {
  const { applyComponentCatalog } =
    await import("../../src/features/collections/applyComponentCatalog");
  const { setCollection } = await import("../../src/features/collections/setCollection");
  const { db } = await import("../../src/infra/db/db");
  const { componentCatalogTable, collectionsTable } = await import("../../src/infra/db/schema");
  const version = { namespace: "1:42", epoch: "stamp-epoch", revision: 1 };
  const components = [{ name: "hero", props: { title: PropertyType.STRING } }];
  applyComponentCatalog(version, components);
  setCollection("pages", "Pages", { title: PropertyType.STRING }, undefined, db, {}, undefined, {
    ...version,
    revision: 10,
  });
  const before = db.select().from(componentCatalogTable).get();
  expect(before?.version).toEqual(version);
  expect(before?.components).toEqual(components);
  const structure = db.select().from(collectionsTable).all();
  expect(() =>
    setCollection("pages", "Wrong", { wrong: PropertyType.STRING }, undefined, db, {}, undefined, {
      ...version,
      namespace: "1:43",
    }),
  ).toThrow("namespace/epoch mismatch");
  expect(() =>
    setCollection("pages", "Wrong", { wrong: PropertyType.STRING }, undefined, db, {}, undefined, {
      ...version,
      epoch: "different",
    }),
  ).toThrow("namespace/epoch mismatch");
  expect(db.select().from(componentCatalogTable).get()).toEqual(before);
  expect(db.select().from(collectionsTable).all()).toEqual(structure);
});

test("one connected SDK persists compatible component changes and scoped deletion from append-only wire metadata", async () => {
  const hero = { name: "hero", props: { title: PropertyType.STRING } };
  const dev = { name: "devHero", props: { text: PropertyType.STRING } };
  const messages: WireSchemaEvent[] = [
    [EventType.COLLECTION_SCHEMA, "pages", "Pages", {}, null, "v1", 1, {}, [hero, dev]],
    [
      EventType.COLLECTION_SCHEMA,
      "pages",
      "Pages",
      {},
      null,
      "v2",
      2,
      {},
      [
        { ...hero, props: { ...hero.props, caption: PropertyType.STRING | PropertyType.OPTIONAL } },
        dev,
      ],
    ],
    [EventType.COLLECTION_SCHEMA, "pages", "Pages", {}, null, "v3", 3, {}, [dev]],
    // Legacy publisher omits the optional field: do not erase known metadata.
    [EventType.COLLECTION_SCHEMA, "pages", "Pages", {}, null, "v4", 4, {}],
    [EventType.COLLECTION_SCHEMA, "pages", "Pages", {}, null, "v5", 5, {}, []],
  ];
  let opens = 0;
  globalThis.WebSocket = class {
    constructor() {
      throw new Error("Use local SSE fixture");
    }
  } as never;
  globalThis.fetch = ((_input, init) => {
    if (init?.method === "POST") return Promise.resolve(Response.json({}));
    opens++;
    let index = 0;
    return Promise.resolve(
      new Response(
        new ReadableStream<Uint8Array>({
          pull(controller) {
            if (index === messages.length) {
              controller.close();
              return;
            }
            controller.enqueue(
              new TextEncoder().encode(`data: ${JSON.stringify(messages[index++])}\n\n`),
            );
          },
        }),
        { headers: { "Content-Type": "text/event-stream" } },
      ),
    );
  }) as typeof fetch;
  const observed: string[] = [];
  for await (const event of connect({
    key: Buffer.alloc(32, 1),
    reconnect: false,
    localFiles: false,
  })) {
    if (event.type !== EventType.COLLECTION_SCHEMA) continue;
    observed.push(generateApplicationIntegrationTypes(getTypeGenerationInputs()));
  }
  expect(opens).toBe(1);
  expect(observed).toHaveLength(5);
  expect(observed[0]).toContain("HeroComponent");
  expect(observed[1]).toContain("caption?: string");
  expect(observed[2]).not.toContain("type HeroComponent");
  expect(observed[2]).toContain("DevHeroComponent");
  expect(observed[3]).toBe(observed[2]);
  expect(getTypeGenerationInputs()[0]?.components).toEqual([]);
});

test("versioned metadata races do not resurrect definitions or mutate structure, items or cursor", async () => {
  const { db } = await import("../../src/infra/db/db");
  const { collectionsTable, itemsTable, syncTable } = await import("../../src/infra/db/schema");
  const version = (revision: number) => ({ namespace: "1:42", epoch: "stable-epoch", revision });
  const hero = { name: "hero", props: { title: PropertyType.STRING } };
  const dev = { name: "devHero", props: { caption: PropertyType.STRING } };
  const schema = { title: PropertyType.STRING };
  const messages: WireEvent[] = [
    [EventType.COMPONENT_CATALOG, version(2), [dev], 10],
    [
      EventType.COLLECTION_SCHEMA,
      "pages",
      "Pages",
      schema,
      null,
      "old",
      11,
      {},
      [hero],
      version(1),
    ],
    [EventType.ITEM_CHANGED, [1, "pages", 123, { title: "kept" }], 12],
    [
      EventType.COMPONENT_CATALOG,
      version(3),
      [{ ...dev, props: { caption: PropertyType.STRING, subtitle: PropertyType.STRING } }],
      13,
    ],
    [EventType.COMPONENT_CATALOG, version(2), [], 14],
    [
      EventType.COLLECTION_SCHEMA,
      "pages",
      "New structural display",
      schema,
      null,
      "old",
      15,
      {},
      [hero],
      version(1),
    ],
    [EventType.COMPONENT_CATALOG, version(4), [], 16],
    [
      EventType.COLLECTION_SCHEMA,
      "pages",
      "Legacy structural display",
      schema,
      null,
      "old",
      17,
      {},
      [hero],
    ],
  ];
  globalThis.WebSocket = class {
    constructor() {
      throw new Error("Use local SSE");
    }
  } as never;
  let opens = 0,
    acks = 0;
  globalThis.fetch = ((_input, init) => {
    if (init?.method === "POST") {
      acks++;
      return Promise.resolve(Response.json({}));
    }
    opens++;
    let i = 0;
    return Promise.resolve(
      new Response(
        new ReadableStream<Uint8Array>({
          pull(c) {
            if (i === messages.length) c.close();
            else c.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(messages[i++])}\n\n`));
          },
        }),
        { headers: { "Content-Type": "text/event-stream" } },
      ),
    );
  }) as typeof fetch;
  let n = 0;
  let itemState = db.select().from(itemsTable).all();
  let schemaState = db.select().from(collectionsTable).all();
  let indexState = db.select().from(syncTable).all();
  for await (const _event of connect({
    key: Buffer.alloc(32, 1),
    reconnect: false,
    localFiles: false,
  })) {
    n++;
    const output = generateApplicationIntegrationTypes(getTypeGenerationInputs());
    expect(output).not.toContain("type HeroComponent");
    if (n === 3) {
      itemState = db.select().from(itemsTable).all();
      schemaState = db.select().from(collectionsTable).all();
      indexState = db.select().from(syncTable).all();
    }
    if (n === 4 || n === 5) {
      expect(output).toContain("subtitle: string");
      expect(db.select().from(itemsTable).all()).toEqual(itemState);
      expect(db.select().from(collectionsTable).all()).toEqual(schemaState);
      expect(db.select().from(syncTable).all()).toEqual(indexState);
    }
    if (n === 6) expect(getTypeGenerationInputs()[0]?.displayName).toBe("New structural display");
    if (n >= 7) expect(getTypeGenerationInputs()[0]?.components).toEqual([]);
  }
  expect(n).toBe(8);
  expect(opens).toBe(1);
  expect(acks).toBe(8);
  expect(db.select().from(itemsTable).all()).toEqual(itemState);
  expect(getTypeGenerationInputs()[0]?.displayName).toBe("Legacy structural display");
});

test("populated legacy store keeps old-server behavior and rotates credentials in place for the same authenticated app", async () => {
  const { setCollection } = await import("../../src/features/collections/setCollection");
  const { createItem } = await import("../../src/features/items/createItem");
  const { setSyncIndex } = await import("../../src/features/sync/setSyncIndex");
  const { db } = await import("../../src/infra/db/db");
  const { itemsTable, syncTable, collectionsTable, componentCatalogTable } =
    await import("../../src/infra/db/schema");
  setCollection("pages", "Pages", { title: PropertyType.STRING });
  createItem({ id: 7, collection: "pages", changedAt: 1, props: { title: "legacy" } });
  setSyncIndex(42);
  const data = () => ({
    items: db.select().from(itemsTable).all(),
    cursor: db.select().from(syncTable).all(),
    schemas: db
      .select({ name: collectionsTable.name, schema: collectionsTable.schema })
      .from(collectionsTable)
      .all(),
  });
  const before = data();
  let frames: unknown[] = [[EventType.PING]];
  globalThis.WebSocket = class {
    constructor() {
      throw new Error("Use synthetic SSE");
    }
  } as never;
  globalThis.fetch = ((_url, init) => {
    if (init?.method === "POST") return Promise.resolve(Response.json({}));
    let i = 0;
    return Promise.resolve(
      new Response(
        new ReadableStream<Uint8Array>({
          pull(c) {
            if (i === frames.length) c.close();
            else c.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(frames[i++])}\n\n`));
          },
        }),
        { headers: { "Content-Type": "text/event-stream" } },
      ),
    );
  }) as typeof fetch;
  const consume = async (key: number) => {
    for await (const _event of connect({
      key: Buffer.alloc(32, key),
      reconnect: false,
      localFiles: false,
    })) {
    }
  };
  await consume(1); // old server: no namespace assertion is invented
  expect(db.select().from(componentCatalogTable).get()).toBeUndefined();
  expect(data()).toEqual(before);
  const version = { namespace: "1:42", epoch: "same-app", revision: 1 };
  frames = [[EventType.COMPONENT_CATALOG, version, [{ name: "hero", props: {} }], 999]];
  await consume(2);
  expect(data()).toEqual(before);
  frames = [[EventType.COMPONENT_CATALOG, { ...version, revision: 2 }, [], 1000]];
  await consume(3); // bound application, legitimately rotated credential
  expect(data()).toEqual(before);
  const catalog = db.select().from(componentCatalogTable).get();
  frames = [[EventType.COMPONENT_CATALOG, { ...version, namespace: "1:43" }, [], 1001]];
  // oxlint-disable-next-line typescript/await-thenable -- Bun rejects assertions must be awaited at runtime.
  await expect(consume(4)).rejects.toThrow("namespace/epoch mismatch");
  expect(db.select().from(componentCatalogTable).get()).toEqual(catalog);
  expect(data()).toEqual(before);
});

test("authenticated catalog namespace and epoch reject a different known identity without resetting data", async () => {
  const { applyComponentCatalog } =
    await import("../../src/features/collections/applyComponentCatalog");
  const { db } = await import("../../src/infra/db/db");
  const { componentCatalogTable } = await import("../../src/infra/db/schema");
  const version = { namespace: "1:42", epoch: "one", revision: 2 };
  applyComponentCatalog(version, []);
  const before = db.select().from(componentCatalogTable).all();
  expect(() => applyComponentCatalog({ ...version, namespace: "1:43" }, [])).toThrow(
    "namespace/epoch",
  );
  expect(() => applyComponentCatalog({ ...version, epoch: "two" }, [])).toThrow("namespace/epoch");
  expect(db.select().from(componentCatalogTable).all()).toEqual(before);
});
