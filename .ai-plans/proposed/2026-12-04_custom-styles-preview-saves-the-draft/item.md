---
type: bug
title: Custom Styles "Preview" saves the draft and closes the modal instead of previewing
slug: 2026-12-04_custom-styles-preview-saves-the-draft
created: 2026-12-04
state: proposed
data-classification: internal
---

# Custom Styles "Preview" saves the draft and closes the modal instead of previewing

## What happens / what should happen
In the Custom Styles modal, the Preview button is documented as "apply draft temporarily (no save)" (`UserStyleOverrideModal.tsx:13`). In the page it is wired to the same code as Save & Apply: it persists the CSS to `localStorage` and closes the modal. A preview therefore cannot be undone with Discard, and the player cannot try CSS while the modal stays open.

Expected: Preview applies the draft without saving it, and the revert-on-close in `closeStyleModal` brings back the applied CSS.

Related observation, no visible effect found: Discard Draft calls `closeStyleModal` twice. The modal runs `onDiscardDraft()` then `onClose()` (`UserStyleOverrideModal.tsx:96-97`), and the page's `onDiscardDraft` already closes the modal as well.

## Steps to reproduce
1. Open Game, then Custom Styles.
2. Type some CSS in the editor.
3. Press Preview.
4. The modal closes and the CSS is applied. Reload the page: the CSS is still applied, because it was saved.

Seen in unit tests with the real handlers (Phase 3 of the linked work item); not photographed live.

## Where
`apps/game-client`, branch `release/dev`, local source.

## Evidence
- Page wiring: `apps/game-client/src/pages/MainContainer.tsx:366-377`. `onPreview` calls `saveUserCss(css)` then `closeStyleModal()`, the same as `onSave`. `onDiscardDraft` calls `discardDraft()` then `closeStyleModal()`.
- The hook already has a non-persisting `previewDraft` (`apps/game-client/src/hooks/useMainContainer.ts:495-498`, "Apply combined but do NOT persist"). Only the test harness mocks use it; no component calls it.
- `saveUserCss` persists to `localStorage` (`useMainContainer.ts:472-492`).
- Tests pin the behaviour as built: `apps/game-client/src/pages/MainContainer.menu.test.tsx` (Custom Styles callbacks). Remember to change those assertions with the fix.
- Found while implementing `.ai-plans-completed/2026-11-07_mainmenubar-maincontainer-untested-handlers`.

Nothing personal in the evidence.

## Impact
Players who press Preview get their draft saved without asking. No workaround other than opening the modal again and clearing the CSS. The double close appears harmless.

## Suspected area (unverified)
`MainContainer.tsx:366-369` wiring `onPreview` to `saveUserCss`; `previewDraft` in `useMainContainer.ts:495` looks like the intended target. Whether Preview was meant to keep the modal open is not known.
