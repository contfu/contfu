# Changelog

## [0.1.13] - 2027-01-01

### Added

- Declare `FullMediaCapabilities` on `M4kOptimizer` and forward `base.fit` in image optimization

### Changed

- Update dependencies to latest compatible versions

## [0.1.12] - 2026-12-30

### Changed

- Updated dependencies

## [0.1.11] - 2026-12-10

### Changed

- Updated dependencies.

## [0.1.10] - 2026-08-22

### Changed

- Updated dependencies and remediated security vulnerabilities.

## [0.1.9] - 2026-08-12

### Changed

- Removed dead code and reduced complexity in media optimization logic.

## [0.1.8] - 2026-08-05

### Changed

- Updated media optimization dependencies and documentation.

## [0.1.7] - 2026-07-25

### Changed

- Updated dependencies.

## [0.1.6] - 2026-07-25

### Changed

- Updated dependencies.

## [0.1.5] - 2026-07-01

### Changed

- Updated dependencies.

## [0.1.4] - 2026-06-30

### Changed

- Updated dependencies.

## [0.1.3] - 2026-06-28

### Fixed

- Omitted binary file data from file query results and persisted image dimensions.

## [0.1.2] - 2026-06-27

### Fixed

- Pinned internal @contfu dependency ranges to the matching release version so published packages resolve required exports.

## [0.1.1] - 2026-06-26

### Fixed

- Forwarded local and remote m4k transform options correctly.

All notable changes to `@contfu/media-optimizer` are documented here.

## [0.1.0] - 2026-06-09

### Changed

- Bumped package minor version.

## [0.0.9] - 2026-04-18

### Added

- AVIF input support: both buffer and stream inputs are now accepted
- 10-bit AVIF inputs are passed through unchanged (no-op passthrough)

### Changed

- Bumped `@m4k/common` to 0.2.7 and `m4k` to 0.3.3

## [0.0.8] - 2026-04-18

### Added

- Named variant preset support aligned with `@contfu/contfu` media API

## [0.0.7] - 2026-04-16

### Changed

- Updated `m4k` dependencies

## [0.0.6] - 2026-04-14

Initial public release.
