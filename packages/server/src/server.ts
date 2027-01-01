import {
  countCollections,
  countDownloadedFiles,
  countFiles,
  countItems,
  countProcessedFiles,
  findItems,
  generateTypes,
  getCollectionSchemaByName,
  getFilesByItem,
  getItemById,
  getMediaOptimizer,
  getTypeGenerationInputs,
  listCollections,
  NO_MEDIA_CAPABILITIES,
  pruneStaleCollectionVersions,
  queryItems,
  createRuntimeEventMonitor,
  createDatabaseClient,
  withDatabase,
  type MediaOptimizer,
  type QueryItemsInput,
  type RuntimeNotification,
  type RuntimeStatus,
  type ServerCapabilities,
  type SyncEvent,
} from "@contfu/contfu";
import {
  CONTFU_CONTRACT_HEADER,
  generateApplicationIntegrationTypes,
  isValidSchemaVersion,
  parseContractHeader,
  type ContractVersionMap,
  type IncludeOption,
  type QueryOptions,
  type WithClause,
} from "@contfu/core";
import { basicAuth, checkBasicAuth } from "./basic-auth";
import { createServerContfu } from "./contfu";
import { handleFileRequest } from "./files";

// oxlint-disable-next-line typescript/no-redundant-type-constituents
type RouteRequest = Request & { params: Record<string, string> };

type LiveEvent =
  | { type: "ready"; ts: number }
  | { type: "sync-status"; state: RuntimeStatus["state"]; reason: string | null; ts: number }
  | Extract<RuntimeNotification, { type: "data-changed-batch" }>;

type QueryParseResult = { options: QueryOptions } | { error: string };
type RouteHandler = (request: RouteRequest) => Response | Promise<Response>;
export type ServerI18nOptions = {
  defaultLocale?: string;
  fallback?: string | true | false;
};

const HEARTBEAT_MS = 25_000;
const SERVER_IDLE_TIMEOUT_SECONDS = 60;
const encoder = new TextEncoder();
function toLiveEvent(event: RuntimeNotification): LiveEvent {
  if (event.type === "runtime-status") {
    return { type: "sync-status", state: event.state, reason: event.reason, ts: event.ts };
  }

  return event;
}

function subscribe(
  runtimeEvents: ReturnType<typeof createRuntimeEventMonitor>,
  subscriber: (event: LiveEvent) => void,
) {
  return runtimeEvents.subscribe((event) => subscriber(toLiveEvent(event)));
}

function serializeSseEvent(event: LiveEvent | { type: "ping"; ts: number }) {
  return `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
}

function json(data: unknown, status = 200) {
  return Response.json(data, { status });
}

function text(body: string, status = 200) {
  return new Response(body, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

function parseIntegerParam(value: string, name: "limit" | "offset") {
  if (!/^-?\d+$/.test(value)) {
    return { error: `Invalid '${name}' parameter` };
  }

  return Number.parseInt(value, 10);
}

function deserializeQueryParams(params: URLSearchParams): QueryParseResult {
  const options: QueryOptions = {};

  const filter = params.get("filter");
  if (filter) options.filter = filter;

  const search = params.get("search");
  if (search) options.search = search;

  const sort = params.get("sort");
  if (sort) {
    options.sort = sort.split(",").map((s) => s.trim());
  }

  const limit = params.get("limit");
  if (limit !== null) {
    const parsed = parseIntegerParam(limit, "limit");
    if (typeof parsed === "object") {
      return parsed;
    }
    options.limit = parsed;
  }

  const offset = params.get("offset");
  if (offset !== null) {
    const parsed = parseIntegerParam(offset, "offset");
    if (typeof parsed === "object") {
      return parsed;
    }
    options.offset = parsed;
  }

  const include = params.get("include");
  if (include) options.include = include.split(",").map((s) => s.trim()) as IncludeOption[];

  const withStr = params.get("with");
  if (withStr !== null) {
    try {
      options.with = JSON.parse(withStr) as WithClause;
    } catch {
      return { error: "Invalid 'with' parameter" };
    }
  }

  const fields = params.get("fields");
  if (fields !== null) {
    options.fields = fields === "" ? [] : fields.split(",").map((s) => s.trim());
  }

  if (params.get("flat") === "true") options.flat = true;
  const plainDatesAs = params.get("plainDatesAs");
  if (plainDatesAs === "string" || plainDatesAs === "milliseconds") {
    options.plainDatesAs = plainDatesAs;
  }
  if (params.get("includeDeleted") === "true") options.includeDeleted = true;
  if (params.get("onlyDeleted") === "true") options.onlyDeleted = true;

  const locale = params.get("locale");
  if (locale !== null) options.locale = locale === "false" ? false : locale;

  const fallback = params.get("fallback");
  if (fallback !== null) {
    options.fallback = fallback === "false" ? false : fallback === "true" ? true : fallback;
  }

  return { options };
}

function parseOptionalIntegerParam(value: string | null): number | undefined {
  if (value === null || value === "") return undefined;
  if (!/^-?\d+$/.test(value)) return undefined;
  return Number.parseInt(value, 10);
}

function parseQueryItemsInput(params: URLSearchParams): QueryItemsInput {
  const propFiltersParam = params.get("propFilters");
  let propFilters: QueryItemsInput["propFilters"];

  if (propFiltersParam) {
    try {
      const parsed = JSON.parse(propFiltersParam);
      if (Array.isArray(parsed)) {
        const validFilters = parsed.filter(
          (filter): filter is NonNullable<QueryItemsInput["propFilters"]>[number] =>
            filter !== null &&
            typeof filter === "object" &&
            typeof filter.key === "string" &&
            (filter.op === "eq" || filter.op === "contains") &&
            (typeof filter.value === "string" ||
              typeof filter.value === "boolean" ||
              (typeof filter.value === "number" && Number.isFinite(filter.value))),
        );
        propFilters = validFilters;
      }
    } catch {
      // ignore invalid filters and fall back to undefined
    }
  }

  const sortField = params.get("sortField");
  const sortDirection = params.get("sortDirection");

  return {
    collection: params.get("collection") ?? undefined,
    changedAtFrom: parseOptionalIntegerParam(params.get("changedAtFrom")),
    changedAtTo: parseOptionalIntegerParam(params.get("changedAtTo")),
    propFilters,
    sortField: sortField === "changedAt" || sortField === "collection" ? sortField : undefined,
    sortDirection: sortDirection === "asc" || sortDirection === "desc" ? sortDirection : undefined,
    page: parseOptionalIntegerParam(params.get("page")),
    pageSize: parseOptionalIntegerParam(params.get("pageSize")),
    includeDeleted: params.get("includeDeleted") === "true" ? true : undefined,
    onlyDeleted: params.get("onlyDeleted") === "true" ? true : undefined,
  };
}

function handleCollections() {
  return json(listCollections());
}

function handleQueryItems(request: Request) {
  const url = new URL(request.url);
  return json(queryItems(parseQueryItemsInput(url.searchParams)));
}

function hasI18nConfig(i18n: ServerI18nOptions): boolean {
  return i18n.defaultLocale !== undefined || i18n.fallback !== undefined;
}

function extractRequestContract(
  request: Request,
  params: URLSearchParams,
  collectionName?: string,
): ContractVersionMap | undefined {
  const fromHeader = parseContractHeader(request.headers.get(CONTFU_CONTRACT_HEADER));
  const fromParam = parseContractHeader(params.get("contract"));
  const base = fromHeader ?? fromParam;

  const vParam = params.get("v");
  if (collectionName && vParam && /^\d+$/.test(vParam)) {
    const version = Number.parseInt(vParam, 10);
    if (isValidSchemaVersion(version)) {
      return { ...base, [collectionName]: version };
    }
  }
  return base;
}

function findItemsWithServerI18n(
  options: QueryOptions,
  i18n: ServerI18nOptions,
  contract?: ContractVersionMap,
) {
  if (contract) {
    return findItems(
      options,
      undefined,
      hasI18nConfig(i18n) ? i18n : undefined,
      undefined,
      contract,
    );
  }
  if (!hasI18nConfig(i18n)) return findItems(options);
  return findItems(options, undefined, i18n);
}

function applyI18nDefaults(
  options: QueryOptions,
  params: URLSearchParams,
  i18n: ServerI18nOptions,
): QueryOptions {
  if (!params.has("locale") && i18n.defaultLocale !== undefined) {
    options.locale = i18n.defaultLocale;
  }
  if (!params.has("fallback") && i18n.fallback !== undefined) {
    if (i18n.fallback !== true || i18n.defaultLocale !== undefined) {
      options.fallback = i18n.fallback;
    }
  }
  return options;
}

function createItemsHandler(i18n: ServerI18nOptions) {
  return function handleItems(request: Request) {
    const url = new URL(request.url);
    const query = deserializeQueryParams(url.searchParams);
    if ("error" in query) {
      return text(query.error, 400);
    }
    const contract = extractRequestContract(request, url.searchParams);
    return json(
      findItemsWithServerI18n(
        applyI18nDefaults(query.options, url.searchParams, i18n),
        i18n,
        contract,
      ),
    );
  };
}

function createCollectionItemsHandler(i18n: ServerI18nOptions) {
  return function handleCollectionItems(request: RouteRequest) {
    const url = new URL(request.url);
    const name = decodeURIComponent(request.params.name);
    const query = deserializeQueryParams(url.searchParams);
    if ("error" in query) {
      return text(query.error, 400);
    }
    const options = applyI18nDefaults(query.options, url.searchParams, i18n);
    const contract = extractRequestContract(request, url.searchParams, name);
    const collectionFilter = `$collection = ${JSON.stringify(name)}`;
    options.filter = options.filter
      ? `${collectionFilter} && (${options.filter})`
      : collectionFilter;
    return json(findItemsWithServerI18n(options, i18n, contract));
  };
}

function handleItemFiles(request: RouteRequest) {
  const id = Number(decodeURIComponent(request.params.id));
  if (!Number.isSafeInteger(id) || id <= 0) return text("Invalid item id", 400);
  return json(getFilesByItem([decodeURIComponent(request.params.collection), id]));
}

function handleItemById(request: RouteRequest) {
  const url = new URL(request.url);
  const id = Number(decodeURIComponent(request.params.id));
  if (!Number.isSafeInteger(id) || id <= 0) return text("Invalid item id", 400);
  const query = deserializeQueryParams(url.searchParams);
  if ("error" in query) {
    return text(query.error, 400);
  }
  const collection = decodeURIComponent(request.params.collection);
  const contract = extractRequestContract(request, url.searchParams, collection);
  const { include, with: withClause, includeDeleted, onlyDeleted, plainDatesAs } = query.options;
  const options: {
    include?: IncludeOption[];
    with?: WithClause;
    includeDeleted?: boolean;
    onlyDeleted?: boolean;
    plainDatesAs?: "string" | "milliseconds";
    contract?: ContractVersionMap;
  } = {};

  if (include) {
    options.include = include;
  }

  if (withClause !== undefined) {
    options.with = withClause;
  }
  if (includeDeleted) options.includeDeleted = true;
  if (onlyDeleted) options.onlyDeleted = true;
  if (plainDatesAs) options.plainDatesAs = plainDatesAs;
  if (contract) options.contract = contract;

  const item = getItemById([collection, id], options);
  if (!item) {
    return text("Item not found", 404);
  }

  return json({ data: item });
}

function handleStatus(runtimeEvents: ReturnType<typeof createRuntimeEventMonitor>) {
  return json({
    itemCount: countItems(),
    collectionCount: countCollections(),
    fileCount: countFiles(),
    downloadedCount: countDownloadedFiles(),
    processedCount: countProcessedFiles(),
    sync: runtimeEvents.getStatus(),
  });
}

function handleLive(runtimeEvents: ReturnType<typeof createRuntimeEventMonitor>) {
  let cleanup = () => {};

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      let unsubscribe: (() => void) | null = null;
      let heartbeat: ReturnType<typeof setInterval> | null = null;

      const send = (event: LiveEvent | { type: "ping"; ts: number }) => {
        if (closed) {
          return;
        }

        try {
          controller.enqueue(encoder.encode(serializeSseEvent(event)));
        } catch {
          close();
        }
      };

      const close = () => {
        if (closed) {
          return;
        }

        closed = true;
        if (heartbeat !== null) {
          clearInterval(heartbeat);
          heartbeat = null;
        }
        if (unsubscribe) {
          unsubscribe();
          unsubscribe = null;
        }

        try {
          controller.close();
        } catch {
          // Ignore double-close races from disconnect/cancel.
        }
      };

      cleanup = close;
      unsubscribe = subscribe(runtimeEvents, (event) => {
        send(event);
      });

      send({ type: "ready", ts: Date.now() });
      send({
        type: "sync-status",
        state: runtimeEvents.getStatus().state,
        reason: runtimeEvents.getStatus().reason,
        ts: Date.now(),
      });

      heartbeat = setInterval(() => {
        send({ type: "ping", ts: Date.now() });
      }, HEARTBEAT_MS);
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
    },
  });
}

function handleCollectionDetail(request: RouteRequest) {
  const url = new URL(request.url);
  const name = decodeURIComponent(request.params.name);
  const collection = listCollections().find((entry) => entry.name === name) ?? null;
  const result = queryItems({
    ...parseQueryItemsInput(url.searchParams),
    collection: name,
  });
  const schema = getCollectionSchemaByName(name);
  const typeString = schema != null ? generateTypes({ [name]: schema }) : null;

  return json({ collection, result, typeString });
}

function handleTypes() {
  return text(generateApplicationIntegrationTypes(getTypeGenerationInputs()));
}

function withGetOnly(handler: RouteHandler): RouteHandler {
  return (request) => {
    if (request.method !== "GET") {
      return text("Method not allowed", 405);
    }

    return handler(request);
  };
}

function withOptionalBasicAuth(handler: RouteHandler): RouteHandler {
  return (request) => {
    const authError = checkBasicAuth(request, basicAuth);
    if (authError) {
      return authError;
    }

    return handler(request);
  };
}

function getRoute(handler: RouteHandler): RouteHandler {
  return withOptionalBasicAuth(withGetOnly(handler));
}

type ServerDatabase = Awaited<ReturnType<typeof createDatabaseClient>>;

function withServerDatabase(
  handler: RouteHandler,
  database: Promise<ServerDatabase> | null,
): RouteHandler {
  if (!database) return handler;
  return async (request) => {
    const db = await database;
    return withDatabase(db, () => handler(request));
  };
}

function createServerEvents(
  database: Promise<ServerDatabase> | null,
  mediaOptimizer?: MediaOptimizer,
): AsyncIterable<SyncEvent> {
  return {
    [Symbol.asyncIterator](): AsyncIterator<SyncEvent> {
      let instance: Promise<Awaited<ReturnType<typeof createServerContfu>>> | null = null;
      const getInstance = () => {
        if (!instance) {
          instance = database
            ? database.then((db) => createServerContfu(db, mediaOptimizer))
            : createServerContfu(undefined, mediaOptimizer);
        }
        return instance;
      };
      let iterator: AsyncIterator<SyncEvent> | null = null;
      const getIterator = async () => {
        if (!iterator) iterator = (await getInstance()).events[Symbol.asyncIterator]();
        return iterator;
      };

      return {
        next: async (...args) => (await getIterator()).next(...args),
        return: async (value) => {
          const activeIterator = await getIterator();
          return activeIterator.return
            ? activeIterator.return(value)
            : { value: undefined, done: true };
        },
      };
    },
  };
}

export type ServerOptions = {
  db?: string;
  port?: number;
  i18n?: ServerI18nOptions;
  /** Optional media optimizer used by the server (defaults to auto-detection / M4K_URL). */
  mediaOptimizer?: MediaOptimizer;
  /** Grace period before pruning idle archived collection versions (ms). Default: 24h. Set 0 to disable. */
  versionGracePeriodMs?: number;
};

const defaultPort = 3001;
const DEFAULT_VERSION_GRACE_PERIOD_MS = 24 * 60 * 60 * 1000;
const VERSION_GC_INTERVAL_MS = 60 * 60 * 1000;

function parseEnvString(value: string | undefined): string | undefined {
  if (value === undefined || value === "") return undefined;
  return value;
}

function parseEnvFallback(value: string | undefined): string | true | false | undefined {
  const parsed = parseEnvString(value);
  if (parsed === undefined) return undefined;
  if (parsed === "true") return true;
  if (parsed === "false") return false;
  return parsed;
}

export function createServeOptions(opts: ServerOptions = {}) {
  const port = opts.port ?? defaultPort;
  const db = opts.db ?? process.env.CONTFU_DB ?? process.env.DATABASE_URL;
  const i18n: ServerI18nOptions = {
    defaultLocale: opts.i18n?.defaultLocale ?? parseEnvString(process.env.CONTFU_DEFAULT_LOCALE),
    fallback: opts.i18n?.fallback ?? parseEnvFallback(process.env.CONTFU_FALLBACK_LOCALE),
  };

  // The Contfu runtime module has a default database for embedded use. Server
  // instances with an explicit path create their own database and bind every
  // request to it, so separate Bun.serve instances never share state.
  const serverDatabase = db ? createDatabaseClient(db) : null;
  const runtimeEvents = createRuntimeEventMonitor(
    createServerEvents(serverDatabase, opts.mediaOptimizer),
  );
  const route = (handler: RouteHandler) => getRoute(withServerDatabase(handler, serverDatabase));

  if (process.env.CONTFU_KEY) {
    runtimeEvents.start();
  }

  const versionGracePeriodMs = opts.versionGracePeriodMs ?? DEFAULT_VERSION_GRACE_PERIOD_MS;
  if (versionGracePeriodMs > 0) {
    const runPrune = async () => {
      try {
        if (serverDatabase) {
          const resolvedDb = await serverDatabase;
          withDatabase(resolvedDb, () => pruneStaleCollectionVersions(versionGracePeriodMs));
        } else {
          pruneStaleCollectionVersions(versionGracePeriodMs);
        }
      } catch {
        // Read-only or uninitialized DB; ignore background GC failures.
      }
    };
    const gcTimer = setInterval(
      () => void runPrune(),
      Math.min(versionGracePeriodMs, VERSION_GC_INTERVAL_MS),
    );
    gcTimer.unref?.();
  }

  let cachedOptimizer: Promise<MediaOptimizer> | null = null;
  const resolveOptimizer = () => {
    if (!cachedOptimizer) {
      cachedOptimizer = getMediaOptimizer({ mediaOptimizer: opts.mediaOptimizer });
    }
    return cachedOptimizer;
  };

  const handleCapabilities = async (): Promise<Response> => {
    const optimizer = await resolveOptimizer();
    const payload: ServerCapabilities = {
      media: optimizer.capabilities ?? NO_MEDIA_CAPABILITIES,
    };
    return json(payload);
  };

  return {
    port,
    idleTimeout: SERVER_IDLE_TIMEOUT_SECONDS,
    routes: {
      "/api/status": route(() => handleStatus(runtimeEvents)),
      "/api/capabilities": route(handleCapabilities),
      "/api/collections": route(handleCollections),
      "/api/collections/:name": route(handleCollectionDetail),
      "/api/query-items": route(handleQueryItems),
      "/api/items": route(createItemsHandler(i18n)),
      "/api/collections/:name/items": route(createCollectionItemsHandler(i18n)),
      "/api/collections/:collection/items/:id/files": route(handleItemFiles),
      "/api/collections/:collection/items/:id": route(handleItemById),
      "/api/live": route(() => handleLive(runtimeEvents)),
      "/api/types": route(handleTypes),
      "/files/:path": route((request) =>
        handleFileRequest(request, { mediaOptimizer: opts.mediaOptimizer }),
      ),
    },
    fetch(request: Request) {
      const authError = checkBasicAuth(request, basicAuth);
      if (authError) {
        return authError;
      }

      if (request.method !== "GET") {
        return text("Method not allowed", 405);
      }

      return text("Not found", 404);
    },
  } as Parameters<typeof Bun.serve>[0];
}
