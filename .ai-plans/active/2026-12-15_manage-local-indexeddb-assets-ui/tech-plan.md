# Tech plan: Manage local IndexedDB assets in a UI

Item: item.md · Scope: scope.md · Planned against: feature/Autopilot-and-more @ 31d5545d · Date: 2026-12-16
Standards: docs/standards/typescript.md, docs/standards/scss.md  ·  Data classification: personal (the names of files a player chose)
Edge-case catalog: theming-dark-mode.md, persisted-settings-and-defaults.md, client-session-recording.md, react-component-tests.md, overlay-layout.md, local-stored-assets.md (new)  ·  Classifiers added (user-approved): LOCASSET-01, LOCASSET-02 (file `docs/standards/edge-cases/local-stored-assets.md`, written 2026-12-16)

## Goal

A player opens Game > Settings > Audio…, chooses the new **Files** tab and sees every sound file they chose (name, size, date, where it is used), the total they store and what the browser allows for this site. They can play, download and delete a file. A file that is the default beep or used by a rule is refused with the place named, and a deleted file stops playing at once. The Session Logs window uses the same list and storage-usage pieces and behaves exactly as before.

## Out of scope

- Any kind of file other than sounds and session logs (themes, scripts, library and user-path exports stay as they are). The pieces are built so a later kind can use them.
- A single window that lists every kind together (decided in scope.md: each feature keeps its own list).
- Uploading from the Files tab (files are still chosen on the Sounds tab), renaming, and sorting or searching the list.
- Changing the IndexedDB database name, version or object-store layout (no migration).
- The phone app (the Audio window and the sounds feature exist on the web client only).
- Removing the pre-existing duplicate `.confirm` and `.dangerButton` rules in `SessionLogsModal.module.scss` beyond what moving the list requires.

## Workflows (before and after)

### W1 — Managing the sounds a player stored      changed by: Phases 3, 4

Before  (`AudioSettingsModal.tsx:17` has four tabs, files are chosen on the Sounds tab at `:286` and `:443`, stored by `saveAudioAsset` at `:114`, deleted only by `deleteUnused` at `:64` when Save or Cancel runs; nothing lists them)

```mermaid
flowchart TD
  A["Player opens Audio settings"] --> B["Sounds tab: choose a file"]
  B --> C["saveAudioAsset stores the file at once"]
  C --> D{"Save or Cancel"}
  D -->|"Save"| E["deleteUnused removes files the saved settings no longer use"]
  D -->|"Cancel"| F["deleteUnused removes files chosen in this window"]
  G["A file the settings forgot, or chosen in an older window"] --> H["Stays in the browser, no way to see or remove it"]
```

After  (new steps marked NEW)

```mermaid
flowchart TD
  A["Player opens Audio settings"] --> B["Sounds tab: choose a file"]
  B --> C["saveAudioAsset stores the file at once, with its size (CHANGED)"]
  A --> T["NEW Files tab: listAudioAssets and the browser estimate"]
  T --> L["NEW list: name, size, date, used-by, total"]
  L --> P["NEW Play: playBeepSound at the saved volume or 0.35"]
  L --> DL["NEW Download: the stored blob as a file"]
  L --> X{"NEW Delete"}
  X -->|"used by the draft or the saved settings"| R["NEW refused, message names the place"]
  X -->|"not used"| Q["NEW confirm, then removeAudioFile"]
  Q --> Z["NEW record deleted and decoded copy forgotten, list refreshed"]
  Q -->|"storage refuses"| N["NEW notice, file stays listed"]
  B --> D{"Save or Cancel"}
  D --> E["deleteUnused now calls removeAudioFile (CHANGED)"]
```

### W2 — The Session Logs window list and usage line      changed by: Phases 1, 2

Before  (`SessionLogsModal.tsx:278-354` draws the usage line and the list itself, `useSessionLogs.ts:58` reads the estimate and `:142-162` builds and clicks the download link)

```mermaid
flowchart TD
  A["SessionLogsWindow"] --> B["usage line drawn inline"]
  A --> C["list rows drawn inline: title, meta, status, Download, Delete with confirm"]
  A --> D["useSessionLogs: readStorageEstimate, download with its own object URL code"]
  A --> E["formatBytes from sessionLogFormat.ts"]
```

After

```mermaid
flowchart TD
  A["SessionLogsWindow"] --> B["NEW StorageUsage shows the totals"]
  A --> C["NEW StoredItemList draws rows, Download and Delete with confirm"]
  A --> D["useSessionLogs uses the shared storage estimate and downloadBlob (CHANGED)"]
  B --> E["NEW features/storedFiles/storedFilesFormat.ts: formatBytes, formatWhen"]
  C --> E
  F["Audio Files tab (W1)"] --> B
  F --> C
```

## Standards applied

- [docs/standards/typescript.md](../../../docs/standards/typescript.md): camelCase modules under `features/<area>/` with co-located tests, no new `any`, storage code fails safe with a fixed `console.warn` that carries no user text, subscriptions return an unsubscribe function, tests assert concrete behaviour.
- [docs/standards/scss.md](../../../docs/standards/scss.md): one CSS module per component, every colour `var(--sa-ui-<token>, <original literal>)`, `color-scheme` on a themed surface, comments on fixed-panel z-index.
- Both files already decide every category this plan needs; no question to the owner and no standards file written.

Owner decisions that bind the plan (recorded 2026-12-16 while planning): deleting a file that is in use is **refused** (no cascade, no silent fallback); the manager is a **new Files tab** in the Audio settings window; the per-file actions are **Play, Download and Delete**; the shared pieces are **extracted and the Session Logs window is moved onto them** in its own phase. Earlier decisions from scope.md: only files the player chose are listed, each feature keeps its own list, the logger went first.

## Edit map

Line numbers are as of 31d5545d under `apps/game-client/src/` unless a path says otherwise.

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| features/storedFiles/storedFilesFormat.ts (new) | - | - | `UNIT_BYTES`, `unitFor`, `formatBytes` (moved from sessionLogFormat.ts), `formatWhen` (moved from SessionLogsModal.tsx) | 1 |
| features/storedFiles/storedFilesFormat.test.ts (new) | - | - | the `formatBytes` cases moved from sessionLogFormat.test.ts, plus `formatWhen` | 1 |
| features/sessionLog/sessionLogFormat.ts | 3, 5-8, 10-16 | `UNIT_BYTES`, `unitFor`, `formatBytes` | import `UNIT_BYTES`, `unitFor` from the shared module, keep `limitToField` here, drop the moved functions (it must not re-export, so a second copy cannot appear) | 1 |
| features/sessionLog/sessionLogFormat.test.ts | formatBytes block | `formatBytes` | keep only the `limitToField` cases | 1 |
| features/storedFiles/storageEstimate.ts (new) + test | - | - | `readStorageEstimate()` moved from useSessionLogs.ts | 1 |
| features/storedFiles/downloadBlob.ts (new) + test | - | - | `downloadBlob(blob, fileName)`: object URL, anchor click, immediate revoke, exactly as the logger does it today | 1 |
| hooks/useSessionLogs.ts | 58-68, 142-162 | `readStorageEstimate`, `URL.createObjectURL` | call the shared `readStorageEstimate` and `downloadBlob` | 1 |
| components/StoredItemList.tsx (new) + test | - | - | presentational list of rows: title, meta line, optional badge, Play (optional), Download, Delete with inline confirm; per-list aria-label functions; a `StoredNotice` export (`role="alert"`) | 2 |
| styles/StoredItemList.module.scss (new) | - | - | list, row, badge, buttons, confirm and notice styles with `var(--sa-ui-*, literal)` copied from SessionLogsModal.module.scss | 2 |
| components/StorageUsage.tsx (new) + test | - | - | "Stored here: X in N things. This browser has used A of about B for this site." | 2 |
| components/SessionLogsModal.tsx | 13, 52-54, 188-213, 278-290, 298-354 | `formatBytes`, `formatWhen`, `onDelete`, `styles.usage`, `styles.list` | use `StorageUsage` and `StoredItemList`; keep every visible string and aria-label as today | 2 |
| styles/SessionLogsModal.module.scss | 249-252, 254-314 | `.usage`, `.list`, `.item`, `.itemMain`, `.itemTitle`, `.status*` | remove the rules that moved (keep `.hint`, `.error`, `.button`, `.dangerButton`, which the window still uses) | 2 |
| features/audio/audio-asset-store.ts | 8-12, 55-73, new function after 88 | record type, `saveAudioAsset`, `deleteAudioAsset` | the saved record also holds `size`; new `listAudioAssets()` returning `{id, name, mime, size, createdAt}` (size falls back to `blob.size` for records saved before this change) | 3 |
| features/audio/audio-asset-store.test.ts (new) | - | - | list, size, legacy record, failure cases on `fakeIndexedDb` (JSON-safe stand-ins for the blob) | 3 |
| features/audio/audio-asset-usage.ts (new) + test | - | - | pure: `assetIds(settings)` (moved from AudioSettingsModal.tsx:57), `assetUses(settings, id)` returning where a file is used, `mergeUses(draft, saved, id)` | 3 |
| features/audio/audio-beep.ts | 100, after 129 | `decodedCache`, `playBeepSound` | `forgetDecodedAudio(assetId)` removes `asset:<id>` from the cache | 3 |
| features/audio/audio-beep.test.ts | 3, 258-302 | `jest.mock('./audio-asset-store'`, cache tests | new case: play, forget, play again reads storage again (and gives no sound when the blob is gone) | 3 |
| features/audio/audio-asset-files.ts (new) + test | - | - | `removeAudioFile(id)`: `deleteAudioAsset(id)` then `forgetDecodedAudio(id)` in every outcome | 3 |
| components/AudioSettingsModal.tsx | 14-15, 57-70 | imports, `assetIds`, `deleteUnused` | `assetIds` imported from audio-asset-usage; `deleteUnused` calls `removeAudioFile` | 3 |
| components/AudioSettingsModal.test.tsx | 8-9 | `jest.mock` factories | add `forgetDecodedAudio` to the beep mock and the new store exports to the store mock | 3 |
| hooks/useAudioFiles.ts (new) + test | - | - | state `loading / ready / unavailable`, `refresh`, `remove`, `download`, `play`, `alive` ref | 4 |
| components/AudioFilesTab.tsx (new) + test | - | - | the tab body: usage, notice, list, refusal text | 4 |
| components/AudioSettingsModal.tsx | 17, 155-186, 187 | `type TabId`, `navItem` buttons, `active === 'general'` | fifth tab `files`, its nav button, its body (receives the draft) | 4 |
| components/AudioSettingsModal.test.tsx | tab tests | tab clicks by button name | cases for the Files tab (opening, refusal, delete) | 4 |
| styles/AudioSettingsModal.module.scss | after `.rulesList` (286) | `.rulesList` | only what the tab needs that StoredItemList does not give (a wrapper) | 4 |
| Shattered-AI/tools/browser-test/stored-files-check.mjs (new, sibling repo) | - | pattern: `session-logs-check.mjs` | real-browser check: choose a file, see it listed, play, download, refused delete, delete, gone | 5 |
| Shattered-AI/tools/browser-test/lib/theme-surfaces.mjs | `audio` entry | surface list | run the audit with the Files tab; add the tab to the entry if the entry names tabs | 5 |
| docs/game/stored-files.md (new) | - | - | developer doc with the After diagrams and a "For players" section | 5 |
| docs/game/session-logs.md | file lists | names `sessionLogFormat.ts`, `useSessionLogs.ts`, `SessionLogsModal.tsx`, `SessionLogsModal.module.scss` | update where the moved pieces now live | 2, 5 |
| docs/game/chat-panes.md | 56 | names `audio-beep.ts` (BEL) | checked, expected still accurate | 5 |
| docs/game/.ai-context | the session-logs / hidden-input lines | entries | add `stored-files.md` | 5 |
| features/storedFiles/.ai-context (new), features/audio/.ai-context (new), features/sessionLog/.ai-context, components/.ai-context, hooks/.ai-context, styles/.ai-context | - | - | only context the code cannot say (see Phase 5) | 1-5 |
| apps/game-client/src/.annotated | - | duplicate `/main.tsx` entries, writes rejected | unchanged, recorded "checked, unrelated" | 5 |
| docs/standards/edge-cases/local-stored-assets.md and README.md | - | - | already written (LOCASSET-01, LOCASSET-02 and the index row) | done |

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| E1 | LOCASSET-01 | Delete of a file the saved settings use (default beep or a rule) | Refused, message names it ("the default sound" or `rule "<pattern>"`), the file is still stored and listed | Phase 3 `audio-asset-usage` tests, Phase 4 `AudioFilesTab` and modal tests |
| E2 | LOCASSET-01 | Delete of a file only the open window's unsaved draft uses | Refused the same way, and after the draft stops using it the delete works | Phase 4 modal test (choose file, Delete refused, change the sound, Delete allowed) |
| E3 | LOCASSET-01 | A file used by settings another tab saved after this window opened | The saved settings are read at the click (`getAudioSettings()`), so it is refused | Phase 4 `useAudioFiles` test (change saved settings between open and click) |
| E4 | LOCASSET-01 | A file nobody uses (an orphan from an older window) | Delete asks to confirm, then removes it | Phase 4 tests, Phase 5 real-browser check |
| E5 | LOCASSET-02 | A file that already played is deleted | `forgetDecodedAudio` runs in `removeAudioFile`, so a second play reads storage again and plays nothing | Phase 3 `audio-beep.test.ts` and `audio-asset-files.test.ts` |
| E6 | LOCASSET-02 | The delete of the record fails | The cached copy is still forgotten (harmless: the next play decodes again), the notice says it could not be deleted, the file stays listed | Phase 3 `audio-asset-files.test.ts`, Phase 4 hook test |
| E7 | SETTINGS-03 (analogy) | Save in the same window deletes unused files (`deleteUnused`) | Goes through `removeAudioFile` as well, so Save and Cancel also forget decoded copies | Phase 3 modal test |
| E8 | - | IndexedDB unavailable (private browsing) or blocked by another tab | The tab shows a plain message in place of the list, the other tabs keep working | Phase 4 hook test with `failNextOpen` and `blockNextOpen`, Phase 4 tab test |
| E9 | - | A file is chosen on the Sounds tab while the Files tab was already opened once | The list is read again each time the tab is shown | Phase 4 modal test |
| E10 | - | Records saved before this change have no `size` | Size is read from the blob, never shown as 0 or NaN | Phase 3 store test with a legacy record |
| E11 | - | The estimate is not available (`navigator.storage` missing or throwing) | The usage line shows what is stored here and leaves out the browser part | Phase 1 `storageEstimate` test, Phase 2 `StorageUsage` test |
| E12 | - | Download of a record that vanished between list and click | The notice "The file could not be built." style message, no download | Phase 4 hook test |
| E13 | - | Play of a record whose blob cannot be decoded | `playBeepSound` plays nothing today and stays that way, no error shown, the button is usable again | Phase 4 hook test |
| E14 | - | The same file name chosen twice | Two rows (ids differ), told apart by date and size | Phase 4 tab test |
| E15 | - | Empty store | The tab says no files are stored and where to choose one (Sounds tab) | Phase 4 tab test |
| E16 | - | The Session Logs window after the move | Same texts, aria-labels, confirm flow, recording refusal and notices as before; its existing 28 tests pass unchanged | Phase 2 (existing `SessionLogsModal.test.tsx` and `useSessionLogs.test.tsx`) |
| E17 | - | A moved helper left a second copy behind | `formatBytes`, `readStorageEstimate` and the download code each exist once | Phase 2 search recorded in test-results.md |
| E18 | CLOGREC-02 (partly) | Delete or list fails because storage refuses | The notice names the failure, nothing is removed from the list | Phase 4 hook test with `failNextRequest` |
| E19 | - | A name with markup characters | Shown as text, never as HTML | Phase 4 tab test |

Catalog classifiers applied: TH-01 (the list scrolls with a themed scrollbar and the dialog body keeps `color-scheme`), TH-02 (buttons and any native control follow the theme), TH-03 (hover, focus-visible and disabled states of the new buttons and rows), TH-04 (no placeholder or selection colours added; checked), TH-05 (the window is mounted per open and reads tokens live; checked in the real browser by switching theme with the window open), TH-07 (moved styles keep their original literal fallbacks), TH-08 (badge and confirm tints checked on a light theme), TH-09 (the `theme-check.mjs` audit is run with the Files tab, `audio` is already on the surface list), TH-10 (badge text and fill both follow the theme), OVERLAY-01 (the list scrolls inside the body at the minimum window size), RTEST-01 (tests assert through roles, names and text, never CSS-module class names), RTEST-02 (spies are created outside the mock factories), SETTINGS-09 (rows keyed by the stable asset id), CLOGREC-02 (E18).

Classifiers not applicable:
- TH-06: no new theme layer or token name.
- TH-11: no fixed-colour island.
- TH-12: the window does not edit a theme.
- SETTINGS-01, 02, 04, 05, 06, 07, 08: no settings shape, defaults, write route or migration changes (the audio settings stay as they are, only read).
- CLOGREC-01, CLOGREC-03: no recording and no hidden-input text is involved in the Files tab.
- OVERLAY-02: the window is not portaled outside the app root.

## Verification toolbox

Package: `@shatteredarchive/game-client`. The sibling repos have their own scripts.

- Typecheck: `pnpm --filter @shatteredarchive/game-client typecheck` (or the root `pnpm typecheck`; a hook asks for `# qdigest-skip` or a `tail`).
- Lint: `pnpm exec eslint <changed files>` and the baseline `pnpm lint` (296 warnings, 0 errors, new code adds none).
- Tests of a file: `pnpm --filter @shatteredarchive/game-client exec jest --config ../../jest.config.cjs --runInBand --testPathPatterns "<pattern>"`.
- Whole package: `pnpm --filter @shatteredarchive/game-client test`.
- Coverage of new code: the same jest command with `--coverage --collectCoverageFrom="apps/game-client/src/<file>"`.
- Theme: `pnpm` scripts for the theme skins and parity checks (as run for the logger item), plus `theme-check.mjs` in `C:/Projects/Shattered-AI/tools/browser-test`.
- Guards: `pnpm test:guards`; `pnpm check:local-only` and `pnpm check:private-names`.
- Real browser: `node C:/Projects/Shattered-AI/tools/browser-test/stored-files-check.mjs --out <item>/screenshots/incremental --prefix phase-05` against the local dev stack (`https://game-client.shatteredarchive.dev/`), and the existing `session-logs-check.mjs` after Phase 2 to prove the logger is unchanged. The game-client container must be rebuilt first (allowed this session: `docker compose -p shatteredarchive -f deploy/docker-compose.shattered-archive-experimental.yml build game-client`, then `up -d --no-deps game-client`; never the game-server container).
- Documentation: `node scripts/check-doc-impact.mjs .ai-plans/active/<slug> --files <phase files and their indexes>` must report 0 unresolved.
- Values in tests, screenshots and docs are placeholders (`boop.wav`, `ding.mp3`, a rule pattern `placeholder-word`).

## Phases

### [x] Phase 1 — Shared format, storage-estimate and download helpers
Goal: the three helpers the two windows will share exist once under `features/storedFiles/`, the logger code calls them, and nothing the player sees changes.
Depends on: nothing
Workflow: W2

Work
- [x] 1.1 `features/storedFiles/storedFilesFormat.ts` (new): move `UNIT_BYTES`, `unitFor`, `formatBytes` from `features/sessionLog/sessionLogFormat.ts:3-16` and `formatWhen` from `components/SessionLogsModal.tsx:52`; `sessionLogFormat.ts` imports `UNIT_BYTES` and `unitFor` and keeps `limitToField`; `SessionLogsModal.tsx` imports `formatBytes` and `formatWhen` from the new module.
- [x] 1.2 `features/storedFiles/storageEstimate.ts` (new): `readStorageEstimate()` moved unchanged from `hooks/useSessionLogs.ts:58-68` (same fail-safe behaviour and comment); `useSessionLogs.ts` imports it.
- [x] 1.3 `features/storedFiles/downloadBlob.ts` (new): `downloadBlob(blob, fileName)` with the object URL, the anchor click and the immediate revoke exactly as `useSessionLogs.ts:152-157`; `useSessionLogs.download` calls it.
- [x] 1.4 Tests: `storedFilesFormat.test.ts` (the `formatBytes` cases moved from `sessionLogFormat.test.ts`, which keeps its `limitToField` cases; `formatWhen` gives the same text as `toLocaleString`), `storageEstimate.test.ts` (returns usage and quota, returns undefined when `navigator.storage` is missing, when `estimate` throws, when quota is 0 or a value is not a number: E11), `downloadBlob.test.ts` (creates one URL, clicks an anchor whose `download` is the file name and `href` the URL, revokes that URL; E17).
- [x] 1.5 Docs and indexes: new `features/storedFiles/.ai-context` (why the folder exists: shared by the Audio Files tab and the Session Logs window, and that `formatBytes` and the estimate are not copied back into a feature folder); `features/sessionLog/.ai-context` (one line: format helpers moved); `hooks/.ai-context` checked.

Sign-off
- [x] 1.S (2026-12-16) Exit gate verified and recorded in test-results.md: typecheck · lint of changed files · full game-client suite (the existing `useSessionLogs.test.tsx`, `SessionLogsModal.test.tsx` and `sessionLogFormat.test.ts` pass unchanged apart from the moved cases) · coverage of the three new files · doc-impact 0 unresolved · W2 After matches (helpers are shared)

State on exit: helpers exist once, the logger uses them, no visible change; the Audio window is untouched.

### [x] Phase 2 — Shared list and usage components, Session Logs window moved onto them
Goal: `StoredItemList` and `StorageUsage` exist, and the Session Logs window is built from them with identical behaviour.
Depends on: Phase 1
Workflow: W2

Work
- [x] 2.1 `components/StoredItemList.tsx` and `styles/StoredItemList.module.scss` (new): props `items` (`id`, `title`, `meta`, optional `badge` with a tone), `ariaLabels` (functions giving the Play, Download, Delete and Confirm labels), `onPlay?`, `onDownload`, `onDelete`, `needsConfirm(item)` (the logger asks before deleting except for a recording session, which is refused at once), `listLabel`, `emptyText`. Rows are keyed by `id` (SETTINGS-09). Includes `StoredNotice` (`role="alert"`). Styles are copied from `SessionLogsModal.module.scss:169-230,254-314` with the same token fallbacks; the list keeps `max-height` with `overflow-y: auto` and `flex-shrink: 0` (TH-01, OVERLAY-01).
- [x] 2.2 `components/StorageUsage.tsx` (new): props `totalBytes`, `count`, `noun` (singular and plural), `estimate?`; renders the text the logger shows today.
- [x] 2.3 `components/SessionLogsModal.tsx:188-213, 278-290, 298-354`: draw the usage line with `StorageUsage` and the rows with `StoredItemList`; the refusal and failure texts stay in this window; the `.usage`, `.list`, `.item`, `.itemMain`, `.itemTitle`, `.status*` rules leave `styles/SessionLogsModal.module.scss`.
- [x] 2.4 Tests: `StoredItemList.test.tsx` (rows and meta text; badge; Play shown only with `onPlay`; Download calls with the item; a first Delete click shows "Confirm delete" and Cancel returns to Delete when `needsConfirm` is true; with false the first click calls `onDelete` at once; labels come from `ariaLabels`; a name containing `<b>` is text: E19; two rows with the same title stay two rows: E14; empty text; uses roles and names, no class names: RTEST-01), `StorageUsage.test.tsx` (singular and plural, estimate present and absent: E11). The existing `SessionLogsModal.test.tsx` (28 tests) and `useSessionLogs.test.tsx` pass with no edit (E16).
- [x] 2.5 UI check: run `session-logs-check.mjs` against the rebuilt container, save `phase-02_session-logs-after-move.png`, open it and compare with the earlier `session-logs` screenshots from the logger item (same texts, same layout, themed scrollbar, list scrolls at the minimum window size).
- [x] 2.6 Docs and indexes: `docs/game/session-logs.md` file lists (where the usage line, the list and the helpers now live); `components/.ai-context`, `styles/.ai-context` (one line each: the list styles are shared with the Audio Files tab, so a change is checked in both windows); `features/storedFiles/.ai-context`; doc-impact.
- [x] 2.7 Search recorded in test-results.md: one definition each of `formatBytes`, `readStorageEstimate`, `createObjectURL` for session logs (E17).

Sign-off
- [x] 2.S (2026-12-16) Exit gate verified and recorded in test-results.md: typecheck · lint · full game-client suite · coverage of the two components · the logger live check passes · theme skins and parity checks · doc-impact 0 unresolved · W2 After matches

State on exit: the logger window is built from the shared pieces and looks and acts as before; the Audio window is untouched.

### [x] Phase 3 — Audio data layer: list, size, usage, forgetting decoded copies
Goal: the Audio feature can list its stored files, say where each is used, and a deleted file is forgotten by the playback cache, with no visible change yet.
Depends on: nothing (it can follow Phase 2 in order)
Workflow: W1

Work
- [x] 3.1 `features/audio/audio-asset-store.ts:8-12, 55-73`: the stored record gains `size` (`file.size` at save); add `listAudioAssets()` (`getAll` through the existing `tx` helper, mapped to `{id, name, mime, size, createdAt}`, `size` from `blob.size` when the record has none, newest first); no database version change.
- [x] 3.2 `features/audio/audio-asset-usage.ts` (new): `assetIds(settings)` moved from `AudioSettingsModal.tsx:57`; `assetUses(settings, id)` returns a list of `{kind: 'default'} | {kind: 'rule', pattern}`; `mergeUses(draft, saved, id)` is the union with duplicates removed (LOCASSET-01).
- [x] 3.3 `features/audio/audio-beep.ts:100`: `forgetDecodedAudio(assetId)` deletes `asset:<assetId>` from `decodedCache`.
- [x] 3.4 `features/audio/audio-asset-files.ts` (new): `removeAudioFile(id)` calls `deleteAudioAsset(id)` and always calls `forgetDecodedAudio(id)` afterwards (also when the delete throws, then rethrows).
- [x] 3.5 `components/AudioSettingsModal.tsx:14-15, 57-70`: import `assetIds` from `audio-asset-usage`; `deleteUnused` calls `removeAudioFile`. `AudioSettingsModal.test.tsx:8-9`: the beep mock gains `forgetDecodedAudio`, the store mock keeps `saveAudioAsset` and `deleteAudioAsset` (the new module is real in that test).
- [x] 3.6 Tests: `audio-asset-store.test.ts` on `fakeIndexedDb` (JSON-safe stand-ins for the blob: list is newest first, size is stored, a legacy record without `size` takes `blob.size`, an open that fails rejects, a blocked open rejects: E8, E10), `audio-asset-usage.test.ts` (default only, rule only, both, none, two rules with the same file, draft versus saved union: E1, E2, E3), `audio-beep.test.ts` (play, forget, play again calls `getAudioAssetBlob` a second time, and with the blob gone gives no sound: E5), `audio-asset-files.test.ts` (delete then forget in order, delete throws and the copy is still forgotten: E6), `AudioSettingsModal.test.tsx` (Save and Cancel still delete unused files and now also forget them: E7).
- [x] 3.7 Docs and indexes: new `features/audio/.ai-context` (the id scheme, that `deleteUnused` runs on Save and Cancel, that every delete goes through `removeAudioFile` so the decoded copy is forgotten, and that in-use means draft plus saved settings); doc-impact for `audio-beep.ts` (`docs/game/chat-panes.md` is expected to be "checked, still accurate").

Sign-off
- [x] 3.S (2026-12-16) Exit gate verified and recorded in test-results.md: typecheck · lint · full game-client suite · coverage of the new and changed audio files · doc-impact 0 unresolved · W1 After matches for the data steps built so far

State on exit: the audio window looks and acts as before; the data functions exist and are tested; nothing calls `listAudioAssets` yet.

### [x] Phase 4 — The Files tab
Goal: the Audio settings window has a Files tab that lists, plays, downloads and deletes the stored sounds under the rules of the edge-case table.
Depends on: Phases 2, 3
Workflow: W1

Work
- [x] 4.1 `hooks/useAudioFiles.ts` (new): state `loading / ready / unavailable` (reason from the failure), `alive` ref as in `useSessionLogs.ts:80`, `refresh` (list plus estimate), `remove(id, draft)` (reads `getAudioSettings()` at the call, refuses with the uses from `mergeUses`, otherwise `removeAudioFile` then `refresh`), `download(id)` (`getAudioAssetBlob` then `downloadBlob`), `play(id, draft)` (`playBeepSound` with the saved volume of its first use, else 0.35, the volume a newly chosen file starts with).
- [x] 4.2 `components/AudioFilesTab.tsx` (new): `StorageUsage`, `StoredNotice`, `StoredItemList` with Play, Download and Delete; each row's meta line shows size, date and "Used by: the default sound / rule "<pattern>"" or "Not used"; an in-use row keeps its Delete button but pressing it shows the refusal "This file is used by <place>. Change that sound first, then delete it." and removes nothing; unavailable and empty messages (E8, E15).
- [x] 4.3 `components/AudioSettingsModal.tsx:17, 155-186, 187`: `TabId` gains `files`; a fifth nav button "Files"; the tab body renders `AudioFilesTab` with the draft; the list is read every time the tab is shown (E9).
- [x] 4.4 `styles/AudioSettingsModal.module.scss` (after `.rulesList`): a wrapper rule only if the tab needs one; colours via tokens with literal fallbacks.
- [x] 4.5 Tests: `useAudioFiles.test.tsx` (ready, unavailable on `failNextOpen`, blocked on `blockNextOpen`: E8; remove refused for saved use, for draft use and allowed for an orphan: E1, E2, E4; saved settings changed between open and click: E3; remove failing through `failNextRequest` leaves the row: E6, E18; download of a vanished record: E12; play volume from the use or 0.35 and a failing decode: E13), `AudioFilesTab.test.tsx` (rows, used-by text, refusal text, confirm and cancel, empty text, two files with one name: E14, markup in a name: E19), `AudioSettingsModal.test.tsx` (the Files nav button, a file chosen on Sounds shows in Files: E9, Delete on a file the draft uses is refused then allowed after the sound changes: E2, Save and Cancel unaffected). Tests use roles and names (RTEST-01).
- [x] 4.6 Docs and indexes: `components/.ai-context`, `hooks/.ai-context` (one line each), `features/audio/.ai-context` (the tab and the refusal rule); doc-impact.

Sign-off
- [x] 4.S (2026-12-16) Exit gate verified and recorded in test-results.md: typecheck · lint · full game-client suite · coverage of the hook, the tab and the modal changes (every added branch and error path) · doc-impact 0 unresolved · W1 After matches

State on exit: the Files tab works in the unit-test environment and in the build; the real-browser check, theme audit, documentation and showcase come in Phase 5.

### [x] Phase 5 — Real-browser check, theme audit, documentation and final state
Goal: the finished feature is proven in a real browser on the local stack, themed on every skin, documented, and the full suites are green.
Depends on: Phase 4
Workflow: W1, W2

Work
- [x] 5.1 Rebuild the game-client container (allowed this session) and confirm the served bundle is new.
- [x] 5.2 `C:/Projects/Shattered-AI/tools/browser-test/stored-files-check.mjs` (new, modelled on `session-logs-check.mjs`: local dev stack only, placeholder files made by the script, page errors watched): choose two files on Sounds, Save, open Files and see both with size, date and used-by; Play; Download (a real download event); Delete a used file is refused and the file stays; change the sound, Delete the unused file with confirm, it is gone and a reload shows it still gone; the usage line shows a browser estimate; a played-then-deleted file is silent (E5 as far as a real page allows). Screenshots `phase-05_files-tab-*.png`, each opened and looked at (list, refusal, confirm, empty, minimum window size with the list scrolling).
- [x] 5.3 Theme audit: `theme-check.mjs` over the skins with the Files tab open (surface `audio`), light and dark, hover and disabled states, badge tints (TH-01 to TH-05, TH-08, TH-10); switch theme with the window open (TH-05).
- [x] 5.4 Showcase: `saveShowcase(page, "2026-12-15_manage-local-indexeddb-assets-ui", "01-files-tab", ...)` and `02-in-use-refusal`, copied to `screenshots/showcase/showcase_01_files-tab.png` and `showcase_02_in-use-refusal.png`; the Session Logs window after the move is a third shot `showcase_03_session-logs-shared-list.png`. Only placeholder names are visible.
- [x] 5.5 Docs: new `docs/game/stored-files.md` (what the Files tab and the shared pieces are, the After diagrams of W1 and W2, files and tests, the in-use rule and why a delete is immediate and not part of Save or Cancel, a "For players" section in player words with no code); update `docs/game/session-logs.md`; `docs/game/.ai-context` entry; `docs/game/chat-panes.md` checked, still accurate (or updated); `PRIVACY.md` and `deploy/privacy.html` checked: the Files tab stores nothing new and sends nothing, still accurate.
- [x] 5.6 Indexes: `features/storedFiles/.ai-context`, `features/audio/.ai-context`, `features/sessionLog/.ai-context`, `components/.ai-context`, `hooks/.ai-context`, `styles/.ai-context`; `apps/game-client/src/.annotated` unchanged (duplicate `/main.tsx` entries, writes rejected): recorded "checked, unrelated".
- [x] 5.7 Final suites per package through package scripts: game-client full suite with coverage of the new files, typecheck, `pnpm lint` (baseline 296 warnings, 0 errors), `pnpm test:guards`, theme skins and parity checks, `check:local-only`, `check:private-names`.
- [x] 5.8 `test-results.md` final block: incremental and showcase lists kept apart, files changed, the doc-impact summary line.

Sign-off
- [x] 5.S (2026-12-16) Exit gate verified and recorded in test-results.md: all of the above green · doc-impact 0 unresolved · W1 and W2 After diagrams are in `docs/game/stored-files.md` and match the build

State on exit: complete; waiting for the owner's own test and sign-off.

## Risks and rollback

- **Logger regression.** Moving the list could change a text or an aria-label. The existing 28 `SessionLogsModal` tests and the live check run unchanged in Phase 2; if one needs editing the move is wrong, not the test.
- **Shared styles.** One stylesheet now serves two windows; a theme fix in one is a fix in both. The audit in Phase 5 covers both windows.
- **Player-visible behaviour of Delete.** A file delete on the Files tab is immediate and is not undone by Cancel (the Sounds-tab behaviour of deferring deletes to Save stays as it is). Because a file in use is refused, an immediate delete can never leave a setting or the open draft pointing at a missing file. This is stated in the player text.
- **Play volume.** The owner's request said "full volume"; the plan plays at the file's saved volume when it is used and otherwise at 0.35 (the starting volume of a newly chosen file), so a test play is never louder than the file would be in use. Flagged to the owner in the summary.
- **Records without `size`.** Read from the blob; nothing is migrated, so rollback needs no data change.
- **Rollback.** The change is code only: reverting the commit(s) restores the previous windows. No stored data changes shape (the extra `size` field is ignored by the old code).

## Plan amendments

### A1 — 2026-12-16 — Phase 3 and 4, edge case E8 (minor, amended and continued)
Original plan: E8 is proven with `failNextOpen` and `blockNextOpen` on the fake database.
What changed: `openDb` in `audio-asset-store.ts` never upgrades (the database stays at version 1), and a browser fires `blocked` only for an upgrade, so a blocked open cannot happen for this store; `blockNextOpen` would leave the promise pending forever in a situation that does not exist. E8 is proven with `failNextOpen` (private browsing or a storage refusal) and a failing read (`failNextRequest`), both of which reject and show the unavailable message.
Wider impact: none; no code change. The classifier text of LOCASSET-01/02 is unaffected.
Added test beyond the plan: `audio-asset-store.test.ts` also covers a record with neither size nor blob (size 0, never NaN) and `deleteAudioAsset('')`.

### A2 — 2026-12-16 — Phase 4 (minor, amended and continued)
Original plan: 4.1 `download(id)`, 4.4 a wrapper rule in `styles/AudioSettingsModal.module.scss` only if the tab needs one.
What changed: `download(id, fileName)` takes the name from the row the player pressed (so the hook needs no lookup that could not fail); no stylesheet change was needed, the tab uses `.section` and `.hint` of the Audio stylesheet and the shared list styles. `audio-asset-usage.ts` also gained `assetVolume(settings, id)` for Play (tested through the hook). `components/.annotated` (AudioSettingsModal entry) and `hooks/.ai-context` are updated, which the Edit map did not list.
Wider impact: none.

### A3 — 2026-12-16 — Phase 5 (minor, amended and continued)
Original plan: 5.3 runs the theme audit with the Files tab open (TH-01 to TH-05, TH-08, TH-10); 5.2 includes "a played-then-deleted file is silent (E5 as far as a real page allows)"; the Edit map names no change to `styles/AudioSettingsModal.module.scss` beyond a possible wrapper rule.
What changed: (1) the audit's first run reported `worse than Default in audio-files: 1.06 "Files" _navItemActive`: the Audio window's selected tab was light text on a light row under a light theme while the mouse was over it, and its text colour did not follow the theme (details in test-results.md, Phase 5). `.navItemActive` in `styles/AudioSettingsModal.module.scss` now takes `--sa-ui-accent` and `--sa-ui-textInverse` with the old literals as fallbacks and keeps the accent on hover under a theme, the pattern `GraphicsSettingsModal.module.scss` already uses; with no theme the look is unchanged. This also corrects the other four tabs of that window, which had the same defect. (2) `lib/theme-surfaces.mjs` got an `audio-files` surface that writes six placeholder records and opens the tab, and `session-logs-check.mjs` got a `--showcase` option (both in the sibling repo, beyond the Edit map rows). (3) The E5 step was not run in a real browser (headless audio cannot be heard); it stays proven by `audio-beep.test.ts` and `audio-asset-files.test.ts`.
Wider impact: `AccessibilitySettingsModal.module.scss:87` has the same literal selected-tab colours; it is another window this work does not touch, so it is left as an unrelated finding for the owner.
Approved by user: not required (a same-pattern fix inside the window this work extends, found by the plan's own audit).

## Progress log

- 2026-12-16: Phase 5 done: live Files-tab check 25/25, logger check 22/22, theme audit passes after amendment A3, docs and indexes, three showcase shots, full suite 397 suites / 6522 tests, lint baseline unchanged. All five phases are built and verified; waiting for the owner's own test and sign-off.
- 2026-12-16: Phase 4 done: `useAudioFiles`, `AudioFilesTab` and the fifth tab; 397 suites / 6522 tests. Amendment A2. The real-browser check and screenshots wait for Phase 5.
- 2026-12-16: Phase 3 done: `listAudioAssets` and stored `size`, `audio-asset-usage.ts`, `forgetDecodedAudio`, `removeAudioFile`, modal switched to them; 395 suites / 6482 tests. Amendment A1 (blocked open cannot occur). Deviation: none other.
- 2026-12-16: Phase 2 done: StoredItemList, StoredNotice and StorageUsage added, the Session Logs window moved onto them, the moved rules removed from its stylesheet, live logger check 22/22. No behaviour deviation. The list sets its own color-scheme from --sa-ui-scheme because the Audio window sets none (matters in Phase 4), and the shared stylesheet carries the .usage rule.
- 2026-12-16: item moved to active and Phase 1 started. Phase 1 done: shared format, estimate and download helpers created under features/storedFiles, logger switched onto them, no deviation (the `StorageEstimateInfo` type moved with the estimate; `sessionLogSettings.ts` still has its own private UNIT_BYTES copy, untouched).
- 2026-12-16: plan written against feature/Autopilot-and-more @ 31d5545d. Owner decisions recorded (in use = refuse, new Files tab, Play/Download/Delete, extract and move both). Classifiers LOCASSET-01 and LOCASSET-02 approved by the owner and added to the catalog.

## Plan sign-off

- [x] Every phase above is ticked (work, sign-off and heading boxes)
- [x] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved (run with `--files` over every changed file, 2026-12-16)
- [x] The After diagrams are in the developer doc(s) (docs/game/stored-files.md) and match the built behaviour
- [ ] Owner sign-off recorded: Signed off by the user on <yyyy-mm-dd>
