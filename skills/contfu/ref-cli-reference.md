# CLI Reference

## Running the CLI

```bash
contfu <command> [args...]       # if installed globally
bunx @contfu/cli <command>       # via bunx
npx @contfu/cli <command>        # via npx
```

## Authentication

```bash
contfu login                     # browser OAuth flow
contfu login --no-browser        # code-based flow (for headless/SSH)
contfu logout                    # clear stored credentials
```

`contfu login` asks the user to choose, on a consent page in the browser, which permissions the
CLI key gets and which workspaces it may reach. A `403` mentioning a resource, or a `404` for a
workspace that exists, means the key was granted less than the command needs: ask the user to run
`contfu login` again and grant more, or create a broader key on the API keys page.

Credentials stored in `~/.config/contfu/config.json`. Override with `CONTFU_API_KEY` env var.

## Global flags

```
-w, --workspace <id-or-name>   Scope command to a workspace (overrides CONTFU_WORKSPACE)
    --dry-run                  Preview mutating commands without calling write endpoints
```

## Status

```bash
contfu status                    # default overview
contfu status -a                 # compact, agent-oriented output
contfu status -a --full          # all resource fields
contfu status -j                 # JSON output when required by another tool
```

`agent` is TOON-encoded and compact by default; add `--full` for all fields. The default
output remains intended for interactive terminal use.

## Workspaces & organizations

```bash
contfu workspaces list [-f default|agent|json] [--full]  # or -a/-j
contfu workspaces get <id-or-name> [-f default|agent|json] [--full]
contfu workspaces switch <workspace-id-or-name>
contfu orgs list [-f default|agent|json] [--full]
contfu orgs usage <id-or-name> [-f default|agent|json]
```

Workspace refs resolve by ID first, then exact `name` or `displayName`. Prefer IDs in agent-run commands.

## Setup (agent-oriented)

```bash
contfu setup                     # interactive wizard
contfu setup --non-interactive --package @contfu/client --app-name my-app --env-file .env
```

Flags:

- `--package <name>` — which package to install: `@contfu/contfu` or `@contfu/client`
- `--app-name <name>` — name for the new app integration
- `--env-file <path>` — write `CONTFU_KEY=...` to this file (appends)
- `--non-interactive` — skip all prompts; fail if required info is missing
- `--dry-run` — preview actions without mutating state

Skips steps already done: if the package is already installed, setup moves straight to app integration setup.

## Discover source collections

```bash
contfu integrations scan <integration-id-or-name> -a [--full]  # compact available source collections
```

Returns compact `{ ref, displayName, scope?, alreadyAdded }` rows by default. Add `--full` to include service metadata such as schemas, locales, and options.

## Import source collections

```bash
contfu integrations add <integration-id-or-name> --refs '<ref-1>' --refs '<ref-2>' [-a] [--full]
contfu integrations add <integration-id-or-name> --all [-a] [--full]
contfu integrations add <integration-id-or-name> --select [-a] [--full]  # interactive picker
```

Repeat `--refs '<ref>'` for each ref (commas are preserved, not split).

## Components

```bash
contfu integrations components <integration-id-or-name> -a [--full]
contfu components get <component-id> -a [--full]
contfu components create <integration-id-or-name> --name <name> --display-name "<label>" --service-ref <ref>
contfu components update <component-id> [flags]
contfu components delete <component-id>
```

Returns compact component rows by default; add `--full` for the complete component schema.

## Incidents

```bash
contfu incidents list [--collection <id>] [--flow <id>] [--include-resolved] [-f default|agent|json] [--full]
contfu incidents dismiss <incident-id>
contfu incidents auto-resolve <incident-id> [--yes|-y]
contfu incidents auto-resolve-all [--collection <id>] [--flow <id>] [--yes|-y]
```

## Regenerate app key

```bash
contfu integrations regenerate-key <integration-id-or-name> [--env-file .env] [--dry-run]
```

Writes the rotated `CONTFU_KEY` directly to `--env-file` (default `.env`).

## Resource CRUD

Resources: `integrations`, `collections`, `flows`

```bash
contfu <resource> list [-f default|agent|json] [--full]  # or -a/-j
contfu <resource> get <id-or-name>
contfu <resource> create [flags]
contfu <resource> update <id-or-name> [flags]    # also accepts "set"
contfu <resource> delete <id-or-name>
```

### Integration flags

```
-n, --name <name>                  Label (required for create)
-t, --type <service>               Service: notion, strapi, contentful, wordpress, sanity, web, app, webhook (default: notion)
    --url <url-or-id>              Base URL, Contentful space ID, or webhook URL template
    --token <token>                API token (for token-based integrations)
    --project-id <id>              Sanity project ID
    --scope / --scopes <values>    Restrict exposed scopes (Sanity datasets, Contentful environments)
    --username / --application-password  WordPress authenticated read credentials
    --contentful-api-mode delivery|preview
    --contentful-delivery-token / --contentful-preview-token / --contentful-management-token
    --webhook-secret / --webhook-header / --webhook-max-attempts / --webhook-delivery-window
    --include-drafts / --no-include-drafts
    --opts <json>                  Service-specific options JSON
-d, --data <json>                  Raw JSON body
```

### Collection flags & operations

```
    --display-name <name>          Display name (required for create)
-n, --name <name>                  camelCase name (auto-derived if omitted)
    --integration-id <id-or-name>  Associate with an app integration (prefer app integration ID)
    --content / --no-content       Include or exclude rich content blocks
    --i18n-locale-field / --i18n-locale-map / --i18n-grouping-key / --reset-i18n
-d, --data <json>                  Raw JSON body
```

Collection sync operations:

```bash
contfu collections sync-now <id-or-name> [--wait] [--dry-run]
contfu collections full-refresh <id-or-name> [--wait] [--dry-run]
contfu collections full-resync <id-or-name> [--refresh-source-first] [--wait] [--dry-run]
contfu collections pause <id-or-name> [--dry-run]
contfu collections resume <id-or-name> [--dry-run]
contfu collections operations <id-or-name> [-f default|agent|json] [--full]
```

### Flow flags

```
    --source-id <id-or-name>       Source collection ID or name (required for create; prefer ID)
    --target-id <id-or-name>       Target collection ID or name (required for create; prefer ID)
-d, --data <json>                  Raw JSON body (mappings, filters)
```

## Type generation

```bash
contfu integrations types              # list valid service types
contfu integrations types <integration-id-or-name>         # TypeScript types for an integration's collections
contfu collections types <collection-id-or-name>         # TypeScript types for a collection
```

## Item queries

Requires a running client HTTP server (`-u` flag):

```bash
contfu items query -u <url> [options]
contfu items count -u <url> [options]
```

Query options:

```
-u, --client-url <url>      Base URL (required)
    --collection <name>     Filter by collection
    --filter <expr>         Filter expression
    --sort <fields>         Sort (comma-separated, prefix - for desc)
    --limit <n>             Max results (default 20)
    --offset <n>            Skip N results
    --include <fields>      Comma-separated includes
    --fields <fields>       Comma-separated field selection
    --flat                  Flatten nested properties
```
