import { expect, test } from "bun:test";
import { resolve } from "node:path";

// These full-runtime cases replace process-global transport APIs. Keep their
// module/transport state out of the SDK migration specs, as app fixtures do.
test("component metadata runtime fixtures run in an isolated process", async () => {
  const child = Bun.spawn(
    [
      process.execPath,
      "--no-env-file",
      "test",
      resolve(import.meta.dir, "../test/fixtures/component-metadata.spec.ts"),
    ],
    { env: { ...process.env, DATABASE_URL: ":memory:" }, stdout: "pipe", stderr: "pipe" },
  );
  const [stdout, stderr, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  expect({ code, output: code ? stdout + stderr : "" }).toEqual({ code: 0, output: "" });
}, 30_000);
