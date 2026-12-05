import { test, expect } from "bun:test";
import { resolve } from "node:path";
// Real local WebSocket and a fresh connector module/configuration per process.
for (const mode of ["accept", "reject", "cancel"]) {
  test(`async application identity ${mode} preserves pre-data ordering`, async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "--no-env-file",
        resolve(import.meta.dir, "../test/fixtures/async-identity.ts"),
        mode,
      ],
      { stdout: "pipe", stderr: "pipe" },
    );
    const [output, errors, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    expect({ code, errors, output: code ? output : "" }).toEqual({
      code: 0,
      errors: "",
      output: "",
    });
  });
}
