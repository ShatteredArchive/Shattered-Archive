# Scope: A window to see and manage the assets the client keeps in the browser's IndexedDB

Item: item.md · Type: proposal · Scoped against: feature/Autopilot-and-more @ 31d5545d · Date: 2026-12-15
Data classification of this work: personal (the stores hold player-written text, character equipment and uploaded files; rules: docs/standards/data-classification.md, DRAFT: owner has not confirmed it)

## What the work is

The web game client keeps several kinds of data in the browser's IndexedDB so features can use it later. There is no single place where a player can
see what is stored or manage it. The owner wants a UI for that, with user-uploaded sounds and, soon, the session logs of
`2026-12-15_client-side-session-logger-in-settings` as the named examples.

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| `apps/game-client` (web client) | The new window, its menu entry, and a way for each feature's store to be listed | new + change | Settings modals are mounted by `src/components/MainMenuBar.tsx:375-378`; menu state lives in `src/hooks/useMainMenuBar.ts` |
| Uploaded sounds | The owner's first example. Stored as `{id, name, mime, blob, createdAt}` in database `sa_audio_assets_v1`, store `assets`; written from the Audio settings (not Accessibility, as the item words it) | change (list, delete) | `src/features/audio/audio-asset-store.ts:2-12,55-96`; callers `src/components/AudioSettingsModal.tsx:15,67,115`; reader `src/features/audio/audio-beep.ts:141` |
| Library (parchment, notes, books) | Player-written text, per connection, cloud-synced to the account | candidate | `src/features/library/library-store.ts:4-9` (`shatteredArchive.library`, v4, stores `notes`, `books`, `user_notes`); cloud: `src/features/auth/cloudSync.ts:136-150` |
| Equipment | Character equipment state, prefs and profiles, per connection | candidate | `src/features/equipment/equipment-store.ts:18-23` (`shatteredArchive.equipment`, v2) and `equipment-idb.ts:4-7` (same database, v1 opener) |
| Autopilot content and user data | Area cache, class content and the player's saved targets as a key/value store | candidate | `src/features/autoleveling/autoleveling-idb.ts:15-40` (`indexedDbKvStore`); databases `shatteredarchive-maps` / `kv` (`autoleveling-classes.ts:27`, `autoleveling-content.ts:34`) and `shatteredarchive-autoleveling` / `userData` (`autoleveling-user-data.ts:179`) |
| World-map visit data | Another key/value store | candidate | `src/features/worldmap/mine/shared.ts:10-18` (`shatteredarchive-worldmap-mine` / `kv`) |
| Quest bot statistics | Sessions, all-time and per-area stats | candidate | `src/features/plugins/core-plugins/questbot-stats-idb.ts:7-12,50-61` (`shatteredArchive.questbot`, stores `sessions`, `alltime`, `areas`) |
| Session logs (from the logger item) | A kind of asset that will exist, with its own list, delete and download window planned in that item | depends | `.ai-plans/proposed/2026-12-15_client-side-session-logger-in-settings/scope.md` |
| Connection-id migration | Already walks the client's IndexedDB databases by name and has a hand-written fake for tests | reference | `src/features/connection/connectionIdMigration.ts:306-309` (`indexedDB.databases()`), `connectionIdMigration.idb.test.ts` |
| Other apps' IndexedDB (not the game client's origin) | Soulsteel rooms and the device sign-in key store belong to other apps | out | `apps/soulsteel-client/src/storage/soulsteelDb.ts:11-13`; `sdks/sdks-client/src/device-credentials.ts:53-54,105-111` (a non-extractable key; no file under `apps/game-client/src` imports it) |
| Mobile app | Does not use IndexedDB; the item is about the browser | none | no `indexedDB` in `shatteredarchive-mobile/dsl-client/features` (`grep -rli indexeddb`) |
| Docs | A developer doc and in-app help for the window | new | no audio doc exists in `docs/game/`; `docs/game/` holds 17 feature docs, a few of them player guides (`docs/game/.ai-context`) |

## Stakeholders

- **Players of the web client:** see and clear what their browser holds. Clearing a Library or Autopilot store loses written work.
- **The owner:** decides which kinds appear and what each may do.
- **Feature owners (future):** every new feature that stores assets would need to be listed by the window.
- **Cloud-synced data:** Library content is also on the server, so a local delete may be re-downloaded or may delete the cloud copy; this is not determined.
- **Docs and support:** how to use the window, and what each kind of data is.

## Data touched

| Data | Class | Read / Write / Store / Send / Log | Change in handling |
|---|---|---|---|
| Uploaded sound files (any audio the player chose) | Personal (user-provided content; unsure, so the higher class) | Read, Delete, possibly download | New: listed and deletable from one window |
| Library notes and books (player-written, may name characters) | Personal | Read, Delete | New: deletable outside the Library window; cloud copy unaffected or affected: unknown |
| Equipment state (character-identifying) | Personal | Read, Delete | New listing |
| Autopilot saved targets, map cache, quest bot stats, world-map visit data | Personal (gameplay-derived) or Internal (server-served cache) | Read, Delete | New listing; which of these are plain caches is not determined |
| Session logs (from the logger item) | Personal, can hold Restricted if a password were captured | Read, Delete, Download | Handled by that item |
| A device sign-in key (not in this origin today) | Restricted | none | A generic "list every database" window must never show or export it |

## Inputs for sizing

Not sized: that is for a human. Counted facts:

- Apps touched: 1 (`apps/game-client`). Repos: 1. Services and servers: 0.
- IndexedDB databases opened by game-client source: 7 names found (`sa_audio_assets_v1`, `shatteredarchive-maps`, `shatteredarchive-autoleveling`, `shatteredArchive.equipment`, `shatteredArchive.library`, `shatteredArchive.questbot`, `shatteredarchive-worldmap-mine`) from `grep -rn "indexedDB.open\|indexedDbKvStore("` over `apps/game-client/src`. Opening code is written separately in 6 files (`audio-asset-store.ts`, `autoleveling-idb.ts`, `autoleveling-maps-client.ts`, `equipment-store.ts`/`equipment-idb.ts`, `library-store.ts`, `questbot-stats-idb.ts`); only the key/value store is shared (3 call sites plus world-map).
- Object stores across those databases: 13 `createObjectStore` calls in the same search (game-client only; the Soulsteel and device-key ones are other apps).
- Kinds the owner named: 2 (sounds, logs). Kinds found beyond those: 5.
- A store that is already a deletable list: 1 (`audio-asset-store.ts` has save, get, delete; no list function).
- Test files in the audio, library, equipment, Autopilot-idb and quest-bot-idb folders matched by name: 3 (`audio-beep.test.ts`, `audio-runtime.test.ts`, `unsavedChanges.test.ts`); none is named for a store, so test coverage of the stores themselves was not established.
- Existing hand-written IndexedDB fake in tests: 1 (`connectionIdMigration.idb.test.ts`); the repo has no `fake-indexeddb` package.
- Unknowns listed below: 7.

## Dependencies and order

- The session logger item plans its own list, delete and download window. Whether it ships first and is later folded in, or this window comes first, changes where the logger's list lives. That order is for the owner.
- A way for each feature's store to be listed is needed before any window can show it. How features register (or whether the window knows each store by name) is not decided.
- The window's menu entry and modal conventions (window stack, resize) are in place and used by 19 modals (see `game-client-window-stack-and-resize` memory note); not verified again here.

## Risks and unknowns

1. **A deleted asset that is still referenced.** A sound setting points at an upload by id (`audio-settings-store.ts:83-85`, played by `audio-beep.ts:141`). Deleting the file from a manager leaves the setting pointing at nothing; what it should do (play the default, warn, block the delete) is not decided.
2. **Which stores are "assets" and which are working data.** Equipment state, Library text and Autopilot targets are the player's own data that the client re-reads constantly; a delete button on them can lose work. Whether they belong in the window at all is the owner's call.
3. **Cloud-synced content.** Library items are mirrored to the account (`cloudSync.ts:136-150`). Deleting locally may be undone at the next sync, or may delete the cloud copy; the sync's delete behaviour was not read.
4. **Per-connection keying.** Equipment and library rows are keyed by connection id (`.ai-context` of `features/connection`); a listing by database would show ids the player does not know as connections.
5. **Opening databases to list them.** The client's own code opens each database with a fixed version; a generic lister that opens one with another version, or creates an empty one, can block or break the owning feature's upgrade (the migration code notes it "only opens databases that already exist").
6. **Restricted keys in the same browser.** A generic "every database" window could expose a device sign-in key store if it ever shares an origin; today no game-client file uses it.
7. **Browser limits.** Storage size per origin and eviction, and whether sizes can be measured per database in the supported browsers, were not checked.

## Out of scope

- Library, equipment, Autopilot, quest-stats and world-map stores (owner answer: only files the player chose, for now).
- The mobile app's storage (it does not use IndexedDB).
- localStorage and cookies (the item names IndexedDB only).
- Other apps' databases (Soulsteel, MUD Builder, the device key store).
- Changing what the features store or how they sync.

## Decisions for the human

Answered by the owner (2026-12-15):

1. **Kinds listed: only files the player chose** (sounds now, session logs soon). Working data (Library, equipment, Autopilot, quest stats, world-map visits) is out of the first scope, which removes Risks 2 to 4 from it. They stay listed above as candidates for a later item.
2. **Shape: each feature keeps its own list.** This item supplies shared building blocks, not one window that every feature registers with. What those building blocks are (a listing helper, a download helper, the dangling-reference handling of Risk 1, a shared confirm-delete) is not decided and goes to the tech plan.
3. **Order: the logger first**, with its own list, delete and download window; this item follows and absorbs or reuses it.

Consequence recorded: what players first get from this item is a list of their uploaded sounds in the Audio settings, with delete and a rule for a deleted sound that is still in use. It must agree with the logger's window, so the two lists should look and behave alike.

Still open:

1. What the shared building blocks are, and whether the logger's window is refactored onto them after it ships.
2. The dangling-reference rule for a deleted sound (Risk 1): play the default, warn, or refuse the delete.
