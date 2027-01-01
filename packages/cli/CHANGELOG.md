# Changelog

## [0.1.18] - 2027-01-01

### Changed

- Update dependencies to latest compatible versions

## [0.1.17] - 2026-12-05

### Changed

- Update dependencies and adopt Drizzle RC5.

### Fixed

- Preserve application localization when generating API keys.

## [0.1.16] - 2026-11-01

### Changed

- Update dependencies.

### Fixed

- Preserve opaque collection references and structured Contentful credentials.
- Restore consent redirects and recoverable rate errors.

## [0.1.15] - 2026-10-21

### Added

- Discover WordPress schemas from route metadata and bounded samples.

### Fixed

- Align Bun runtimes on 1.4.3.

## [0.1.14] - 2026-09-16

### Added

- Expose soft-deleted item filters in the CLI.

## [0.1.13] - 2026-09-11

### Changed

- Updated dependencies.

## [0.1.12] - 2026-09-09

### Changed

- Support integration URL updates and incident recovery controls; reject integration reassignment when updating collections.

## [0.1.11] - 2026-09-04

### Added

- Reconcile authoritative source presence.
- Replace sync wire MessagePack with JSON.
- Expose source operations through the CLI and API.
- Add organization usage statistics to the CLI.
- Add CLI and REST access to incidents.

### Fixed

- Honor the selected workspace in status.

## [0.1.10] - 2026-08-22

### Changed

- Updated compatible dependencies and remediated security vulnerabilities.

### Fixed

- Rejected unknown CLI options with concise errors.
- Safely ignored the selected environment file.
- Protected CLI credentials with owner-only permissions.
- Replaced regenerated environment keys atomically.

## [0.1.9] - 2026-08-12

### Added

- Added consent and PKCE protection to CLI login.

### Changed

- Removed dead code and reduced CLI dispatch complexity.

## [0.1.8] - 2026-08-07

### Added

- Added normalized detail output across CLI resources.
- Added agent-oriented output for integration and collection details.

### Fixed

- Fixed explicit workspace selection taking precedence over stored context.

## [0.1.7] - 2026-08-05

### Added

- Added TOON resource output and an agent-oriented output format.
- Added validation for unavailable integration types during setup.
- Added consistent detail output across CLI resources.
- Added agent-oriented output for integration and collection details.

### Fixed

- Honored the workspace parameter on v1 route requests.
- Ensured explicit workspace selections override stored context.

## [0.1.6] - 2026-07-25

### Added

- Added Directus integration support.

### Changed

- Upgraded TypeScript.

## [0.1.5] - 2026-07-01

### Changed

- Updated dependencies.

## [0.1.4] - 2026-06-30

### Changed

- Updated dependencies.

## [0.1.3] - 2026-06-27

### Fixed

- Pinned internal @contfu dependency ranges to the matching release version so published packages resolve required exports.

## [0.1.2] - 2026-06-26

### Added

- Added CLI support for explicit Contentful Delivery/Preview API mode setup.
- Added WordPress application-password credentials and draft-mode setup flags.
- Added `--search` support to item query/count commands.
- Added i18n locale and fallback overrides to item query/count commands.
- Added documented `contfu integrations add --select` support.
- Added webhook target header and retry/window settings support.

### Fixed

- Fixed organization invitation acceptance dry-run handling.
- Fixed WordPress, Contentful, integration secret rotation, flow creation, and rich-content CLI flag handling.
- Rejected unsupported package names, unknown integration provider types, invalid i18n fallback grouping keys, and conflicting content flags.
- Normalized collection flow counts and covered CLI endpoints.

All notable changes to `@contfu/cli` are documented here.

## [0.1.1] - 2026-06-14

### Added

- Added CLI resource management for integration localization, dry-run output, and expanded organization/workspace commands.

### Changed

- Renamed connection-oriented public APIs and UI labels toward integrations.

## [0.1.0] - 2026-06-09

### Changed

- Bumped package minor version.

## [0.0.12] - 2026-04-18

### Added

- `--content` / `--no-content` flag on `collection create` to control whether content is included in the collection

## [0.0.11] - 2026-04-16

### Changed

- Updated dependencies

## [0.0.10] - 2026-04-14

Initial public release.
