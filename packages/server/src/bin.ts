import { parseArgs } from "node:util";

if (Bun.argv[2] === "healthcheck") {
  const port = process.env.PORT || "3001";
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/items`);
    process.exit(response.ok ? 0 : 1);
  } catch {
    process.exit(1);
  }
}

const { values } = parseArgs({
  args: Bun.argv.slice(2),
  options: {
    db: { type: "string" },
    port: { type: "string" },
  },
  strict: true,
});

const port = values.port ? Number.parseInt(values.port, 10) : undefined;

const { default: serve } = await import("./index");
serve({
  db: values.db ?? process.env.CONTFU_DB ?? process.env.DATABASE_URL,
  port: port ?? (process.env.PORT ? Number.parseInt(process.env.PORT, 10) : undefined),
});
