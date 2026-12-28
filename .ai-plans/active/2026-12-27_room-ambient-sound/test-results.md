# Test results

## Baseline (2026-12-27, before Phase 1)

The working tree already held uncommitted changes from other work.

| Command | Result |
|---|---|
| `pnpm typecheck` (game-client) | OK |
| `pnpm --filter ./apps/shattered-maps-server test` | 33 suites, 608 tests passed |
| `pnpm --filter ./apps/shattered-maps-client test` | 57 suites, 1205 tests passed |
| `pnpm --filter ./apps/game-client test` | 512 suites, 8828 tests passed |
| `pnpm lint` | 0 errors, 285 warnings |

## Phase 1 — Listening trials (2026-12-28, not signed off)

No product code; no package changed, so no build, test or coverage run.
Checks: 34 raw files read back (rate, length, level): 33 have sound, MOSS `layer-night` is silent. `decodeAudioData` of one
looped bed as Opus and MP3: OK in Chromium 151; Firefox and WebKit not run (not installed).
Skipped verification: trial scripts only. API: none. Screenshots: none.
