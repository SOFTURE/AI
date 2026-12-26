// Public API of @softure-ai/pwa: the paths under the public `/pwa/` prefix, the icon registry, the manifest builder
// (with the share target and its streaming multipart reader),
// the launch screen's counter script, the copy, and the device-data registry cleared on sign-out. The routes an app
// mounts are in `@softure-ai/pwa/next`, the service worker in `@softure-ai/pwa/worker`, the page side (update flow,
// online state) in `@softure-ai/pwa/react`.
import { defineModule } from "@softure-ai/core";

import { pwaMessages } from "./messages/index.js";
import { FAVICON_PATH, ICONS_PATH, MANIFEST_PATH, SERVICE_WORKER_PATH, VERSION_PATH } from "./paths.js";

export {
  clearDeviceData,
  registerDeviceData,
  type DeviceDataClearing,
  type DeviceDataDependencies,
  type DeviceDataParts,
  type IndexedDbPart,
} from "./device-data.js";
export {
  createKeptFiles,
  getKeptFilesCacheName,
  KEPT_BYTES_HEADER,
  KEPT_SHA256_HEADER,
  type KeptFile,
  type KeptFiles,
  type KeptFilesDependencies,
  type KeptFileSkipReason,
  type KeptFilesOptions,
  type KeptFilesSync,
  type KeptFilesUsage,
} from "./kept-files.js";
export { INSTALLED_APP_MESSAGE, KEPT_PAGE_TIMING } from "./kept-page.js";
export { findPwaIcon, getIconMetadata, getIconPath, getIconSizes, PWA_ICONS, PWA_TAB_ICON, type IconLink, type PwaIcon, type PwaIconShape } from "./icons.js";
export {
  buildManifest,
  type ManifestCopy,
  type ManifestDirection,
  type ManifestDisplay,
  type ManifestIcon,
  type ManifestOptions,
  type WebAppManifest,
} from "./manifest.js";
export { launchProgress, type LaunchProgressConfig, type LaunchProgressPage } from "./launch/launch-progress.js";
export {
  buildLaunchProgressScript,
  DEFAULT_LAUNCH_PROGRESS,
  resolveLaunchProgressConfig,
  type LaunchProgressOptions,
} from "./launch/script.js";
export { pwaMessages, type PwaMessages } from "./messages/index.js";
export {
  getMultipartBoundary,
  MultipartError,
  readMultipart,
  readTextPart,
  type MultipartErrorCode,
  type MultipartPart,
  type ReadMultipartOptions,
} from "./share/multipart.js";
export {
  buildManifestShareTarget,
  isAcceptedFile,
  isSameOriginPath,
  resolveShareTarget,
  type ManifestShareTarget,
  type ResolvedShareTarget,
  type ShareTargetFiles,
  type ShareTargetOptions,
  type ShareTargetParams,
} from "./share/share-target.js";
export { findSharedUrl } from "./share/shared-url.js";
export { FAVICON_PATH, ICONS_PATH, MANIFEST_PATH, PWA_PREFIX, SERVICE_WORKER_PATH, VERSION_PATH } from "./paths.js";

export const MODULE_ID = "pwa";

/**
 * The module for `softure.config.ts` (`modules: [pwa()]`): its manifest names the routes an app mounts, for agents and
 * `softure doctor`. The routes themselves take their options (`@softure-ai/pwa/next`), so an app without a
 * `softure.config.ts` uses them too.
 */
export const pwa = defineModule({
  manifest: {
    id: MODULE_ID,
    version: "0.11.3",
    runtimes: ["node", "workers"],
    dependsOn: {},
    dbSchema: null,
    tables: [],
    env: [
      {
        name: "SOFTURE_BUILD_VERSION",
        required: false,
        description: "The build's version for the service worker; required on Cloudflare Workers, where there is no .next/BUILD_ID. Optional on Node.",
      },
    ],
    switches: [],
    routes: { manifest: MANIFEST_PATH, icons: ICONS_PATH, favicon: FAVICON_PATH, version: VERSION_PATH, serviceWorker: SERVICE_WORKER_PATH },
    mount: [
      { kind: "route-handler", path: "app/pwa/manifest.webmanifest/route.ts", export: "createManifestRoute" },
      { kind: "route-handler", path: "app/pwa/icons/[name]/route.ts", export: "createIconRoute" },
      { kind: "route-handler", path: "app/favicon.ico/route.ts", export: "createFaviconRoute" },
      { kind: "route-handler", path: "app/pwa/version/route.ts", export: "createVersionRoute" },
      { kind: "route-handler", path: "app/sw.js/route.ts", export: "createServiceWorkerRoute" },
    ],
    privacy: { exports: false, deletes: false },
  },
  messages: pwaMessages,
});
