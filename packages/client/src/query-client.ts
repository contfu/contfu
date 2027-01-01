import {
  assertMediaCapabilities,
  CONTFU_CONTRACT_HEADER,
  QueryResultArray,
  normalizeIncludedFileMetadata,
  normalizeQueryArgs,
  renderBlocks,
  renderBlocksMarkdown,
  resolveQueryFilter,
  resolveQueryWithFunctions,
  serializeContractHeader,
} from "@contfu/core";
import type {
  Block,
  ContfuContract,
  ContentFormat,
  MarkdownOptions,
  MediaCapabilityConfigLike,
  QueryMeta,
  QueryOptions,
  RenderOptions,
  ServerCapabilities,
} from "@contfu/core";
import {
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
} from "@contfu/core";

export type HttpClientOptions<CMap = unknown> = {
  i18n?: {
    defaultLocale?: string;
    fallback?: string | true | false;
  };
  /** HTTP Basic auth for a Server protected with CONTFU_BASIC_AUTH. */
  basicAuth?: string | { username: string; password: string };
  /** Base path used when resolving internal file metadata URLs. Default: /files */
  filesBasePath?: string;
  /**
   * Generated contract token from `contfu integrations types`.
   * Infers `CMap` and sends `X-Contfu-Contract` so the server serves matching collection versions.
   */
  contract?: ContfuContract<CMap>;
};

function normalizeBasicAuth(basicAuth: NonNullable<HttpClientOptions["basicAuth"]>): string {
  return typeof basicAuth === "string" ? basicAuth : `${basicAuth.username}:${basicAuth.password}`;
}

function buildBasicAuthHeader(config: string): string {
  if (typeof globalThis.btoa === "function") {
    const bytes = new TextEncoder().encode(config);
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return `Basic ${globalThis.btoa(binary)}`;
  }
  return `Basic ${Buffer.from(config, "utf8").toString("base64")}`;
}

function buildHeaders<CMap>(
  apiKey?: string,
  options: HttpClientOptions<CMap> = {},
): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  if (apiKey) {
    headers["Authorization"] = `Bearer ${apiKey}`;
  }
  if (options.basicAuth) {
    headers["Authorization"] = buildBasicAuthHeader(normalizeBasicAuth(options.basicAuth));
  }
  if (options.contract && Object.keys(options.contract.collections).length > 0) {
    headers[CONTFU_CONTRACT_HEADER] = serializeContractHeader(options.contract.collections);
  }
  return headers;
}

function stripTrailingSlashes(value: string): string {
  let end = value.length;
  while (end > 0 && value.charCodeAt(end - 1) === 47 /* '/' */) {
    end -= 1;
  }
  return value.slice(0, end);
}

async function fetchCapabilitiesWithHeaders(
  baseUrl: string,
  headers: Record<string, string>,
): Promise<ServerCapabilities> {
  const url = `${stripTrailingSlashes(baseUrl)}/api/capabilities`;
  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error(`Contfu capabilities request failed (${res.status}): ${await res.text()}`);
  }
  return (await res.json()) as ServerCapabilities;
}

/**
 * Fetch the server's active capabilities from `GET /api/capabilities`.
 */
export async function fetchServerCapabilities(
  baseUrl: string,
  apiKey?: string,
  options: HttpClientOptions = {},
): Promise<ServerCapabilities> {
  return fetchCapabilitiesWithHeaders(baseUrl, buildHeaders(apiKey, options));
}

/**
 * Fetch the server's media capabilities upfront and fail with `MediaCapabilityError`
 * if any configured `transformMedia`, `mediaVariants`, or `mediaMaster` rules exceed them.
 */
export async function assertServerMediaCapabilities(
  baseUrl: string,
  config: MediaCapabilityConfigLike,
  apiKey?: string,
  options: HttpClientOptions = {},
): Promise<ServerCapabilities> {
  const capabilities = await fetchServerCapabilities(baseUrl, apiKey, options);
  assertMediaCapabilities(config, capabilities.media);
  return capabilities;
}

export function contfuClient<CMap = unknown>(
  baseUrl: string,
  apiKey?: string,
  options: HttpClientOptions<CMap> = {},
): any {
  const headers = buildHeaders(apiKey, options);

  return buildClient(baseUrl, headers, {
    defaultLocale: options.i18n?.defaultLocale,
    locale: options.i18n?.defaultLocale,
    fallback: options.i18n?.fallback,
    filesBasePath: options.filesBasePath,
  });
}

type LocaleScope = {
  defaultLocale?: string;
  locale?: string | false;
  fallback?: string | true | false;
  fallbackExplicit?: boolean;
  filesBasePath?: string;
};

function buildClient(
  baseUrl: string,
  headers: Record<string, string>,
  scope: LocaleScope = {},
): any {
  async function fetchJson<T>(url: string): Promise<T> {
    const res = await fetch(url, { headers });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: ${await res.text()}`);
    }
    return res.json() as Promise<T>;
  }

  const callable = async (first?: any, second?: any) => {
    const { options } = normalizeQueryArgs(first, second);
    const { collection, contentAs, htmlOptions, markdownOptions, locale, fallback, ...rest } =
      options as QueryOptions & {
        collection?: string;
      };
    const filter = resolveQueryFilter(rest.filter);
    const resolvedWith = resolveQueryWithFunctions(rest.with as any);
    const include = resolveInclude(rest.include, contentAs);
    const effectiveLocale = locale ?? scope.locale;
    const fallbackExplicit = fallback !== undefined || scope.fallbackExplicit === true;
    const effectiveFallback = resolveFallbackParam(
      fallback !== undefined ? fallback : scope.fallback,
      scope.defaultLocale,
      fallbackExplicit,
    );
    const params = serializeQueryParams({
      ...rest,
      locale: effectiveLocale,
      fallback:
        effectiveLocale === false && fallback === undefined && scope.fallback !== false
          ? undefined
          : effectiveFallback,
      filter,
      with: resolvedWith,
      include,
    });

    const url = collection
      ? `${baseUrl}/api/collections/${encodeURIComponent(collection)}/items?${params.toString()}`
      : `${baseUrl}/api/items?${params.toString()}`;
    const json = await fetchJson<{ data: any[]; meta: QueryMeta }>(url);
    const data = transformContent(json.data, contentAs, htmlOptions, markdownOptions);
    if (include?.includes("files")) {
      normalizeIncludedFileMetadata(data, { filesBasePath: scope.filesBasePath });
    }
    return new QueryResultArray(data, json.meta);
  };

  const withLocale = (locale: string | false, fallback?: string | true | false) =>
    buildClient(baseUrl, headers, {
      defaultLocale: scope.defaultLocale,
      locale,
      fallback: fallback !== undefined ? fallback : scope.fallback,
      fallbackExplicit: fallback !== undefined ? true : scope.fallbackExplicit,
      filesBasePath: scope.filesBasePath,
    });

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
    capabilities: (): Promise<ServerCapabilities> => fetchCapabilitiesWithHeaders(baseUrl, headers),
    assertMediaCapabilities: async (
      config: MediaCapabilityConfigLike,
    ): Promise<ServerCapabilities> => {
      const capabilities = await fetchCapabilitiesWithHeaders(baseUrl, headers);
      assertMediaCapabilities(config, capabilities.media);
      return capabilities;
    },
  });
}

function resolveFallbackParam(
  fallback: string | true | false | undefined,
  defaultLocale: string | undefined,
  fallbackExplicit: boolean,
): string | true | false | undefined {
  if (fallback === true) return defaultLocale ?? (fallbackExplicit ? true : undefined);
  return fallback;
}

function resolveInclude(
  include: QueryOptions["include"],
  contentAs: ContentFormat | undefined,
): QueryOptions["include"] {
  if (!contentAs || contentAs === "object") return include;
  if (!include) return ["content"];
  if (include.includes("content")) return include;
  return [...include, "content"];
}

function transformContent<T extends { content?: unknown }>(
  items: T[],
  contentAs: ContentFormat | undefined,
  htmlOptions: RenderOptions | undefined,
  markdownOptions: MarkdownOptions | undefined,
): T[] {
  if (!contentAs || contentAs === "object") return items;
  for (const item of items) {
    if (Array.isArray(item.content)) {
      const blocks = item.content as Block[];
      item.content =
        contentAs === "markdown"
          ? renderBlocksMarkdown(blocks, markdownOptions)
          : renderBlocks(blocks, htmlOptions);
    }
  }
  return items;
}

export function serializeQueryParams(options: QueryOptions): URLSearchParams {
  const params = new URLSearchParams();

  setQueryParam(params, "filter", options.filter || undefined);
  setQueryParam(params, "search", options.search || undefined);
  setQueryParam(params, "sort", options.sort ? serializeSort(options.sort) : undefined);
  setQueryParam(params, "limit", options.limit);
  setQueryParam(params, "offset", options.offset);
  setQueryParam(params, "include", options.include?.length ? options.include.join(",") : undefined);
  setQueryParam(params, "with", options.with && JSON.stringify(options.with));
  setQueryParam(params, "fields", options.fields?.join(","));
  setQueryParam(params, "flat", options.flat ? "true" : undefined);
  setQueryParam(params, "plainDatesAs", options.plainDatesAs);
  setQueryParam(params, "locale", options.locale);
  setQueryParam(params, "fallback", options.fallback);
  setQueryParam(params, "includeDeleted", options.includeDeleted ? "true" : undefined);
  setQueryParam(params, "onlyDeleted", options.onlyDeleted ? "true" : undefined);

  return params;
}

function setQueryParam(params: URLSearchParams, name: string, value: unknown): void {
  if (value !== undefined) params.set(name, String(value));
}

function serializeSort(sort: NonNullable<QueryOptions["sort"]>): string {
  const sorts = Array.isArray(sort) ? sort : [sort];
  return sorts
    .map((s) => {
      if (typeof s === "string") return s;
      return s.direction === "desc" ? `-${s.field}` : s.field;
    })
    .join(",");
}
