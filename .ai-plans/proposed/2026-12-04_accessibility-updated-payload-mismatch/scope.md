# Scope: accessibility-updated event payload does not match what RuntimeSingleton reads

Item: item.md · Type: bug · Scoped against: release/dev @ 36a603ea · Date: 2026-12-04
Data classification of this work: internal (rules: docs/standards/data-classification.md)

## What the work is
Saving the Accessibility settings modal dispatches `shatteredarchive:accessibility-updated` with `{ next }`. The `RuntimeSingleton` listener reads a top-level `commandSplitChar`, which is never present, and falls back to a settings object it captured once when it was constructed. The work is to make the alias split character follow the saved value and to settle which payload shape the event has.

## What the code shows (read this session)
- Emitter: `apps/game-client/src/components/AccessibilitySettingsModal.tsx:100-102` sends `{ next }` (the whole saved `AccessibilitySettings`), after `setAccessibilitySettings(next)` at line 93.
- Listener: `apps/game-client/src/features/userScripts/runtimeSingleton.ts:301-308` types the payload as `{ commandSplitChar?: string }` and computes `payload?.commandSplitChar ?? this.settings.commandSplitChar`.
- The fallback is a snapshot: `runtimeSingleton.ts:76` (`private settings = getAccessibilitySettings()`) is the only assignment to `this.settings` (grep of `settings` in the file: lines 76, 95, 304 for this field). So after a Save the listener passes the OLD split character back to `setAliasSplitChar` (`userScriptRuntime.ts:628`). The bug is real, not just a shape mismatch: the alias runtime keeps the split character the page loaded with until the next reload.
- What the stale value affects: `UserScriptRuntime.executeAlias` splits alias input on `aliasSplitChar` (`userScriptRuntime.ts:867-868`). Typed command splitting is not affected, because `useGameCommand.ts:93-98` and `features/accessibility/accessibility-command.ts` read `getAccessibilitySettings()` at use time.
- Second listener: `apps/game-client/src/hooks/useMainContainer.ts:454-461` ignores the payload (re-applies CSS), so it is unaffected by the shape.

## Affected areas
| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| `apps/game-client` (user-script runtime) | The listener that reads the wrong field and the stale snapshot | change | `features/userScripts/runtimeSingleton.ts:76, 301-308` |
| `apps/game-client` (Accessibility modal) | Emits the event; its payload shape is one of the two sides to choose | change or none | `components/AccessibilitySettingsModal.tsx:93-104` |
| `apps/game-client` (user-script runtime class) | Holds the value the alias splitter uses | none | `features/userScripts/userScriptRuntime.ts:345, 628, 867` |
| Docs | The event block records the mismatch as known and must be rewritten with the fix | change | `docs/game-client.md:528-545`; `docs/game-client.md:168` |
| Flow diagram | Shows the listener reading settings | check | `features/userScripts/.flows:49-50` |

## Stakeholders
- Players who use alias scripts and change the command split character: the alias splitter keeps the old character until reload.
- Anyone writing a plugin or script that listens to `shatteredarchive:accessibility-updated` (it is one of the events other services can use): they are told the payload is `{ next }` in `docs/game-client.md`; changing the shape changes their contract.
- Owner: decides the shape (see Decisions).
- Docs: `docs/game-client.md` (developer), `docs/command-shortcuts.md:45` (end-user: states the character can be changed in Accessibility settings).

## Data touched
| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| Accessibility settings (command split char and the other fields) in `localStorage` via the settings store | internal | Read (listener), Store (modal, unchanged) | the listener would read the current saved value instead of the construction-time snapshot |
| Event payload `{ next }` | internal | Send | unchanged or extended, depending on the decision |

No Personal or Restricted data is involved.

## Inputs for sizing
Counted facts. Not sized: that is for a human.
- Packages: 1 (`apps/game-client`); repos: 1. `shatteredarchive-mobile` has no mention of the event (`grep -rIl "accessibility-updated"` over that repo, no hits).
- Source files that name the event outside tests: 3 (`AccessibilitySettingsModal.tsx`, `runtimeSingleton.ts`, `useMainContainer.ts`), plus `userScripts/.flows` and 2 docs (`docs/game-client.md`, via `grep -rn "accessibility-updated"` excluding `node_modules`, `.ai-plans*`).
- Listeners of the event: 2 (`RuntimeSingleton`, `useUserCssOverrides` in `useMainContainer.ts`).
- Existing tests: `runtimeSingleton.test.ts` (512 lines) only checks that the listener key is registered (line 381) and never dispatches the event; its settings mock fixes `commandSplitChar: ';'` (line 34); `MainMenuBar.settings.test.tsx` pins the emitted payload as `{ next }` and that nothing is emitted on close without saving.
- Storage keys, endpoints, schemas, migrations: none changed. Deploy artifacts: none (client bundle only).
- Unknowns: 3 (below).

## Dependencies and order
None. The fix and the payload decision are independent of the other three items filed 2026-12-04.

## Risks and unknowns
- Not reproduced live. The snapshot reading is from code; no browser run confirmed that an alias with a new split character misbehaves before a reload.
- Whether any external listener (a plugin, a user script, another service) depends on the `{ next }` shape: none found in this repo; plugin and user-script code that lives in players' browsers cannot be searched.
- Whether other `RuntimeSingleton` state is snapshotted the same way: only `this.settings` was looked at, so other fields initialized from stores in the constructor are unchecked.
- A wrong assumption about the shape: switching the emitter to a top-level field breaks any external reader of `next`; switching only the listener keeps the documented contract.
- Related items: the linked completed plan `.ai-plans-completed/2026-11-07_mainmenubar-maincontainer-untested-handlers` pinned the current payload with a test; that assertion changes only if the emitter changes.

## Out of scope
- The Custom Styles Preview bug and the two tech-debt items filed the same day.
- Changing which settings the Accessibility modal offers, or how typed commands are split.
- Mobile (`shatteredarchive-mobile`, `dsl-client`): no listener found.

## Decisions for the human
1. Which side changes to agree on a shape.
   - Listener reads `payload.next.commandSplitChar`: the documented `{ next }` contract is kept, no external reader is affected; the listener also stops depending on the stale snapshot.
   - Emitter also sends a top-level `commandSplitChar` next to `next`: both shapes work for any reader; the event grows a duplicated field.
   - Listener re-reads `getAccessibilitySettings()` and ignores the payload (as `useMainContainer` already does): no shape dependency at all; the payload stays as documented.
2. Whether to also correct the `RuntimeSingleton` `settings` field (a snapshot used by the constructor at line 95) or leave it for the constructor only.

## Decisions recorded (2026-12-04, owner)
- Decision 1: the listener reads `payload.next.commandSplitChar`. The documented `{ next }` contract stays; the emitter does not change.
- Decision 2 (the `settings` snapshot field) was not asked separately; the plan decides it with the listener fix and flags it as a plan question.
