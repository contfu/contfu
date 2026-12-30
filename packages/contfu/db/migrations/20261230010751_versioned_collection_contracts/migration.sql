PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_collections` (
	`name` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`displayName` text NOT NULL,
	`schema` blob NOT NULL,
	`refTargets` blob,
	`components` blob,
	`i18n` blob,
	`lastAccessedAt` integer DEFAULT 0 NOT NULL,
	CONSTRAINT `collections_pk` PRIMARY KEY(`name`, `version`)
);
--> statement-breakpoint
INSERT INTO `__new_collections`(`name`, `displayName`, `schema`, `refTargets`, `components`, `i18n`) SELECT `name`, `displayName`, `schema`, `refTargets`, `components`, `i18n` FROM `collections`;--> statement-breakpoint
DROP TABLE `collections`;--> statement-breakpoint
ALTER TABLE `__new_collections` RENAME TO `collections`;--> statement-breakpoint
CREATE TABLE `__new_items` (
	`id` integer NOT NULL,
	`identity` text GENERATED ALWAYS AS (json_array(collection, id)) VIRTUAL NOT NULL,
	`collection` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`props` blob,
	`locale` text,
	`content` blob,
	`changedAt` integer NOT NULL,
	`deletedAt` integer,
	CONSTRAINT `items_pk` PRIMARY KEY(`collection`, `version`, `id`),
	CONSTRAINT `fk_items_collection_version_collections_name_version_fk` FOREIGN KEY (`collection`,`version`) REFERENCES `collections`(`name`,`version`) ON UPDATE CASCADE ON DELETE CASCADE,
	CONSTRAINT `items_identity_version_unique` UNIQUE(`identity`,`version`)
);
--> statement-breakpoint
INSERT INTO `__new_items`(`id`, `collection`, `props`, `locale`, `content`, `changedAt`, `deletedAt`) SELECT `id`, `collection`, `props`, `locale`, `content`, `changedAt`, `deletedAt` FROM `items`;--> statement-breakpoint
DROP TABLE `items`;--> statement-breakpoint
ALTER TABLE `__new_items` RENAME TO `items`;--> statement-breakpoint
CREATE TABLE `__new_external_links` (
	`id` integer PRIMARY KEY,
	`from` text NOT NULL,
	`fromVersion` integer DEFAULT 1 NOT NULL,
	`url` text NOT NULL,
	CONSTRAINT `fk_external_links_from_fromVersion_items_identity_version_fk` FOREIGN KEY (`from`,`fromVersion`) REFERENCES `items`(`identity`,`version`) ON UPDATE CASCADE ON DELETE CASCADE
);
--> statement-breakpoint
INSERT INTO `__new_external_links`(`id`, `from`, `url`) SELECT `id`, `from`, `url` FROM `external_links`;--> statement-breakpoint
DROP TABLE `external_links`;--> statement-breakpoint
ALTER TABLE `__new_external_links` RENAME TO `external_links`;--> statement-breakpoint
CREATE TABLE `__new_internal_links` (
	`id` integer PRIMARY KEY,
	`prop` text,
	`from` text NOT NULL,
	`fromVersion` integer DEFAULT 1 NOT NULL,
	`to` text NOT NULL,
	CONSTRAINT `fk_internal_links_from_fromVersion_items_identity_version_fk` FOREIGN KEY (`from`,`fromVersion`) REFERENCES `items`(`identity`,`version`) ON UPDATE CASCADE ON DELETE CASCADE
);
--> statement-breakpoint
INSERT INTO `__new_internal_links`(`id`, `prop`, `from`, `to`) SELECT `id`, `prop`, `from`, `to` FROM `internal_links`;--> statement-breakpoint
DROP TABLE `internal_links`;--> statement-breakpoint
ALTER TABLE `__new_internal_links` RENAME TO `internal_links`;--> statement-breakpoint
CREATE TABLE `__new_item_files` (
	`itemId` text NOT NULL,
	`itemVersion` integer DEFAULT 1 NOT NULL,
	`fileId` blob NOT NULL,
	CONSTRAINT `item_files_pk` PRIMARY KEY(`itemId`, `itemVersion`, `fileId`),
	CONSTRAINT `fk_item_files_fileId_files_id_fk` FOREIGN KEY (`fileId`) REFERENCES `files`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_item_files_itemId_itemVersion_items_identity_version_fk` FOREIGN KEY (`itemId`,`itemVersion`) REFERENCES `items`(`identity`,`version`) ON UPDATE CASCADE ON DELETE CASCADE
);
--> statement-breakpoint
INSERT INTO `__new_item_files`(`itemId`, `fileId`) SELECT `itemId`, `fileId` FROM `item_files`;--> statement-breakpoint
DROP TABLE `item_files`;--> statement-breakpoint
ALTER TABLE `__new_item_files` RENAME TO `item_files`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `idx_items_collection` ON `items` (`collection`);--> statement-breakpoint
CREATE INDEX `idx_items_collection_version` ON `items` (`collection`,`version`);--> statement-breakpoint
CREATE INDEX `idx_items_locale` ON `items` (`locale`);--> statement-breakpoint
CREATE INDEX `idx_items_changedAt` ON `items` (`changedAt`);--> statement-breakpoint
CREATE INDEX `idx_items_deletedAt` ON `items` (`deletedAt`);--> statement-breakpoint
CREATE INDEX `idx_external_links_from` ON `external_links` (`from`,`fromVersion`);--> statement-breakpoint
CREATE INDEX `idx_internal_links_from` ON `internal_links` (`from`,`fromVersion`,`to`);--> statement-breakpoint
CREATE INDEX `idx_internal_links_to` ON `internal_links` (`to`);--> statement-breakpoint
CREATE INDEX `idx_collections_last_accessed` ON `collections` (`lastAccessedAt`);
