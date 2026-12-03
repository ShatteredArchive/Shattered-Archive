/**
 * The string `scripts/check-local-only.mjs` looks for in a production `dist`: present in a flagged bundle, absent from a production one.
 * It must be referenced only from modules reached through `index.ts` behind `__MAP_HISTORY_LOCAL__`.
 */
export const MAP_HISTORY_BUNDLE_MARKER = 'sa-map-history-local-v1';
