# Deployment

**Contfu** is a managed service — you use it at [contfu.com](https://contfu.com) and
never host it. What you deploy is the **Contfu runtime and local store library** that holds your synchronized
content, in one of two shapes:

- **Self-hosted Server** — run the prebuilt `@contfu/server` (Docker image, or Bun
  process) as an HTTP query API that any number of clients query over HTTP.
- **Embedded runtime** — import `@contfu/contfu`, the Contfu runtime and local store library, into your own app process and query
  the Local Store in-process.

Both run the same Contfu runtime under the hood: the [Connector](./concepts.md) receives
**Sync Messages** from Contfu, applies them to a SQLite **Local Store**, and
downloads and processes **Files** and **Media** inside your boundary.

```
                    self-hosted Server                embedded
Contfu ─sync─▶ @contfu/server ─HTTP─▶ app   |  app + @contfu/contfu
                       (Local Store)                  (Local Store, in-process)
```

## Authentication key

Both shapes need the Contfu runtime's authentication key to connect to Contfu.
This is the app integration's key (the `CONTFU_KEY` written by
[`contfu setup`](./integrations.md#create-one)), distinct from the CLI's user credentials.

When the key is unset, the Contfu runtime does **not** connect — but the Server/embedded app
can still query an existing Local Store. This is useful for read-only replicas or local
development against a pre-seeded database. See [Offline replicas](./offline-replicas.md) for
read-only SQLite replicas and the single-consumer sync constraint.

## Self-hosted Server

### Docker

```bash
docker run -d \
  -p 3001:3001 \
  -v contfu-data:/data \
  -e CONTFU_KEY=your-authentication-key \
  contfu/server:latest
```

The image runs the Contfu runtime and exposes the HTTP query API on port `3001`. Mount a
volume at `/data` to persist the SQLite store across restarts.

### Bun

`@contfu/server` is a thin Bun HTTP wrapper you can run or embed directly:

```ts
import serve from "@contfu/server";

serve({ port: 3000 });
```

Or compose with your own `Bun.serve`:

```ts
import { createServeOptions } from "@contfu/server";

Bun.serve({ ...createServeOptions(), port: 3000 });
```

`serve(opts)` accepts `{ port, db, i18n }`; everything else comes from environment
variables below. `@contfu/server` also ships a `contfu-server` binary (`contfu-server --db <path> --port 3001`).

### Environment variables

| Variable                     | Default            | Description                                                                |
| ---------------------------- | ------------------ | -------------------------------------------------------------------------- |
| `CONTFU_KEY`                 | —                  | Authentication key for Contfu (base64url). Unset → no sync, query-only.    |
| `PORT`                       | `3001`             | HTTP port for `@contfu/server` / `contfu-server`.                          |
| `CONTFU_DB` / `DATABASE_URL` | `/data/db` (image) | SQLite Local Store path.                                                   |
| `FILE_URL`                   | (in the database)  | File storage location — see below.                                         |
| `M4K_URL`                    | —                  | Remote media optimizer endpoint (`@contfu/media-optimizer-remote`).        |
| `CONTFU_BASIC_AUTH`          | —                  | `user:password` to require HTTP basic auth on every request.               |
| `CONTFU_DEFAULT_LOCALE`      | —                  | Default locale for clients that send none.                                 |
| `CONTFU_FALLBACK_LOCALE`     | —                  | Fallback locale; `true` = fall back to the default, `false` = no fallback. |

See [Localization → Server defaults](./i18n.md#server-defaults) for the locale variables.

### Basic auth

Set `CONTFU_BASIC_AUTH=user:password` to protect every request. Clients must then send a
matching `Authorization: Basic …` header. `@contfu/client` can attach it directly:

```ts
import { contfuClient } from "@contfu/client";

const query = contfuClient("https://content.example.com", undefined, {
  basicAuth: "user:password",
});
```

### HTTP API

The query client uses the Server's public HTTP API, and the same routes are useful for
health checks or debugging:

| Route                                              | Purpose                                                                                           |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `GET /api/items`                                   | Query items with the documented query parameters (`filter`, `sort`, `limit`, etc.).               |
| `GET /api/collections/:name/items`                 | Query one collection; accepts the same query parameters as `/api/items`.                          |
| `GET /api/collections/:collection/items/:id`       | Fetch one item by collection and numeric item id; supports `include` and `with`.                  |
| `GET /api/collections/:collection/items/:id/files` | List files linked to one item.                                                                    |
| `GET /api/collections`                             | List collections.                                                                                 |
| `GET /api/collections/:name`                       | Return collection metadata, admin query rows, and generated types.                                |
| `GET /api/query-items`                             | UI/admin item listing endpoint with collection, change-window, filter, sort, and page parameters. |
| `GET /api/types`                                   | Return generated application TypeScript types.                                                    |
| `GET /api/status`                                  | Return item, collection, file, and sync-status counts.                                            |
| `GET /api/live`                                    | Server-sent events for runtime status and data-change notifications.                              |
| `GET /files/:path`                                 | Serve stored files and on-demand media variants.                                                  |

When Basic auth is enabled, it applies to all of these routes.

## Embedded runtime

Run the Contfu runtime and local store library inside your own process and query it directly — no network hop:

```ts
import { EventType } from "@contfu/core";
import { contfu } from "@contfu/contfu";

const { query, events, fileStore, handleFileRequest } = contfu({
  key: process.env.CONTFU_KEY, // falls back to process.env.CONTFU_KEY
});

// Drive synchronization by consuming the live event stream.
for await (const event of events) {
  if (event.type === EventType.ITEM_CHANGED) console.log(event.item);
}

const posts = await query("blogPost", { limit: 10 });
```

`contfu(options)` returns:

- `query` — the typed [query callable](./querying.md).
- `events` — a hot `AsyncIterable` of [Sync events](#sync-event-stream); iterating it keeps
  the Local Store current and auto-reconnects with backoff.
- `fileStore` — the active file store.
- `handleFileRequest(request, filePath)` — serve stored files and on-demand media variants
  from your own routes.

The default Local Store path is `data/contfu.sqlite`; override with `DATABASE_URL`.

### Runtime options

| Option                  | Default                  | Description                                                                                                                                                     |
| ----------------------- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `key`                   | `process.env.CONTFU_KEY` | Contfu auth key.                                                                                                                                                |
| `contract`              | —                        | Generated `defineContract(...)` token pinning collection versions, inferring query types, reporting active versions, and pruning old local versions on startup. |
| `offline`               | `false`                  | Suppress background sync while keeping local queries and file serving active. See [Offline replicas](./offline-replicas.md).                                    |
| `database`              | default SQLite client    | Explicit SQLite client from `createDatabaseClient(path, { readonly? })`.                                                                                        |
| `filesBasePath`         | `"/files"`               | Base URL prefix for resolved local file URLs.                                                                                                                   |
| `fileStore`             | database-backed          | Where downloaded files are stored ([below](#file--media-storage)).                                                                                              |
| `mediaOptimizer`        | —                        | Media processing implementation.                                                                                                                                |
| `mediaMaster`           | enabled                  | Canonical local master storage (AVIF image, H.264/AAC MP4 video, Opus audio by default); set `false` globally or per media type to opt out.                     |
| `transformMedia`        | —                        | Sync-time media conversion rules (format constraints, include/exclude filters).                                                                                 |
| `mediaVariants`         | —                        | Named variant presets for on-demand serving and optional pre-generation.                                                                                        |
| `localFiles`            | `true`                   | Download remote files into your storage.                                                                                                                        |
| `cacheOptimizedFiles`   | `true`                   | Cache optimized variants in the database.                                                                                                                       |
| `mediaQueueConcurrency` | `2`                      | Concurrent media download/processing jobs.                                                                                                                      |
| `i18n`                  | —                        | App-level locale defaults ([Localization](./i18n.md#embedded-runtime)).                                                                                         |

### Platform builds

| Import                  | Runtime                                                                                                                         |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `@contfu/contfu`        | Default Contfu runtime entry. Uses Bun's DB client under Bun and a Node-compatible fallback elsewhere.                          |
| `@contfu/contfu/node`   | Node.js Contfu runtime entry that loads the Node SQLite client directly.                                                        |
| `@contfu/contfu/shared` | Shared Contfu runtime exports without the `db` singleton export; still intended for server-side local-store code, not browsers. |

### Sync event stream

For server-side apps that only need raw live updates (not a query layer), consume the
Connector directly with `@contfu/connect`:

```ts
import { EventType } from "@contfu/core";
import { connect } from "@contfu/connect";

for await (const event of connect()) {
  if (event.type === EventType.ITEM_CHANGED) console.log(event.item);
}
```

`connect()` yields events with numeric `EventType` values from `@contfu/core`, including
`ITEM_CHANGED`, `ITEM_DELETED`, `COLLECTION_SCHEMA`, `COLLECTION_RENAMED`,
`COLLECTION_REMOVED`, `SNAPSHOT_START`, and `SNAPSHOT_END` (plus `STREAM_CONNECTED` and
`STREAM_DISCONNECTED` when `connectionEvents: true` is passed). It auto-reconnects; tune it with
`{ key, reconnect, initialReconnectDelay, maxReconnectDelay, connectionEvents, commandResults }`.

### Sync acceptance and media repair

A Sync Message ACK confirms that the Contfu runtime accepted the item into its Local Store and queued any referenced file work. It does **not** mean that a file has downloaded, been transformed, or had its variants generated. File downloads and media processing continue asynchronously in the local media queue.

When local file work finds a missing source URL or a repairable URL failure (HTTP `401`, `403`, or `404`), the Contfu runtime automatically requests a targeted source refresh and redelivery when the connected source can provide it. Requests are coalesced per collection and survive stream reconnection. This is the normal repair path for expired or rejected Service URLs; **Reset Source State** and **Reset Target State** are operator recovery tools, not routine media repair steps.

A refresh request only asks Contfu to repair the item. It does not guarantee that the Service can issue a fresh URL, that the source pull succeeds, or that local download and processing have finished.

## File & media storage

By default, files the Contfu runtime downloads are stored **in the SQLite database**. Set
`FILE_URL` (Server) or pass a `fileStore` (embedded) to store them on the filesystem or in
S3-compatible object storage instead.

Remote file IDs are derived from the remote URL origin and path (query strings are excluded so
refreshed signed URLs remain stable). This keeps identical paths from different hosts isolated.
Older path-only IDs remain readable in stored item references; a later sync that receives the
remote URL replaces that reference with the origin-aware ID.

| `FILE_URL` value       | Storage                       |
| ---------------------- | ----------------------------- |
| _(unset)_              | In the SQLite database.       |
| `/data/file`           | Local filesystem path.        |
| `s3://my-bucket/files` | S3-compatible object storage. |

### S3-compatible storage

When `FILE_URL` is an `s3://` URL, Bun's native S3 support is used. Configure credentials
via environment variables (each falls back to its `AWS_*` equivalent):

| Variable               | Description                                   |
| ---------------------- | --------------------------------------------- |
| `S3_ACCESS_KEY_ID`     | Access key.                                   |
| `S3_SECRET_ACCESS_KEY` | Secret key.                                   |
| `S3_ENDPOINT`          | Endpoint URL (required for non-AWS services). |
| `S3_REGION`            | Region (default `us-east-1`).                 |
| `S3_BUCKET`            | Default bucket.                               |
| `S3_SESSION_TOKEN`     | Temporary session token (optional).           |

Works with AWS S3, Cloudflare R2, DigitalOcean Spaces, MinIO, and any S3-compatible
service. Example with Cloudflare R2:

```bash
docker run -d \
  -p 3001:3001 \
  -v contfu-data:/data \
  -e CONTFU_KEY=your-authentication-key \
  -e FILE_URL=s3://my-bucket/files \
  -e S3_ACCESS_KEY_ID=your-access-key \
  -e S3_SECRET_ACCESS_KEY=your-secret-key \
  -e S3_ENDPOINT=https://account-id.r2.cloudflarestorage.com \
  contfu/server:latest
```

### Custom stores in embedded mode

In embedded mode, pass concrete implementations:

```ts
import { contfu } from "@contfu/contfu";
import { BunFileStore } from "@contfu/bun-file-store";
import { M4kOptimizer } from "@contfu/media-optimizer";

const { query, events } = contfu({
  fileStore: new BunFileStore("/var/contfu/files"),
  mediaOptimizer: new M4kOptimizer(),
});
```

Files are downloaded, stored, and processed inside your application boundary while Sync
Messages are applied — Contfu never owns file storage or media processing.

## Choosing a shape

|             | Embedded                                    | Server + Client                                  |
| ----------- | ------------------------------------------- | ------------------------------------------------ |
| Network hop | None (in-process)                           | HTTP                                             |
| Consumers   | The host process                            | Any number, incl. browser/edge                   |
| Package     | `@contfu/contfu`                            | `@contfu/server` + `@contfu/client`              |
| Best for    | A single server app reading content locally | Multiple apps/services, or a separate query tier |

Because the [query API is identical](./querying.md#two-clients-one-api), you can start
embedded and move to Server + Client (or vice versa) without rewriting query code.
