---
type: tech-debt
title: Menu hook members and a duplicate useMenuState with no consumer
slug: 2026-12-04_menu-hook-members-with-no-consumer
created: 2026-12-04
state: proposed
data-classification: internal
---

# Menu hook members and a duplicate useMenuState with no consumer

## Where
Verified 2026-12-04 with `Grep`:
- `apps/game-client/src/hooks/useMainMenuBar.ts`: `openGameSettingsSection` (14), `toggleGameSettingsSection` (40), `isCreatureLoreModalOpen` (20), `openCreatureLoreModal` (69) and `closeCreatureLoreModal` (75), all returned from the hook. `MainMenuBar.tsx` uses the hook but does not destructure any of them.
- `apps/game-client/src/hooks/useMainContainer.ts:374` `useMenuState`, which holds the same game-settings section state (377, 397, 405-409). No component calls it; only its own test.
- `apps/game-client/src/hooks/useMainContainer.ts:495` `previewDraft`, mocked in the page test harness but called by no component (see `2026-12-04_custom-styles-preview-saves-the-draft`).
- Unreachable guard `if (!connectionId) return;` at `apps/game-client/src/pages/MainContainer.tsx:249-251`: `connectionIdForHost` never returns an empty id (proved by `features/connection/connectionId.test.ts`).

## Why it is debt
The members look like the remains of an earlier menu design (a Settings submenu section state and a Creature Lore modal flag that now live elsewhere in the page). They are exported and now tested, but nothing uses them, so they only add surface and coverage work.

## Cost today
They had to be tested to keep the gate green. The owner decided to keep and test them rather than remove them (2026-12-04), so they are now covered by `hooks/useMainMenuBar.test.ts` and `hooks/useMainContainer.menuState.test.ts`; those tests will fail if a member is removed, which is intended.

## Risk if left
New menu work may wire into the unused copy by mistake (two sources of the same state), or the unreachable guard may hide a real failure mode if `connectionIdForHost` changes later.

## To investigate
- Whether anything outside this repo reaches them. Searched 2026-12-04: no other repo under `C:/Projects` mentions the names; no emitted `shatteredarchive:` or `game:` event opens a menu or window (70 distinct event names read); no plugin or user-script API can open a window or toggle a menu. Evidence: `.ai-plans-completed/2026-11-07_mainmenubar-maincontainer-untested-handlers/test-results.md`, "Consumer search". Re-run it before any removal.
- Which copy of the Settings section state, if either, is the live one.
- Whether the guard should stay as a defensive check (the owner chose to keep it for now).

## Revisit when
The menu bar or the Settings submenu is reworked, or the connection id function changes.

## Where it was found
While implementing `.ai-plans-completed/2026-11-07_mainmenubar-maincontainer-untested-handlers` (`test-results.md`, Phase 3). Removal is the owner's decision.
