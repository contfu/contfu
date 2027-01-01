import type {
  AudioCapabilities,
  BuiltInMediaCapabilities,
  CardinalRotation,
  FullMediaCapabilities,
  ImageCapabilities,
  ImageFormat,
  ImageResizeFit,
  MediaCapabilities,
  VideoCapabilities,
} from "@contfu/core";

export type {
  AudioCapabilities,
  AudioFormat,
  BuiltInAudioCapabilities,
  BuiltInImageCapabilities,
  BuiltInImageFormats,
  BuiltInImageResizeFit,
  BuiltInMediaCapabilities,
  BuiltInVideoCapabilities,
  CardinalRotation,
  FullImageCapabilities,
  FullMediaCapabilities,
  ImageCapabilities,
  ImageFormat,
  ImageResizeFit,
  ImageRotateSupport,
  MediaCapabilities,
  MediaCapabilityConfigLike,
  MediaCapabilityIssue,
  ServerCapabilities,
  VideoCapabilities,
  VideoFormat,
} from "@contfu/core";

export {
  assertMediaCapabilities,
  MediaCapabilityError,
  NO_MEDIA_CAPABILITIES,
  validateMediaCapabilities,
  validateMediaRule,
} from "@contfu/core";

/**
 * Resolves to the known collection names of a CMap, or to `string` when no
 * CMap has been provided by the user.
 */
export type CollectionName<CMap> = unknown extends CMap ? string : keyof CMap & string;

type ImageCapsOf<Caps extends MediaCapabilities> = Caps["image"];

type ImageFormatFor<Caps extends MediaCapabilities> =
  ImageCapsOf<Caps> extends ImageCapabilities<infer F, any, any, any, any> ? F : never;

type ImageFitFor<Caps extends MediaCapabilities> =
  ImageCapsOf<Caps> extends ImageCapabilities<any, infer Fit, any, any, any> ? Fit : never;

type ImageRotateFor<Caps extends MediaCapabilities> =
  ImageCapsOf<Caps> extends ImageCapabilities<any, any, infer R, any, any>
    ? R extends "any"
      ? number
      : R extends "cardinal"
        ? CardinalRotation
        : never
    : never;

type ImageCropFields<Caps extends MediaCapabilities> =
  ImageCapsOf<Caps> extends ImageCapabilities<any, any, any, true, any>
    ? { crop?: { left?: number; top?: number; width: number; height: number } }
    : { crop?: never };

type ImageMetadataFields<Caps extends MediaCapabilities> =
  ImageCapsOf<Caps> extends ImageCapabilities<any, any, any, any, true>
    ? {
        keepMetadata?: boolean;
        keepExif?: boolean;
        keepIcc?: boolean;
        colorspace?: string;
      }
    : {
        keepMetadata?: never;
        keepExif?: never;
        keepIcc?: never;
        colorspace?: never;
      };

type VideoFormatFor<Caps extends MediaCapabilities> =
  Caps["video"] extends VideoCapabilities<infer F> ? F : never;

type AudioFormatFor<Caps extends MediaCapabilities> =
  Caps["audio"] extends AudioCapabilities<infer F> ? F : never;

/**
 * Options for image optimization (multi-variant form fed to the optimizer).
 * Keys are format names, values are arrays of [width, height?, quality?] tuples.
 * `base` carries transform-level options applied to every variant.
 */
export type OptimizeImageOpts = Partial<
  Record<ImageFormat, (number | [number?, number?, number?])[]>
> & {
  base?: {
    fit?: ImageResizeFit;
    rotate?: number;
    crop?: { left?: number; top?: number; width: number; height: number };
    keepMetadata?: boolean;
    keepExif?: boolean;
    keepIcc?: boolean;
    colorspace?: string;
  };
};

/**
 * Metadata about a generated variant.
 */
export interface VariantResult {
  path: string;
  width?: number;
  height?: number;
  ext: string;
  quality?: number;
  size: number;
  data: Buffer;
}

/** Sync-time conversion rule for images */
export type TransformImageRule<
  CMap = unknown,
  Caps extends MediaCapabilities = FullMediaCapabilities,
> = {
  mediaType: "image";
  format?: ImageFormatFor<Caps>;
  ext?: ImageFormatFor<Caps>;
  quality?: number;
  rotate?: ImageRotateFor<Caps>;
  resize?: {
    width?: number;
    height?: number;
    fit?: ImageFitFor<Caps>;
  };
  /** Whitelist: only convert these extensions */
  include?: string[];
  /** Blacklist: skip these extensions */
  exclude?: string[];
  /** Limit rule to these collection names */
  collections?: CollectionName<CMap>[];
} & ImageCropFields<Caps> &
  ImageMetadataFields<Caps>;

/** Sync-time conversion rule for video */
export interface TransformVideoRule<
  CMap = unknown,
  Caps extends MediaCapabilities = FullMediaCapabilities,
> {
  mediaType: "video";
  format?: VideoFormatFor<Caps> | (string & {});
  ext?: string;
  videoCodec?: string;
  videoBitrate?: number | string;
  videoFilters?: string;
  audioCodec?: string;
  audioBitrate?: number | string;
  audioFilters?: string;
  fps?: number;
  size?: string;
  width?: number;
  height?: number;
  aspect?: number | string;
  frames?: number;
  duration?: number | string;
  seek?: number | string;
  inputFormat?: string;
  pad?: string;
  complexFilters?: string;
  args?: string[];
  include?: string[];
  exclude?: string[];
  collections?: CollectionName<CMap>[];
}

/** Sync-time conversion rule for audio */
export interface TransformAudioRule<
  CMap = unknown,
  Caps extends MediaCapabilities = FullMediaCapabilities,
> {
  mediaType: "audio";
  format?: AudioFormatFor<Caps> | (string & {});
  ext?: string;
  codec?: string;
  bitrate?: number | string;
  filters?: string;
  complexFilters?: string;
  duration?: number | string;
  seek?: number | string;
  inputFormat?: string;
  args?: string[];
  include?: string[];
  exclude?: string[];
  collections?: CollectionName<CMap>[];
}

/** Discriminated union of all media conversion rules allowed by `Caps`. */
export type TransformMediaRule<
  CMap = unknown,
  Caps extends MediaCapabilities = FullMediaCapabilities,
> =
  | (Caps["image"] extends false ? never : TransformImageRule<CMap, Caps>)
  | (Caps["video"] extends false ? never : TransformVideoRule<CMap, Caps>)
  | (Caps["audio"] extends false ? never : TransformAudioRule<CMap, Caps>);

/** Fields used for filtering rules; not part of the optimizer's options */
type RuleFilterFields = "include" | "exclude" | "collections";
type OptimizerOmitFields = RuleFilterFields | "mediaType";

/** On-demand image conversion options (derived from the image rule) */
export type ImageConvertOpts<Caps extends MediaCapabilities = FullMediaCapabilities> = Omit<
  TransformImageRule<unknown, Caps>,
  OptimizerOmitFields
> & {
  mediaType?: "image";
};

/** On-demand video conversion options (derived from the video rule) */
export type VideoConvertOpts<Caps extends MediaCapabilities = FullMediaCapabilities> = Omit<
  TransformVideoRule<unknown, Caps>,
  OptimizerOmitFields
> & {
  mediaType?: "video";
};

/** On-demand audio conversion options (derived from the audio rule) */
export type AudioConvertOpts<Caps extends MediaCapabilities = FullMediaCapabilities> = Omit<
  TransformAudioRule<unknown, Caps>,
  OptimizerOmitFields
> & {
  mediaType?: "audio";
};

/** On-demand conversion options for any media type allowed by `Caps`. */
export type MediaConvertOpts<Caps extends MediaCapabilities = FullMediaCapabilities> =
  | (Caps["image"] extends false ? never : ImageConvertOpts<Caps>)
  | (Caps["video"] extends false ? never : VideoConvertOpts<Caps>)
  | (Caps["audio"] extends false ? never : AudioConvertOpts<Caps>);

/** Canonical local master configuration used for reprocessing without refetching. */
export interface MediaMasterConfig<Caps extends MediaCapabilities = FullMediaCapabilities> {
  image?: Caps["image"] extends false ? false : false | ImageConvertOpts<Caps>;
  video?: Caps["video"] extends false ? false : false | VideoConvertOpts<Caps>;
  audio?: Caps["audio"] extends false ? false : false | AudioConvertOpts<Caps>;
}

/** Video optimizer options (single-variant optimizer input) */
export type OptimizeVideoOpts = Omit<TransformVideoRule, OptimizerOmitFields>;

/** Audio optimizer options (single-variant optimizer input) */
export type OptimizeAudioOpts = Omit<TransformAudioRule, OptimizerOmitFields>;

/**
 * MediaOptimizer interface for optimizing media.
 */
export interface MediaMetadata {
  width?: number;
  height?: number;
  duration?: number;
}

export interface MediaOptimizer<Caps extends MediaCapabilities = MediaCapabilities> {
  readonly capabilities?: Caps;
  optimize(
    path: string,
    input: Buffer | ReadableStream,
    mediaType: "image" | "video" | "audio",
    opts?: OptimizeImageOpts | OptimizeVideoOpts | OptimizeAudioOpts,
  ): Promise<VariantResult[]>;
  metadata?(
    input: Buffer | ReadableStream,
    mediaType: "image" | "video" | "audio",
  ): Promise<MediaMetadata>;
}

/** Transform function: converts raw media bytes to a new format/size */
export type MediaTransform = (input: Buffer, opts: MediaConvertOpts) => Promise<Buffer>;

/** Named variant preset config for a collection (or global default) */
export interface MediaVariantsConfig<Caps extends MediaCapabilities = FullMediaCapabilities> {
  /** Named variant presets. On-demand requests reference these via ?variant=name. */
  presets: Record<string, MediaConvertOpts<Caps>>;
  /** Names of presets to pre-generate at sync time. Empty/omitted = on-demand only. */
  pregenerate?: string[];
  /** When true, on-demand requests MUST specify a valid preset name. Default: false. */
  strict?: boolean;
}

/** Media variants configuration: global default plus per-collection overrides */
export interface MediaVariants<
  CMap = unknown,
  Caps extends MediaCapabilities = FullMediaCapabilities,
> {
  /** Default config applied to all collections without an explicit override */
  default?: MediaVariantsConfig<Caps>;
  /** Per-collection overrides (replace default, not merged) */
  collections?: Partial<Record<CollectionName<CMap>, MediaVariantsConfig<Caps>>>;
}

/** Default compile-time capabilities when no explicit `mediaOptimizer` is configured. */
export type DefaultMediaCapabilities = BuiltInMediaCapabilities;
