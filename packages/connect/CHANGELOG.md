# Changelog

## [0.2.0] - 2026-12-30

### Added

- Parse `schemaVersion` from `COLLECTION_SCHEMA` wire events and report the active application `contract` (`X-Contfu-Contract` / `?contract=`) when opening sync streams

## [0.1.16] - 2026-12-05

### Added

- Decode application component catalog event 13 and authenticated identity in an optional PING prelude; existing item/schema event fields remain unchanged.

### Changed

- Update dependencies and adopt Drizzle RC5.

### Fixed

- Buffer WebSocket messages before yielding STREAM_CONNECTED so an immediate identity prelude cannot be lost while consumers pause iteration.

## [0.1.15] - 2026-11-01

### Changed

- Align scoped snapshot release metadata and update dependencies.

### Fixed

- Correct collection-scoped snapshot compatibility and embedded membership reconciliation.

## [0.1.14] - 2026-10-23

### Fixed

- Accept collection-scoped snapshot boundaries from the current sync service.

## [0.1.13] - 2026-10-21

### Fixed

- Align Bun runtimes on 1.4.3.
- Recover consumer streams after dropped sessions.

## [0.1.12] - 2026-09-20

### Fixed

- Preserve target bindings for native edits.

## [0.1.11] - 2026-09-11

### Changed

- Updated dependencies.

## [0.1.10] - 2026-09-09

### Fixed

- Stop retrying duplicate-consumer conflicts, preserve reconnect backoff across short-lived sessions, and count HTTP comment heartbeats as connection activity.

## [0.1.9] - 2026-09-04

### Added

- Replace sync wire MessagePack with JSON.

## [0.1.8] - 2026-08-22

### Changed

- Updated compatible dependencies and remediated security vulnerabilities.

### Fixed

- Cleared failed file-lease timers.
- Made local sync event persistence atomic.

## [0.1.7] - 2026-08-10

### Added

- Added managed-file lease delivery over WebSocket.
- Added Notion file lease prewarming and stable file URLs.
- Added authenticated managed file downloads.

## [0.1.6] - 2026-08-05

### Fixed

- Hardened local runtime reliability and stream reconnection behavior.

## [0.1.5] - 2026-07-25

### Added

- Added application refresh command protocol support.

### Changed

- Documented local media reprocessing and refresh repair.
- Upgraded TypeScript.

## [0.1.4] - 2026-07-01

### Changed

- Updated dependencies.

## [0.1.3] - 2026-06-30

### Changed

- Updated dependencies.

## [0.1.2] - 2026-06-27

### Fixed

- Pinned internal @contfu dependency ranges to the matching release version so published packages resolve required exports.

## [0.1.1] - 2026-06-26

### Added

- Tightened public sync transport and endpoint configuration.

### Fixed

- Aligned reconnect behavior with the documented public API.

All notable changes to `@contfu/connect` are documented here.

## [0.1.0] - 2026-06-09

### Changed

- Bumped package minor version.

## [0.0.7] - 2026-04-18

### Added

- Buffered normalized source-event aggregation for cleaner adapter behavior

### Changed

- Tightened stream-client reconnect sequencing

## [0.0.6] - 2026-04-14

Initial public release.
