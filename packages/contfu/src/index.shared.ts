export {
  fileTable,
  collectionsTable,
  itemFileTable,
  externalLinkTable,
  internalLinkTable,
  itemsTable as itemTable,
  mediaMasterTable,
  mediaVariantTable,
  syncTable,
  type FileUpdate,
  type DbFile,
  type DbItem,
  type DbExternalItemLink,
  type DbInternalItemLink,
  type DbMediaMaster,
  type ItemUpdate,
  type NewFile,
  type NewMediaMaster,
  type NewItem,
  type NewExternalItemLink,
  type NewInternalItemLink,
} from "./infra/db/schema";

// Stream exports
export type {
  CollectionRemovedEvent,
  CollectionRenamedEvent,
  ItemEvent,
  SchemaEvent,
  StreamEvent,
} from "@contfu/connect";
export { connect } from "./connect";
export { pruneCollectionVersionsForContract } from "./features/collections/pruneCollectionVersionsForContract";
export { pruneStaleCollectionVersions } from "./features/collections/pruneStaleCollectionVersions";
export {
  listArchivedCollectionVersions,
  type ArchivedCollectionVersion,
} from "./features/collections/listArchivedCollectionVersions";
export { getSyncIndex } from "./features/sync/getSyncIndex";
export { setSyncIndex } from "./features/sync/setSyncIndex";

// Item exports
export { createItem } from "./features/items/createItem";
export { createItemLink } from "./features/items/createItemLink";
export { createOrUpdateItem } from "./features/items/createOrUpdateItem";
export { deleteItem } from "./features/items/deleteItem";
export { deleteItemLinksByRef } from "./features/items/deleteItemLinksByRef";
export { deleteItemsByIds } from "./features/items/deleteItemsByIds";
export { deleteOutgoingItemLinks } from "./features/items/deleteOutgoingItemLinks";
export { getItem } from "./features/items/getItem";
export { getItemIdsByCollection } from "./features/items/getItemIdsByCollection";
export { getItemLinks } from "./features/items/getItemLinks";
export { getItemsByIds } from "./features/items/getItemsByIds";
export { getLastChangedItem } from "./features/items/getLastChangedItem";
export {
  queryItems,
  type ItemPropFilter,
  type ItemPropFilterOperator,
  type ItemSortField,
  type QueryItemsInput,
  type QueryItemsResult,
  type SortDirection,
} from "./features/items/queryItems";
export { updateItem } from "./features/items/updateItem";

// Filter helpers
export {
  all,
  and,
  contains,
  createItemRef,
  eq,
  gt,
  gte,
  isFieldRef,
  like,
  linkedFrom,
  linksTo,
  lt,
  lte,
  ne,
  notLike,
  oneOf,
  or,
  type FieldRef,
  type ItemRef,
} from "@contfu/core";

// Query types
export {
  QueryResultArray,
  type IncludeOption,
  type QueryMeta,
  type QueryOptions,
  type SortOption,
  type WithClause,
} from "@contfu/core";

// Query API exports
export {
  type InferRels,
  type ItemWithRelations,
  type PickFields,
  type QuerySystemFields,
  type QueryResult,
  type SelectableField,
  type TypedAllFn,
  type TypedContfuClient,
  type TypedOneOfFn,
  type TypedItem,
  type TypedQueryEntry,
  type TypedQueryResult,
  type TypedQueryResultWithRels,
  type TypedWithEntry,
  type TypedWithInput,
} from "./domain/query-types";
export { findItems } from "./features/items/findItems";
export { getItemById } from "./features/items/getItemById";
// File exports
export { createFile } from "./features/files/createFile";
export { deleteFiles } from "./features/files/deleteFiles";
export { deleteFilesByItem } from "./features/files/deleteFilesByItem";
export { getFile } from "./features/files/getFile";
export { getFilesByItem } from "./features/files/getFilesByItem";
export { getOrphanFiles } from "./features/files/getOrphanFiles";
export { linkFileToItem } from "./features/files/linkFileToItem";

// Shared client data types
export {
  type FileData,
  type FileReference,
  type FileSyncProgress,
  type ContentLinks,
  type ItemData,
  type OnFileProgress,
  type ResolvedLink,
} from "./infra/types/content-types";

// HTTP exports
export { getFileStore, getMediaOptimizer, handleFileRequest } from "./infra/http";

// Contfu factory
export { contfu, type ContfuInstance, type ContfuOptions, type SyncEvent } from "./contfu";

// i18n
export { type ClientI18nConfig, type I18nQueryPlan, type LocaleScope } from "./domain/i18n";
export {
  createRuntimeEventMonitor,
  type RuntimeIntegrationState,
  type RuntimeDataChangedKind,
  type RuntimeEventMonitor,
  type RuntimeNotification,
  type RuntimeStatus,
} from "./runtime-monitor";

// Media exports
export { convertMedia } from "./features/media/convertMedia";
export { FileLoadError, loadFile, type LoadFileOptions } from "./features/files/loadFile";
export { type FileStore } from "./domain/files";
export {
  assertMediaCapabilities,
  MediaCapabilityError,
  NO_MEDIA_CAPABILITIES,
  validateMediaCapabilities,
  validateMediaRule,
  type AudioCapabilities,
  type AudioConvertOpts,
  type AudioFormat,
  type BuiltInAudioCapabilities,
  type BuiltInImageCapabilities,
  type BuiltInImageFormats,
  type BuiltInImageResizeFit,
  type BuiltInMediaCapabilities,
  type BuiltInVideoCapabilities,
  type CardinalRotation,
  type CollectionName,
  type DefaultMediaCapabilities,
  type FullImageCapabilities,
  type FullMediaCapabilities,
  type ImageCapabilities,
  type ImageConvertOpts,
  type ImageFormat,
  type ImageResizeFit,
  type ImageRotateSupport,
  type MediaCapabilities,
  type MediaCapabilityConfigLike,
  type MediaCapabilityIssue,
  type MediaConvertOpts,
  type MediaMasterConfig,
  type MediaMetadata,
  type MediaOptimizer,
  type MediaTransform,
  type MediaVariants,
  type MediaVariantsConfig,
  type OptimizeAudioOpts,
  type OptimizeImageOpts,
  type OptimizeVideoOpts,
  type ServerCapabilities,
  type TransformAudioRule,
  type TransformImageRule,
  type TransformMediaRule,
  type TransformVideoRule,
  type VariantResult,
  type VideoCapabilities,
  type VideoConvertOpts,
  type VideoFormat,
} from "./domain/media";
export {
  BunImageOptimizer,
  bunImageOptimizer,
  detectBunImageCapabilities,
  detectBunImageFormats,
  isBunImageAvailable,
  type BunImageOptimizerCapabilities,
} from "./infra/media/bun-image-processor";
export {
  FfmpegOptimizer,
  ffmpegOptimizer,
  detectFfmpegCapabilities,
  findExecutable,
  isFfmpegAvailable,
  type FfmpegOptimizerCapabilities,
} from "./infra/media/ffmpeg-processor";
export {
  autoMediaOptimizer,
  composeMediaOptimizer,
  detectEnvironmentCapabilities,
  type ComposeMediaOptimizerOptions,
  type ComposedCapabilities,
} from "./infra/media/composite-optimizer";
export { DBStore } from "./infra/media/db-store";
export { fileStore, mediaMasterDefaults } from "./infra/media/media-defaults";

// Hooks exports
export {
  composeHandlers,
  createEventHandler,
  type EventHandler,
  type HookOptions,
} from "./infra/hooks/event-hooks";

// Collection exports
export { generateTypes } from "./features/collections/generateTypes";
export { getAllCollectionSchemas } from "./features/collections/getAllCollectionSchemas";
export { getTypeGenerationInputs } from "./features/collections/getTypeGenerationInputs";
export { getCollectionSchemaByName } from "./features/collections/getCollectionSchemaByName";
export { setCollection } from "./features/collections/setCollection";

// Utility exports
export { countFiles } from "./features/files/countFiles";
export { countDownloadedFiles } from "./features/files/countDownloadedFiles";
export { countProcessedFiles } from "./features/files/countProcessedFiles";
export { countCollections } from "./features/collections/countCollections";
export { listCollections, type CollectionSummary } from "./features/collections/listCollections";
export { countItems } from "./features/items/countItems";
export { deleteNulls } from "./util/object-helpers";
export { detectRuntime } from "./util/runtime";
