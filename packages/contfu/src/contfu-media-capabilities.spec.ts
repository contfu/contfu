import { describe, expect, it } from "bun:test";
import {
  bunImageOptimizer,
  contfu,
  FileLoadError,
  isBunImageAvailable,
  loadFile,
  MediaCapabilityError,
  NO_MEDIA_CAPABILITIES,
  type FullMediaCapabilities,
  type MediaOptimizer,
} from "./index.shared";
import { masterConfigFor, mediaConfigFingerprint } from "./shared/files/mediaMasterConfig";

const fullMockOptimizer: MediaOptimizer<FullMediaCapabilities> = {
  capabilities: {
    image: {
      formats: [
        "avif",
        "webp",
        "jpeg",
        "png",
        "tiff",
        "dz",
        "ppm",
        "fits",
        "gif",
        "svg",
        "heif",
        "heic",
        "pdf",
        "jp2",
      ],
      resizeFit: ["cover", "contain", "fill", "inside", "outside"],
      rotate: "any",
      crop: true,
      metadataControl: true,
    },
    video: { formats: ["mp4", "webm", "mov"] },
    audio: { formats: ["mp3", "aac", "ogg", "flac", "wav", "opus"] },
  },
  optimize: () => Promise.resolve([]),
};

const emptyOptimizer: MediaOptimizer<typeof NO_MEDIA_CAPABILITIES> = {
  capabilities: NO_MEDIA_CAPABILITIES,
  optimize: () => Promise.resolve([]),
};

describe("contfu bootstrap media capability checks", () => {
  it("exposes detected environment capabilities on the instance", () => {
    const app = contfu({ offline: true });
    expect(app.capabilities).toBeDefined();
    expect(app.capabilities.media).toBeDefined();
    if (isBunImageAvailable()) {
      expect(app.capabilities.media.image).not.toBe(false);
    }
  });

  it("allows empty config even when no media processors are available", () => {
    const app = contfu({ offline: true, mediaOptimizer: emptyOptimizer });
    expect(app.capabilities.media).toEqual(NO_MEDIA_CAPABILITIES);
  });

  it("fails fast during bootstrap when explicit rules exceed optimizer capabilities", () => {
    expect(() =>
      contfu({
        offline: true,
        mediaOptimizer: emptyOptimizer,
        // @ts-expect-error image rules are disallowed when capabilities.image is false
        transformMedia: [{ mediaType: "image", format: "webp" }],
      }),
    ).toThrow(MediaCapabilityError);
  });

  it("accepts built-in Bun.Image + ffmpeg options by default", () => {
    const app = contfu({
      offline: true,
      transformMedia: [
        {
          mediaType: "image",
          format: "webp",
          resize: { width: 800, fit: "inside" },
          rotate: 90,
        },
      ],
      mediaVariants: {
        default: {
          presets: {
            thumb: { resize: { width: 320, fit: "inside" }, quality: 75 },
          },
        },
      },
    });
    expect(app.mediaOptimizer).toBeDefined();
  });

  it("unlocks full image options when a full-capability optimizer is supplied", () => {
    const app = contfu({
      offline: true,
      mediaOptimizer: fullMockOptimizer,
      transformMedia: [
        {
          mediaType: "image",
          format: "avif",
          resize: { width: 320, height: 320, fit: "cover" },
          rotate: 45,
          crop: { width: 100, height: 100 },
          keepExif: true,
        },
      ],
    });
    expect(app.capabilities.media).toEqual(fullMockOptimizer.capabilities!);
  });

  it("enforces strict compile-time narrowing on default contfu() and bunImageOptimizer()", () => {
    // Type-only assertions (never executed, checked by tsc)
    const _typeChecks = () => {
      contfu({
        offline: true,
        transformMedia: [
          // @ts-expect-error avif is not in portable BuiltInImageFormats
          {
            mediaType: "image",
            format: "avif",
          },
        ],
      });

      contfu({
        offline: true,
        transformMedia: [
          {
            mediaType: "image",
            // @ts-expect-error crop is not supported by built-in Bun.Image
            crop: { width: 100, height: 100 },
          },
        ],
      });

      contfu({
        offline: true,
        transformMedia: [
          {
            mediaType: "image",
            // @ts-expect-error cover fit is not supported by built-in Bun.Image
            resize: { width: 100, height: 100, fit: "cover" },
          },
        ],
      });

      contfu({
        offline: true,
        transformMedia: [
          {
            mediaType: "image",
            // @ts-expect-error non-cardinal rotation is not supported by built-in Bun.Image
            rotate: 45,
          },
        ],
      });

      contfu({
        offline: true,
        mediaOptimizer: bunImageOptimizer(),
        transformMedia: [
          // @ts-expect-error video rules are disallowed when using bunImageOptimizer() alone
          { mediaType: "video", format: "mp4" },
        ],
      });
    };

    expect(typeof _typeChecks).toBe("function");
  });

  it("produces stable capability-aware media master defaults and fingerprints", () => {
    const bunLinuxCaps = {
      image: {
        formats: ["jpeg", "png", "webp"] as const,
        resizeFit: ["inside", "fill"] as const,
        rotate: "cardinal" as const,
        crop: false,
        metadataControl: false,
      },
      video: false as const,
      audio: false as const,
    };

    // Image master falls back to webp when avif isn't supported; video/audio degrade to false
    const imgMaster = masterConfigFor(undefined, "image", bunLinuxCaps);
    expect(imgMaster).toMatchObject({ mediaType: "image", format: "webp", quality: 90 });
    expect(masterConfigFor(undefined, "video", bunLinuxCaps)).toBe(false);
    expect(masterConfigFor(undefined, "audio", bunLinuxCaps)).toBe(false);

    // Fingerprints computed with the same capabilities match consistently
    const fp1 = mediaConfigFingerprint({ collection: "posts" }, "image", undefined, bunLinuxCaps);
    const fp2 = mediaConfigFingerprint({ collection: "posts" }, "image", undefined, bunLinuxCaps);
    expect(fp1).toBe(fp2);
  });

  it("rejects on-demand loadFile requests that exceed optimizer capabilities with 400", async () => {
    const bunOnlyOptimizer: MediaOptimizer = {
      capabilities: {
        image: {
          formats: ["jpeg", "png", "webp"],
          resizeFit: ["inside", "fill"],
          rotate: "cardinal",
          crop: false,
          metadataControl: false,
        },
        video: false,
        audio: false,
      },
      optimize: () => Promise.resolve([]),
    };

    const { db } = await import("./infra/db/db");
    const { fileTable } = await import("./infra/db/schema");
    const { decodeId } = await import("./infra/ids");
    const { FileStatus } = await import("./domain/file-status");

    const fileId = "captestfile00001";
    db.insert(fileTable)
      .values({
        id: decodeId(fileId),
        status: FileStatus.Ready,
        mediaType: "image",
        meta: { ext: "png", size: 4, attempts: 1 },
        data: Buffer.from([1, 2, 3, 4]),
        createdAt: Math.floor(Date.now() / 1000),
      })
      .onConflictDoNothing()
      .run();

    try {
      await loadFile(
        `${fileId}.webp`,
        { mediaType: "image", crop: { width: 10, height: 10 } },
        { mediaOptimizer: bunOnlyOptimizer, mediaMaster: false },
      );
      throw new Error("Expected loadFile to reject unsupported crop");
    } catch (error) {
      expect(error).toBeInstanceOf(FileLoadError);
      expect((error as FileLoadError).status).toBe(400);
      expect((error as FileLoadError).message).toContain("cropping");
    }
  });
});
