---
type: bug
title: accessibility-updated event payload does not match what RuntimeSingleton reads
slug: 2026-12-04_accessibility-updated-payload-mismatch
created: 2026-12-04
state: proposed
data-classification: internal
---

# accessibility-updated event payload does not match what RuntimeSingleton reads

## What happens / what should happen
Saving the Accessibility settings modal dispatches `shatteredarchive:accessibility-updated` with the payload `{ next }`, where `next` is the whole saved settings object. `RuntimeSingleton` listens to the same event and reads a top-level `commandSplitChar` from the payload. That field is never there, so the listener always takes its fallback, `this.settings.commandSplitChar`, and calls `setAliasSplitChar` with it.

Expected: the listener picks up the command split character the player just saved. Whether it does today depends on whether `this.settings` is the live settings object or a copy taken at start-up. That was not checked.

## Steps to reproduce
1. Open Game, then Settings, then Accessibility.
2. Change the "command split character" to a character other than the current one and press Save.
3. Observe the alias split character the user-script runtime uses (`setAliasSplitChar`), with and without a page reload.

Not run live yet. The mismatch was found by reading the code and pinned by a unit test (the payload is asserted as `{ next }`).

## Where
`apps/game-client` on branch `release/dev`, local source only.

## Evidence
- Emitter: `apps/game-client/src/components/AccessibilitySettingsModal.tsx:100-102` dispatches `{ next }`.
- Reader: `apps/game-client/src/features/userScripts/runtimeSingleton.ts:301-308` types the payload as `{ commandSplitChar?: string }` and reads `payload?.commandSplitChar`.
- The other listener, `apps/game-client/src/hooks/useMainContainer.ts:454-461`, ignores the payload, so it is not affected.
- Test that pins the current payload: `apps/game-client/src/components/MainMenuBar.settings.test.tsx`.
- Found while implementing `.ai-plans-completed/2026-11-07_mainmenubar-maincontainer-untested-handlers` (`test-results.md`, Phase 2). The behaviour is documented in `docs/game-client.md`.

Nothing personal in the evidence.

## Impact
Possibly the alias split character in the user-script runtime lags behind a saved change until the next reload. The event is also a surface other services can listen to, and the payload the emitter sends differs from the shape the in-repo listener in `RuntimeSingleton` expects. No workaround known; not confirmed live.

## Suspected area (unverified)
- `apps/game-client/src/features/userScripts/runtimeSingleton.ts:301-308`
- `apps/game-client/src/components/AccessibilitySettingsModal.tsx:100-102`
- `docs/game-client.md` (the `accessibility-updated` block states the mismatch; update it with the fix)
