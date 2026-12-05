# @contfu/connect

Connector package for Contfu runtimes.

Connects to Contfu and yields typed Sync Messages as an async generator. Handles reconnection automatically by default.

## Usage

```ts
import { connect } from "@contfu/connect";
import { EventType } from "@contfu/core";

for await (const event of connect()) {
  if (event.type === EventType.ITEM_CHANGED) {
    console.log(event.item);
  }
}
```

## Options

```ts
connect({
  key?: Buffer,                  // Auth key (falls back to CONTFU_KEY env var)
  reconnect?: boolean,           // Auto-reconnect on disconnect (default: true)
  initialReconnectDelay?: number, // ms, default 1000
  maxReconnectDelay?: number,     // ms, default 30000
  connectionEvents?: boolean,     // Yield stream lifecycle events as well as sync events
  onApplicationIdentity?: (identity: { namespace: string; epoch: string }) => void | Promise<void>,
});
```

Pass `reconnect: false` when the caller should receive the first connection error instead of retrying.

## Identity and metadata transport

A current server sends an unbatched `[PING, { namespace, epoch }]` prelude before data. The connector invokes `onApplicationIdentity` before yielding schemas/items; callback failures are fatal, including when automatic reconnect is enabled. Raw Connector consumers can validate their own persistent store here. `@contfu/contfu` handles that validation for its SQLite Local Store. Older servers may omit identity, so its absence is not proof of application ownership.

The prelude and keepalives need no data ACK. Component catalogs use event 13 and do not advance item cursors. The Connector ACKs received data batches even when they contain no indexed items; a compatible server must serialize every non-transient batch's ACK boundary, including catalogs and schemas, before releasing the next batch. Metadata must not be assigned a fake item index to obtain an ACK.

## Events

`connect()` yields sync events from `@contfu/core`'s numeric `EventType` enum:

- `EventType.ITEM_CHANGED`
- `EventType.ITEM_DELETED`
- `EventType.COLLECTION_SCHEMA`
- `EventType.COLLECTION_RENAMED`
- `EventType.COLLECTION_REMOVED`

With `connectionEvents: true`, it can also yield stream lifecycle events:

- `EventType.STREAM_CONNECTED`
- `EventType.STREAM_DISCONNECTED`
- `EventType.SNAPSHOT_START`
- `EventType.SNAPSHOT_END`

The package also exports `connectToStream` and the public event/item TypeScript types used by these generators.
