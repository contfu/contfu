import {
  NO_MEDIA_CAPABILITIES,
  type AudioCapabilities,
  type BuiltInMediaCapabilities,
  type ImageCapabilities,
  type MediaCapabilities,
  type VideoCapabilities,
} from "@contfu/core";
import type {
  MediaMetadata,
  MediaOptimizer,
  OptimizeAudioOpts,
  OptimizeImageOpts,
  OptimizeVideoOpts,
  VariantResult,
} from "../../domain/media";
import { BunImageOptimizer, isBunImageAvailable } from "./bun-image-processor";
import { FfmpegOptimizer, isFfmpegAvailable } from "./ffmpeg-processor";

type ImgCapOf<T> = T extends MediaOptimizer<MediaCapabilities<infer I, any, any>> ? I : false;
type VidCapOf<T> = T extends MediaOptimizer<MediaCapabilities<any, infer V, any>> ? V : false;
type AudCapOf<T> = T extends MediaOptimizer<MediaCapabilities<any, any, infer A>> ? A : false;

export interface ComposeMediaOptimizerOptions<
  ImgOpt extends MediaOptimizer | undefined = MediaOptimizer | undefined,
  VidOpt extends MediaOptimizer | undefined = MediaOptimizer | undefined,
  AudOpt extends MediaOptimizer | undefined = MediaOptimizer | undefined,
> {
  image?: ImgOpt;
  video?: VidOpt;
  audio?: AudOpt;
}

export type ComposedCapabilities<
  ImgOpt extends MediaOptimizer | undefined,
  VidOpt extends MediaOptimizer | undefined,
  AudOpt extends MediaOptimizer | undefined,
> = MediaCapabilities<
  ImgCapOf<ImgOpt> extends ImageCapabilities | false ? ImgCapOf<ImgOpt> : false,
  VidCapOf<VidOpt> extends VideoCapabilities | false ? VidCapOf<VidOpt> : false,
  AudCapOf<AudOpt> extends AudioCapabilities | false ? AudCapOf<AudOpt> : false
>;

/**
 * Compose per-media-type optimizers into a single `MediaOptimizer` with combined capabilities.
 */
export function composeMediaOptimizer<
  ImgOpt extends MediaOptimizer | undefined = undefined,
  VidOpt extends MediaOptimizer | undefined = undefined,
  AudOpt extends MediaOptimizer | undefined = undefined,
>(
  parts: ComposeMediaOptimizerOptions<ImgOpt, VidOpt, AudOpt>,
): MediaOptimizer<ComposedCapabilities<ImgOpt, VidOpt, AudOpt>> {
  const capabilities = {
    image: parts.image?.capabilities?.image ?? false,
    video: parts.video?.capabilities?.video ?? false,
    audio: parts.audio?.capabilities?.audio ?? false,
  } as ComposedCapabilities<ImgOpt, VidOpt, AudOpt>;

  return {
    capabilities,
    async optimize(
      path: string,
      input: Buffer | ReadableStream,
      mediaType: "image" | "video" | "audio",
      opts?: OptimizeImageOpts | OptimizeVideoOpts | OptimizeAudioOpts,
    ): Promise<VariantResult[]> {
      const target = parts[mediaType];
      if (!target) {
        throw new Error(`No media optimizer is available for "${mediaType}" in this environment.`);
      }
      return target.optimize(path, input, mediaType, opts);
    },
    async metadata(
      input: Buffer | ReadableStream,
      mediaType: "image" | "video" | "audio",
    ): Promise<MediaMetadata> {
      const target = parts[mediaType];
      if (!target?.metadata) return {};
      return target.metadata(input, mediaType);
    },
  };
}

/**
 * Detect built-in media processors available in the current environment:
 * - `Bun.Image` for images when running in Bun
 * - `ffmpeg` / `ffprobe` for video and audio when `ffmpeg` is on PATH
 */
export function autoMediaOptimizer(): MediaOptimizer<BuiltInMediaCapabilities> {
  const image = isBunImageAvailable() ? new BunImageOptimizer() : undefined;
  const ffmpeg = isFfmpegAvailable() ? new FfmpegOptimizer() : undefined;
  return composeMediaOptimizer({
    image,
    video: ffmpeg,
    audio: ffmpeg,
  }) as unknown as MediaOptimizer<BuiltInMediaCapabilities>;
}

/**
 * Synchronously detect the built-in `MediaCapabilities` of the current environment.
 */
export function detectEnvironmentCapabilities(): MediaCapabilities {
  const optimizer = autoMediaOptimizer();
  return optimizer.capabilities ?? NO_MEDIA_CAPABILITIES;
}
