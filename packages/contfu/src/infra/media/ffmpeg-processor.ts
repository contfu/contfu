import { spawn } from "node:child_process";
import { accessSync, constants, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, delimiter, extname, join } from "node:path";
import type {
  AudioFormat,
  BuiltInAudioCapabilities,
  BuiltInVideoCapabilities,
  MediaCapabilities,
  VideoFormat,
} from "@contfu/core";
import type {
  MediaMetadata,
  MediaOptimizer,
  OptimizeAudioOpts,
  OptimizeVideoOpts,
  VariantResult,
} from "../../domain/media";

const FFMPEG_VIDEO_FORMATS: readonly VideoFormat[] = ["mp4", "webm", "mov"];
const FFMPEG_AUDIO_FORMATS: readonly AudioFormat[] = ["mp3", "aac", "ogg", "flac", "wav", "opus"];

const SAFE_EXT_RE = /^[a-z0-9]{1,10}$/;
const SAFE_INPUT_EXT_RE = /^\.[a-z0-9]{1,10}$/i;
const SAFE_SIZE_RE = /^(?:\d+x\d+|-?\d+:-?\d+)$/;
const SAFE_CODEC_RE = /^[a-zA-Z0-9_.-]{1,64}$/;
const SAFE_BITRATE_RE = /^\d+(?:\.\d+)?[kKmMgG]?$/;

const DEFAULT_FFMPEG_TIMEOUT_MS = 120_000;
const DEFAULT_FFPROBE_TIMEOUT_MS = 15_000;
const MAX_OUTPUT_BYTES = 1024 * 1024;

function assertSafeExt(ext: string): string {
  const normalized = ext.toLowerCase();
  if (!SAFE_EXT_RE.test(normalized)) {
    throw new Error(`Invalid media extension "${ext}"`);
  }
  return normalized;
}

function sanitizeInputExt(path: string): string {
  const ext = extname(path);
  return SAFE_INPUT_EXT_RE.test(ext) ? ext.toLowerCase() : ".bin";
}

function assertSafeSize(size: string): string {
  if (!SAFE_SIZE_RE.test(size)) {
    throw new Error(`Invalid video size "${size}" (expected "<width>x<height>" or "<w>:<h>")`);
  }
  return size;
}

function assertSafeCodec(codec: string, label: string): string {
  if (!SAFE_CODEC_RE.test(codec)) {
    throw new Error(`Invalid ${label} "${codec}"`);
  }
  return codec;
}

function assertSafeBitrate(bitrate: number | string, label: string): string {
  const str = String(bitrate);
  if (!SAFE_BITRATE_RE.test(str)) {
    throw new Error(`Invalid ${label} "${str}"`);
  }
  return str;
}

export type FfmpegOptimizerCapabilities = MediaCapabilities<
  false,
  BuiltInVideoCapabilities,
  BuiltInAudioCapabilities
>;

/**
 * Locate an executable on PATH synchronously (works in both Bun and Node.js).
 */
export function findExecutable(name: string): string | null {
  const bunWhich = (globalThis as unknown as { Bun?: { which?: (cmd: string) => string | null } })
    .Bun?.which;
  if (typeof bunWhich === "function") {
    return bunWhich(name);
  }

  const pathEnv = process.env.PATH ?? "";
  const exts =
    process.platform === "win32"
      ? (process.env.PATHEXT ?? ".EXE;.CMD;.BAT;.COM").split(";").filter(Boolean)
      : [""];
  for (const dir of pathEnv.split(delimiter)) {
    if (!dir) continue;
    for (const ext of exts) {
      const fileName =
        ext && !name.toLowerCase().endsWith(ext.toLowerCase()) ? `${name}${ext}` : name;
      const candidate = join(dir, fileName);
      try {
        accessSync(candidate, constants.X_OK);
        return candidate;
      } catch {
        // keep searching
      }
    }
  }
  return null;
}

export function isFfmpegAvailable(): boolean {
  return findExecutable("ffmpeg") !== null;
}

export function detectFfmpegCapabilities(): Pick<
  FfmpegOptimizerCapabilities,
  "video" | "audio"
> | null {
  if (!isFfmpegAvailable()) return null;
  return {
    video: { formats: FFMPEG_VIDEO_FORMATS },
    audio: { formats: FFMPEG_AUDIO_FORMATS },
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

function runCommand(
  binary: string,
  args: string[],
  timeoutMs: number,
): Promise<{ stdout: Buffer; stderr: Buffer; code: number }> {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, { stdio: ["ignore", "pipe", "pipe"] });
    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let stdoutBytes = 0;
    let stderrBytes = 0;
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, timeoutMs);
    timer.unref?.();

    child.stdout.on("data", (chunk: Buffer) => {
      if (stdoutBytes < MAX_OUTPUT_BYTES) {
        const remaining = MAX_OUTPUT_BYTES - stdoutBytes;
        stdoutChunks.push(chunk.subarray(0, remaining));
        stdoutBytes += Math.min(chunk.byteLength, remaining);
      }
    });
    child.stderr.on("data", (chunk: Buffer) => {
      if (stderrBytes < MAX_OUTPUT_BYTES) {
        const remaining = MAX_OUTPUT_BYTES - stderrBytes;
        stderrChunks.push(chunk.subarray(0, remaining));
        stderrBytes += Math.min(chunk.byteLength, remaining);
      }
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (timedOut) {
        reject(new Error(`${basename(binary)} timed out after ${timeoutMs}ms`));
        return;
      }
      resolve({
        stdout: Buffer.concat(stdoutChunks),
        stderr: Buffer.concat(stderrChunks),
        code: code ?? 1,
      });
    });
  });
}

function resolveVideoSize(opts?: OptimizeVideoOpts): string | undefined {
  if (opts?.size) return assertSafeSize(opts.size);
  if (opts?.width && opts?.height) return `${opts.width}x${opts.height}`;
  if (opts?.width) return `${opts.width}:-2`;
  if (opts?.height) return `-2:${opts.height}`;
  return undefined;
}

function buildVideoArgs(
  inputPath: string,
  outputPath: string,
  ext: string,
  opts?: OptimizeVideoOpts,
): string[] {
  const args: string[] = ["-y", "-hide_banner", "-loglevel", "error"];

  if (opts?.inputFormat) args.push("-f", assertSafeCodec(opts.inputFormat, "inputFormat"));
  if (opts?.seek !== undefined) args.push("-ss", String(opts.seek));
  args.push("-i", inputPath);

  if (opts?.duration !== undefined) args.push("-t", String(opts.duration));
  if (opts?.videoCodec) args.push("-c:v", assertSafeCodec(opts.videoCodec, "videoCodec"));
  if (opts?.videoBitrate !== undefined) {
    args.push("-b:v", assertSafeBitrate(opts.videoBitrate, "videoBitrate"));
  }
  if (opts?.audioCodec) args.push("-c:a", assertSafeCodec(opts.audioCodec, "audioCodec"));
  if (opts?.audioBitrate !== undefined) {
    args.push("-b:a", assertSafeBitrate(opts.audioBitrate, "audioBitrate"));
  }
  if (opts?.fps !== undefined) args.push("-r", String(opts.fps));
  if (opts?.aspect !== undefined) args.push("-aspect", String(opts.aspect));
  if (opts?.frames !== undefined) args.push("-frames:v", String(opts.frames));

  const vfParts: string[] = [];
  const size = resolveVideoSize(opts);
  if (size) {
    if (size.includes("x")) {
      args.push("-s", size);
    } else {
      vfParts.push(`scale=${size}`);
    }
  }
  if (opts?.pad) vfParts.push(`pad=${opts.pad}`);
  if (opts?.videoFilters) vfParts.push(opts.videoFilters);
  if (vfParts.length > 0 && !opts?.complexFilters) {
    args.push("-vf", vfParts.join(","));
  }

  if (opts?.audioFilters) args.push("-af", opts.audioFilters);
  if (opts?.complexFilters) args.push("-filter_complex", opts.complexFilters);
  if (opts?.args?.length) args.push(...opts.args);
  if (ext === "mp4") args.push("-movflags", "+faststart");

  args.push(outputPath);
  return args;
}

function buildAudioArgs(inputPath: string, outputPath: string, opts?: OptimizeAudioOpts): string[] {
  const args: string[] = ["-y", "-hide_banner", "-loglevel", "error"];

  if (opts?.inputFormat) args.push("-f", assertSafeCodec(opts.inputFormat, "inputFormat"));
  if (opts?.seek !== undefined) args.push("-ss", String(opts.seek));
  args.push("-i", inputPath);

  if (opts?.duration !== undefined) args.push("-t", String(opts.duration));
  args.push("-vn");
  if (opts?.codec) args.push("-c:a", assertSafeCodec(opts.codec, "audio codec"));
  if (opts?.bitrate !== undefined) {
    args.push("-b:a", assertSafeBitrate(opts.bitrate, "bitrate"));
  }
  if (opts?.filters) args.push("-af", opts.filters);
  if (opts?.complexFilters) args.push("-filter_complex", opts.complexFilters);
  if (opts?.args?.length) args.push(...opts.args);

  args.push(outputPath);
  return args;
}

/**
 * Built-in video and audio optimizer backed by the local `ffmpeg` / `ffprobe` binaries.
 */
export class FfmpegOptimizer implements MediaOptimizer<FfmpegOptimizerCapabilities> {
  readonly capabilities: FfmpegOptimizerCapabilities = {
    image: false,
    video: { formats: FFMPEG_VIDEO_FORMATS },
    audio: { formats: FFMPEG_AUDIO_FORMATS },
  };

  private readonly ffmpegPath: string;
  private readonly ffprobePath: string | null;
  private readonly timeoutMs: number;

  constructor(options?: { ffmpegPath?: string; ffprobePath?: string | null; timeoutMs?: number }) {
    const resolved = options?.ffmpegPath ?? findExecutable("ffmpeg");
    if (!resolved) {
      throw new Error("ffmpeg binary was not found on PATH");
    }
    this.ffmpegPath = resolved;
    this.ffprobePath =
      options?.ffprobePath !== undefined ? options.ffprobePath : findExecutable("ffprobe");
    this.timeoutMs = options?.timeoutMs ?? DEFAULT_FFMPEG_TIMEOUT_MS;
  }

  async metadata(
    input: Buffer | ReadableStream,
    mediaType: "image" | "video" | "audio",
  ): Promise<MediaMetadata> {
    if (mediaType === "image" || !this.ffprobePath) return {};

    const buf = await toBuffer(input);
    const workDir = mkdtempSync(join(tmpdir(), "contfu-ffprobe-"));
    const inputPath = join(workDir, "input");

    try {
      writeFileSync(inputPath, buf);
      const { stdout, code } = await runCommand(
        this.ffprobePath,
        ["-v", "quiet", "-print_format", "json", "-show_format", "-show_streams", inputPath],
        Math.min(this.timeoutMs, DEFAULT_FFPROBE_TIMEOUT_MS),
      );
      if (code !== 0) return {};

      const parsed = JSON.parse(stdout.toString("utf8")) as {
        format?: { duration?: string };
        streams?: { codec_type?: string; width?: number; height?: number; duration?: string }[];
      };

      const videoStream = parsed.streams?.find((s) => s.codec_type === "video");
      const rawDuration = parsed.format?.duration ?? videoStream?.duration;
      const duration = rawDuration !== undefined ? Number.parseFloat(rawDuration) : undefined;

      return {
        width: videoStream?.width,
        height: videoStream?.height,
        duration: duration !== undefined && Number.isFinite(duration) ? duration : undefined,
      };
    } catch {
      return {};
    } finally {
      rmSync(workDir, { recursive: true, force: true });
    }
  }

  async optimize(
    path: string,
    input: Buffer | ReadableStream,
    mediaType: "image" | "video" | "audio",
    opts?: OptimizeVideoOpts | OptimizeAudioOpts,
  ): Promise<VariantResult[]> {
    if (mediaType === "image") {
      throw new Error(
        "FfmpegOptimizer only supports video and audio. Use Bun.Image or @contfu/media-optimizer for images.",
      );
    }

    const buf = await toBuffer(input);
    const base = basename(path, extname(path));
    const inputExt = sanitizeInputExt(path);
    const workDir = mkdtempSync(join(tmpdir(), "contfu-ffmpeg-"));

    try {
      const inputPath = join(workDir, `input${inputExt}`);
      writeFileSync(inputPath, buf);

      if (mediaType === "video") {
        const videoOpts = opts as OptimizeVideoOpts | undefined;
        const ext = assertSafeExt(videoOpts?.ext ?? videoOpts?.format ?? "mp4");
        const outputPath = join(workDir, `output.${ext}`);
        const args = buildVideoArgs(inputPath, outputPath, ext, videoOpts);
        const { code, stderr } = await runCommand(this.ffmpegPath, args, this.timeoutMs);
        if (code !== 0) {
          throw new Error(`ffmpeg video conversion failed: ${stderr.toString("utf8").trim()}`);
        }
        const data = readFileSync(outputPath);
        return [
          {
            path: `${base}.${ext}`,
            width: videoOpts?.width,
            height: videoOpts?.height,
            ext,
            size: data.byteLength,
            data,
          },
        ];
      }

      const audioOpts = opts as OptimizeAudioOpts | undefined;
      const ext = assertSafeExt(audioOpts?.ext ?? audioOpts?.format ?? "mp3");
      const outputPath = join(workDir, `output.${ext}`);
      const args = buildAudioArgs(inputPath, outputPath, audioOpts);
      const { code, stderr } = await runCommand(this.ffmpegPath, args, this.timeoutMs);
      if (code !== 0) {
        throw new Error(`ffmpeg audio conversion failed: ${stderr.toString("utf8").trim()}`);
      }
      const data = readFileSync(outputPath);
      return [
        {
          path: `${base}.${ext}`,
          ext,
          size: data.byteLength,
          data,
        },
      ];
    } finally {
      rmSync(workDir, { recursive: true, force: true });
    }
  }
}

export function ffmpegOptimizer(options?: {
  ffmpegPath?: string;
  ffprobePath?: string | null;
  timeoutMs?: number;
}): FfmpegOptimizer {
  return new FfmpegOptimizer(options);
}
