/**
 * The string `scripts/check-local-only.mjs` looks for in a production `dist`: present in a local build, absent from a production one.
 * Referenced only from mapFindings.ts, which is reached only through index.ts behind `__COPILOT_LOCAL__`.
 */
export const MAP_FINDINGS_BUNDLE_MARKER = 'sa-map-findings-local-v1';
