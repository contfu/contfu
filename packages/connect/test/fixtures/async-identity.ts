import assert from "node:assert/strict";
import { EventType } from "@contfu/core";
const mode = process.argv[2];
const entered = Promise.withResolvers<void>(),
  gate = Promise.withResolvers<void>();
const unhandled: unknown[] = [];
process.on("unhandledRejection", (e) => unhandled.push(e));
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch(request, host) {
    if (host.upgrade(request)) return;
    return new Response(null, { status: 404 });
  },
  websocket: {
    open(ws) {
      ws.send(JSON.stringify([EventType.PING, { namespace: "1:2", epoch: "trusted" }]));
      ws.send(
        JSON.stringify([
          [EventType.COLLECTION_SCHEMA, "pages", "Pages", {}, null, "hash", 1],
          [EventType.ITEM_CHANGED, [7, "pages", 1, {}], 2],
        ]),
      );
    },
    message() {},
  },
});
process.env.CONTFU_INTERNAL_CLOUD_URL = `http://127.0.0.1:${server.port}`;
process.env.INTERNAL_SYNC_TRANSPORT = "websocket";
const NativeWebSocket = globalThis.WebSocket;
globalThis.WebSocket = class LocalWebSocket extends NativeWebSocket {
  constructor(url: string | URL, protocols?: string | string[]) {
    const rewritten = String(url).replace(/^wss?:\/\/contfu\.com/, `ws://127.0.0.1:${server.port}`);
    super(rewritten, protocols);
  }
} as typeof WebSocket;
const { connectToStream } = await import("../../src/stream-client");
const seen: number[] = [];
let rejected: unknown;
const stream = connectToStream({
  key: Buffer.alloc(32, 1),
  reconnect: true,
  connectionEvents: true,
  onApplicationIdentity: async () => {
    entered.resolve();
    await gate.promise;
    if (mode === "reject") throw Error("validator rejected");
  },
});
const safety = setTimeout(() => {
  gate.resolve();
  void stream.return(undefined);
}, 1500);
try {
  const consuming = (async () => {
    try {
      for await (const e of stream) {
        seen.push(e.type);
        if (e.type === EventType.ITEM_CHANGED) break;
      }
    } catch (error) {
      rejected = error;
    }
  })();
  await entered.promise;
  await Bun.sleep(25);
  assert(!seen.includes(EventType.COLLECTION_SCHEMA));
  assert(!seen.includes(EventType.ITEM_CHANGED));
  const cancelled = mode === "cancel" ? stream.return(undefined) : undefined;
  gate.resolve();
  await consuming;
  await cancelled;
  await Bun.sleep(25);
  if (mode === "accept") {
    assert(seen.includes(EventType.COLLECTION_SCHEMA));
    assert(seen.includes(EventType.ITEM_CHANGED));
    assert.equal(rejected, undefined);
  } else {
    assert(!seen.includes(EventType.COLLECTION_SCHEMA));
    assert(!seen.includes(EventType.ITEM_CHANGED));
    if (mode === "reject") assert.match(String(rejected), /validator rejected/);
  }
  assert.deepEqual(unhandled, []);
  console.log(JSON.stringify({ mode, seen, unhandled }));
} finally {
  gate.resolve();
  clearTimeout(safety);
  await stream.return(undefined);
  await server.stop(true);
}
