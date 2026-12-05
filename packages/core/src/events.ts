import { defineEnum, type EnumValue } from "./enums";
import type { Item } from "./items";
import type { ItemIdentity } from "./item-identity";

export const EventType = defineEnum({
  // Protocol messages (0-9)
  PING: 0,
  SNAPSHOT_START: 1,
  SNAPSHOT_END: 2,
  STREAM_CONNECTED: 3,
  STREAM_DISCONNECTED: 4,
  /** Correlated managed-file lease response (WebSocket only). */
  FILE_LEASE_RESPONSE: 5,
  // Collection events (10-29)
  COLLECTION_SCHEMA: 10,
  COLLECTION_RENAMED: 11,
  COLLECTION_REMOVED: 12,
  COMPONENT_CATALOG: 13,
  // Item events (30-49)
  ITEM_CHANGED: 30,
  ITEM_DELETED: 31,
});

export type EventType = EnumValue<typeof EventType>;

export const ClientEventType = defineEnum({
  ACK: 0,
  FILE_LEASE_REQUEST: 1,
});

export type ClientEventType = EnumValue<typeof ClientEventType>;

type EventBase<T extends EventType> = {
  type: T;
};

/**
 * Provides a created or changed item.
 */
export type ItemChangedEvent = EventBase<typeof EventType.ITEM_CHANGED> & {
  item: Item;
};

/**
 * Provides the collection-scoped identity of a deleted item.
 * This is only sent, if the source supports web hooks.
 */
export type ItemDeletedEvent = EventBase<typeof EventType.ITEM_DELETED> & {
  item: ItemIdentity;
};

export type ItemEvent = ItemChangedEvent | ItemDeletedEvent;

/**
 * Sync event emitted by /api/sync. Includes the event stream index.
 */
export type SyncItemChangedEvent = ItemChangedEvent & {
  index: number;
};

export type SyncItemDeletedEvent = ItemDeletedEvent & {
  index: number;
};

export type SyncEvent = SyncItemChangedEvent | SyncItemDeletedEvent;
