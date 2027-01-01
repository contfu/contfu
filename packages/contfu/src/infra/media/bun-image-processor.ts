import { basename, extname } from "node:path";
import {
  isCardinalRotation,
  normalizeImageFormat,
  type BuiltInImageCapabilities,
  type BuiltInImageFormats,
  type MediaCapabilities,
} from "@contfu/core";
import type {
  MediaMetadata,
  MediaOptimizer,
  OptimizeImageOpts,
  VariantResult,
} from "../../domain/media";

type BunImageOutput = {
  bytes?: () => Promise<Uint8Array> | Uint8Array;
  buffer?: () => Promise<ArrayBuffer> | ArrayBuffer;
};

type BunImageInstance = {
  resize?: (
    width?: number,
    height?: number,
    opts?: { fit?: "inside" | "fill" },
  ) => BunImageInstance;
  rotate?: (degrees: number) => BunImageInstance;
  metadata?: () => Promise<{ width?: number; height?: number; format?: string }>;
  jpeg?: (opts?: { quality?: number }) => BunImageOutput;
  png?: (opts?: { quality?: number }) => BunImageOutput;
  webp?: (opts?: { quality?: number }) => BunImageOutput;
  avif?: (opts?: { quality?: number }) => BunImageOutput;
  heic?: (opts?: { quality?: number }) => BunImageOutput;
};

type BunImageConstructor = {
  new (input: Buffer | Uint8Array | ArrayBuffer): BunImageInstance;
  backend?: string;
  prototype?: Record<string, unknown>;
};

function getBunImageConstructor(): BunImageConstructor | undefined {
  return (globalThis as unknown as { Bun?: { Image?: BunImageConstructor } }).Bun?.Image;
}

export function isBunImageAvailable(): boolean {
  return typeof getBunImageConstructor() === "function";
}

export type BunImageOptimizerCapabilities = MediaCapabilities<
  BuiltInImageCapabilities,
  false,
  false
>;

/**
 * Detect encodable formats supported by `Bun.Image` on the current host.
 * `jpeg`, `png`, and `webp` work everywhere; `avif` and `heic` rely on platform
 * codecs (e.g. Apple ImageIO on macOS) and fail with `ERR_IMAGE_FORMAT_UNSUPPORTED`
 * when backed by the built-in `"bun"` backend on Linux/Windows.
 */
export function detectBunImageFormats(): readonly ("jpeg" | "png" | "webp" | "avif" | "heic")[] {
  const Image = getBunImageConstructor();
  if (!Image) return [];

  const formats: ("jpeg" | "png" | "webp" | "avif" | "heic")[] = ["jpeg", "png", "webp"];
  if (process.platform === "darwin" && Image.backend !== "bun") {
    if (typeof Image.prototype?.avif === "function") formats.push("avif");
    if (typeof Image.prototype?.heic === "function") formats.push("heic");
  }
  return formats;
}

export function detectBunImageCapabilities(): BuiltInImageCapabilities | false {
  if (!isBunImageAvailable()) return false;
  return {
    formats: detectBunImageFormats() as readonly BuiltInImageFormats[],
    resizeFit: ["inside", "fill"],
    rotate: "cardinal",
    crop: false,
    metadataControl: false,
  };
}

async function toBuffer(input: Buffer | ReadableStream): Promise<Buffer> {
  if (Buffer.isBuffer(input)) return input;
  const reader = input.getReader();
  const chunks: Uint8Array[] = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/**
 * Built-in image optimizer backed by `Bun.Image` (zero external dependencies).
 */
export class BunImageOptimizer implements MediaOptimizer<BunImageOptimizerCapabilities> {
  readonly capabilities: BunImageOptimizerCapabilities;

  constructor() {
    const imageCaps = detectBunImageCapabilities();
    if (!imageCaps) {
      throw new Error("Bun.Image is not available in this runtime");
    }
    this.capabilities = {
      image: imageCaps,
      video: false,
      audio: false,
    };
  }

  async metadata(
    input: Buffer | ReadableStream,
    mediaType: "image" | "video" | "audio",
  ): Promise<MediaMetadata> {
    if (mediaType !== "image") return {};
    const Image = getBunImageConstructor();
    if (!Image) return {};
    const buf = await toBuffer(input);
    const img = new Image(buf);
    if (typeof img.metadata !== "function") return {};
    const meta = await img.metadata();
    return { width: meta.width, height: meta.height };
  }

  async optimize(
    path: string,
    input: Buffer | ReadableStream,
    mediaType: "image" | "video" | "audio",
    opts?: OptimizeImageOpts,
  ): Promise<VariantResult[]> {
    if (mediaType !== "image") {
      throw new Error(
        `BunImageOptimizer only supports images (received "${mediaType}"). Install ffmpeg or configure a video/audio optimizer.`,
      );
    }

    const Image = getBunImageConstructor();
    if (!Image) {
      throw new Error("Bun.Image is not available in this runtime");
    }

    const base = basename(path, extname(path));
    const buf = await toBuffer(input);
    const imageOpts: OptimizeImageOpts = opts ?? { webp: [[]] };
    const baseTransform = imageOpts.base;
    const fit = baseTransform?.fit ?? "inside";

    if (fit !== "inside" && fit !== "fill") {
      throw new Error(
        `Bun.Image does not support resize fit "${fit}" (supported: inside, fill). Use @contfu/media-optimizer.`,
      );
    }
    if (baseTransform?.crop) {
      throw new Error("Bun.Image does not support crop. Use @contfu/media-optimizer.");
    }
    if (
      baseTransform?.keepMetadata !== undefined ||
      baseTransform?.keepExif !== undefined ||
      baseTransform?.keepIcc !== undefined ||
      baseTransform?.colorspace !== undefined
    ) {
      throw new Error(
        "Bun.Image does not support metadata/colorspace controls. Use @contfu/media-optimizer.",
      );
    }

    let normalizedRotate: number | undefined;
    if (baseTransform?.rotate !== undefined && baseTransform.rotate !== 0) {
      if (!isCardinalRotation(baseTransform.rotate)) {
        throw new Error(
          `Bun.Image only supports cardinal rotations (0, 90, 180, 270); received ${baseTransform.rotate}.`,
        );
      }
      normalizedRotate = ((baseTransform.rotate % 360) + 360) % 360;
    }

    const results: VariantResult[] = [];
    let cachedDims: { width?: number; height?: number } | undefined;

    for (const [rawFormat, entries] of Object.entries(imageOpts)) {
      if (rawFormat === "base" || !Array.isArray(entries)) continue;
      const format = normalizeImageFormat(rawFormat);

      if (!this.capabilities.image.formats.includes(format as BuiltInImageFormats)) {
        throw new Error(
          `Bun.Image does not support encoding "${rawFormat}" on this platform (supported: ${this.capabilities.image.formats.join(", ")}).`,
        );
      }

      for (const entry of entries) {
        const [width, height, quality] = (typeof entry === "number" ? [entry] : entry).map(
          (v) => v ?? undefined,
        );

        let image = new Image(buf);

        if (normalizedRotate && normalizedRotate !== 0) {
          if (typeof image.rotate !== "function") {
            throw new Error("Bun.Image.rotate is not available in this runtime");
          }
          image = image.rotate(normalizedRotate);
        }

        if (width || height) {
          if (typeof image.resize !== "function") {
            throw new Error("Bun.Image.resize is not available in this runtime");
          }
          if (width && height) {
            image = image.resize(width, height, { fit });
          } else if (width) {
            image = image.resize(width);
          } else if (height) {
            // Bun.Image.resize(undefined, height) throws ERR_INVALID_ARG_TYPE;
            // resolve proportional width from source metadata.
            if (!cachedDims) {
              cachedDims = await this.metadata(buf, "image");
            }
            const srcW =
              normalizedRotate === 90 || normalizedRotate === 270
                ? cachedDims.height
                : cachedDims.width;
            const srcH =
              normalizedRotate === 90 || normalizedRotate === 270
                ? cachedDims.width
                : cachedDims.height;
            const proportionalWidth =
              srcW && srcH ? Math.max(1, Math.round(srcW * (height / srcH))) : height;
            image = image.resize(proportionalWidth, height, { fit: "inside" });
          }
        }

        const encoder = image[format as "jpeg" | "png" | "webp" | "avif" | "heic"];
        if (typeof encoder !== "function") {
          throw new Error(`Bun.Image encoder "${format}" is not available`);
        }

        const encoded = encoder.call(image, quality !== undefined ? { quality } : undefined);
        const bytes =
          typeof encoded.bytes === "function"
            ? await encoded.bytes()
            : typeof encoded.buffer === "function"
              ? new Uint8Array(await encoded.buffer())
              : undefined;
        if (!bytes) {
          throw new Error(`Bun.Image encoder "${format}" returned no bytes`);
        }

        const data = Buffer.from(bytes);
        const w = width ? `w${width}` : "";
        const h = height ? `h${height}` : "";
        const variantPath = `${base}${w || h ? "/" : ""}${w}${h}.${rawFormat}`;

        results.push({
          path: variantPath,
          width,
          height,
          ext: rawFormat,
          quality,
          size: data.byteLength,
          data,
        });
      }
    }

    return results;
  }
}

export function bunImageOptimizer(): BunImageOptimizer {
  return new BunImageOptimizer();
}
