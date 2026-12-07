// Cache Storage names shared by the application (src/), the Workbox runtime
// caching in vite.config.ts and public/cache-lifecycle.js. The service worker
// script cannot import modules, so vite.config.ts checks that it lists the
// same versioned prefixes.

/** The service worker's stable cache of startup pointers (current.json and friends). */
export const BOOTSTRAP_CACHE = 'evo-bootstrap-v2'
/** Lazily loaded application chunks. */
export const LAZY_ASSETS_CACHE = 'evo-lazy-assets-v1'
/** Prompt-only shell migration marker, used by public/cache-lifecycle.js. */
export const SHELL_UPDATE_CACHE = 'evo-shell-update-v1'
/** Per-release application data; the dataset version follows the prefix. */
export const APPLICATION_DATA_CACHE_PREFIX = 'evo-application-data-'
/** Per-release runtime data cached while browsing. */
export const RUNTIME_CACHE_PREFIX = 'evo-runtime-data-'
/** Per-release packages the reader saved for offline use. */
export const OFFLINE_CACHE_PREFIX = 'evo-explicit-offline-packages-'
/** Prefixes whose caches for other releases the service worker prunes on activation. */
export const VERSIONED_CACHE_PREFIXES = [RUNTIME_CACHE_PREFIX, OFFLINE_CACHE_PREFIX] as const
