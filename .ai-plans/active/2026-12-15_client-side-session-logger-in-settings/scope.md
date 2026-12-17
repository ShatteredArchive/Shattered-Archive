# Scope: Let web and mobile game client users configure and retrieve their own session logs

Item: item.md · Type: proposal · Scoped against: feature/Autopilot-and-more @ 31d5545d (ShatteredArchive); feature/Autopilot-and-more @ 3b1b5ca (shatteredarchive-mobile) · Date: 2026-12-15
Data classification of this work: personal (gameplay logs; rules: docs/standards/data-classification.md, DRAFT: owner has not confirmed it)

## What the work is

Players on the hosted web game client and the mobile game client get a logger setting with three behaviours: log this session, always log,
and download the lines of the capture window (on mobile, the lines in the buffer). Today only the self-hosted game-server can write logs, to
paths set by its operator, so players on the hosted version cannot get their own logs.

Owner input received while scoping (2026-12-15), recorded in `item.md`: the log includes typed commands as well as output; web first, then mobile;
the web store may be IndexedDB with view, manage and download in the web UI; the DSL log viewer might be folded into the main service so its
tooling (replay, download and more) is reused. The viewer fold-in is stated as a "if", so it is scoped below as an option, not a requirement.

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| `apps/game-client` (web client) | Settings UI for the logger; the source of the lines to log or download; browser-side download | new + change | Settings are modals opened from the Game > Settings submenu: `src/components/MainMenuBar.tsx:129-141` (Graphics, Audio, Accessibility modals mounted at `:375-377`). Browser downloads already exist: `src/components/LibraryModal.tsx:320-323`, `src/components/themeCreator/ThemeTransfer.tsx:47-50` |
| Web main output | One candidate for "capture window": the xterm terminal, scrollback 5000 lines | read | `src/hooks/useTerminal.ts:81`; line source `src/features/userScripts/userScriptRuntime.ts` (`processRawEvent`, per `docs/game/chat-panes.md`) |
| Web Chat panel | Other candidate for "capture window": messages kept as module state with no cap | read | `src/features/chat/chat-store.ts` (`appendChatLine`, no cap, per `docs/game/chat-panes.md` step 3) |
| `shatteredarchive-mobile/dsl-client` (separate repo) | Settings screen section for the logger; the buffer to export; share-sheet export | new + change | Settings screen sections: `app/(tabs)/settings.tsx:327-658` (a "Chat" section at `:565`, "Timing Diagnostics" at `:600`). Export-as-text pattern: `settings.tsx:619` ("Share Timing Diagnostics"); `expo-sharing` is configured in `app.json:71`, `expo-file-system/legacy` + `expo-sharing` used in `components/scripts/UserScriptsSection.tsx:5-6` |
| Mobile terminal buffer | The "lines in the buffer": scrollback cap chosen by the user in Settings, mirrored by the connection manager's replay buffer | read | `components/PlayContainer.tsx:72,127-131` (`useLineBuffer`, `setMaxLines(maxScrollbackLines)`); `features/connection/connection-manager.ts:87,135-137,175-177` (`ReplayBuffer`); presets `SCROLLBACK_PRESETS` in `settings.tsx:18-20` |
| Mobile chat store | Chat lines kept in a store capped at 500 messages | read | `features/chat/chat-store.ts:17,34-35` (`MAX_MESSAGES = 500`); empty state reads "No chat captured yet" at `app/(tabs)/chat.tsx:467` |
| `apps/game-server` + `services/services-server` | The existing log writer (reference only). Writes JSONL and text logs of every proxied connection to env-set paths; hides records between SOH characters (password echo) | none, unless the item changes its behaviour | `apps/game-server/src/index.ts:15-29` (main Logger), `:36-54` (sandbox logger), `:273` (client input logged), `:320` (remote output logged); `services/services-server/src/logger-service.ts`; env table `docs/game-server.md:141-149` |
| Web log store (IndexedDB), option from the owner | Holds sessions on the device; a UI to list, view, delete and download them | new | IndexedDB is already used in the web client: `src/features/audio/audio-asset-store.ts:16` (`indexedDB.open`), and per-connection IndexedDB slices are mentioned in `src/features/auth/cloudSync.ts:143`. Mobile (React Native) has no IndexedDB; its stores are AsyncStorage (`background-connection-storage.ts:1`) and the file system (`UserScriptsSection.tsx:5`) |
| DSL log viewer (separate project `C:/Projects/DslLogViewer`, main @ c02929e), option from the owner | Replay, copy and download tooling that could be reused if it moves into the main service | change or move | A Vite + React 19 app, 2820 lines in 5 source files (`dsl-log-viewer/src`: `damageParser.ts` 802, `LogPasteViewer.tsx` 964, `LogPlayback.tsx` 1018, `App.tsx` 36). Two tabs: JSONL Playback and Paste. Exports: plain text, BBCode, HTML, PNG, Copy/Download (`LogPlayback.tsx:902-975`). 7 test files in `dsl-log-viewer/test`. Its documented record format (`README.md`: `type`, `timestamp`, `subtype`, `payload`, ANSI colours) is the format the server writes |
| Deploy of the log viewer | Today a separate service on its own subdomain; moving it changes the edge config | change | `deploy/nginx/edge-subdomains.conf:414-420` (server name and upstream `dsl-log-viewer:5900`); listed in `docs/ports.md`, `docs/agent/services-map.md`, `docs/claude/docker-pinning.md` (found by `grep -rl "dsl-log-viewer"`) |
| `apps/dsl-log-preview` (in this repo) | A VS Code extension that already parses the same JSONL (`src/parseJsonlLog.ts`, `src/ansiToHtml.ts`); related, not necessarily touched | none / reuse | `apps/dsl-log-preview/src` (4 files) |
| Persistence of the setting | Where "always log" and the session toggle are remembered | new | Web: per-feature localStorage stores, e.g. `src/features/chat/chat-settings-store.ts`, `src/features/accessibility/accessibility-settings-store.ts`. Mobile: AsyncStorage with in-memory cache, e.g. `features/connection/background-connection-storage.ts:1,12` |
| Docs | Developer doc and end-user text for the feature | new + change | `docs/game-client.md` (overview, has a Settings/accessibility event section at `:530-539`); `docs/game/` holds per-feature docs (no logging doc exists); mobile `docs/features/` (no logging doc exists); `PRIVACY.md:26-45` |

## Stakeholders

- **Players on the hosted web client and on mobile:** the people who get the setting and the files.
- **The owner:** decides what a log line contains, how long "always log" may grow, and whether `PRIVACY.md` wording changes.
- **Players who share a device or browser:** "always log" keeps gameplay text, which can include other players' names and private tells, on a shared machine.
- **Mobile repo maintainers:** the mobile work is in the separate `shatteredarchive-mobile` repo and ships with its own build and store releases.
- **Docs and support:** end-user help for how to turn it on, where the file goes and how to send it.
- **Self-hosting operators:** unaffected unless the item also changes server logging (see Decisions).

## Data touched

| Data | Class | Read / Write / Store / Send / Log | Change in handling |
|---|---|---|---|
| Game output lines (can name characters, other players, items, locations) | Personal | Read from the client's buffers; Store on the device (for "log session" and "always log"); Write to a downloaded file | New: gameplay text is persisted on the player's own device where today the clients keep it only in memory |
| Commands the player typed (can include a password if the game hides its echo with SOH). The owner chose to include them | Restricted if a password is captured, otherwise Personal | Read, Store, Write | New risk: the server hides password echo with SOH rules (`docs/game-server.md:157`; `apps/game-server/src/index.ts:26-28`). The clients' own handling of SOH was not found; both clients only strip it from speech text (`speech-text.ts:44`, mobile `strip-ansi.ts:42`). Whether a client log can capture a password is Unknown |
| The setting itself (off / session / always) | Internal | Store (device) | New storage key per client |
| The downloaded or shared file | Personal | Write (player's device), Send (only if the player shares it) | New artifact; the clients send nothing to a server |

## Inputs for sizing

Not sized: that is for a human. Counted facts:

- Repos touched: 2 (`ShatteredArchive`, `shatteredarchive-mobile`). Apps touched: `apps/game-client`, `dsl-client`.
- Server-side change implied by the item as written: 0 (the request is about client end users; the game-server logger is only the existing reference).
- Existing settings modals in the web client that the new one would sit beside: 3 (`ls apps/game-client/src/components | grep -c "SettingsModal.tsx"`), with 4 test files among them (`ls components/*SettingsModal*.test.tsx | wc -l`). Mobile Settings screen sections: 16 `SectionHeader` entries (Theme through Diagnostics, `grep -n "SectionHeader title" settings.tsx`).
- Buffers the "download" could read: web terminal 5000 lines (fixed), web chat unlimited, mobile terminal scrollback (user-set, presets in `SCROLLBACK_PRESETS`), mobile chat 500 messages.
- Existing download/share code to reuse: web, 4 call sites of `URL.createObjectURL` (`LibraryModal`, `UserScriptSandboxModal`, `ThemeTransfer`, `autoleveling-user-paths`); mobile, 1 timing-diagnostics export plus 1 scripts export using `expo-sharing`.
- Existing docs for a logging feature in either repo: 0 (`docs/game/`, mobile `docs/features/`).
- New storage keys: at least 1 per client.
- Schema, migration or backfill: none implied.
- Deploy artifacts: none found for client-only work (web client is served as a built bundle; mobile ships through store builds).
- If the log viewer is folded in: 1 more repo moved or retired (`DslLogViewer`), 5 source files and 7 test files to carry over, 1 nginx server block and 1 compose service affected, at least 3 docs that name it. The viewer has no `LICENSE` file in its repo root or app folder (`ls`), so the terms it would be moved under are an Unknown.
- Existing IndexedDB use in the web client: 1 store module found (`audio-asset-store.ts`); no log or session store exists.
- Unknowns listed below: 10.

## Dependencies and order

- The "capture window" meaning must be settled before anything else, because it decides which buffer each client reads (see Decisions).
- Web first, then mobile (owner answer). Mobile and web are independent builds; the shared part is only the setting's wording and file format, so a file the web writes should be readable by the mobile one and by the viewer.
- If the viewer is folded in, that move comes before any web UI that reuses its replay and export code; whether it is part of this item or a separate item the logger depends on is for the owner (see Decisions).
- The viewer's `damageParser.ts` carries game-rule wording measured from server logs (`README.md` "Damage tiers and weapon flags"); the web and mobile combat-compression plugins squelch the same lines and "keep the three in step", so moving the viewer touches a three-way contract.
- The mobile work is blocked only by the mobile repo's own release process; no auth or server dependency was found.
- `docs/standards/data-classification.md` is DRAFT, so the Personal-data handling decisions below depend on the owner confirming it.

## Risks and unknowns

1. **"Capture window" is not a term either codebase uses.** A search for "capture window" / "capture pane" in `apps/game-client/src`, `docs/` and the mobile `dsl-client` found none. Closest matches: the xterm terminal, the Chat panel (the mobile chat tab's empty state says "No chat captured yet", `chat.tsx:467`) and the mobile line buffer. A wrong guess builds the wrong export.
2. **Can a client log capture a password?** Not determined. The server drops records between SOH marks; the clients' handling of the same marks was not located. Restricted data in a file the player may share is the worst case.
3. **Where "log this session" and "always log" write to.** Web: the browser cannot write to a chosen folder without a user prompt per file in most browsers; the options (browser storage, a held-in-memory buffer, a download at session end) were not evaluated. Mobile: app storage with a share action is the existing pattern, but file location was not decided.
4. **Growth limits.** "Always log" has no stated size or age cap; web chat has no cap today (`docs/game/chat-panes.md`). Storage quotas on the web and on a phone were not checked.
5. **Format.** Plain text, ANSI-stripped text, or JSONL like the server's? Whether timestamps and sent commands are included is not stated.
6. **Cross-device sync.** Whether "always log" follows the account across devices (the clients use per-device local settings today) is not stated. Account-synced settings were not examined.
7. **Privacy statement.** `PRIVACY.md:42` says data is stored locally by default and lists gameplay logs; whether new wording is needed when the app itself stores logs on a device was not decided. Callers or tests of the buffers that would need to keep working were not enumerated.

8. **IndexedDB fit** ("depending on performance and game size", owner): write rate while connected, session size, browser storage quota and eviction (browsers may clear a site's storage under pressure), and private-browsing behaviour were not measured. A busy fight produces many short writes; how they are batched is open. Not tested.
9. **The mobile store.** IndexedDB is not available in the mobile app, so the mobile equivalent (file in app storage, or AsyncStorage) and whether a list/view/manage UI is wanted there are not stated.
10. **Viewer fold-in.** Licence of the viewer, who else uses the deployed viewer subdomain, whether the standalone service stays up, and how the viewer's paste tab (copy-paste of logs from other clients) fits a main-service page were not determined. Whether `apps/dsl-log-preview` should share the parser was not looked at.

Wrong assumptions break: exporting the wrong buffer (item not met), writing a password into a shareable file (data exposure), or unbounded storage growth on a phone or browser.

## Out of scope

- Changes to the self-hosted game-server's logging or its env settings.
- Server-side retrieval of logs for hosted users (the item says retrieval is by the client).
- Uploading, emailing or otherwise sending logs anywhere; log search or viewing inside the client.
- Retention or deletion of the hosted server's own logs.
- Other client apps (auth, mud-builder, scrum-poker and so on).

## Decisions for the human

Answered by the owner (2026-12-15):

- Client logs include the commands the player typed as well as the game's output. Consequence: keeping hidden password input out of the file becomes a requirement that this scope cannot yet say how to meet (Risk 2).
- Web client first, then mobile.
- Web storage may be IndexedDB, with view, manage and download in the web UI (depending on performance and game size).
- Moving the DSL log viewer into the main service is a separate item that this one depends on. This item ships list, delete and download in the web UI; replay arrives with the viewer move. The viewer rows under Affected areas are therefore context and a dependency, not work in this item. The separate item does not exist yet.
- "Always log" is per device, not synced with the account (this settles Risk 6).

Still open:

1. **What is the "capture window"?** The owner chose to describe it another way, so it stays open. The candidates found in the code:
   - The main terminal output: web reads the xterm scrollback (5000 lines), mobile reads the line buffer. Matches "lines in the buffer" on mobile.
   - The Chat panel: web reads an unbounded chat store, mobile reads 500 messages. Only channel lines are included.
   - Both, as separate choices: two exports, more settings, and the file contents differ.
   - Note: if the web logger records the whole session into IndexedDB, "download the capture window" may no longer need a window at all (the session log replaces it); only mobile's buffer export would remain. That is the owner's call.
2. **Where does "always log" keep its data on mobile, and is a cap on size or age wanted on either client?**

