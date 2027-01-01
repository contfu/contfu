import {
  CommandResult,
  EventType,
  normalizeQueryArgs,
  resolveQueryFilter,
  resolveQueryWithFunctions,
  all,
  and,
  contains,
  eq,
  gt,
  gte,
  like,
  linkedFrom,
  linksTo,
  lt,
  lte,
  ne,
  notLike,
  oneOf,
  or,
  type ContfuContract,
  type ContractVersionMap,
} from "@contfu/core";
import type { ItemEvent, StreamEvent } from "@contfu/connect";
import type { FileStore } from "./domain/files";
import type { ClientI18nConfig, LocaleScope } from "./domain/i18n";
import {
  assertMediaCapabilities,
  NO_MEDIA_CAPABILITIES,
  type BuiltInMediaCapabilities,
  type MediaCapabilities,
  type MediaMasterConfig,
  type MediaOptimizer,
  type MediaVariants,
  type ServerCapabilities,
  type TransformMediaRule,
} from "./domain/media";
import type { QueryLocale, TypedContfuClient } from "./domain/query-types";
import { findItems } from "./features/items/findItems";
import { pruneCollectionVersionsForContract } from "./features/collections/pruneCollectionVersionsForContract";
import { connect } from "./connect";
import { db, withDatabase } from "./infra/db/db";
import { handleFileRequest as handleFileRequestImpl } from "./infra/http";
import { autoMediaOptimizer } from "./infra/media/composite-optimizer";
import { fileStore as defaultFileStore } from "./infra/media/media-defaults";

export type ContfuOptions<
  CMap = unknown,
  Caps extends MediaCapabilities = BuiltInMediaCapabilities,
> = {
  /** Read local content without opening a sync connection, even when a key is configured. */
  offline?: boolean;
  fileStore?: FileStore;
  mediaOptimizer?: MediaOptimizer<Caps>;
  /** Sync-time media conversion rules (format constraints, include/exclude filters). */
  transformMedia?: TransformMediaRule<CMap, NoInfer<Caps>>[];
  /** Named variant presets for on-demand serving and optional sync-time pre-generation. */
  mediaVariants?: MediaVariants<CMap, NoInfer<Caps>>;
  /** Canonical local masters for reprocessing without redownloading. Default: enabled. */
  mediaMaster?: false | MediaMasterConfig<NoInfer<Caps>>;
  /** Authentication key. Falls back to process.env.CONTFU_KEY. */
  key?: string;
  /** Cache optimized file variants in the database. Default: true */
  cacheOptimizedFiles?: boolean;
  /** Localize remote files into Contfu storage. Default: true */
  localFiles?: boolean;
  /** Base path used when resolving internal file metadata URLs. Default: /files */
  filesBasePath?: string;
  /** Number of concurrent media download/processing jobs. Default: 2 */
  mediaQueueConcurrency?: number;
  /** Optional app-level i18n overrides. DB config remains the source of truth. */
  i18n?: ClientI18nConfig<QueryLocale<CMap>>;
  /** Database used by this instance's background sync worker. */
  database?: Parameters<typeof withDatabase>[0];
  /**
   * Generated contract token from `contfu integrations types`.
   * Infers `CMap`, pins reads to those collection versions, reports active versions on connect,
   * and prunes older archived local versions on startup.
   */
  contract?: ContfuContract<CMap>;
};

export type SyncEvent = ItemEvent | StreamEvent;

export type ContfuInstance<CMap, Caps extends MediaCapabilities = BuiltInMediaCapabilities> = {
  query: TypedContfuClient<CMap>;
  fileStore: FileStore;
  mediaOptimizer: MediaOptimizer<Caps>;
  capabilities: ServerCapabilities;
  events: AsyncIterable<SyncEvent>;
  handleFileRequest(request: Request, filePath: string): Promise<Response>;
};

export function contfu<CMap = unknown, Caps extends MediaCapabilities = BuiltInMediaCapabilities>(
  options: ContfuOptions<CMap, Caps> = {},
): ContfuInstance<CMap, Caps> {
  const fileStore = options.fileStore ?? defaultFileStore;
  const mediaOptimizer =
    options.mediaOptimizer ?? (autoMediaOptimizer() as unknown as MediaOptimizer<Caps>);

  if (mediaOptimizer.capabilities) {
    assertMediaCapabilities(
      {
        transformMedia: options.transformMedia,
        mediaVariants: options.mediaVariants,
        mediaMaster: options.mediaMaster,
      },
      mediaOptimizer.capabilities,
    );
  }

  const capabilities: ServerCapabilities = {
    media: mediaOptimizer.capabilities ?? NO_MEDIA_CAPABILITIES,
  };
  const key = options.key ?? process.env.CONTFU_KEY;
  const targetDb = options.database ?? db;
  const contractVersions = options.contract?.collections;

  if (contractVersions && Object.keys(contractVersions).length > 0) {
    try {
      pruneCollectionVersionsForContract(contractVersions, targetDb);
    } catch {
      // Read-only SQLite replicas skip version pruning.
    }
  }

  return {
    query: createLocalTypedClient(
      targetDb,
      options.i18n,
      {},
      options.filesBasePath,
      contractVersions,
    ),
    fileStore,
    mediaOptimizer,
    capabilities,
    events:
      key && !options.offline
        ? createHotEventStream(key, fileStore, mediaOptimizer, options)
        : emptyAsyncIterable(),
    handleFileRequest: (request, filePath) => {
      const handle = () =>
        handleFileRequestImpl<CMap>(request, filePath, {
          ...options,
          mediaOptimizer,
          mediaVariants: options.mediaVariants as MediaVariants<CMap> | undefined,
          mediaMaster: options.mediaMaster as false | MediaMasterConfig | undefined,
          key,
          fileStore,
          cacheOptimizedFiles: options.offline ? false : options.cacheOptimizedFiles,
        });
      return options.database ? withDatabase(options.database, handle) : handle();
    },
  };
}

type Subscriber = {
  queue: SyncEvent[];
  reads: ((result: IteratorResult<SyncEvent>) => void)[];
  closed: boolean;
};

const HOT_STREAM_INITIAL_RESTART_DELAY_MS = 1_000;
const HOT_STREAM_MAX_RESTART_DELAY_MS = 30_000;

function createHotEventStream<CMap, Caps extends MediaCapabilities>(
  key: string,
  fileStore: FileStore,
  mediaOptimizer: MediaOptimizer<Caps>,
  options: ContfuOptions<CMap, Caps>,
): AsyncIterable<SyncEvent> {
  const subscribers = new Set<Subscriber>();
  let completed = false;

  const publish = (event: SyncEvent) => {
    for (const sub of subscribers) {
      const resolve = sub.reads.shift();
      if (resolve) resolve({ value: event, done: false });
      else sub.queue.push(event);
    }
  };

  const complete = () => {
    completed = true;
    for (const sub of subscribers) {
      for (const resolve of sub.reads) resolve({ value: undefined, done: true });
      sub.reads = [];
    }
    subscribers.clear();
  };

  const run = async () => {
    let restartDelay = HOT_STREAM_INITIAL_RESTART_DELAY_MS;

    while (true) {
      try {
        for await (const event of connect({
          connectionEvents: true,
          reconnect: true,
          key: Buffer.from(key, "base64url"),
          fileStore,
          mediaOptimizer,
          transformMedia: options.transformMedia as TransformMediaRule<CMap>[] | undefined,
          mediaVariants: options.mediaVariants as MediaVariants<CMap> | undefined,
          mediaMaster: options.mediaMaster as false | MediaMasterConfig | undefined,
          localFiles: options.localFiles ?? true,
          mediaQueueConcurrency: options.mediaQueueConcurrency ?? 2,
          commandResults: false,
          contract: options.contract?.collections,
        })) {
          if (event.type === CommandResult.REFRESH || event.type === CommandResult.REFRESH_ALL) {
            continue;
          }
          if (event.type === EventType.STREAM_CONNECTED) {
            restartDelay = HOT_STREAM_INITIAL_RESTART_DELAY_MS;
          }
          publish(event);
        }

        publish({
          type: EventType.STREAM_DISCONNECTED,
          reason: "Sync stream ended unexpectedly",
        });
      } catch (error) {
        publish({
          type: EventType.STREAM_DISCONNECTED,
          reason: error instanceof Error ? error.message : "Unknown sync stream error",
        });
      }

      await sleep(restartDelay);
      restartDelay = Math.min(restartDelay * 2, HOT_STREAM_MAX_RESTART_DELAY_MS);
    }
  };

  void Promise.resolve()
    .then(() => (options.database ? withDatabase(options.database, run) : run()))
    .catch((error) => {
      publish({
        type: EventType.STREAM_DISCONNECTED,
        reason: error instanceof Error ? error.message : "Unknown sync stream error",
      });
    })
    .finally(complete);

  return {
    [Symbol.asyncIterator](): AsyncIterator<SyncEvent> {
      const sub: Subscriber = { queue: [], reads: [], closed: false };
      if (!completed) subscribers.add(sub);

      return {
        next() {
          if (!sub.closed && sub.queue.length > 0) {
            return Promise.resolve({ value: sub.queue.shift()!, done: false });
          }
          if (sub.closed || completed) {
            return Promise.resolve({ value: undefined, done: true });
          }
          return new Promise<IteratorResult<SyncEvent>>((resolve) => {
            sub.reads.push(resolve);
          });
        },
        return() {
          sub.closed = true;
          sub.queue = [];
          subscribers.delete(sub);
          for (const resolve of sub.reads) resolve({ value: undefined, done: true });
          sub.reads = [];
          return Promise.resolve({ value: undefined, done: true });
        },
      };
    },
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function emptyAsyncIterable(): AsyncIterable<SyncEvent> {
  return {
    [Symbol.asyncIterator]() {
      return {
        next: () => Promise.resolve({ value: undefined, done: true }),
        return: () => Promise.resolve({ value: undefined, done: true }),
      };
    },
  };
}

function createLocalTypedClient<_CMap>(
  ctx = db,
  appI18n?: ClientI18nConfig<QueryLocale<_CMap>>,
  scope: LocaleScope<QueryLocale<_CMap>> = {},
  filesBasePath?: string,
  contract?: Readonly<ContractVersionMap>,
): any {
  // eslint-disable-next-line typescript-eslint/require-await -- mirrors async remote API for seamless local/remote switching
  const callable = async (first?: any, second?: any) => {
    const { options } = normalizeQueryArgs(first, second);
    const { collection, locale, fallback, ...rest } = options;
    const filter = resolveQueryFilter(rest.filter);
    const resolvedWith = resolveQueryWithFunctions(rest.with as any);

    if (collection) {
      const opts = {
        ...rest,
        locale,
        fallback,
        with: resolvedWith,
        filesBasePath,
        filter: filter
          ? `$collection = "${collection}" && (${filter})`
          : `$collection = "${collection}"`,
      };
      return findItems(opts, ctx, appI18n, scope, contract);
    }

    return findItems(
      { ...rest, locale, fallback, filter, with: resolvedWith, filesBasePath },
      ctx,
      appI18n,
      scope,
      contract,
    );
  };

  const withLocale = (
    locale: QueryLocale<_CMap> | false,
    fallback?: QueryLocale<_CMap> | true | false,
  ) => createLocalTypedClient(ctx, appI18n, { locale, fallback }, filesBasePath, contract);

  return Object.assign(callable, {
    all,
    oneOf,
    eq,
    ne,
    gt,
    gte,
    lt,
    lte,
    like,
    notLike,
    contains,
    and,
    or,
    linksTo,
    linkedFrom,
    withLocale,
  });
}
