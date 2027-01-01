# Changelog

## [0.5.2] - 2027-01-01

### Added

- Add built-in `Bun.Image` and `ffmpeg` media processors, environment auto-detection, strict default capability types, and bootstrap capability validation

### Changed

- Remove `@contfu/media-optimizer*` from `optionalDependencies` and update dependencies to latest compatible versions

### Fixed

- Prevent collection version bumps from stranding items

## [0.5.0] - 2026-12-30

### Added

- Support coexisting per-collection schema versions in SQLite (`collections`, `items`, `internal_links`, `external_links`, and `item_files` scoped by version) so breaking schema changes keep older versions frozen and readable while newer versions sync live
- Accept `contract` in `contfu({ contract })` to infer `CMap`, pin queries/includes/relations to those collection versions, report active versions on connect, and automatically prune older local versions on startup
- Export `pruneCollectionVersionsForContract`, `pruneStaleCollectionVersions`, and `listArchivedCollectionVersions` for contract-based and grace-period garbage collection

## [0.4.0] - 2026-12-10

### Changed

- Squash SQLite migrations into a single initial baseline migration (`20261209185422_init`).

### Fixed

- Import `migrateSync` from `drizzle-orm/sqlite-core` so runtime migrations resolve properly.

## [0.3.14] - 2026-12-05

### Added

- Persist authenticated application identity independently of credentials and catalog payload availability; allow same-app key rotation and legacy store upgrades without resetting data.
- Apply application component catalogs atomically through event 13 without advancing item cursors. Reject conflicting known identities before data application with separate-store remediation.

### Changed

- Prepare SDK package metadata for first release.
- Update dependencies and adopt Drizzle RC5.

### Fixed

- Propagate native schema-only changes to application contracts.

## [0.3.13] - 2026-11-01

### Changed

- Align scoped snapshot release metadata and update dependencies.

### Fixed

- Correct collection-scoped snapshot compatibility and embedded membership reconciliation.
- Recover initial schema publication on reconnect and declare locales for localized collections without configured locales.

## [0.3.12] - 2026-10-23

### Fixed

- Reconcile absent Local Store items only after completed, explicitly scoped snapshots, including empty collections and reused collection names.

## [0.3.11] - 2026-10-21

### Added

- Resolve known service URLs as item references.
- Support polymorphic relation fields across collection targets.
- Scope item identity by service connection and expose $scope.

### Fixed

- Align Bun runtimes on 1.4.3.
- Recover consumer streams after dropped sessions.

## [0.3.10] - 2026-09-27

### Fixed

- Safely proxy managed files that are still pending.

## [0.3.9] - 2026-09-20

### Fixed

- Preserve target bindings for native edits.

## [0.3.8] - 2026-09-16

### Added

- Normalize WordPress scheduled publication metadata.
- Guarantee schema-before-item delivery across replicas.

## [0.3.7] - 2026-09-11

### Changed

- Updated dependencies.

## [0.3.6] - 2026-09-09

### Added

- Offline runtime mode for querying replicated content without opening a sync connection. Read-only SQLite startup and configurable rollback journaling support consumer-managed database replication.

## [0.3.5] - 2026-09-04

### Added

- Replace sync wire MessagePack with JSON.
- Support `$draft` query filters.

### Changed

- Remove obsolete internal re-export shims.

### Fixed

- Order live schema delivery before item events.

## [0.3.4] - 2026-08-22

### Added

- Added SQL pagination bounds to `queryItems`.
- Cleaned collection resources and links when removing collections.
- Made local sync event persistence atomic.

### Changed

- Updated dependencies and remediated security vulnerabilities.

### Fixed

- Used stable IDs for collection reference keys.

## [0.3.3] - 2026-08-12

### Changed

- Removed dead code and reduced complexity in the Contfu runtime.

## [0.3.2] - 2026-08-10

### Added

- Added managed-file lease delivery over WebSocket.
- Added Notion file lease prewarming and stable file URLs.
- Added file metadata derivation from download responses.
- Added authenticated managed file downloads.
- Added support for resolving Notion page links as internal references.

## [0.3.1] - 2026-08-05

### Added

- Added plain-date support and preserved nullable enum unions in generated types.

### Changed

- Renamed the `json` property type to `object`.
- Pruned stale file links when item media changes.

### Fixed

- Hardened local runtime reliability and aligned DATE type generation with epoch-millisecond values.

## [0.3.0] - 2026-07-25

### Changed

- **Breaking:** Regenerated the complete local-store migration history. Existing local databases must be deleted and rebuilt from a fresh sync before upgrading.

## [0.2.2] - 2026-07-25

### Added

- Added Directus integration support.
- Added refresh-based media repair and canonical media masters for local reprocessing.
- Added application refresh command protocol support.
- Preserved Notion emoji page icons.

### Changed

- Documented local media reprocessing and refresh repair.
- Enforced vertical-slice boundaries.
- Upgraded TypeScript.

## [0.2.1] - 2026-07-01

### Added

- Preserve deleted local items.

## [0.2.0] - 2026-06-30

### Changed

- Breaking: changed query client file metadata results to return typed metadata.

## [0.1.3] - 2026-06-28

### Fixed

- Omitted binary file data from file query results and persisted image dimensions.

## [0.1.2] - 2026-06-27

### Fixed

- Pinned internal @contfu dependency ranges to the matching release version so published packages resolve required exports.

## [0.1.1] - 2026-06-26

### Fixed

- Implemented flat query options for local/runtime queries.
- Removed the stale `$integrationType` application query system field.
- Exposed documented node/shared entry points.
- Aligned i18n fallback handling with the spec.

All notable changes to `@contfu/contfu` are documented here.

## [0.1.0] - 2026-06-09

### Changed

- Bumped package minor version.

## [0.0.11] - 2026-04-18

### Changed

- Updated dependencies

## [0.0.10] - 2026-04-18

### Added

- Named media variant presets: define reusable transforms (e.g. `thumbnail`, `hero`) and serve them on-demand via URL parameters
- `pregenerate` option to pre-generate specified presets at sync time
- `strict` mode to reject file uploads that don't match a defined preset
- Configurable file URL handling
- New media optimization guide (`docs/media-optimization.md`)
- Buffered source-event aggregation in the stream/connect pipeline

### Changed

- Image transform `constraints` renamed to `rules`

## [0.0.9] - 2026-04-16

### Added

- HTTP infrastructure for file handling

### Changed

- `contfu()` now returns a `ContfuInstance` object with all methods attached, enabling tree-shakeable usage
- "Assets" renamed to "files" throughout the package

## [0.0.8] - 2026-04-14

Initial public release.
