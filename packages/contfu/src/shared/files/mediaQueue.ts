import { and, eq, inArray } from "drizzle-orm";
import { FileStatus } from "../../domain/file-status";
import type { FileStore } from "../../domain/files";
import type {
  ImageConvertOpts,
  ImageFormat,
  MediaConvertOpts,
  MediaMasterConfig,
  MediaOptimizer,
  MediaVariants,
  OptimizeAudioOpts,
  OptimizeImageOpts,
  OptimizeVideoOpts,
  TransformAudioRule,
  TransformImageRule,
  TransformMediaRule,
  TransformVideoRule,
  VariantResult,
} from "../../domain/media";
import { db } from "../../infra/db/db";
import { fileTable, itemFileTable, itemsTable, mediaVariantTable } from "../../infra/db/schema";
import { hashObject } from "../../infra/hash";
import { createOrUpdateMediaMaster } from "../../features/files/createOrUpdateMediaMaster";
import { rederiveFileFromMediaMaster } from "../../features/files/rederiveFileFromMediaMaster";
import { decodeId, encodeId } from "../../infra/ids";
import { fileStore as defaultFileStore } from "../../infra/media/media-defaults";
import { defaultImageFormatForCapabilities } from "./mediaMasterConfig";
import { mimeTypes } from "@contfu/core";
import { extFromUrl, isExtensionAllowed } from "./processFiles";
import { downloadFile } from "./managedFileDownload";

type QueueOptions = {
  fileStore?: FileStore;
  mediaOptimizer?: MediaOptimizer;
  mediaMaster?: false | MediaMasterConfig;
  transformMedia?: TransformMediaRule[];
  mediaVariants?: MediaVariants;
  concurrency?: number;
  applicationKey?: Buffer;
  contfuOrigin?: string;
  onCloudRepair?: (request: { collection: string; itemIds: number[]; source: true }) => void;
  resolveFileLease?: (stableUrl: string) => Promise<{ url: string; expiresAt: number } | null>;
  fileLeaseSafetyMarginMs?: number;
};

type QueuedFile = { due: number; id: Buffer };

let running = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let scheduledDue: number | undefined;
let options: QueueOptions = {};
const queue: QueuedFile[] = [];

export function configureMediaQueue(opts: QueueOptions): void {
  options = { ...options, ...opts };
  resumeMediaQueue();
}

export function resumeMediaQueue(): void {
  enqueuePendingFiles(Date.now());
}

function enqueuePendingFiles(due: number): void {
  const pending = db
    .select({ id: fileTable.id })
    .from(fileTable)
    .where(eq(fileTable.status, FileStatus.Pending))
    .all();
  for (const file of pending) enqueueFile({ due, id: file.id });
}

function enqueueFile(file: QueuedFile): void {
  const existing = queue.findIndex((entry) => entry.id.equals(file.id));
  if (existing >= 0) {
    if (queue[existing].due <= file.due) return;
    queue.splice(existing, 1);
  }

  const index = insertionIndex(file.due);
  queue.splice(index, 0, file);
  scheduleQueue(index === 0);
}

function insertionIndex(due: number): number {
  let low = 0;
  let high = queue.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (queue[mid].due <= due) low = mid + 1;
    else high = mid;
  }
  return low;
}

function scheduleQueue(insertedFirst = false): void {
  const next = queue[0];
  if (!next) return;
  if (running) return;
  if (scheduledDue != null && !insertedFirst) return;
  if (timer) clearTimeout(timer);
  scheduledDue = next.due;
  const delay = next.due - Date.now();
  if (delay <= 0) {
    scheduledDue = undefined;
    void drain();
    return;
  }
  timer = setTimeout(() => {
    scheduledDue = undefined;
    void drain();
  }, delay);
  timer.unref?.();
}

async function drain(): Promise<void> {
  if (running) return;
  running = true;
  try {
    const concurrency = Math.max(1, options.concurrency ?? 2);
    while (true) {
      const files = nextDueBatch(concurrency);
      if (files.length === 0) break;
      await Promise.all(files.map((file) => processOne(file)));
    }
  } finally {
    running = false;
    scheduleQueue();
  }
}

function nextDueBatch(limit: number): (typeof fileTable.$inferSelect)[] {
  const dueIds = popDueIds(Date.now(), limit);
  if (dueIds.length === 0) return [];
  return db
    .select()
    .from(fileTable)
    .where(and(eq(fileTable.status, FileStatus.Pending), inIds(dueIds)))
    .all();
}

function inIds(ids: Buffer[]) {
  return ids.length === 1 ? eq(fileTable.id, ids[0]) : inArray(fileTable.id, ids);
}

function popDueIds(now: number, limit: number): Buffer[] {
  const ids: Buffer[] = [];
  while (ids.length < limit && queue[0] && queue[0].due <= now) {
    ids.push(queue.shift()!.id);
  }
  return ids;
}

function backoff(attempts: number): number {
  return Math.min(30 * 60_000, 1000 * 2 ** Math.min(attempts, 10));
}

function isPermanent(error: unknown): boolean {
  if (error instanceof Response)
    return (
      error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429
    );
  return false;
}

function fileLeaseSafetyMarginMs(): number {
  const configured =
    options.fileLeaseSafetyMarginMs ?? Number(process.env.FILE_LEASE_SAFETY_MARGIN_MS);
  return Number.isSafeInteger(configured) && configured >= 0 ? configured : 60_000;
}

function isCloudRepairable(error: unknown): boolean {
  return error instanceof Response && [401, 403, 404].includes(error.status);
}

function isManagedFileUrl(url: string | undefined): boolean {
  if (!url || !options.contfuOrigin) return false;
  try {
    const candidate = new URL(url);
    return (
      candidate.origin === new URL(options.contfuOrigin).origin &&
      candidate.pathname.startsWith("/api/files/")
    );
  } catch {
    return false;
  }
}

function requestCloudRepair(file: typeof fileTable.$inferSelect): void {
  const fallbackCollection =
    typeof file.meta?.collection === "string" ? file.meta.collection : null;
  const rows = db
    .select({ itemId: itemsTable.id, collection: itemsTable.collection })
    .from(itemFileTable)
    .innerJoin(itemsTable, eq(itemsTable.identity, itemFileTable.itemId))
    .where(eq(itemFileTable.fileId, file.id))
    .all();
  const byCollection = new Map<string, number[]>();
  for (const row of rows) {
    const itemIds = byCollection.get(row.collection) ?? [];
    itemIds.push(row.itemId);
    byCollection.set(row.collection, itemIds);
  }
  if (byCollection.size === 0 && fallbackCollection) byCollection.set(fallbackCollection, []);
  for (const [collection, itemIds] of byCollection) {
    options.onCloudRepair?.({ collection, itemIds, source: true });
  }
}

function buildImageOptimizerOpts(
  constraints?: TransformImageRule,
  variants?: MediaConvertOpts[],
  defaultFormat: ImageFormat = "avif",
): OptimizeImageOpts {
  const masterFormat = constraints?.format ?? defaultFormat;
  const masterEntry: [number?, number?, number?] = [
    constraints?.resize?.width,
    constraints?.resize?.height,
    constraints?.quality,
  ];
  const variantsByFormat = new Map<string, [number?, number?, number?][]>();
  variantsByFormat.set(masterFormat, [masterEntry]);
  for (const v of variants ?? []) {
    if (v.mediaType && v.mediaType !== "image") continue;
    const img = v as ImageConvertOpts;
    const fmt = img.format ?? masterFormat;
    const entries = variantsByFormat.get(fmt) ?? [];
    entries.push([img.resize?.width, img.resize?.height, img.quality]);
    variantsByFormat.set(fmt, entries);
  }
  const result = Object.fromEntries(variantsByFormat) as OptimizeImageOpts;
  const base: NonNullable<OptimizeImageOpts["base"]> = {};
  if (constraints?.resize?.fit) base.fit = constraints.resize.fit;
  if (constraints?.rotate != null) base.rotate = constraints.rotate;
  if (constraints?.crop) base.crop = constraints.crop;
  if (constraints?.keepMetadata) base.keepMetadata = constraints.keepMetadata;
  if (constraints?.keepExif) base.keepExif = constraints.keepExif;
  if (constraints?.keepIcc) base.keepIcc = constraints.keepIcc;
  if (constraints?.colorspace) base.colorspace = constraints.colorspace;
  if (Object.keys(base).length > 0) result.base = base;
  return result;
}

function buildVideoOptimizerOpts(constraints?: TransformVideoRule): OptimizeVideoOpts {
  return {
    format: constraints?.format,
    ext: constraints?.ext,
    videoCodec: constraints?.videoCodec,
    videoBitrate: constraints?.videoBitrate,
    videoFilters: constraints?.videoFilters,
    audioCodec: constraints?.audioCodec,
    audioBitrate: constraints?.audioBitrate,
    audioFilters: constraints?.audioFilters,
    fps: constraints?.fps,
    size: constraints?.size,
    width: constraints?.width,
    height: constraints?.height,
    aspect: constraints?.aspect,
    frames: constraints?.frames,
    duration: constraints?.duration,
    seek: constraints?.seek,
    inputFormat: constraints?.inputFormat,
    pad: constraints?.pad,
    complexFilters: constraints?.complexFilters,
    args: constraints?.args,
  };
}

function buildAudioOptimizerOpts(constraints?: TransformAudioRule): OptimizeAudioOpts {
  return {
    format: constraints?.format,
    ext: constraints?.ext,
    codec: constraints?.codec,
    bitrate: constraints?.bitrate,
    filters: constraints?.filters,
    complexFilters: constraints?.complexFilters,
    duration: constraints?.duration,
    seek: constraints?.seek,
    inputFormat: constraints?.inputFormat,
    args: constraints?.args,
  };
}

async function sourceMetadata(mediaType: string, input: Buffer) {
  const canReadMetadata = mediaType === "image" || mediaType === "video" || mediaType === "audio";
  if (!canReadMetadata || !options.mediaOptimizer?.metadata) return {};
  return options.mediaOptimizer.metadata(input, mediaType);
}

function storeVariantRecords(fileId: string, results: VariantResult[]): void {
  for (const variant of results) {
    const opts: Record<string, unknown> = {};
    if (variant.width != null) opts.width = variant.width;
    if (variant.height != null) opts.height = variant.height;
    if (variant.quality != null) opts.quality = variant.quality;
    db.insert(mediaVariantTable)
      .values({
        fileId: decodeId(fileId),
        ext: variant.ext,
        optsHash: hashObject(opts),
        opts,
        size: variant.size,
        data: variant.data,
        createdAt: Math.floor(Date.now() / 1000),
      })
      .onConflictDoUpdate({
        target: [mediaVariantTable.fileId, mediaVariantTable.ext, mediaVariantTable.optsHash],
        set: {
          opts,
          size: variant.size,
          data: variant.data,
          createdAt: Math.floor(Date.now() / 1000),
        },
      })
      .run();
  }
}

async function optimizeFile(
  storeKey: string,
  input: Buffer,
  mediaType: string,
  originalExt: string,
  meta: Record<string, unknown>,
): Promise<{ data: Buffer; ext: string; variants: VariantResult[] }> {
  const optimizer = options.mediaOptimizer;
  if (!optimizer) return { data: input, ext: originalExt, variants: [] };

  const transformMedia = Array.isArray(meta.transformMedia)
    ? (meta.transformMedia as TransformMediaRule[])
    : undefined;
  const collection = typeof meta.collection === "string" ? meta.collection : undefined;
  const pregenerate = Array.isArray(meta.pregenerate)
    ? (meta.pregenerate as MediaConvertOpts[])
    : undefined;
  const rule = transformMedia?.find(
    (r) =>
      r.mediaType === mediaType && (!r.collections || r.collections.includes(collection ?? "")),
  );
  if (rule && !isExtensionAllowed(originalExt, rule))
    return { data: input, ext: originalExt, variants: [] };

  let variants: VariantResult[] = [];
  if (mediaType === "image") {
    if (optimizer.capabilities && !optimizer.capabilities.image) {
      return { data: input, ext: originalExt, variants: [] };
    }
    const imageRule = rule as TransformImageRule | undefined;
    const defaultFormat = defaultImageFormatForCapabilities(optimizer.capabilities);
    variants =
      imageRule || pregenerate?.length
        ? await optimizer.optimize(
            storeKey,
            input,
            "image",
            buildImageOptimizerOpts(imageRule, pregenerate, defaultFormat),
          )
        : await optimizer.optimize(storeKey, input, "image", { [defaultFormat]: [[]] });
    return {
      data: variants[0]?.data ?? input,
      ext: imageRule?.format ?? variants[0]?.ext ?? defaultFormat,
      variants,
    };
  }
  if (mediaType === "video") {
    if (optimizer.capabilities && !optimizer.capabilities.video) {
      return { data: input, ext: originalExt, variants: [] };
    }
    const videoRule = rule as TransformVideoRule | undefined;
    variants = await optimizer.optimize(
      storeKey,
      input,
      "video",
      buildVideoOptimizerOpts(videoRule),
    );
    return {
      data: variants[0]?.data ?? input,
      ext: videoRule?.format ?? variants[0]?.ext ?? originalExt,
      variants,
    };
  }
  if (mediaType === "audio") {
    if (optimizer.capabilities && !optimizer.capabilities.audio) {
      return { data: input, ext: originalExt, variants: [] };
    }
    const audioRule = rule as TransformAudioRule | undefined;
    variants = await optimizer.optimize(
      storeKey,
      input,
      "audio",
      buildAudioOptimizerOpts(audioRule),
    );
    return {
      data: variants[0]?.data ?? input,
      ext: audioRule?.format ?? variants[0]?.ext ?? originalExt,
      variants,
    };
  }
  return { data: input, ext: originalExt, variants: [] };
}

function extensionFromContentDisposition(value: string | null): string | undefined {
  if (!value) return undefined;
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(value)?.[1];
  const plain = /filename\s*=\s*(?:"([^"]+)"|([^;\s]+))/i.exec(value);
  let name = plain?.[1] ?? plain?.[2];
  if (encoded) {
    try {
      name = decodeURIComponent(encoded);
    } catch {
      // Ignore malformed extended parameters and use a plain filename if present.
    }
  }
  if (!name) return undefined;
  name = name.split(/[\\/]/).pop() ?? name;
  const dot = name.lastIndexOf(".");
  const ext = dot >= 0 ? name.slice(dot + 1).toLowerCase() : "";
  return /^[a-z0-9]{1,5}$/.test(ext) ? ext : undefined;
}

function normalizedContentType(value: string | null): string | undefined {
  const contentType = value?.split(";", 1)[0]?.trim().toLowerCase();
  return contentType || undefined;
}

function extensionFromContentType(value: string | null): string | undefined {
  const contentType = normalizedContentType(value);
  if (!contentType) return undefined;
  return Object.entries(mimeTypes).find(([, mime]) => mime.toLowerCase() === contentType)?.[0];
}

function isGenericContentType(value: string | null): boolean {
  const contentType = normalizedContentType(value);
  return (
    !contentType ||
    contentType === "application/octet-stream" ||
    contentType === "binary/octet-stream" ||
    contentType === "application/x-download" ||
    contentType === "application/force-download"
  );
}

function usableExtension(value: string | undefined): string | undefined {
  if (!value || value.toLowerCase() === "bin") return undefined;
  return /^[a-z0-9]{1,5}$/i.test(value) ? value.toLowerCase() : undefined;
}

function mediaTypeFromContentType(value: string | null, ext: string, fallback: string): string {
  const contentType = value?.split(";", 1)[0]?.trim().toLowerCase();
  if (contentType?.startsWith("image/")) return "image";
  if (contentType?.startsWith("video/")) return "video";
  if (contentType?.startsWith("audio/")) return "audio";

  // Providers commonly use application/octet-stream for downloads while still
  // supplying the actual filename in Content-Disposition. Keep that useful
  // extension instead of classifying an image/video/audio as a generic file.
  const extensionMime = mimeTypes[ext];
  if (extensionMime?.startsWith("image/")) return "image";
  if (extensionMime?.startsWith("video/")) return "video";
  if (extensionMime?.startsWith("audio/")) return "audio";

  return contentType ? "file" : fallback;
}

function replaceFileReference(value: unknown, from: string, to: string): unknown {
  if (typeof value === "string") return value === from ? to : value;
  if (Array.isArray(value)) {
    let changed = false;
    const next = value.map((entry) => {
      const replaced = replaceFileReference(entry, from, to);
      changed ||= replaced !== entry;
      return replaced;
    });
    return changed ? next : value;
  }
  if (!value || typeof value !== "object") return value;

  let changed = false;
  const next: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    const replaced = replaceFileReference(entry, from, to);
    changed ||= replaced !== entry;
    next[key] = replaced;
  }
  return changed ? next : value;
}

/** Update item content and FILE/FILES property references after the final extension is known. */
function updateItemFileReferences(
  file: typeof fileTable.$inferSelect,
  previousExt: string,
  nextExt: string,
): void {
  if (previousExt === nextExt) return;
  const id = encodeId(file.id);
  const from = `${id}.${previousExt}`;
  const to = `${id}.${nextExt}`;
  const items = db
    .select({
      id: itemsTable.identity,
      content: itemsTable.content,
      props: itemsTable.props,
    })
    .from(itemFileTable)
    .innerJoin(itemsTable, eq(itemsTable.identity, itemFileTable.itemId))
    .where(eq(itemFileTable.fileId, file.id))
    .all();

  for (const item of items) {
    const content = replaceFileReference(item.content, from, to);
    const props = replaceFileReference(item.props, from, to);
    if (content !== item.content || props !== item.props) {
      db.update(itemsTable)
        .set({
          ...(content !== item.content ? { content: content as typeof item.content } : {}),
          ...(props !== item.props ? { props: props as typeof item.props } : {}),
        })
        .where(eq(itemsTable.identity, item.id))
        .run();
    }
  }
}

async function processOne(file: typeof fileTable.$inferSelect): Promise<void> {
  const meta = file.meta ?? {};
  const attempts = typeof meta.attempts === "number" ? meta.attempts + 1 : 1;
  const sourceUrl = file.data?.toString("utf8");
  if (!sourceUrl) {
    fail(file, attempts, "Missing source URL", true);
    requestCloudRepair(file);
    return;
  }

  try {
    let downloadUrl = sourceUrl;
    const leaseUrl = typeof meta.leaseUrl === "string" ? meta.leaseUrl : undefined;
    const leaseExpiresAt =
      typeof meta.leaseExpiresAt === "number" ? meta.leaseExpiresAt : undefined;
    if (leaseUrl && leaseExpiresAt && leaseExpiresAt > Date.now() + fileLeaseSafetyMarginMs()) {
      downloadUrl = leaseUrl;
    } else if (options.resolveFileLease) {
      const refreshed = await options.resolveFileLease(sourceUrl);
      if (refreshed && refreshed.expiresAt > Date.now() + fileLeaseSafetyMarginMs()) {
        downloadUrl = refreshed.url;
      }
    }
    let response = await downloadFile(downloadUrl, {
      applicationKey: options.applicationKey,
      contfuOrigin: options.contfuOrigin,
    });
    // Provider capabilities can be revoked before their advertised expiry. Never
    // keep retrying a rejected capability: use the authenticated stable URL now.
    if (!response.ok && downloadUrl !== sourceUrl && [401, 403, 404].includes(response.status)) {
      response = await downloadFile(sourceUrl, {
        applicationKey: options.applicationKey,
        contfuOrigin: options.contfuOrigin,
      });
      if (response.ok) {
        const { leaseUrl: _leaseUrl, leaseExpiresAt: _leaseExpiresAt, ...withoutLease } = meta;
        db.update(fileTable).set({ meta: withoutLease }).where(eq(fileTable.id, file.id)).run();
      }
    }
    if (!response.ok) throw response;
    const input = Buffer.from(await response.arrayBuffer());
    const contentType = response.headers.get("content-type");
    const contentTypeExt = extensionFromContentType(contentType);
    const dispositionExt = extensionFromContentDisposition(
      response.headers.get("content-disposition"),
    );
    const originalExt =
      (!isGenericContentType(contentType) && contentTypeExt) ||
      usableExtension(dispositionExt) ||
      usableExtension(typeof meta.ext === "string" ? meta.ext : undefined) ||
      usableExtension(extFromUrl(sourceUrl)) ||
      "bin";
    const mediaType = mediaTypeFromContentType(
      response.headers.get("content-type"),
      originalExt,
      file.mediaType,
    );
    const id = encodeId(file.id);
    const storeKey = `${id}.${originalExt}`;
    const master = await createOrUpdateMediaMaster({
      fileId: file.id,
      input,
      mediaType,
      originalExt,
      meta,
      mediaOptimizer: options.mediaOptimizer,
      mediaMaster: options.mediaMaster,
    });
    const sourceForOutput = master?.data ?? input;
    const storeKeyForOutput = master ? `${id}.${master.ext}` : storeKey;
    const processed = await optimizeFile(
      storeKeyForOutput,
      sourceForOutput,
      mediaType,
      originalExt,
      meta,
    );
    await writeProcessedOutputs(id, processed);
    const metadata = await sourceMetadata(mediaType, input);
    const {
      sourceUrl: _sourceUrl,
      transformMedia: _transformMedia,
      pregenerate: _pregenerate,
      collection: _collection,
      leaseUrl: _leaseUrl,
      leaseExpiresAt: _leaseExpiresAt,
      error: _error,
      ...readyMeta
    } = meta;
    db.update(fileTable)
      .set({
        status: FileStatus.Ready,
        mediaType,
        data: processed.data,
        meta: {
          ...readyMeta,
          ext: processed.ext,
          size: input.byteLength,
          mimeType: response.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase(),
          ...metadata,
          attempts,
          mediaMaster: master
            ? {
                ext: master.ext,
                configFingerprint: master.fingerprint,
                metadata: master.metadata,
              }
            : undefined,
        },
      })
      .where(eq(fileTable.id, file.id))
      .run();
    updateItemFileReferences(file, typeof meta.ext === "string" ? meta.ext : "bin", processed.ext);
  } catch (error) {
    const managedFile = isManagedFileUrl(sourceUrl);
    const cloudRepairable = isCloudRepairable(error);
    fail(
      file,
      attempts,
      error instanceof Response ? `HTTP ${error.status}` : String(error),
      (!managedFile && isPermanent(error)) || attempts >= 100,
    );
    if (cloudRepairable && !managedFile) requestCloudRepair(file);
  }
}

async function writeProcessedOutputs(
  id: string,
  processed: { data: Buffer; ext: string; variants: VariantResult[] },
): Promise<void> {
  const store = options.fileStore ?? defaultFileStore;
  await store.write(`${id}.${processed.ext}`, processed.data);
  for (const variant of processed.variants) await store.write(variant.path, variant.data);
  storeVariantRecords(id, processed.variants);
}

export async function reconcileConfiguredMediaMasters(): Promise<void> {
  const { reconcileMediaMasters } = await import("../../features/files/reconcileMediaMasters");
  await reconcileMediaMasters({
    mediaOptimizer: options.mediaOptimizer,
    mediaMaster: options.mediaMaster,
    transformMedia: options.transformMedia,
    mediaVariants: options.mediaVariants,
    rederive: (file, master) =>
      rederiveFileFromMediaMaster({
        file,
        master,
        mediaMaster: options.mediaMaster,
        capabilities: options.mediaOptimizer?.capabilities,
        optimize: optimizeFile,
        writeOutputs: writeProcessedOutputs,
      }),
    onMissingMaster: requestCloudRepair,
  });
}

function fail(
  file: typeof fileTable.$inferSelect,
  attempts: number,
  error: string,
  permanent: boolean,
): void {
  const meta = file.meta ?? {};
  db.update(fileTable)
    .set({
      status: permanent ? FileStatus.Failed : FileStatus.Pending,
      meta: { ...meta, attempts, error },
    })
    .where(eq(fileTable.id, file.id))
    .run();
  if (!permanent) {
    enqueueFile({ due: Date.now() + backoff(attempts), id: file.id });
  }
}
