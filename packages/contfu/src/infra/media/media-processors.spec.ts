import { describe, expect, it } from "bun:test";
import { spawnSync } from "node:child_process";
import { deflateSync } from "node:zlib";
import { BunImageOptimizer, isBunImageAvailable } from "./bun-image-processor";
import { FfmpegOptimizer, isFfmpegAvailable } from "./ffmpeg-processor";
import { autoMediaOptimizer, composeMediaOptimizer } from "./composite-optimizer";

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of buf) {
    c ^= b;
    for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  out.set(Buffer.from(type), 4);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

function makeTestPng(w: number, h: number): Buffer {
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, w);
  dv.setUint32(4, h);
  ihdr[8] = 8;
  ihdr[9] = 2; // 8-bit RGB
  const raw = new Uint8Array(h * (1 + w * 3));
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", new Uint8Array(0)),
  ]);
}

describe("BunImageOptimizer", () => {
  it.skipIf(!isBunImageAvailable())(
    "resizes, rotates, converts, and reads metadata via Bun.Image",
    async () => {
      const optimizer = new BunImageOptimizer();
      const png = makeTestPng(32, 16);

      const meta = await optimizer.metadata(png, "image");
      expect(meta).toEqual({ width: 32, height: 16 });

      // Resize width + convert to webp
      const [webp] = await optimizer.optimize("photo.png", png, "image", {
        webp: [[16, undefined, 80]],
      });
      expect(webp.ext).toBe("webp");
      expect(webp.size).toBeGreaterThan(0);
      expect(await optimizer.metadata(webp.data, "image")).toEqual({ width: 16, height: 8 });

      // Height-only resize resolves proportional width from metadata
      const [heightOnly] = await optimizer.optimize("photo.png", png, "image", {
        png: [[undefined, 8]],
      });
      expect(await optimizer.metadata(heightOnly.data, "image")).toEqual({ width: 16, height: 8 });

      // Cardinal rotation (90 deg swaps 32x16 -> 16x32)
      const [rotated] = await optimizer.optimize("photo.png", png, "image", {
        png: [[]],
        base: { rotate: 90 },
      });
      expect(await optimizer.metadata(rotated.data, "image")).toEqual({ width: 16, height: 32 });
    },
  );

  it.skipIf(!isBunImageAvailable())(
    "rejects unsupported options like crop, cover fit, and non-cardinal rotation",
    async () => {
      const optimizer = new BunImageOptimizer();
      const png = makeTestPng(16, 16);

      await expect(
        optimizer.optimize("a.png", png, "image", {
          png: [[]],
          base: { crop: { width: 8, height: 8 } },
        }),
      ).rejects.toThrow("crop");

      await expect(
        optimizer.optimize("a.png", png, "image", {
          png: [[8, 8]],
          base: { fit: "cover" },
        }),
      ).rejects.toThrow("fit");

      await expect(
        optimizer.optimize("a.png", png, "image", {
          png: [[]],
          base: { rotate: 45 },
        }),
      ).rejects.toThrow("cardinal");
    },
  );
});

describe("FfmpegOptimizer", () => {
  it.skipIf(!isFfmpegAvailable())("transcodes audio and reads duration via ffprobe", async () => {
    // Generate a 0.2s silent WAV in memory via ffmpeg
    const gen = spawnSync("ffmpeg", [
      "-f",
      "lavfi",
      "-i",
      "anullsrc=r=44100:cl=mono",
      "-t",
      "0.2",
      "-f",
      "wav",
      "pipe:1",
    ]);
    expect(gen.status).toBe(0);
    const wav = Buffer.from(gen.stdout);

    const optimizer = new FfmpegOptimizer();
    const [opus] = await optimizer.optimize("clip.wav", wav, "audio", {
      format: "ogg",
      ext: "ogg",
      codec: "libopus",
      bitrate: "64k",
    });
    expect(opus.ext).toBe("ogg");
    expect(opus.size).toBeGreaterThan(0);

    const meta = await optimizer.metadata(opus.data, "audio");
    expect(meta.duration).toBeGreaterThan(0);
  });

  it.skipIf(!isFfmpegAvailable())(
    "transcodes video and reads width, height, and duration via ffprobe",
    async () => {
      const gen = spawnSync("ffmpeg", [
        "-f",
        "lavfi",
        "-i",
        "color=c=blue:s=64x48:d=0.2",
        "-f",
        "matroska",
        "pipe:1",
      ]);
      expect(gen.status).toBe(0);
      const mkv = Buffer.from(gen.stdout);

      const optimizer = new FfmpegOptimizer();
      const [mp4] = await optimizer.optimize("clip.mkv", mkv, "video", {
        format: "mp4",
        ext: "mp4",
        width: 32,
        height: 24,
      });
      expect(mp4.ext).toBe("mp4");
      expect(mp4.size).toBeGreaterThan(0);

      const meta = await optimizer.metadata(mp4.data, "video");
      expect(meta.width).toBe(32);
      expect(meta.height).toBe(24);
      expect(meta.duration).toBeGreaterThan(0);
    },
  );

  it.skipIf(!isFfmpegAvailable())(
    "rejects unsafe extensions, sizes, codecs, and corrupt inputs",
    async () => {
      const optimizer = new FfmpegOptimizer();

      await expect(
        optimizer.optimize("clip.mp4", Buffer.from("not-a-video"), "video", {
          ext: "../evil",
        }),
      ).rejects.toThrow("Invalid media extension");

      await expect(
        optimizer.optimize("clip.mp4", Buffer.from("not-a-video"), "video", {
          size: "100:100,drawtext=text=pwn",
        }),
      ).rejects.toThrow("Invalid video size");

      await expect(
        optimizer.optimize("clip.mp4", Buffer.from("not-a-video"), "video", {
          videoCodec: "libx264;rm -rf /",
        }),
      ).rejects.toThrow("Invalid videoCodec");

      await expect(
        optimizer.optimize("clip.mp4", Buffer.from("corrupt-bytes"), "video", {
          format: "mp4",
        }),
      ).rejects.toThrow("ffmpeg video conversion failed");
    },
  );
});

describe("composeMediaOptimizer & autoMediaOptimizer", () => {
  it("detects built-in environment capabilities", () => {
    const auto = autoMediaOptimizer();
    expect(auto.capabilities).toBeDefined();
    if (isBunImageAvailable()) {
      expect(auto.capabilities?.image).toBeTruthy();
    }
    if (isFfmpegAvailable()) {
      expect(auto.capabilities?.video).toBeTruthy();
      expect(auto.capabilities?.audio).toBeTruthy();
    }
  });

  it("composes partial optimizers and rejects unsupported media types", async () => {
    const composed = composeMediaOptimizer({
      image: isBunImageAvailable() ? new BunImageOptimizer() : undefined,
    });
    expect(composed.capabilities?.video).toBe(false);
    expect(composed.capabilities?.audio).toBe(false);
    await expect(composed.optimize("clip.mp4", Buffer.from("x"), "video")).rejects.toThrow(
      'No media optimizer is available for "video"',
    );
  });
});
