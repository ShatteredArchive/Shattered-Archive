# Scope: Custom Styles "Preview" saves the draft and closes the modal instead of previewing

Item: item.md · Type: bug · Scoped against: release/dev @ 36a603ea · Date: 2026-12-04
Data classification of this work: internal (rules: docs/standards/data-classification.md)

## What the work is
The CSS editor modal declares Preview as "apply draft temporarily (no save)". Both pages that host the modal wire Preview to the same code as Save & Apply, so a preview is persisted and the modal closes. Discard Draft closes the host twice. The work is to make Preview behave as the modal's own contract says, in every host, and to settle the double close.

## What the code shows (read this session)
- The modal's contract: `apps/game-client/src/components/UserStyleOverrideModal.tsx:13` (`onPreview`: "apply draft temporarily (no save)"). The Preview button calls `onPreview(draftRef.current)` (line 113); Discard Draft calls `onDiscardDraft()` then `onClose()` (lines 94-97).
- Host 1, the page's own CSS: `apps/game-client/src/pages/MainContainer.tsx:366-377`: `onPreview` = `saveUserCss(css); closeStyleModal()`, identical to `onSave`. `saveUserCss` writes `localStorage` key `shatteredArchive.userCssOverride` (`hooks/useMainContainer.ts:28, 472-492`). `previewDraft` (`useMainContainer.ts:495-498`, applies without saving) exists and is returned (line 513) but no component calls it. `closeStyleModal` reverts to the applied CSS (`useMainContainer.ts:465-469`).
- Host 2, per-plugin CSS: `apps/game-client/src/components/PluginsModal.tsx:173-193`: the same wiring against `usePluginCssOverrides(connectionId, activeCssPluginId)`: `onPreview` = `cssState.save(css); closeCss(false)`. Its `onClose` is `closeCss(true)` (reverts the draft and closes), and Discard Draft runs `discardDraft` and a close, then the modal's own `onClose()`, so it also runs the revert and close twice.
- Effect of the double close in host 1: `closeStyleModal` runs twice per Discard, each time re-applying the applied CSS and setting the open flag false (idempotent). No visible effect was found.
- A third CSS path exists and is not part of the bug: `features/userStyles/userStyleOverrideStore.ts` (applied CSS key `shatteredarchive.userStyleOverrides.appliedCss.v1`, high-contrast helper used by the Accessibility modal).

## Affected areas
| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| `apps/game-client` page wiring | Preview handler passed to the modal | change | `pages/MainContainer.tsx:366-377` |
| `apps/game-client` CSS hook | Holds `previewDraft`, `saveUserCss`, `closeStyleModal`, `discardDraft` | change or none | `hooks/useMainContainer.ts:465-503` |
| `apps/game-client` Plugins modal | Second host with the same Preview wiring (per-plugin CSS) | change | `components/PluginsModal.tsx:35-62, 173-193` |
| `apps/game-client` plugin CSS hook | Provides `save`, `discardDraft`, `close` to the Plugins modal; whether it has a no-save preview was not looked at | unknown | `usePluginCssOverrides` (used at `PluginsModal.tsx:38`) |
| `apps/game-client` modal | Contract and button wiring; Discard Draft calls both callbacks | change or none | `components/UserStyleOverrideModal.tsx:13-14, 94-97, 113` |
| Tests | Pin the current behaviour as built and will change with the fix | change | `pages/MainContainer.menu.test.tsx:117-121` ("Preview also saves the draft, then closes the modal") and the Discard Draft double-close case; `components/UserStyleOverrideModal.test.tsx` (Preview calls `onPreview` with the latest draft) |

## Stakeholders
- Players who use Custom Styles or a plugin's CSS editor: Preview currently saves and closes, so they cannot try CSS and back out.
- Owner: decides the intended Preview behaviour (see Decisions).
- Plugin authors: the plugin CSS editor is a second host of the same modal.
- Docs: no developer or end-user doc for Custom Styles was found in `docs/game`, `docs/game-client.md` or `features/help` (grep for "Custom Styles", `USER_CSS_KEY`, `userCss`; only `docs/superpowers/specs/2026-09-14-custom-hud-layout-design.md` mentions the key). If the behaviour changes, whether a doc should exist is a question for the plan.

## Data touched
| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| Player CSS text (key `shatteredArchive.userCssOverride`) | internal | Store (localStorage), applied to a `<style>` tag | Preview would stop writing it |
| Per-plugin CSS (via `usePluginCssOverrides`, store not read) | internal | Store | Preview would stop writing it |

Player-authored CSS could contain anything a player types; none is copied into this document. No change moves data to a higher class.

## Inputs for sizing
Counted facts. Not sized: that is for a human.
- Packages: 1 (`apps/game-client`); repos: 1.
- Hosts of the modal: 2 (`MainContainer.tsx`, `PluginsModal.tsx`); `grep -rn "UserStyleOverrideModal\|useUserCssOverrides" apps/game-client/src` found 8 files, of which 4 are tests or the test harness.
- Existing tests that name Preview or Discard Draft: `UserStyleOverrideModal.test.tsx`, `MainContainer.menu.test.tsx`; the Plugins modal has no test file of its own (`ls components | grep -i pluginsmodal`: only `PluginsModal.tsx`).
- Hook with the existing no-save path: 1 (`previewDraft`, unused outside the test harness and `MainContainer.themeDurability.test.tsx:122`).
- Storage keys, endpoints, schemas, migrations: none new. Deploy artifacts: none (client bundle only).
- Unknowns: 4 (below).

## Dependencies and order
- The coverage debt item `2026-12-04_use-main-container-hook-mostly-untested` owns tests for the real `useUserCssOverrides` hook; a fix that relies on `previewDraft` would want those tests. Not a blocker.
- No dependency outside this repo.

## Risks and unknowns
- Intended behaviour is not recorded anywhere except the one-line prop comment (`UserStyleOverrideModal.tsx:13`): whether Preview was meant to keep the modal open, and whether it should revert on Cancel, is unknown. The `git log` of the modal shows 3 commits; their messages were not read.
- `usePluginCssOverrides` was not opened: whether it can apply a draft without saving is unknown.
- Players who relied on Preview as a quick save would see a change in behaviour.
- The pinned tests assert the current behaviour and need to change with the fix; a fix that leaves them green would mean the bug is still there.
- The double close appears idempotent, but only the main page host was reasoned through; the Plugins host was read, not executed.

## Out of scope
- The accessibility event bug and the two tech-debt items filed the same day.
- The third CSS store (`userStyleOverrideStore.ts`) and the high-contrast CSS.
- Redesigning the CSS editor.

## Decisions for the human
1. What Preview should do.
   - Apply the draft to the page without saving and keep the modal open: matches the prop comment; Cancel or close then reverts, which `closeStyleModal` already does.
   - Apply without saving and close the modal: the reverting close would undo the preview at once (`closeStyleModal` reverts), so this needs a different close; consequence: more change in the hook.
   - Keep today's behaviour (save and close) and rename the button and the prop comment: no behaviour change, the label and the contract stop disagreeing with the code.
2. Whether the Plugins modal changes together with the main page host (one behaviour for both) or separately.
3. Whether Discard Draft's double close is fixed (one callback closes) or left, since it has no visible effect.

## Decisions recorded (2026-12-04, owner)
- Decision 1: Preview applies the draft without saving and keeps the modal open (uses the no-save path, `previewDraft`); Cancel or close reverts.
- Decisions 2 and 3 were not asked separately. The choice was made for "both the main page and the Plugins modal host", so both hosts are in scope; whether Discard Draft's double close is fixed is left to the plan.
