# Changelog

## [0.2.1] - 2027-01-01

### Added

- Expose `GET /api/capabilities` returning `{ media: MediaCapabilities }` and support `mediaOptimizer` in `ServerOptions`

### Changed

- Update dependencies to latest compatible versions

## [0.2.0] - 2026-12-30

### Added

- Serve versioned collection queries using `X-Contfu-Contract`, `?contract=`, and `?v=` across `/api/items`, `/api/collections/:name/items`, and `/api/collections/:collection/items/:id`
- Add grace-period background pruning for idle historical collection versions (`versionGracePeriodMs`, default 24h)

## [0.1.18] - 2026-12-10

### Changed

- Updated dependencies.

## [0.1.17] - 2026-11-01

### Changed

- Update dependencies.

### Fixed

- Preserve embedded Strapi components and nested population.

## [0.1.16] - 2026-10-21

### Added

- Resolve known service URLs as item references.

### Fixed

- Align Bun runtimes on 1.4.3.
- Resolve CMS relation targets in generated types.

## [0.1.15] - 2026-09-20

### Fixed

- Preserve target bindings for native edits.

## [0.1.14] - 2026-09-11

### Changed

- Updated dependencies.

## [0.1.13] - 2026-09-09

### Changed

- Update Bun runtime compatibility.

## [0.1.12] - 2026-09-04

### Added

- Replace sync wire MessagePack with JSON.
- Support `$draft` query filters.

## [0.1.11] - 2026-08-22

### Added

- Added SQL pagination bounds to `queryItems`.

### Changed

- Updated dependencies and remediated security vulnerabilities.

## [0.1.10] - 2026-08-12

### Changed

- Removed dead code and reduced complexity in server dispatchers.

## [0.1.9] - 2026-08-10

### Changed

- Updated dependencies.

## [0.1.8] - 2026-08-05

### Added

- Added plain-date property support.

### Fixed

- Hardened local runtime reliability.

## [0.1.7] - 2026-07-25

### Changed

- Updated dependencies.

## [0.1.6] - 2026-07-25

### Changed

- Updated dependencies.

## [0.1.5] - 2026-07-01

### Added

- Preserve deleted local items.

## [0.1.4] - 2026-06-30

### Changed

- Updated dependencies.

## [0.1.3] - 2026-06-28

### Changed

- Updated dependencies.

## [0.1.2] - 2026-06-27

### Fixed

- Pinned internal @contfu dependency ranges to the matching release version so published packages resolve required exports.

## [0.1.1] - 2026-06-26

### Changed

- Documented the implemented HTTP surface and corrected deployment wording.

### Fixed

- Aligned registered routes with the documented GET-only HTTP API.
- Implemented flat query options for HTTP queries.
- Aligned i18n fallback handling with the spec.

All notable changes to `@contfu/server` are documented here.

## [0.1.0] - 2026-06-09

### Changed

- Bumped package minor version.

## [0.0.9] - 2026-04-18

### Changed

- Updated dependencies

## [0.0.8] - 2026-04-18

### Changed

- Updated dependencies

## [0.0.7] - 2026-04-16

### Changed

- HTTP and file handling logic moved to `@contfu/contfu`; server now composes from `ContfuInstance`

## [0.0.6] - 2026-04-14

Initial public release.
