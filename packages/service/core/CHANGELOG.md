# Changelog

## [0.3.0] - 2026-12-30

### Added

- Add `schemaVersion` to `ServiceCollection` for additive-safe versioned collection contracts
- Add deterministic-first AI suite, hierarchical AI policies, and identifier rules

## [0.2.6] - 2026-12-19

### Fixed

- Eliminate snapshot cache eviction storm and reduce Sanity API calls.

## [0.2.5] - 2026-12-05

### Added

- Scope API keys by per-resource read/write permissions and selected workspaces, with consent-bound grants for CLI login.

### Fixed

- Restore public Web source setup and worktree bootstrap.

## [0.2.4] - 2026-10-21

### Fixed

- Hydrate complete Notion relations before normalization.
- Resolve CMS relation targets in generated types.

## [0.2.3] - 2026-09-27

### Fixed

- Resolve legacy source-unavailable incidents when their failed-delivery ID was not recorded.
- Close obsolete source-unavailable incidents safely after re-verification.

## [0.2.2] - 2026-09-20

### Added

- Add localized Strapi v5 target delivery.

## [0.2.1] - 2026-09-16

### Added

- Normalize WordPress scheduled publication metadata.
- Support native Strapi 5 OpenAPI discovery.

## [0.2.0] - 2026-09-11

### Changed

- **Breaking:** Removed the deprecated `generateConsumerTypes` export. Replace imports and calls with `generateApplicationIntegrationTypes`; its signature and generated output are unchanged.

## [0.1.11] - 2026-09-09

### Added

- Integration URL updates, Sanity ingress receipts, incident recovery workflows, and GitHub source capabilities.

## [0.1.10] - 2026-09-04

### Added

- Stream live operational status to the UI.
- Replace sync wire MessagePack with JSON.
- Expose source operations through the CLI and API.
- Add organization usage statistics to the CLI.
- Add CLI and REST access to incidents.

## [0.1.9] - 2026-08-22

### Added

- Applied mapping defaults to null values.

### Changed

- Updated compatible dependencies and remediated security vulnerabilities.

### Fixed

- Made delivery incidents actionable.
- Consolidated delivery incidents.
- Aligned mapping schemas with primitive casts.
- Rejected non-finite number mapping results.
- Validated multi-value enum mappings element by element.

## [0.1.8] - 2026-08-12

### Added

- Enforced per-collection item quotas.

### Fixed

- Compared array-valued filter properties by sequence.

## [0.1.7] - 2026-08-10

### Changed

- Updated dependencies.

## [0.1.6] - 2026-08-05

### Added

- Added plain-date schema support.

### Fixed

- Bounded paid item change quota overages.

## [0.1.5] - 2026-07-25

### Added

- Added Directus integration support.
- Added collection options for Strapi route names.
- Preserved Notion emoji page icons and normalized creation timestamps.

### Changed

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

- Added webhook target static headers and retry/window settings.
- Buffered source pushes during repair and staged reset source state.
- Added webhook integrations and integration role/capability metadata.

### Changed

- Renamed repair controls to source sync language.
- Improved actionable incident details and incident resolution modes.

All notable changes to `@contfu/svc-core` are documented here.

## [0.1.0] - 2026-06-09

### Changed

- Bumped package minor version.

## [0.0.10] - 2026-04-18

### Added

- `includeContent` flag in collection schema

### Changed

- API and schema definitions updated to support named media variant preset configuration

## [0.0.9] - 2026-04-14

Initial public release.
