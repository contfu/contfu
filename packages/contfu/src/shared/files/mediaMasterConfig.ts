import type {
  ImageFormat,
  MediaCapabilities,
  MediaConvertOpts,
  MediaMasterConfig,
  MediaVariants,
  MediaVariantsConfig,
} from "../../domain/media";
import { hashObject } from "../../infra/hash";

export function mediaMastersEnabled(config: false | MediaMasterConfig | undefined): boolean {
  return config !== false;
}

export function defaultImageFormatForCapabilities(capabilities?: MediaCapabilities): ImageFormat {
  if (!capabilities) return "avif";
  if (capabilities.image) {
    if (capabilities.image.formats.includes("avif")) return "avif";
    if (capabilities.image.formats.includes("webp")) return "webp";
    if (capabilities.image.formats.length > 0) return capabilities.image.formats[0];
  }
  return "webp";
}

export function masterConfigFor(
  config: false | MediaMasterConfig | undefined,
  mediaType: string,
  capabilities?: MediaCapabilities,
): MediaConvertOpts | false | undefined {
  if (config === false) return false;
  if (mediaType === "image") {
    if (config?.image === false) return false;
    if (capabilities && !capabilities.image && !config?.image) return false;
    const defaultFormat = defaultImageFormatForCapabilities(capabilities);
    return { mediaType: "image", format: defaultFormat, quality: 90, ...config?.image };
  }
  if (mediaType === "video") {
    if (config?.video === false) return false;
    if (capabilities && !capabilities.video && !config?.video) return false;
    return {
      mediaType: "video",
      format: "mp4",
      ext: "mp4",
      videoCodec: "libx264",
      audioCodec: "aac",
      ...config?.video,
    };
  }
  if (mediaType === "audio") {
    if (config?.audio === false) return false;
    if (capabilities && !capabilities.audio && !config?.audio) return false;
    return {
      mediaType: "audio",
      format: "opus",
      ext: "opus",
      codec: "libopus",
      bitrate: "160k",
      ...config?.audio,
    };
  }
  return false;
}

export function mediaConfigFingerprint(
  meta: Record<string, unknown>,
  mediaType: string,
  mediaMaster: false | MediaMasterConfig | undefined,
  capabilities?: MediaCapabilities,
): number {
  return hashObject({
    master: masterConfigFor(mediaMaster, mediaType, capabilities),
    transformMedia: meta.transformMedia,
    pregenerate: meta.pregenerate,
    collection: meta.collection,
  });
}

export function resolvePregenerate(
  collection: string | undefined,
  mediaVariants?: MediaVariants,
): MediaConvertOpts[] | undefined {
  if (!mediaVariants) return undefined;
  const byCollection = mediaVariants.collections as Record<string, MediaVariantsConfig> | undefined;
  const config = (collection ? byCollection?.[collection] : undefined) ?? mediaVariants.default;
  if (!config?.pregenerate?.length) return undefined;
  const resolved = config.pregenerate.map((name) => config.presets[name]).filter(Boolean);
  return resolved.length > 0 ? resolved : undefined;
}
