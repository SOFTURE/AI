// The page side: the new-build update flow (headless, and as a hook), the online state, the install offer, the pull
// to refresh and the soft refresh it can call, the refresh of a page the installed app opened from its kept copy and
// of a screen the client router showed from its kept copy, and a screen wake lock held while a long task runs.
export { isInstalledApp, isIosDevice, isPhoneDevice, type DeviceNavigator, type DeviceWindow } from "./device.js";
export { pickInstallOffer, type InstallOffer, type InstallOfferFacts } from "./install-offer.js";
export { getInstallOfferKey, isInstallOfferClosed, rememberInstallOfferClosed, type InstallOfferStorage } from "./install-offer-storage.js";
export {
  createInstallPromptStore,
  installPromptStore,
  openInstallPrompt,
  type InstallPromptEvent,
  type InstallPromptStore,
  type InstallPromptTarget,
} from "./install-prompt.js";
export { useInstallOffer, type InstallOfferOptions, type InstallOfferState } from "./use-install-offer.js";
export { useIsOnline } from "./use-is-online.js";
export {
  announceInstalledApp,
  FOREGROUND_REFRESH_MS,
  KEPT_PAGE_REFRESH_KEY,
  KEPT_PAGE_STALE_MS,
  resetKeptNavigationForTest,
  takeKeptNavigation,
  watchKeptPageRefresh,
  type InstalledAppWorkerContainer,
  type NavigationTimingSource,
  type WatchKeptPageRefreshOptions,
} from "./kept-page-refresh.js";
export { useKeptPageRefresh, type KeptPageRefreshOptions } from "./use-kept-page-refresh.js";
export {
  createKeptScreenClock,
  getScreenAgeMs,
  KEPT_SCREEN_STALE_MS,
  noteScreenRender,
  watchKeptScreenRefresh,
  type KeptScreenClock,
  type WatchKeptScreenRefreshOptions,
} from "./kept-screen-refresh.js";
export { resetKeptScreenClockForTest, useKeptScreenRefresh, type KeptScreenRefreshOptions } from "./use-kept-screen-refresh.js";
export {
  getPullDistance,
  getPullPhase,
  IDLE_PULL,
  isPullBlocked,
  PULL_MAX_PX,
  PULL_RESISTANCE,
  PULL_SLOP_PX,
  PULL_THRESHOLD_PX,
  watchPullToRefresh,
  type PullDocument,
  type PullEventTarget,
  type PullPhase,
  type PullState,
  type PullTouch,
  type PullTouchEvent,
  type WatchPullToRefreshOptions,
} from "./pull-to-refresh.js";
export { usePullToRefresh, type PullToRefresh, type PullToRefreshOptions } from "./use-pull-to-refresh.js";
export { useTransitionRefresh } from "./use-transition-refresh.js";
export { useServiceWorkerUpdate, type ServiceWorkerUpdate, type ServiceWorkerUpdateOptions } from "./use-service-worker-update.js";
export {
  watchServiceWorker,
  type ServiceWorkerWatch,
  type VisibilitySource,
  type WaitingWorker,
  type WatchServiceWorkerOptions,
  type WorkerContainer,
  type WorkerRegistration,
} from "./watch-service-worker.js";
export {
  holdScreenWakeLock,
  isScreenWakeLockSupported,
  type HoldScreenWakeLockOptions,
  type ScreenWakeLock,
  type ScreenWakeLockEnvironment,
  type ScreenWakeLockHold,
  type ScreenWakeLockSentinel,
} from "./screen-wake-lock.js";
export { useScreenWakeLock, type ScreenWakeLockState } from "./use-screen-wake-lock.js";
export {
  createWriteQueue,
  EMPTY_WRITE_QUEUE_SNAPSHOT,
  getWriteQueueKey,
  WRITE_QUEUE_MAX_ENTRIES,
  type EnqueueResult,
  type PendingWrite,
  type QueuedWrite,
  type RefusedWrite,
  type WriteQueue,
  type WriteQueueEnvironment,
  type WriteQueueEvents,
  type WriteQueueLocks,
  type WriteQueueOptions,
  type WriteQueueSnapshot,
  type WriteQueueStorage,
  type WriteQueueStorageEvent,
  type WriteQueueStorageKind,
  type WriteSendOutcome,
} from "./write-queue.js";
export { useWriteQueue, type WriteQueueHookOptions, type WriteQueueState } from "./use-write-queue.js";
