# Changelog

## [0.2.9] - 2026-12-30

### Changed

- Updated dependencies

## [0.2.8] - 2026-10-21

### Added

- Support polymorphic relation fields across collection targets.
- Resolve cross-scope relations with a shared reference codec.
- Scope item identity by service connection and expose $scope.

## [0.2.7] - 2026-09-24

### Added

- Support scheduled publication metadata and improve webhook hydration and relation identity handling.

## [0.2.6] - 2026-09-20

### Added

- Add localized Strapi v5 target delivery.

## [0.2.5] - 2026-09-18

### Added

- Authenticated Strapi v5 localized-target schema, document lookup and per-locale unpublish operations, with content-type-scoped token authorization.

## [0.2.4] - 2026-09-16

### Added

- Guarantee schema-before-item delivery across replicas.

## [0.2.3] - 2026-09-16

### Fixed

- Re-read lifecycle entries with deep population so dynamic-zone webhook payloads include their component data instead of only component IDs.

## [0.2.2] - 2026-09-09

### Fixed

- Namespace content identities by content type to avoid collisions.

## [0.2.1] - 2026-09-04

### Added

- Migrate the Strapi plugin to generic sequenced pushes.
- Add Web webhook source pushes.
- Add signed generic Contfu item push ingestion.

### Changed

- Remove obsolete integration-specific webhook ingress routes.

## [0.2.0] - 2026-08-08

### Changed

- Send plugin lifecycle pushes and the enabled handshake through the generic
  `/webhooks/contfu/{uid}` endpoint using `@contfu/webhook`.
- Add a durable integration-scoped sequence to every lifecycle push for gap
  detection. Configure the generic endpoint before deploying this breaking release.
- The old `/webhooks/strapi/{uid}` ingress is retired; all plugin pushes use the generic route and headers.

## [0.1.2] - 2026-08-07

### Added

- Added the Contfu plugin description to Strapi.

## [0.1.1] - 2026-06-26

### Fixed

- Fixed package exports so the installed plugin is loadable from the package root.

All notable changes to `@contfu/strapi` are documented here.

## [0.1.0] - 2026-06-09

### Changed

- Bumped package minor version.
