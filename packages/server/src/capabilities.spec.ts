import { describe, expect, it } from "bun:test";
import {
  NO_MEDIA_CAPABILITIES,
  type MediaOptimizer,
  type ServerCapabilities,
} from "@contfu/contfu";
import { createServeOptions } from "./server";

describe("GET /api/capabilities", () => {
  it("returns extensible { media } capabilities detected from the environment", async () => {
    const server = Bun.serve({
      ...createServeOptions({ port: 0, db: ":memory:", versionGracePeriodMs: 0 }),
    });
    try {
      const res = await fetch(`${server.url}api/capabilities`);
      expect(res.status).toBe(200);
      const body = (await res.json()) as ServerCapabilities;
      expect(body).toHaveProperty("media");
      expect(body.media).toHaveProperty("image");
      expect(body.media).toHaveProperty("video");
      expect(body.media).toHaveProperty("audio");
    } finally {
      await server.stop(true);
    }
  });

  it("reflects a custom mediaOptimizer's capabilities", async () => {
    const customOptimizer: MediaOptimizer = {
      capabilities: NO_MEDIA_CAPABILITIES,
      optimize: () => Promise.resolve([]),
    };
    const server = Bun.serve({
      ...createServeOptions({
        port: 0,
        db: ":memory:",
        versionGracePeriodMs: 0,
        mediaOptimizer: customOptimizer,
      }),
    });
    try {
      const res = await fetch(`${server.url}api/capabilities`);
      expect(res.status).toBe(200);
      const body = (await res.json()) as ServerCapabilities;
      expect(body).toEqual({ media: NO_MEDIA_CAPABILITIES });
    } finally {
      await server.stop(true);
    }
  });
});
