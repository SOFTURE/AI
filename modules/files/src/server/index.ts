// Server-only API of @softure-ai/files. Every function receives the module context (`{ db, clock, config }`, plus
// an optional `env` for the link keyring) and never reads request scope.
export { archiveFile, restoreFile, type MoveFileResult } from "./archive.js";
export { getStorageKey, type Env, type FilesContext } from "./context.js";
export {
  clipRange,
  deleteFile,
  findFile,
  findFiles,
  getOwnerUsage,
  listFiles,
  MAX_FIND_FILES,
  openFile,
  setFileExpiry,
  type DeleteFileResult,
  type FileLookupOptions,
  type ListFilesInput,
  type OpenedFile,
  type OpenFileOptions,
  type OpenFileResult,
  type SetFileExpiryInput,
  type SetFileExpiryResult,
} from "./files.js";
export { checkFilesHealth, type FilesHealthErrorCode } from "./health.js";
export { FILES_LINK_KEYS_ENV, generateFilesLinkKey, readLinkKeyring, type LinkKeyring, type LinkKeyringResult } from "./keys.js";
export {
  createFileLink,
  revokeFileLinks,
  verifyFileLink,
  type CreateFileLinkInput,
  type CreateFileLinkResult,
  type RevokeFileLinksResult,
  type VerifiedLink,
  type VerifyFileLinkResult,
} from "./links.js";
export { createLocalStorage, type LocalStorageOptions } from "./local-storage.js";
export { DEFAULT_CONTENT_TYPE, formatContentDisposition, normalizeContentType, sanitizeFileName } from "./names.js";
export { getFilesModule, getFilesOptions, getLinksRoute, getTierStorage, getUploadsRoute } from "./options.js";
export { deleteFilesUserData, exportFilesUserData, filesPrivacyContributor, type FilesDeletionReport, type FilesUserData } from "./privacy.js";
export { PRUNE_REPORT_MAX_FILE_IDS, pruneFiles, type PruneFilesOptions, type PruneFilesReport } from "./prune.js";
export {
  createS3Storage,
  S3_ACCESS_KEY_ID_ENV,
  S3_SECRET_ACCESS_KEY_ENV,
  S3StorageError,
  splitIntoParts,
  type S3StorageOptions,
} from "./s3-storage.js";
export {
  SAVE_FROM_URL_DEFAULT_NAME,
  SAVE_FROM_URL_DEFAULT_TIMEOUT_MS,
  saveFileFromUrl,
  type SaveFileFromUrlErrorCode,
  type SaveFileFromUrlInput,
  type SaveFileFromUrlResult,
} from "./save-from-url.js";
export {
  createPickerSession,
  deletePickerSession,
  getPickerSession,
  listPickedMediaItems,
  parseGoogleDuration,
  PHOTOS_PICKER_API_URL,
  PHOTOS_PICKER_DEFAULT_TIMEOUT_MS,
  PHOTOS_PICKER_MAX_ITEMS,
  PHOTOS_PICKER_SCOPE,
  type PhotosPickerClient,
  type PhotosPickerResult,
  type PickedMediaItem,
  type PickedVideoStatus,
  type NewPickerSession,
  type PickerSession,
} from "./photos-picker.js";
export {
  getPickedItemDownloadUrl,
  isGoogleMediaUrl,
  PICKED_ITEM_DEFAULT_NAME,
  PICKED_ITEM_DEFAULT_TIMEOUT_MS,
  savePickedMediaItem,
  type PickedItemProgress,
  type SavePickedMediaItemErrorCode,
  type SavePickedMediaItemInput,
  type SavePickedMediaItemResult,
} from "./photos-picker-save.js";
export { MAX_SAVE_FILES, saveFiles, type SaveFilesResult } from "./save-batch.js";
export { saveFile, validateFileDescription, type FileDescription, type FileDescriptionInput, type SaveFileInput, type SaveFileResult } from "./save.js";
export {
  countChunks,
  createUpload,
  finalizeUpload,
  getPartKey,
  getUpload,
  writeUploadChunk,
  type CreateUploadInput,
  type CreateUploadResult,
  type FinalizeUploadResult,
  type UploadChunkErrorCode,
  type UploadLookupOptions,
  type WriteUploadChunkInput,
  type WriteUploadChunkResult,
} from "./uploads.js";
export { signUploadPath, verifyUploadPath } from "./upload-tokens.js";
export { FILES_UPLOAD_RATE_LIMIT_BUCKET, serveUpload } from "./serve-upload.js";
export { renderUploadPage } from "./upload-page.js";
export { parseRangeHeader, serveFileLink, serveStoredFile, type ServeStoredFileOptions } from "./serve.js";
export { EMPTY_PAYLOAD_SHA256, encodeRfc3986, signRequest, type SigV4Credentials, type SignRequestInput } from "./sigv4.js";
