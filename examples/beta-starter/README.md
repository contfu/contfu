# Contfu Beta Starter

A minimal 5-minute starter demonstrating the embedded `@contfu/contfu` runtime, `@contfu/cli` type generation, and fully typed local queries.

## Prerequisites

- [Bun](https://bun.sh) 1.4+ (Bun automatically loads `.env` files and runs TypeScript directly)
- A Contfu account at [contfu.com](https://contfu.com) with at least one connected source (for example Notion or Web) and a target collection (for example `blogPosts`)

## 1. Install dependencies

```bash
bun install
```

## 2. Configure `CONTFU_KEY`

Log in with the Contfu CLI and register this starter as an app integration:

```bash
bunx @contfu/cli login
bunx @contfu/cli setup --non-interactive \
  --package @contfu/contfu \
  --app-name beta-starter \
  --env-file .env
```

Or copy `.env.example` to `.env` and paste an existing app API key:

```bash
cp .env.example .env
```

If you have not created a target collection and flow yet, create one and connect it to your source collection:

```bash
bunx @contfu/cli integrations list -f json
bunx @contfu/cli collections create --display-name "Blog Posts" --integration-id <app-integration-id>
bunx @contfu/cli collections list -f json
bunx @contfu/cli flows create --source-id <source-collection-id> --target-id <target-collection-id>
```

## 3. Generate TypeScript types

Generate types for your app integration into `src/types/contfu.ts`:

```bash
bunx @contfu/cli integrations types <app-integration-id> > src/types/contfu.ts
```

Re-run this command whenever you add or change collections, fields, or locales.

## 4. Run a typed local query

Query the local synchronized SQLite store:

```bash
bun run dev
```

To keep the process running and re-query automatically as sync events arrive:

```bash
bun run watch
```

Verify types and bundle cleanly:

```bash
bun run typecheck
bun run build
```

## Where to go next

- [Getting Started](../../docs/getting-started.md) — full end-to-end walkthrough
- [Querying Content](../../docs/querying.md) — filters, sorting, pagination, and relations
- [Deployment](../../docs/deployment.md) — embedded runtime vs. self-hosted `@contfu/server`
