# Changelog

## [0.4.1] - 2027-01-01

### Added

- Add `fetchServerCapabilities`, `assertServerMediaCapabilities`, and `client.assertMediaCapabilities()` for upfront server media capability checks

### Changed

- Update dependencies to latest compatible versions

## [0.4.0] - 2026-12-30

### Added

- Accept `contract` in `contfuClient(url, key, { contract })` to infer `CMap` and send `X-Contfu-Contract` on queries

## [0.3.4] - 2026-09-11

### Changed

- Updated dependencies.

## [0.3.3] - 2026-09-04

### Added

- Support `$draft` query filters.

## [0.3.2] - 2026-08-10

### Changed

- Updated dependencies.

## [0.3.1] - 2026-08-05

### Added

- Added plain-date property support to generated client types.

## [0.3.0] - 2026-07-25

### Changed

- Removed deprecated client factory aliases.
- Upgraded TypeScript.

## [Unreleased]

### Changed

- **Breaking:** Removed `createHttpClient` and `createHttpTypedClient`. Use `contfuClient` instead.

## [0.2.1] - 2026-07-01

### Added

- Preserve deleted local items.

## [0.2.0] - 2026-06-30

### Changed

- Breaking: changed query client file metadata results to return typed metadata.

## [0.1.2] - 2026-06-27

### Fixed

- Pinned internal @contfu dependency ranges to the matching release version so published packages resolve required exports.

## [0.1.1] - 2026-06-26

### Added

- Added Basic auth support.

### Changed

- Documented the query `search` option and completed the public README export inventory.

### Fixed

- Implemented flat query options for HTTP queries.
- Aligned i18n fallback handling with the spec.

All notable changes to `@contfu/client` are documented here.

## [0.1.0] - 2026-06-09

### Changed

- Bumped package minor version.

## [0.0.9] - 2026-04-18

### Changed

- Updated dependencies

## [0.0.8] - 2026-04-16

### Changed

- Updated dependencies

## [0.0.7] - 2026-04-14

Initial public release.
