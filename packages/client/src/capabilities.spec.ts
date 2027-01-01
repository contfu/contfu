import { afterEach, describe, expect, it, mock } from "bun:test";
import {
  assertServerMediaCapabilities,
  contfuClient,
  fetchServerCapabilities,
  MediaCapabilityError,
  type ServerCapabilities,
} from "./index";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

const bunLinuxCapabilities: ServerCapabilities = {
  media: {
    image: {
      formats: ["jpeg", "png", "webp"],
      resizeFit: ["inside", "fill"],
      rotate: "cardinal",
      crop: false,
      metadataControl: false,
    },
    video: { formats: ["mp4", "webm", "mov"] },
    audio: false,
  },
};

describe("client media capabilities check", () => {
  it("fetches /api/capabilities and passes when config matches server capabilities", async () => {
    globalThis.fetch = mock((input: string | URL | Request) => {
      expect(String(input)).toBe("https://cms.example.com/api/capabilities");
      return Promise.resolve(Response.json(bunLinuxCapabilities));
    }) as unknown as typeof fetch;

    const caps = await fetchServerCapabilities("https://cms.example.com/");
    expect(caps).toEqual(bunLinuxCapabilities);

    const client = contfuClient("https://cms.example.com");
    await expect(
      client.assertMediaCapabilities({
        transformMedia: [
          { mediaType: "image", format: "webp", resize: { width: 800, fit: "inside" } },
        ],
        mediaVariants: {
          default: {
            presets: {
              thumb: { resize: { width: 320, fit: "inside" } },
            },
          },
        },
      }),
    ).resolves.toEqual(bunLinuxCapabilities);
  });

  it("throws MediaCapabilityError upfront when client config exceeds server capabilities", async () => {
    globalThis.fetch = mock(() =>
      Promise.resolve(Response.json(bunLinuxCapabilities)),
    ) as unknown as typeof fetch;

    await expect(
      assertServerMediaCapabilities("https://cms.example.com", {
        transformMedia: [
          {
            mediaType: "image",
            format: "avif",
            crop: { width: 100, height: 100 },
          },
        ],
        mediaVariants: {
          default: {
            presets: {
              podcast: { mediaType: "audio", format: "opus" },
            },
          },
        },
      }),
    ).rejects.toThrow(MediaCapabilityError);
  });
});
