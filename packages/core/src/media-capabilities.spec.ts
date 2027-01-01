import { describe, expect, it } from "bun:test";
import {
  assertMediaCapabilities,
  isCardinalRotation,
  MediaCapabilityError,
  NO_MEDIA_CAPABILITIES,
  validateMediaCapabilities,
  type BuiltInMediaCapabilities,
  type MediaCapabilities,
} from "./media-capabilities";

const bunLinuxAndFfmpeg: BuiltInMediaCapabilities = {
  image: {
    formats: ["jpeg", "png", "webp"],
    resizeFit: ["inside", "fill"],
    rotate: "cardinal",
    crop: false,
    metadataControl: false,
  },
  video: { formats: ["mp4", "webm", "mov"] },
  audio: { formats: ["mp3", "aac", "ogg", "flac", "wav", "opus"] },
};

describe("media-capabilities", () => {
  it("recognizes cardinal rotations including negative and wrapped angles", () => {
    expect(isCardinalRotation(0)).toBe(true);
    expect(isCardinalRotation(90)).toBe(true);
    expect(isCardinalRotation(180)).toBe(true);
    expect(isCardinalRotation(270)).toBe(true);
    expect(isCardinalRotation(-90)).toBe(true);
    expect(isCardinalRotation(450)).toBe(true);
    expect(isCardinalRotation(45)).toBe(false);
    expect(isCardinalRotation(90.5)).toBe(false);
  });

  it("accepts valid config matching built-in Bun.Image + ffmpeg capabilities", () => {
    const issues = validateMediaCapabilities(
      {
        transformMedia: [
          {
            mediaType: "image",
            format: "webp",
            resize: { width: 1200, fit: "inside" },
            rotate: 90,
          },
          { mediaType: "video", format: "mp4" },
          { mediaType: "audio", format: "opus" },
        ],
        mediaVariants: {
          default: {
            presets: {
              thumb: { resize: { width: 320, fit: "inside" } },
            },
          },
        },
        mediaMaster: {
          image: { format: "webp" },
        },
      },
      bunLinuxAndFfmpeg,
    );

    expect(issues).toEqual([]);
  });

  it("accepts jpg alias when jpeg is supported", () => {
    const issues = validateMediaCapabilities(
      { transformMedia: [{ mediaType: "image", format: "jpg" }] },
      bunLinuxAndFfmpeg,
    );
    expect(issues).toEqual([]);
  });

  it("reports unsupported image format, fit, rotation, crop, and metadata controls", () => {
    const issues = validateMediaCapabilities(
      {
        transformMedia: [
          {
            mediaType: "image",
            format: "avif",
            resize: { width: 300, height: 300, fit: "cover" },
            rotate: 45,
            crop: { width: 100, height: 100 },
            keepExif: true,
          },
        ],
      },
      bunLinuxAndFfmpeg,
    );

    expect(issues.map((i) => i.path)).toEqual([
      "transformMedia[0].format",
      "transformMedia[0].resize.fit",
      "transformMedia[0].rotate",
      "transformMedia[0].crop",
      "transformMedia[0].keepExif",
    ]);
  });

  it("reports missing video/audio capabilities when ffmpeg is unavailable", () => {
    const bunOnly: MediaCapabilities = {
      ...bunLinuxAndFfmpeg,
      video: false,
      audio: false,
    };

    expect(() =>
      assertMediaCapabilities(
        {
          transformMedia: [{ mediaType: "video", format: "mp4" }],
          mediaMaster: { audio: { format: "opus" } },
        },
        bunOnly,
      ),
    ).toThrow(MediaCapabilityError);
  });

  it("allows empty config when no media capabilities exist (implicit defaults degrade gracefully)", () => {
    expect(validateMediaCapabilities({}, NO_MEDIA_CAPABILITIES)).toEqual([]);
    expect(validateMediaCapabilities({ mediaMaster: false }, NO_MEDIA_CAPABILITIES)).toEqual([]);
  });
});
