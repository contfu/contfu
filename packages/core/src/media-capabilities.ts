/**
 * Supported image formats for optimization.
 */
export type ImageFormat =
  | "avif"
  | "webp"
  | "jpeg"
  | "png"
  | "tiff"
  | "dz"
  | "ppm"
  | "fits"
  | "gif"
  | "svg"
  | "heif"
  | "heic"
  | "pdf"
  | "jp2";

/**
 * Supported audio formats.
 */
export type AudioFormat = "mp3" | "aac" | "ogg" | "flac" | "wav" | "opus";

/**
 * Supported video formats.
 */
export type VideoFormat = "mp4" | "webm" | "mov";

export type ImageResizeFit = "cover" | "contain" | "fill" | "inside" | "outside";
export type ImageRotateSupport = false | "cardinal" | "any";
export type CardinalRotation = 0 | 90 | 180 | 270;

export interface ImageCapabilities<
  Formats extends ImageFormat = ImageFormat,
  Fit extends ImageResizeFit = ImageResizeFit,
  Rotate extends ImageRotateSupport = ImageRotateSupport,
  Crop extends boolean = boolean,
  MetadataControl extends boolean = boolean,
> {
  /** Encodable output formats. */
  readonly formats: readonly Formats[];
  /** Supported resize.fit modes. */
  readonly resizeFit: readonly Fit[];
  /** Rotation support: false, "cardinal" (0/90/180/270), or "any". */
  readonly rotate: Rotate;
  /** Whether crop ({ left, top, width, height }) is supported. */
  readonly crop: Crop;
  /** Whether keepMetadata / keepExif / keepIcc / colorspace are supported. */
  readonly metadataControl: MetadataControl;
}

export interface VideoCapabilities<Formats extends VideoFormat = VideoFormat> {
  readonly formats: readonly Formats[];
}

export interface AudioCapabilities<Formats extends AudioFormat = AudioFormat> {
  readonly formats: readonly Formats[];
}

export interface MediaCapabilities<
  Img extends ImageCapabilities | false = ImageCapabilities | false,
  Vid extends VideoCapabilities | false = VideoCapabilities | false,
  Aud extends AudioCapabilities | false = AudioCapabilities | false,
> {
  readonly image: Img;
  readonly video: Vid;
  readonly audio: Aud;
}

/** Extensible capabilities payload returned by `GET /api/capabilities`. */
export interface ServerCapabilities {
  readonly media: MediaCapabilities;
}

export type BuiltInImageFormats = "jpeg" | "png" | "webp";
export type BuiltInImageResizeFit = "inside" | "fill";

export type BuiltInImageCapabilities = ImageCapabilities<
  BuiltInImageFormats,
  BuiltInImageResizeFit,
  "cardinal",
  false,
  false
>;

export type BuiltInVideoCapabilities = VideoCapabilities<VideoFormat>;
export type BuiltInAudioCapabilities = AudioCapabilities<AudioFormat>;

export type BuiltInMediaCapabilities = MediaCapabilities<
  BuiltInImageCapabilities,
  BuiltInVideoCapabilities,
  BuiltInAudioCapabilities
>;

export type FullImageCapabilities = ImageCapabilities<
  ImageFormat,
  ImageResizeFit,
  "any",
  true,
  true
>;

export type FullMediaCapabilities = MediaCapabilities<
  FullImageCapabilities,
  VideoCapabilities<VideoFormat>,
  AudioCapabilities<AudioFormat>
>;

export const NO_MEDIA_CAPABILITIES: MediaCapabilities<false, false, false> = {
  image: false,
  video: false,
  audio: false,
};

export interface MediaCapabilityIssue {
  readonly path: string;
  readonly mediaType: "image" | "video" | "audio";
  readonly reason: string;
  readonly suggestion?: string;
}

export class MediaCapabilityError extends Error {
  readonly issues: readonly MediaCapabilityIssue[];

  constructor(issues: readonly MediaCapabilityIssue[]) {
    const summary = issues
      .map((issue) =>
        issue.suggestion
          ? `- ${issue.path}: ${issue.reason} (${issue.suggestion})`
          : `- ${issue.path}: ${issue.reason}`,
      )
      .join("\n");
    super(`Media configuration is not supported by the active environment:\n${summary}`);
    this.name = "MediaCapabilityError";
    this.issues = issues;
  }
}

export interface MediaRuleLike {
  mediaType?: "image" | "video" | "audio";
  format?: string;
  ext?: string;
  rotate?: number;
  resize?: {
    width?: number;
    height?: number;
    fit?: string;
  };
  crop?: { left?: number; top?: number; width: number; height: number };
  keepMetadata?: boolean;
  keepExif?: boolean;
  keepIcc?: boolean;
  colorspace?: string;
}

export interface MediaVariantsLike {
  default?: {
    presets: Record<string, MediaRuleLike>;
  };
  collections?: Partial<
    Record<
      string,
      {
        presets: Record<string, MediaRuleLike>;
      }
    >
  >;
}

export interface MediaMasterLike {
  image?: false | MediaRuleLike;
  video?: false | MediaRuleLike;
  audio?: false | MediaRuleLike;
}

export interface MediaCapabilityConfigLike {
  transformMedia?: readonly MediaRuleLike[];
  mediaVariants?: MediaVariantsLike;
  mediaMaster?: false | MediaMasterLike;
}

export function normalizeImageFormat(format: string): string {
  const lower = format.toLowerCase();
  return lower === "jpg" ? "jpeg" : lower;
}

export function isCardinalRotation(degrees: number): boolean {
  if (!Number.isFinite(degrees) || !Number.isInteger(degrees)) return false;
  const normalized = ((degrees % 360) + 360) % 360;
  return normalized === 0 || normalized === 90 || normalized === 180 || normalized === 270;
}

function validateImageRule(
  rule: MediaRuleLike,
  path: string,
  capabilities: MediaCapabilities,
): MediaCapabilityIssue[] {
  const issues: MediaCapabilityIssue[] = [];
  const imgCaps = capabilities.image;

  if (!imgCaps) {
    issues.push({
      path,
      mediaType: "image",
      reason: "Image processing is not available in this environment.",
      suggestion: "Run on Bun (for built-in Bun.Image) or install @contfu/media-optimizer.",
    });
    return issues;
  }

  const format = rule.format ?? rule.ext;
  if (format) {
    const normalized = normalizeImageFormat(format);
    if (!imgCaps.formats.includes(normalized as ImageFormat)) {
      issues.push({
        path: `${path}.format`,
        mediaType: "image",
        reason: `Image format "${format}" is not supported (supported: ${imgCaps.formats.join(", ") || "none"}).`,
        suggestion: "Use a supported format or configure @contfu/media-optimizer.",
      });
    }
  }

  if (rule.resize?.fit && !imgCaps.resizeFit.includes(rule.resize.fit as ImageResizeFit)) {
    issues.push({
      path: `${path}.resize.fit`,
      mediaType: "image",
      reason: `Image resize fit "${rule.resize.fit}" is not supported (supported: ${imgCaps.resizeFit.join(", ") || "none"}).`,
      suggestion: "Use a supported fit mode or configure @contfu/media-optimizer.",
    });
  }

  if (rule.rotate !== undefined && rule.rotate !== 0) {
    if (imgCaps.rotate === false) {
      issues.push({
        path: `${path}.rotate`,
        mediaType: "image",
        reason: "Image rotation is not supported by the active optimizer.",
        suggestion: "Configure @contfu/media-optimizer.",
      });
    } else if (imgCaps.rotate === "cardinal" && !isCardinalRotation(rule.rotate)) {
      issues.push({
        path: `${path}.rotate`,
        mediaType: "image",
        reason: `Image rotation by ${rule.rotate}° is not supported; only 0, 90, 180, and 270 degrees are supported.`,
        suggestion: "Use a cardinal angle or configure @contfu/media-optimizer.",
      });
    }
  }

  if (rule.crop && !imgCaps.crop) {
    issues.push({
      path: `${path}.crop`,
      mediaType: "image",
      reason: "Image cropping is not supported by the active optimizer.",
      suggestion: "Configure @contfu/media-optimizer.",
    });
  }

  const metadataFields: (keyof Pick<
    MediaRuleLike,
    "keepMetadata" | "keepExif" | "keepIcc" | "colorspace"
  >)[] = ["keepMetadata", "keepExif", "keepIcc", "colorspace"];
  if (!imgCaps.metadataControl) {
    for (const field of metadataFields) {
      if (rule[field] !== undefined) {
        issues.push({
          path: `${path}.${field}`,
          mediaType: "image",
          reason: `Image option "${field}" is not supported by the active optimizer.`,
          suggestion: "Configure @contfu/media-optimizer.",
        });
      }
    }
  }

  return issues;
}

function validateVideoRule(
  rule: MediaRuleLike,
  path: string,
  capabilities: MediaCapabilities,
): MediaCapabilityIssue[] {
  const issues: MediaCapabilityIssue[] = [];
  const vidCaps = capabilities.video;

  if (!vidCaps) {
    issues.push({
      path,
      mediaType: "video",
      reason: "Video processing is not available in this environment.",
      suggestion: "Install ffmpeg on PATH or configure @contfu/media-optimizer / M4K_URL.",
    });
    return issues;
  }

  const format = rule.format ?? rule.ext;
  if (format && !vidCaps.formats.includes(format.toLowerCase() as VideoFormat)) {
    issues.push({
      path: `${path}.format`,
      mediaType: "video",
      reason: `Video format "${format}" is not supported (supported: ${vidCaps.formats.join(", ") || "none"}).`,
    });
  }

  return issues;
}

function validateAudioRule(
  rule: MediaRuleLike,
  path: string,
  capabilities: MediaCapabilities,
): MediaCapabilityIssue[] {
  const issues: MediaCapabilityIssue[] = [];
  const audCaps = capabilities.audio;

  if (!audCaps) {
    issues.push({
      path,
      mediaType: "audio",
      reason: "Audio processing is not available in this environment.",
      suggestion: "Install ffmpeg on PATH or configure @contfu/media-optimizer / M4K_URL.",
    });
    return issues;
  }

  const format = rule.format ?? rule.ext;
  if (format && !audCaps.formats.includes(format.toLowerCase() as AudioFormat)) {
    issues.push({
      path: `${path}.format`,
      mediaType: "audio",
      reason: `Audio format "${format}" is not supported (supported: ${audCaps.formats.join(", ") || "none"}).`,
    });
  }

  return issues;
}

/**
 * Validate a single conversion rule/options object against `capabilities`.
 */
export function validateMediaRule(
  rule: MediaRuleLike,
  path: string,
  capabilities: MediaCapabilities,
): MediaCapabilityIssue[] {
  const mediaType = rule.mediaType ?? "image";
  if (mediaType === "image") return validateImageRule(rule, path, capabilities);
  if (mediaType === "video") return validateVideoRule(rule, path, capabilities);
  return validateAudioRule(rule, path, capabilities);
}

/**
 * Validate explicit media configuration (`transformMedia`, `mediaVariants`, and explicit
 * `mediaMaster` entries) against a `MediaCapabilities` descriptor.
 *
 * Implicit `mediaMaster` defaults are not checked here so environments without `ffmpeg`
 * or an image optimizer do not fail unless the user explicitly configured rules for them.
 */
export function validateMediaCapabilities(
  config: MediaCapabilityConfigLike,
  capabilities: MediaCapabilities,
): MediaCapabilityIssue[] {
  const issues: MediaCapabilityIssue[] = [];

  if (config.transformMedia) {
    for (let i = 0; i < config.transformMedia.length; i++) {
      issues.push(
        ...validateMediaRule(config.transformMedia[i], `transformMedia[${i}]`, capabilities),
      );
    }
  }

  if (config.mediaVariants?.default) {
    for (const [name, preset] of Object.entries(config.mediaVariants.default.presets)) {
      issues.push(
        ...validateMediaRule(preset, `mediaVariants.default.presets.${name}`, capabilities),
      );
    }
  }

  if (config.mediaVariants?.collections) {
    for (const [collection, variantCfg] of Object.entries(config.mediaVariants.collections)) {
      if (!variantCfg) continue;
      for (const [name, preset] of Object.entries(variantCfg.presets)) {
        issues.push(
          ...validateMediaRule(
            preset,
            `mediaVariants.collections.${collection}.presets.${name}`,
            capabilities,
          ),
        );
      }
    }
  }

  if (config.mediaMaster && typeof config.mediaMaster === "object") {
    if (config.mediaMaster.image) {
      issues.push(
        ...validateImageRule(
          { ...config.mediaMaster.image, mediaType: "image" },
          "mediaMaster.image",
          capabilities,
        ),
      );
    }
    if (config.mediaMaster.video) {
      issues.push(
        ...validateVideoRule(
          { ...config.mediaMaster.video, mediaType: "video" },
          "mediaMaster.video",
          capabilities,
        ),
      );
    }
    if (config.mediaMaster.audio) {
      issues.push(
        ...validateAudioRule(
          { ...config.mediaMaster.audio, mediaType: "audio" },
          "mediaMaster.audio",
          capabilities,
        ),
      );
    }
  }

  return issues;
}

/**
 * Throws `MediaCapabilityError` if any explicitly configured media rule exceeds `capabilities`.
 */
export function assertMediaCapabilities(
  config: MediaCapabilityConfigLike,
  capabilities: MediaCapabilities,
): void {
  const issues = validateMediaCapabilities(config, capabilities);
  if (issues.length > 0) {
    throw new MediaCapabilityError(issues);
  }
}
