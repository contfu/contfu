# Changelog

## [0.6.1] - 2027-01-01

### Added

- Add shared `MediaCapabilities`, `ServerCapabilities`, and runtime validation helpers (`validateMediaCapabilities`, `assertMediaCapabilities`, `MediaCapabilityError`)

### Changed

- Update dependencies to latest compatible versions

### Fixed

- Prevent collection version bumps from stranding items

## [0.6.0] - 2026-12-30

### Added

- Add additive-safe versioned collection contracts (`defineContract`, `ContfuContract`, `CONTFU_CONTRACT_HEADER`, header serialization/parsing, and `isBreakingSchemaChange`) and emit typed `contract` tokens in `generateApplicationIntegrationTypes`
- Extend `COLLECTION_SCHEMA` wire tuples with an optional `schemaVersion` slot

## [0.5.6] - 2026-12-05

### Changed

- Prepare product metadata and shared types for first release.
- Quote non-identifier collection names in generated application types and align shared integration status helpers.

### Fixed

- Separate application catalog metadata from structural delivery and retain durable identity and publication debt for Contentful deletion reconciliation.

## [0.5.5] - 2026-11-01

### Changed

- Align scoped snapshot release metadata.

### Fixed

- Reconcile embedded membership after collection-name reuse.
- Declare locales for localized collections without configured locales.

## [0.5.4] - 2026-10-23

### Fixed

- Declare collection scope on snapshot-start wire events.

## [0.5.3] - 2026-10-21

### Added

- Resolve known service URLs as item references.
- Support polymorphic relation fields across collection targets.
- Resolve cross-scope relations with a shared reference codec.
- Scope item identity by service connection and expose $scope.
- Discover WordPress schemas from route metadata and bounded samples.

### Fixed

- Exclude unreleased Directus from integration creation UI.
- Resolve CMS relation targets in generated types.

## [0.5.2] - 2026-09-20

### Fixed

- Preserve target bindings for native edits.

## [0.5.1] - 2026-09-16

### Added

- Normalize WordPress scheduled publication metadata.

## [0.5.0] - 2026-09-11

### Changed

- **Breaking:** Removed the deprecated `generateConsumerTypes` export. Replace imports and calls with `generateApplicationIntegrationTypes`; its signature and generated output are unchanged.

## [0.4.4] - 2026-09-09

### Added

- GitHub repository content source integration capabilities.

## [0.4.3] - 2026-09-04

### Added

- Support Directus, Sanity, and Contentful target delivery.
- Replace sync wire MessagePack with JSON.
- Support `$draft` query filters.

## [0.4.2] - 2026-08-22

### Added

- Applied the core URL policy to framework rich-content links.
- Made local sync event persistence atomic.

## [0.4.1] - 2026-08-12

### Added

- Added revision-fenced KV obligations for tracking target delivery.

### Changed

- Removed dead code and reduced complexity in core dispatchers and optimizers.

## [0.4.0] - 2026-08-10

### Added

- Added managed-file lease delivery over WebSocket.
- Added Notion file lease prewarming and stable file URLs.
- Added authenticated managed file downloads.

### Changed

- **Breaking:** Updated the managed-file delivery contract to use leases and authenticated downloads.

## [0.3.0] - 2026-08-05

### Added

- Added plain-date property support.
- Added integration capability validation and safe URL handling for rich-content renderers.

### Changed

- **Breaking:** Renamed the `json` property type to `object`.

### Fixed

- Rejected unsafe Directus numeric identities.
- Aligned DATE type generation with epoch-millisecond runtime values.

## [0.2.2] - 2026-07-25

### Added

- Added Directus integration support.
- Added application refresh command protocol support.
- Preserved Notion emoji page icons, creation timestamps, and rich-text spacing.

### Changed

- Documented the provider-neutral image block contract.
- Upgraded TypeScript.

### Fixed

- Normalized Contentful rich-text asset URLs.

## [0.2.1] - 2026-07-01

### Added

- Preserve deleted local items.
- Generate `FileMetadata` types for file fields.

## [0.2.0] - 2026-06-30

### Changed

- Breaking: changed query client file metadata results to return typed metadata.

## [0.1.1] - 2026-06-26

### Added

- Added shared receive pipeline support for Notion delivery.
- Added webhook integration and target schema delivery contracts.
- Added Strapi content receive capability.
- Added integration role and capability metadata.
- Added integration capability gating support.

### Changed

- Corrected public query docs and README export inventory.

### Fixed

- Implemented flat query options end-to-end.
- Exposed query result pagination metadata.
- Removed the stale `$integrationType` application query system field.
- Aligned generated rich-content/component TypeScript contracts with the runtime block model.

All notable changes to `@contfu/core` are documented here.

## [0.1.0] - 2026-06-09

### Changed

- Bumped package minor version.

## [0.0.10] - 2026-04-18

### Added

- `renderInlineMarkdown` and `renderBlockMarkdown` — convert block/inline trees to Markdown strings
- `render()` — generic block renderer utility for custom output formats
- Expanded schema helpers and type definitions

### Changed

- Query API filter operators (`eq`, `ne`, `gt`, `gte`, `lt`, `lte`, `like`, `notLike`, `contains`) are now type-safe: the value argument is constrained to the field's declared type

## [0.0.9] - 2026-04-16

### Changed

- Updated dependencies

## [0.0.8] - 2026-04-14

Initial public release.
