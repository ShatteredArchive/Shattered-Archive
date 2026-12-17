# Stored Files (Developer Notes)

This document explains the **Files** tab in the Audio settings window and the pieces it shares with the Session Logs window:
what a player can do with the sound files kept in their browser, how "in use" is decided, why a delete is refused, and where
the code and tests are. It is for whoever next touches `features/audio/*`, `AudioFilesTab.tsx`, `StoredItemList.tsx` or
`features/storedFiles/*`. The player-facing text is "For players" at the end.

---

## What is it?

A sound file chosen on the Audio window's Sounds tab (as the default beep or as the sound of an inclusion rule) is stored in
the browser's IndexedDB (`sa_audio_assets_v1`, object store `assets`) and used by its id. Before this feature the only things
that ever deleted one were **Save** and **Cancel** in that window, so a file left behind by an older window, or one a
setting forgot, stayed in the browser with no way to see it.

- Opened from **Game → Settings → Audio…**, tab **Files** (the fifth tab).
- Lists every stored sound file with its name, size, date and where it is used, the total, and what the browser says it has
  used of its allowance for the site.
- Per file: **Play**, **Download**, **Delete** (delete asks first).
- A file the default beep or a rule uses is **refused** with the place named; the player changes that sound first.
- Only files the player chose are listed. Each feature keeps its own list (Session Logs has its own window); they share the
  building blocks below. Nothing is uploaded.

---

## Where the code is

| Piece | File | Role |
|---|---|---|
| Store | `features/audio/audio-asset-store.ts` | `saveAudioAsset` (writes `size` too), `getAudioAssetBlob`, `deleteAudioAsset`, `listAudioAssets` (newest first, `size` from the blob for records saved before it existed) |
| Usage | `features/audio/audio-asset-usage.ts` | Pure: `assetIds`, `assetUses`, `mergeUses(draft, saved, id)`, `assetVolume`, `describeUse` |
| Delete | `features/audio/audio-asset-files.ts` | `removeAudioFile`: the one way to delete a file (record, then the decoded copy) |
| Cache | `features/audio/audio-beep.ts` | `forgetDecodedAudio(assetId)` drops `decodedCache` entry `asset:<id>` |
| Hook | `hooks/useAudioFiles.ts` | List, uses, estimate and the `remove`, `download`, `play` actions; mounted with the tab |
| Tab | `components/AudioFilesTab.tsx` | The tab body: usage line, notice, list, the refusal wording |
| Window | `components/AudioSettingsModal.tsx` | The fifth tab; Save and Cancel still delete files nothing uses (`deleteUnused`) |
| Shared list | `components/StoredItemList.tsx`, `styles/StoredItemList.module.scss` | Rows with title, meta, badge, Play / Download / Delete with an inline confirm, and `StoredNotice` |
| Shared usage line | `components/StorageUsage.tsx` | "Stored here: X in N files. This browser has used A of about B for this site." |
| Shared helpers | `features/storedFiles/storedFilesFormat.ts`, `storageEstimate.ts`, `downloadBlob.ts` | `formatBytes`, `formatWhen`, the browser estimate, the download link |

The Session Logs window (`SessionLogsModal.tsx`, `docs/game/session-logs.md`) draws its usage line and its list with the same
`StorageUsage` and `StoredItemList` and uses the same three helpers; its texts and behaviour did not change.

---

## Workflows

### The Audio window and the stored sound files

```mermaid
flowchart TD
  A["Player opens Audio settings"] --> B["Sounds tab: choose a file"]
  B --> C["saveAudioAsset stores the file at once, with its size"]
  A --> T["Files tab: listAudioAssets and the browser estimate"]
  T --> L["List: name, size, date, used-by, total"]
  L --> P["Play: playBeepSound at the saved volume or 0.35"]
  L --> DL["Download: the stored blob as a file"]
  L --> X{"Delete"}
  X -->|"used by the draft or the saved settings"| R["Refused, the message names the place"]
  X -->|"not used"| Q["Confirm, then removeAudioFile"]
  Q --> Z["Record deleted and decoded copy forgotten, list refreshed"]
  Q -->|"storage refuses"| N["Notice, the file stays listed"]
  B --> D{"Save or Cancel"}
  D --> E["deleteUnused calls removeAudioFile for files nothing uses"]
```

### The Session Logs window on the shared pieces

```mermaid
flowchart TD
  A["SessionLogsWindow"] --> B["StorageUsage shows the totals"]
  A --> C["StoredItemList draws rows, Download and Delete with confirm"]
  A --> D["useSessionLogs uses the shared storage estimate and downloadBlob"]
  B --> E["features/storedFiles/storedFilesFormat.ts: formatBytes, formatWhen"]
  C --> E
  F["Audio Files tab"] --> B
  F --> C
```

---

## Rules that are easy to break

- **In use = the unsaved draft plus the saved settings, read at the click** (`mergeUses`). A file chosen in the open window is
  stored at once but only becomes a setting on Save, so the draft counts; settings another tab saved after the window opened
  count too, which is why the hook reads `getAudioSettings()` inside `remove` and not from the render. LOCASSET-01 in
  `docs/standards/edge-cases/local-stored-assets.md`.
- **Every delete goes through `removeAudioFile`.** `audio-beep.ts` keeps each decoded sound for the page's lifetime; a plain
  record delete leaves the sound playing until a reload. `audio-asset-store.ts` must not import `audio-beep.ts` (a cycle,
  because the beep code reads the store), so the eviction lives in `removeAudioFile`. LOCASSET-02.
- **A Files-tab delete is immediate and is not part of Save or Cancel.** That is safe only because a file in use is refused: no
  setting or draft can point at a file that is gone. The Sounds and Inclusions tabs still defer their deletes to Save, so Cancel
  can bring a removed rule and its sound back.
- **Refusal asks no question.** An in-use row skips the "Confirm delete" step (`needsConfirm` is false for it) and the click goes
  straight to the hook, which refuses and names the place. An unused row asks first.
- **Play volume.** The saved volume of the file's use (the draft's first, then the saved settings'), else 0.35, the volume a newly
  chosen file starts with, so a test play is never louder than the file would be in use.
- **The database stays at version 1.** Nothing here may add an index or a store without a migration. A record saved before `size`
  was stored has none: `listAudioAssets` reads the blob's size. A `blocked` open cannot happen (no upgrade ever runs).
- **`listAudioAssets` reads every record with its blob** (`getAll`). Fine for the handful of sounds a player keeps; a feature that
  stored many large files would need a key-only read first.
- **The shared list sets its own `color-scheme`** (`--sa-ui-scheme`), because the Audio window sets none: its scrollbar must
  follow the theme wherever the list is placed. The selected tab of the Audio window keeps the accent under the mouse
  (`.navItemActive:hover`), as in the Graphics window; the plain hover surface used to cover it, light text on a light row.
- **A change to `StoredItemList.module.scss` is checked in both windows** (Session Logs and Audio > Files).

---

## Tests

- `features/storedFiles/*.test.ts`: the format, estimate and download helpers.
- `components/StoredItemList.test.tsx`, `StorageUsage.test.tsx`: the shared pieces.
- `features/audio/audio-asset-store.test.ts` (on `src/testing/fakeIndexedDb.ts`, which cannot hold a real Blob, so a plain
  `{name, type, size}` object stands in for the file), `audio-asset-usage.test.ts`, `audio-asset-files.test.ts`,
  `audio-beep.test.ts` (play, forget, play again).
- `hooks/useAudioFiles.test.tsx`, `components/AudioFilesTab.test.tsx`, `components/AudioSettingsModal.test.tsx` (Files tab block).
- `components/SessionLogsModal.test.tsx` and `hooks/useSessionLogs.test.tsx` run unchanged against the shared pieces.
- Real browser, local dev stack only: `Shattered-AI/tools/browser-test/stored-files-check.mjs` (list, download bytes, refusal,
  confirm and delete, reload, Save, theme switch, minimum window) and `session-logs-check.mjs` for the logger. The theme audit
  surface is `audio-files` in `lib/theme-surfaces.mjs`.

---

## For players

Game → Settings → Audio… has a **Files** tab. It lists the sound files you chose on the Sounds tab (for the default beep or for
an inclusion rule). For each file you see its name, size, the date you added it and whether a sound uses it, and at the top how
much space they take. The files stay in this browser on this device; nothing is uploaded.

- **Play** plays the file so you can hear it.
- **Download** saves a copy of the file to your computer.
- **Delete** removes the file from this browser, after asking you to confirm. It cannot be undone, and it takes effect at once:
  it is not part of the window's Save and Cancel.

If the default sound or one of your rules still uses a file, it cannot be deleted. The tab tells you where it is used; change
that sound on the Sounds or Inclusions tab (and Save), then come back and delete it.
