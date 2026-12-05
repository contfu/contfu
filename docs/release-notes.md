# Release Notes

User-facing behavior changes and migration notes for Contfu.

## Connection-scoped item identity

Managed item identities now include the integration type, stable service connection, source
collection scope, and native key. Contentful environments and Sanity datasets no longer share
identities; Strapi content-type UIDs and WordPress entity namespaces belong to native keys
rather than scopes.

- **Required cutover sequence for existing setups:**
  1. Deploy the database migration and restart the backend and sync worker services before
     resyncing. Update the first-party Strapi and WordPress plugins together with the backend.
  2. Do **not** mix old IDs/state with new source identities — there is no in-place rehash
     migration for managed items.
  3. Run a full source and application resync to rebuild source memberships, cached items,
     source schemas and reference-target metadata, downstream application stores, and cross-item
     references together before resuming incremental sync.
  4. Regenerate application types (`contfu integrations types <app-id>`) to pick up optional
     `$scope?: string`.
- **Duplicate connections:** Creating or changing an integration to a native connection already
  used in the same workspace is rejected. Self-hosted or URL-keyed services (Strapi, WordPress,
  Web) remain independently creatable.
- **Application collections:** Application collection identity remains name-based, and `$scope`
  is delivered as filterable system metadata on scoped items. See
  [System properties → Source scope](./system-properties.md#source-scope).

## Web synthetic `createdAt` removal

Web sources no longer synthesize an undocumented `createdAt` property on HTML, Markdown, or JSON
items. HTTP `Last-Modified` continues to populate `$changedAt` (with fetch time as fallback).

- Schema-declared JSON `createdAt` fields remain ordinary content properties.
- Review any mappings, filters, or consumers that read the former synthetic field, run a full
  source and application resync to clear previously cached values, and regenerate application
  types as needed. See [System properties → Web migration](./system-properties.md#web-migration).

## Automatic failure-diagnostic recovery

When a previously failing CMS target delivery succeeds for the same workspace, target
collection, and item, obsolete failed-delivery diagnostics are retired automatically once
acknowledged. Older successes cannot clear newer failures; webhook delivery diagnostics keep
their existing behavior.

## Incremental pull continuity

Incremental and best-effort pull version tracking merges only observed items into the current
collection state, preventing an overlapping incremental pull from erasing a concurrent Full
pull's inventory or resurrecting items removed by an authoritative Full pull.
