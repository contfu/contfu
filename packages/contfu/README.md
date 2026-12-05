# @contfu/contfu

Contfu runtime and local store library for Contfu-powered applications.

Use this package when you want to receive Sync Messages through the Connector, apply them into a local SQLite database, process Media Files, and query content locally. If your application should query a user-hosted Server over HTTP, use `@contfu/client` instead. To host that HTTP query API over this runtime and Local Store, use `@contfu/server`.

## Usage

By default, `@contfu/contfu` stores its SQLite database at `data/contfu.sqlite`. Override this with the `DATABASE_URL` environment variable when needed.

```ts
import { connect } from "@contfu/contfu";

// Run the Contfu runtime: receive Sync Messages and write the Local Store.
for await (const event of connect()) {
  console.log(event.type, event);
}
```

Completed snapshots reconcile Local Store membership within the collection names
declared by `SNAPSHOT_START`. Existing items absent from that snapshot are
tombstoned and their local file associations are removed at `SNAPSHOT_END`;
collections outside its scope are untouched. Interrupted or superseded snapshots
never prune items. Legacy snapshot markers without an explicit collection scope
continue to apply received changes but do not prune absent items.
Full target-state resync fences the active cloud stream owner so its reconnect
delivers a new authoritative snapshot rather than relying only on replayed
upserts. Item refresh commands do not claim snapshot completion.

## Application identity and component catalogs

A current server authenticates an application namespace and epoch before sending content, independently of the component catalog payload. The Local Store remembers that identity, not credential bytes: legitimate key rotation for the same application works in the same populated database. Older stores upgrade in place; binding a current session does not establish the provenance of their older records. Older servers without identity metadata remain legacy-compatible; their identity cannot be inferred.

Connecting a known store to a different namespace or epoch fails before applying schema/items and leaves its data intact. Use a separate Local Store (`DATABASE_URL`) for another application. Do not delete/reset the existing store merely to retry an identity error. Live catalog-bucket loss/recreation and epoch reattachment are unsupported, not an automatic recovery procedure.

Application catalogs and authenticated catalog identity require a catalog-aware SDK and Connector. This protocol is currently unreleased; no numbered released minimum is established yet. Older clients can retain ordinary schema/item compatibility while ignoring event 13 (older Connectors may log an unknown-event warning for each catalog), but cannot update component definitions or enforce authenticated catalog identity.

`connect()` can yield `COMPONENT_CATALOG` (event 13) as well as item/schema events. Catalogs apply atomically, independently of structural schemas, and do not advance the item cursor. An unavailable or oversized catalog payload preserves existing definitions; it is not an empty catalog. Once SQL identity is anchored, a missing initialized body, retired body, or foreign-epoch body can degrade metadata using that trusted identity: definitions remain stale, ordinary sync may continue, and publication remains owed with an operator warning. The KV body/retirement marker is not automatically replaced or recreated. This certifies data availability only, not metadata recovery after resets/restores, bucket reattachment, or ABA resilience. An explicit empty catalog still clears definitions. Authenticated identity conflicts remain fatal even when the payload is unavailable.

## Entry points

| Import                  | Runtime                                                                                                                         |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `@contfu/contfu`        | Default Contfu runtime entry. Uses Bun's DB client under Bun and a Node-compatible fallback elsewhere.                          |
| `@contfu/contfu/node`   | Node.js Contfu runtime entry that loads the Node SQLite client directly.                                                        |
| `@contfu/contfu/shared` | Shared Contfu runtime exports without the `db` singleton export; still intended for server-side local-store code, not browsers. |

## File and media processing

`@contfu/contfu` is the embedded Contfu runtime and local store. During `connect()`, it receives item data and File references, downloads referenced files from their source URLs, stores them locally, and processes media inside the application boundary. Contfu does not own file storage or media processing for this package.

You can plug in custom local or application-operated file storage and media optimization by passing `fileStore` and `mediaOptimizer` options to `connect()`:

```ts
import { connect } from "@contfu/contfu";
import { BunFileStore } from "@contfu/bun-file-store";
import { M4kOptimizer } from "@contfu/media-optimizer";

for await (const event of connect({
  fileStore: new BunFileStore("/var/contfu/files"),
  mediaOptimizer: new M4kOptimizer(),
})) {
  // Files are downloaded, stored, and processed by the Contfu runtime while Sync Messages are applied.
}
```

## Public exports

The package barrel exports the Contfu runtime and local store library surface used by embedded applications:

- Runtime orchestration: `connect`, `contfu`, `createRuntimeEventMonitor`, and runtime status/event types.
- Local Store access: `db`, generated table definitions, row/update types, item CRUD helpers, collection helpers, sync-index helpers, and file helpers.
- Querying: `findItems`, `queryItems`, `getItemById`, `QueryResultArray`, filter builders such as `eq`, `and`, `linksTo`, and typed query helper types.
- Media and files: `FileStore`, `DBStore`, `fileStore`, `loadFile`, `convertMedia`, media optimizer/config types, and file progress/content types.
- Hooks and utilities: event hook composition helpers, `generateTypes`, local-store count/list helpers, `deleteNulls`, and `detectRuntime`.

`@contfu/contfu/shared` omits the root-only `db` singleton export but otherwise exposes the shared library API used by the runtime-specific entry points.

## Import boundaries (VSA)

- `features/<slice>/` contains public feature modules with at most one exported callable each.
- `shared/<topic>/` contains reusable implementation and `domain/` contains pure business rules.
- `infra/` contains storage and runtime adapters.

Feature slices may use the architecture layers, but may not import sibling feature slices.
The top-level `connect` module is the explicit composition root. Oxlint enforces both this
path-aware boundary and the one-callable-export rule as errors without slice-specific exceptions.

## Collection-scoped identities (breaking change)

Query results expose `$id` as an `ItemIdentity` tuple: `[collection, numericId]`.
The same managed numeric ID may appear in multiple collections with different
properties. Keep both dimensions when caching, linking, looking up, or deleting items.

```ts
import { getItemById, findItems } from "@contfu/contfu";

const article = getItemById(["articles", 30]);
const references = findItems({ filter: 'linksTo() = ["articles",30]' });
```

REF values and internal rich-content anchor destinations use the same tuple; REFS
values are arrays of tuples. Schema messages include `refTargets`, identifying the
single delivered collection for each relation. Missing or ambiguous destinations
are rejected rather than guessed. Use `eq(item.$id, ["articles", 30])` in typed filters.

Upgrade the backend, core, Connector, Contfu, Server, and generated consumer types
together. On the first writable open, legacy synchronized SQLite tables (including
file metadata/media caches) and the sync checkpoint are automatically reset and
rebuilt through replay. Unrelated tables/configuration are preserved. Allow time
for replay and media processing; read-only replicas must receive an upgraded store.
