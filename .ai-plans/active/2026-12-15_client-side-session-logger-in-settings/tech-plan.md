# Tech plan: Let web and mobile game client users configure and retrieve their own session logs

Item: item.md · Scope: scope.md · Planned against: feature/Autopilot-and-more @ 31d5545d (ShatteredArchive), @ 3b1b5ca (shatteredarchive-mobile) · Date: 2026-12-15
Standards: docs/standards/typescript.md (formatting and lint, naming and layout, types, errors, async and state, security-sensitive code, testing; mobile section), docs/standards/scss.md (formatting, naming and layout, colours that follow a theme) · Data classification: personal (gameplay text; this document holds no values)
Edge-case catalog: persisted-settings-and-defaults, game-data-privacy, ansi-color-handling, live-stream-views, connection-lifecycle, shared-event-bus, react-component-tests, theming-dark-mode, overlay-layout, test-environments, privacy-compliance, log-tailing, cloud-synced-user-content, web-to-app-port, mobile-screen-insets, client-session-recording (new), shared-workspace-packages (new) · Classifiers added (user-approved 2026-12-15): CLOGREC-01, CLOGREC-02, CLOGREC-03, WSPKG-01

## Goal

A player on the hosted web client can turn on session logging (off, this browser session, or always), see every recorded session in a window under Game > Settings, download one as a JSONL file in the same record shape the game server writes, delete it, and optionally cap the total stored size in KB, MB or GB. A password the game hid is never recorded. After the web part is signed off, the phone app gets the same three modes, a stored-session list with share and delete, and an export of the lines currently in its play buffer.

Decisions that bind this plan (owner answers recorded in scope.md): typed commands are recorded with the game's output; web first, then mobile; web storage is IndexedDB with view, manage and download in the web UI; the DSL log viewer move is a separate item that this one depends on for replay (not part of this plan); "always log" is per device; SohGate moves to `utils-global` and the server, web and phone all use it (the phone, being a separate repo, carries a parity-checked copy); the web download comes from the session list (there is no separate "capture window" download); the store has no limit unless the player sets one.

## Out of scope

- Replay, plain-text, BBCode, HTML and PNG exports, and any viewer: the viewer-move item adds them. This plan downloads JSONL only.
- GMCP records: not requested, high volume, and the viewer ignores them (`DslLogViewer/README.md`).
- Changing the game-server's own logging, its env settings or its log folders.
- Any upload or sync of logs; any server endpoint. The clients send nothing.
- The stored-assets management window (`2026-12-15_manage-local-indexeddb-assets-ui`): it follows this item.
- Log search, filtering and character-name scrubbing inside the client.

## Workflows (before and after)

### W1 — A game session reaches storage (web)     changed by: Phases 2, 3, 4
Before  (`apps/game-client/src/hooks/useGameConnection.ts:76-82` emits `game:remote-server:raw`; `:146-160` is the one physical send point; nothing keeps either after it is shown)
```mermaid
flowchart TD
    A["Socket message arrives (useGameConnection.ts:219)"] --> B["emitServerRaw dispatches game:remote-server:raw (:76)"]
    B --> C["UserScriptRuntime shows it in the terminal"]
    D["Player or script sends a command"] --> E["sendTelnetData writes to the socket (:146)"]
    E --> F["shatteredarchive:command-sent dispatched (:156)"]
    C --> G["Text exists only in the xterm scrollback of 5000 lines"]
    F --> H["Nothing keeps the sent command"]
```
After  (new steps marked NEW)
```mermaid
flowchart TD
    A["Socket message arrives"] --> B["emitServerRaw dispatches game:remote-server:raw"]
    B --> C["UserScriptRuntime shows it in the terminal"]
    B --> R["NEW recorder hears the raw event under its own listener key"]
    D["Player or script sends a command"] --> E["sendTelnetData writes to the socket"]
    E --> F["shatteredarchive:command-sent dispatched"]
    F --> R
    O["game:remote-server:open and close"] --> R
    R --> G{"NEW SohGate: is a hidden-input span open?"}
    G -- "yes" --> X["NEW record dropped, marker dropped"]
    G -- "no" --> Q{"NEW is logging on? always or this session"}
    Q -- "no" --> X2["NEW nothing stored"]
    Q -- "yes" --> P["NEW pending batch in memory, capped"]
    P --> S["NEW flush every second, on page hide, on session end"]
    S --> I["NEW IndexedDB sa_session_logs_v1: chunks and session summary"]
    I --> L{"NEW limit set and exceeded?"}
    L -- "yes" --> E1["NEW delete oldest finished sessions, or stop with a notice if the active one alone is over"]
    L -- "no" --> OK["NEW stored"]
```

### W2 — A player gets their own log     changed by: Phases 4, 5
Before  (hosted player: no way; a self-hoster's server writes files to its own folder, `apps/game-server/src/index.ts:15-29`)
```mermaid
flowchart TD
    A["Hosted player wants their log"] --> B["No setting and no file exists on their side"]
    C["Self-hosted operator"] --> D["game-server writes JSONL to LOG_FILE_PATH folders"]
```
After
```mermaid
flowchart TD
    A["Player opens Game, Settings, Session Logs"] --> B["NEW window: mode Off, This session, Always"]
    B --> C["NEW optional size limit with KB, MB or GB"]
    B --> D["NEW list of stored sessions with status and size"]
    D --> E["NEW Download writes a .jsonl file in the server's record shape"]
    D --> F["NEW Delete asks first, then removes the session"]
    D --> G["NEW the session being written cannot be deleted while recording"]
```

### W3 — Where the hidden-input rule lives     changed by: Phases 1, 2, 4, 7
Before  (`services/services-server/src/logger-service.ts:185-238` holds SohGate inside the winston logger package; the clients have no equivalent)
```mermaid
flowchart TD
    A["game-server Logger"] --> B["SohGate in logger-service.ts"]
    C["Web client"] --> D["no hidden-input rule"]
    E["Phone app"] --> D
```
After
```mermaid
flowchart TD
    A["NEW utils-global soh-gate.ts, pure and ESM"] --> B["services-server Logger imports it, CHANGED"]
    A --> C["NEW web recorder imports it"]
    A --> D["NEW parity script writes a checked copy into the phone repo"]
    D --> E["NEW phone recorder uses the copy"]
```

### W4 — A phone session reaches storage and the buffer reaches the player     changed by: Phases 7, 8, 9
Before  (`dsl-client/features/connection/connection-manager.ts:249-295` handles socket events; `:392-401` is the physical send; `:175-178` returns the retained lines; nothing is stored beyond the in-memory `ReplayBuffer`)
```mermaid
flowchart TD
    A["TelnetSocket event line or partial"] --> B["routeTextEvent to engine and replay buffer (:273-277)"]
    C["sendToSocket then noteSent (:392-401)"] --> D["command-sent event only"]
    B --> E["Lines kept in memory up to the scrollback setting"]
```
After
```mermaid
flowchart TD
    A["TelnetSocket event line or final partial"] --> B["routeTextEvent as before"]
    A --> R["NEW recorder.onRaw before routing"]
    C["noteSent"] --> D["command-sent event as before"]
    C --> R2["NEW recorder.onCommand"]
    R --> G["NEW SohGate copy then mode and limit"]
    R2 --> G
    G --> F["NEW chunk files in app storage, one folder per session"]
    H["NEW Settings row Export play buffer"] --> I["NEW getOutputSnapshot lines shared as a file"]
    J["NEW Settings list"] --> K["NEW Share or Delete a stored session"]
```

## Standards applied

- **TypeScript** (`docs/standards/typescript.md`): new feature code is camelCase modules under `features/sessionLog/`, co-located tests; unknown payloads are narrowed from `unknown`, no new `any`; storage reads and writes `try`/`catch`, fall back, never throw into the UI, and a swallowed failure logs one fixed `console.warn` with no game text, names or settings values; every subscription returns its unsubscribe and tests prove nothing is delivered after unmount or stop; no log, `console` call or request ever carries game text. The mobile section applies to the phone (kebab-case modules, `__tests__/*-test.ts(x)`).
- **SCSS** (`docs/standards/scss.md`): one module `styles/SessionLogsModal.module.scss`, palette variables at the top with `color-scheme: dark`, colours as `var(--sa-ui-<token>, <literal>)` with the literal as fallback, no theme names in the stylesheet.
- **Undecided categories**: none needed. The security-sensitive-code decisions (never log game text, validate input) are applied to client storage as written.
- **Repo-wide**: pnpm via Corepack, `--frozen-lockfile` in scripts and Dockerfiles; no new third-party dependency (the fake IndexedDB for tests is hand-written, as `connectionIdMigration.idb.test.ts` does).

## Edit map

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| `utils/utils-global/package.json` | 1-10 | `"main": "dist/index.js"` | add `"type": "module"` and `"types": "dist/index.d.ts"` (the format of copilot-core and shattered-maps-core) | 1 |
| `utils/utils-global/tsconfig.json` | 5-11 | `"module": "NodeNext"` | add `"types": []` so no ambient Node or DOM types leak into shipped code (as `services/copilot-core/tsconfig.json`) | 1 |
| `utils/utils-global/src/index.ts` | 8 | `export * from './strip-ansi';` | `.js` extension on the existing export; add `export * from './soh-gate.js'` and `'./session-log-records.js'` | 1, 2 |
| `utils/utils-global/src/soh-gate.ts` | new | `SohGate`, `SOH_MAX_SUPPRESS_MS`, `containsSoh` | the class moved from `logger-service.ts:141-238`, with `containsSoh` handling a string, a `Uint8Array` (a Buffer is one) and `{data}` / `{text}` records, no Node types | 1 |
| `utils/utils-global/src/soh-gate.test.ts`, `soh-gate.cases.json` | new | `describe('SohGate')` | the cases of `logger-service.test.ts:212-310` moved, plus Uint8Array and record payloads; the cases file is the shared fixture for the phone | 1 |
| `utils/utils-global/src/session-log-records.ts` | new | `buildRawRecord`, `buildInputRecord`, `buildSessionStartRecord`, `buildSessionEndRecord`, `toJsonlLine`, `recordBytes` | pure record shapes equal to the server's JSONL (`logger-service.ts:351-357`: `type`, `subtype`, `level`, `timestamp`, `payload`) | 2 |
| `utils/utils-global/src/session-log-records.test.ts`, `session-log-records.cases.json` | new | `describe('session log records')` | each builder against a literal expected line; the cases file is shared with the phone | 2 |
| `utils/utils-global/.ai-context`, `src/.ai-context` | whole | "shared utility functions" | record: ESM, pure, SohGate, records, who imports it | 1, 2, 6 |
| `services/services-server/src/logger-service.ts` | 141-238 | the comment above `function containsSoh` … `export class SohGate` (:185) | remove; `import { SohGate, SOH_MAX_SUPPRESS_MS } from '@shatteredarchive/utils-global'` and re-export both so existing imports keep working | 1 |
| `services/services-server/src/logger-service.ts` | 260 | `this.sohGate = new SohGate({` | unchanged call; default `containsSoh` now the shared one | 1 |
| `services/services-server/src/__tests__/logger-service.test.ts` | 114, 212-310, 312+ | `import { Logger, SohGate }`, `describe('SOH gate (SohGate)'`, `describe('Logger SOH wiring'` | gate cases moved out; the Logger wiring cases stay and must still pass | 1 |
| `services/services-server/package.json` | 13-14 | `"@shatteredarchive/types-server": "workspace:*"` | add `"@shatteredarchive/utils-global": "workspace:*"` | 1 |
| `pnpm-lock.yaml` | 760-764 | `services/services-server:` importer | refreshed by `pnpm install` (never hand-edited) | 1 |
| `jest.config.cjs` | 93-95 | server project `moduleNameMapper` | add `'^@shatteredarchive/utils-global$': '<rootDir>/utils/utils-global/src/index.ts'` | 1 |
| `docs/game-server.md` | 157-163 | "SOH gate … `SohGate` in `services/services-server/src/logger-service.ts`" | point to `utils/utils-global/src/soh-gate.ts` | 1 |
| `apps/game-client/src/features/sessionLog/sessionLogRecorder.ts` | new | `class SessionLogRecorder` | the pure state machine: modes, one gate per session, batching, limit, notices; store, clock and timers injected | 2 |
| `.../sessionLog/sessionLogRecorder.test.ts` | new | `describe('SessionLogRecorder')` | see Phase 2 | 2 |
| `.../sessionLog/sessionLogStore.ts` | new | `indexedDbSessionLogStore`, `memorySessionLogStore` | database `sa_session_logs_v1`, stores `sessions` and `chunks` (model: `features/audio/audio-asset-store.ts:2-53`) | 3 |
| `.../sessionLog/sessionLogFile.ts` | new | `buildSessionBlob`, `sessionFileName` | JSONL download built chunk by chunk; file name from the start time and the target, sanitised | 3 |
| `apps/game-client/src/testing/fakeIndexedDb.ts` | new | `installFakeIndexedDb` | hand-written fake (open, upgrade, transactions, get, put, delete, getAll, cursor, key ranges, error injection) | 3 |
| `.../sessionLog/sessionLogSettings.ts` | new | `getSessionLogSettings`, `setSessionLogSettings`, `subscribeSessionLogSettings` | `always` and `limitBytes` in localStorage (`shatteredarchive.sessionLog.settings.v1`), "this session" in sessionStorage; one write funnel (model: `features/accessibility/accessibility-settings-store.ts:22-106`) | 4 |
| `.../sessionLog/sessionLogRuntime.ts` | new | `startSessionLog` | builds the recorder, subscribes with keys `sessionLog::<event>`, `pagehide` and `visibilitychange`, settings changes; idempotent | 4 |
| `apps/game-client/src/main.tsx` | 38-39 | `void connectionIdMigrationReady.then(() => { migrateHighContrastPreference();` | call `startSessionLog()` after the migration, before render | 4 |
| `apps/game-client/src/hooks/useSessionLogs.ts` | new | `useSessionLogs` | list, refresh on recorder events, download, delete, status | 5 |
| `apps/game-client/src/components/SessionLogsModal.tsx` | new | `SessionLogsModal` | the window (model: `AccessibilitySettingsModal.tsx:48-65` for `useWindowLayer` and `useResizableModal`) | 5 |
| `apps/game-client/src/styles/SessionLogsModal.module.scss` | new | `.backdrop`, `.modal` | tokens with literal fallbacks (model: `AudioSettingsModal.module.scss`) | 5 |
| `apps/game-client/src/components/MainMenuBar.tsx` | 140-142, 375-378 | `Accessibility…`, `<AccessibilitySettingsModal` | add the `Session Logs…` item and mount the window | 5 |
| `apps/game-client/src/hooks/useMainMenuBar.ts` | 16-19, 62-68, 99-101 | `isAccessibilityModalOpen` | add `isSessionLogsModalOpen`, open and close, and return them | 5 |
| `apps/game-client/src/components/MainMenuBar.settings.test.tsx` | 86-97 | `Accessibility… closes the menu and shows` | one test in the same style for `Session Logs…` | 5 |
| `docs/game/session-logs.md` | new | — | developer doc with a "For players" section | 6 |
| `docs/game-client.md` | 253-270, 384-418 | `game:remote-server:raw`, `shatteredarchive:write-terminal` | link the feature; document `shatteredarchive:command-sent`, which no section describes | 6 |
| `docs/game/.ai-context`, `apps/game-client/src/features/sessionLog/.ai-context`, `components/.annotated`, `hooks/.annotated` | whole | — | index entries (context the code cannot tell) | 6 |
| `PRIVACY.md` | 40-45 | `## Data Storage` | say the client can keep a local session log on the player's device and sends none of it | 6 |
| `deploy/privacy.html` | 705-713, 556+ | `<h3>Game and Web clients</h3>`, `Cookies and local storage` | the same statement; add the storage entries to the local-storage table | 6 |
| `docs/standards/edge-cases/client-session-recording.md`, `shared-workspace-packages.md`, `README.md` | whole | — | already written and indexed in this planning step | 0 |
| `C:/Projects/Shattered-AI/tools/browser-test/theme-check.mjs` (sibling repo) | surface list | "opens 25 windows" (`docs/themes/gotchas.md:317`) | add the Session Logs window so the theme audit covers it (TH-09) | 5 |
| `scripts/check-soh-parity.mjs`, `scripts/check-soh-parity.test.mjs`, `package.json` (`test:guards`, `check:soh-parity`) | new | model `scripts/check-locator-parity.mjs` | writes and checks the phone's copies of `soh-gate.ts`, `session-log-records.ts` and both cases files | 7 |
| `shatteredarchive-mobile/dsl-client/features/session-log/` | new | `soh-gate.ts`, `session-log-records.ts` (copies), `session-log-recorder.ts`, `session-log-settings-storage.ts`, `session-log-store.ts`, `session-log-export.ts` | phone recorder, settings (AsyncStorage cache), file store, export | 7, 8 |
| `dsl-client/features/connection/connection-manager.ts` | 245-295, 311-320, 392-401 | `if (replaced) this.endSession();`, `case 'line':`, `disconnect(): void`, `private noteSent` | recorder calls at connect, line, close, disconnect and the physical send | 8 |
| `dsl-client/features/book-editor/import-export.ts` | 14-25 | `export async function exportAsFile` | a sibling helper that shares a file with a chosen extension and MIME type (the existing one writes `.txt` only) | 8 |
| `dsl-client/components/session-log/SessionLogSection.tsx` | new | `SessionLogSection` | the Settings section (model: `settings.tsx:600-646` Timing Diagnostics rows) | 9 |
| `dsl-client/app/(tabs)/settings.tsx` | 589, 599-600 | `<SectionHeader title="Background Connection" />`, `{/* ── Timing Diagnostics` | mount the section between the end of the Background Connection card and line 599 | 9 |
| mobile `docs/features/session-logs.md`, `docs/reference/mobile.md`, `CLAUDE.md` layout, folder indexes | new / whole | — | phone docs | 9 |

## Edge cases

Catalog rows (every classifier of every picked file is a row or listed under "not applicable").

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| C1 | SETTINGS-01 | the settings object is saved as `{...defaults, ...saved}` | only values that differ from the defaults are stored: no key for mode Off, none for "no limit" | Phase 4 test: saving defaults writes nothing; a changed default is read after reload |
| C2 | SETTINGS-02 | "same as default" for `limitBytes` and the mode | strict equality: `0`, `'0'` and `null` are different; only `undefined` is "no limit" | Phase 4 unit tests per type |
| C3 | SETTINGS-03 | the recorder keeps its own copy of the settings | after a reset or a mode change the recorder follows a fresh `{...defaults, ...stored}`, with no reload | Phase 4 test: change mode while running, reset, assert the recorder state equals the stored one |
| C4 | SETTINGS-04 | more than one route can write the settings: the window, "this session", a second tab, the recorder's own notice | one write funnel `setSessionLogSettings`; a second tab's change arrives through the `storage` event and goes through the same normaliser | Phase 4 test per route |
| C5 | SETTINGS-07 | session summaries are updated as chunks are appended | the update spreads the stored summary and changes only counters, so a field added later is kept | Phase 3 test: add an unknown field to a stored summary, append, assert it survives |
| C6 | SETTINGS-09 | the session list is editable rows | rows are keyed by session id, never by a value the player edits | Phase 5 test: delete one row, assert the others are not rebuilt |
| C7 | PRIVNAME-01 | game text with names leaves the store: fixtures, docs, screenshots | fixtures and showcase shots use codenames only; a test scans the committed fixtures for the registered test names | Phase 6 scan, Phase 5 and 6 screenshots |
| C8 | ANSI-01 | coloured game text is stored | the raw text is stored untouched; nothing is converted, so nothing is lost | Phase 2 test: a record keeps `\u001b[1;31m` byte for byte |
| C9 | ANSI-02 | BEL and OSC sequences in game text | stored raw, BEL included; no stripping on write or on download | Phase 2 test: `ESC]0;Title BEL` survives the round trip |
| C10 | LIVESTRM-01 | the recorder collects an endless stream in memory | the pending batch has a fixed maximum (records and bytes) and flushes when it is reached; listeners are removed on stop | Phase 2 test: push past the cap, assert a flush; Phase 4 test: after stop no listener remains and nothing is stored |
| C11 | CONNLIFE-01 | late or duplicate close events: `cleanupSocket` and `emitServerClose` both fire for one drop (`useGameConnection.ts:102-112,120-140`) | ending a session is idempotent; an end for a session that already ended does nothing | Phase 2 test: two closes, one end record |
| C12 | CONNLIFE-02 | the gate state and "started mid-connection" are learned during a session | both reset at the session's end and at the next open | Phase 2 test: SOH opened and never closed, session ends, next session's first record is stored |
| C13 | CONNLIFE-03 | host and port of the session | taken from the open event's payload at the moment it fires, not from state read later | Phase 4 test: change the connection id after the open and assert the stored target is the opened one |
| C14 | EVENTBUS-01 | the recorder listens to events the app already listens to | keys `sessionLog::game:remote-server:raw` and so on; a default-key listener registered before and after still receives each event | Phase 4 test per event name; disposing leaves the app listener working |
| C15 | EVENTBUS-02 | one event feeding a stateful consumer | exactly one recorder instance feeds the store; `startSessionLog()` called twice (StrictMode, hot reload) still yields one | Phase 4 test: start twice, dispatch once, one record |
| C16 | RTEST-01 | the window's open state | asserted through rendered text, roles and attributes, not a CSS-module class | Phase 5 tests |
| C17 | RTEST-02 | the menu and window harness stubs | spies are reached through a handle object; the menu test drives the real window as the neighbouring tests do | Phase 5 test in `MainMenuBar.settings.test.tsx` |
| C18 | TH-01 | the session list can overflow | scrollbar follows the theme (`color-scheme` on the root) | Phase 5 screenshot with enough sessions, each theme in the audit |
| C19 | TH-02 | a select (unit), a number input, radios | native controls follow the theme | Phase 5 screenshot with each control |
| C20 | TH-03 | every interactive state | hover, focus-visible, active and disabled styled for each theme; text meets AA | Phase 5 computed-style test and screenshot |
| C21 | TH-04 | the limit input | placeholder, selection and caret legible | Phase 5 screenshot with a focused empty input |
| C22 | TH-05 | a theme change while the window is open | the window updates with no reload | Phase 5 Playwright step switching the theme with the window mounted |
| C23 | TH-08 | the lightest theme | hover, focus and selected states differ from rest | Phase 5 screenshots on the lightest theme |
| C24 | TH-09 | a new window must be on the all-surfaces audit list | the Session Logs window is added to `theme-check.mjs` and the audit passes | Phase 5 (sibling repo edit and run) |
| C25 | TH-10 | text and its fill | both from tokens, or both fixed | Phase 5 search of the stylesheet for a themed text colour next to a literal fill |
| C26 | OVERLAY-01 | the modal on the smallest window the app allows | height limit inside the viewport, the list scrolls, the last control is reachable | Phase 5 screenshots at the smallest size, top and scrolled to the end |
| C27 | TESTENV-01 | the browser check opens the client | it targets only the local dev stack; origins printed and refused otherwise | Phase 5 and 6 script header |
| C28 | TESTENV-02 | fixtures | synthetic: codenames, no machine names | Phase 6 scan |
| C29 | TESTENV-03 | the check needs a game connection | it connects to the local Simulacrum or a fake server that records what is sent, never the production game, and reads the host and port fields back before connecting | Phase 5 and 6 script |
| C30 | PRIVACY-01 | the privacy statements | `PRIVACY.md`, `deploy/privacy.html` and the in-window text agree with what is stored | Phase 6 read-through against the data inventory below |
| C31 | CLOGREC-01 | typed commands are recorded | the shared SohGate guards both sources of a session; markers are never stored; 5-minute self-heal; reset at session end | Phase 2 and 4 tests: password between two SOH records is not stored, in both the unit and the event-wired test |
| C32 | CLOGREC-02 | a failed write or a limit | stop with a notice and keep what is stored; delete finished sessions oldest first; never the active one | Phase 2 and 3 tests with a store double that throws a quota error |
| C33 | CLOGREC-03 | batched writes | flush on `pagehide` and `visibilitychange` hidden and at session end; a session with no end marker is listed as interrupted | Phase 4 test (page hide) and Phase 3 test (interrupted status) |
| C34 | WSPKG-01 | `utils-global` gets its first consumers | ESM; every Dockerfile that builds a consumer builds it first; frozen lockfile passes; server jest maps it; a Vite bundle contains the import | Phase 1 (Node side) and Phase 4 (browser bundle) |
| C35 | PORT-01 | the phone listens to `command-sent` and the lines of its socket | list each event or call the phone's recorder depends on and its phone-side producer | Phase 8 table and test per producer |
| C36 | PORT-02 | the phone's settings load from AsyncStorage | writes refused with a visible notice until the load has succeeded; a failed load is not "off" | Phase 7 test with a delayed and a failing read |
| C37 | PORT-04 | `soh-gate.ts` and `session-log-records.ts` are copied to the phone | one cases file per module in both repos, run by both test suites, and a script check that fails when the copies differ | Phase 7 |
| C38 | PORT-05 | web behaviour carried to the phone by hand | a table of every web behaviour (modes, limit, interrupted, notice, flush) with its phone test | Phase 9 |
| C39 | TESTENV-04 | the phone check needs the emulator | only `emulator-5554`; the checks that need a physical device are listed as not run with an owner | Phase 9 |

Plan-specific cases (classifier `-`):

| Id | Condition | Required behaviour | Covered by |
|---|---|---|---|
| E1 | IndexedDB is missing or refuses to open (private browsing in some browsers, a blocked database) | the window says logging is unavailable and why; the modes are disabled; no exception reaches the UI; nothing is recorded | Phase 3 and 5 tests with a store whose open fails |
| E2 | the player turns logging on while a connection is open | a session starts at once, marked started mid-connection, using the last open event's target; the gate has been tracking the whole time, so a password prompt already in progress is not recorded | Phase 2 and 4 tests |
| E3 | the player turns logging off while recording | pending records flush, the session gets an end record (reason: logging turned off), recording stops | Phase 2 test |
| E4 | two tabs both record | each connection is its own session; summaries carry a last-write time; a session with no end marker and no write for 2 minutes shows as interrupted, one still being written shows as recording | Phase 3 test with a double clock |
| E5 | a very long single chunk or a burst | the pending batch splits by bytes as well as by records; a chunk larger than the limit is still stored if the active session alone fits | Phase 2 test |
| E6 | limit input: empty, zero, negative, decimal, huge, text | parsed strictly: empty means no limit; zero or negative is refused with a message; decimals allowed down to one byte; values over the browser's quota are accepted but flagged; text is refused. KB, MB, GB mean 1024, 1024^2, 1024^3 bytes | Phase 4 unit tests |
| E7 | the new limit is below what is stored | the window says how many finished sessions would be deleted and asks first; confirming deletes oldest first; cancelling changes nothing | Phase 5 test |
| E8 | delete is pressed on the session being recorded | refused, with the reason; the player turns logging off first | Phase 5 test |
| E9 | download of a long session | the file is built from the stored chunks one at a time into Blob parts, never one concatenated string; the file name has no characters a file system rejects | Phase 3 test |
| E10 | a second tab changes the mode | this tab's recorder follows through the `storage` event | Phase 4 test |
| E11 | the database upgrade is blocked by another tab holding an old version | opening reports it; the recorder retries once on the next flush, the window shows "waiting for another tab" | Phase 3 test |
| E12 | scripts and Autopilot send commands | they are recorded like typed ones, because `command-sent` is the single physical send point (`useGameConnection.ts:153-156`); the doc says so | Phase 4 test |
| E13 | a record's timestamp | taken from the event's `receivedTimestamp` for output, from the injected clock for commands | Phase 2 test |
| E14 | storage estimate unavailable (`navigator.storage.estimate` missing) | the usage line is hidden, nothing fails | Phase 5 test |
| E15 | the phone app is closed or killed while recording | chunk files already written stay; the session has no end marker and shows as interrupted | Phase 8 test |
| E16 | the phone's "this session" | lives in memory only and ends when the app process ends | Phase 7 test |
| E17 | the phone buffer export on an empty buffer | the row is disabled, with the reason | Phase 9 test |

Classifiers not applicable (reasons):

- SETTINGS-05: nothing rewrites existing stored data on start; interrupted status is computed when the list is read.
- SETTINGS-06: no list is seeded from defaults.
- SETTINGS-08: the list is shown in storage order (newest first) and the player never reorders it.
- CONNLIFE-04: the recorder records the connection, not a character in the game; it sends nothing.
- LOGTAIL-01, -02, -03: nothing tails a log file; the recorder writes its own store.
- PRIVACY-02: no new native dependency (`expo-file-system` and `expo-sharing` are already in the phone app); confirmed again at Phase 8 by comparing the merged manifest.
- PRIVACY-03: no SDK is added.
- CLOUDSYNC-01 to -04: logs are not synced (owner answer: per device).
- PORT-03: no character identity is cached or used.
- TH-06, TH-07, TH-11, TH-12: no new token layer, no hard-coded colour rewrite, no island, no theme editor.
- OVERLAY-02: the window is rendered beside the other settings windows (`MainMenuBar.tsx:375-378`), not portaled.
- INSET-01, -02, -03: the phone work adds a section to the existing Settings screen (which already applies the safe area) and no edge control, rail or typing-driven panel.

## Verification toolbox

Web (ShatteredArchive, from `C:/Projects/ShatteredArchive`; the user runs pnpm in PowerShell, so verify there too):
- Install and lockfile: `pnpm install` once in Phase 1 to refresh `pnpm-lock.yaml`, then `pnpm install --frozen-lockfile`; `pnpm check:manifests`.
- Build order (the Dockerfile order): `pnpm --filter @shatteredarchive/types-global build`, `types-server`, `utils-global`, `utils-server`, `services-server`, `sdks-server`, then `pnpm --filter @shatteredarchive/game-server... build`; browser: `pnpm --filter @shatteredarchive/game-client... build`.
- Docker order check (Phase 1): for each of `deploy/{game-server,mud-builder-server,scrum-poker-server,simulacrum-server,soulsteel-server,web-server}.Dockerfile`, the `utils-global build` line number is below the `services-server build` line number (`grep -n "utils-global build\|services-server build" <file>`).
- Typecheck: `pnpm typecheck` (game-client only; `services-server` and `utils-global` are type-checked by their `build`).
- Lint: `pnpm exec eslint <changed files>` while working; `pnpm lint` at the end of each phase that changes source.
- Tests, filtered output: `pnpm --filter @shatteredarchive/utils-global test 2>&1 | grep -E "Tests:|Test Suites:|FAIL|✕"`, the same for `@shatteredarchive/services-server` and `@shatteredarchive/game-client` (each script runs `--runInBand`; never a hand-run jest). `pnpm test:guards` after the parity script exists.
- Coverage: `pnpm test:coverage` for the touched packages; every new module's branches and error paths are executed.
- Theme: `pnpm check:theme-skins`, `pnpm check:theme-parity`; `C:/Projects/Shattered-AI/tools/browser-test/theme-check.mjs` for the window.
- Docs: `pnpm check:doc-impact` and `node scripts/check-doc-impact.mjs <item folder>` before each sign-off.
- API checks: none (no endpoint is added or changed).
- UI checks: Playwright through `C:/Projects/Shattered-AI/tools/browser-test` against `https://game-client.shatteredarchive.dev/` after the user's stack rebuilds the game-client container (never start or stop a dev server, never kill a process). The game connection is to the local Simulacrum or a fake server (TESTENV-03). Progress shots `screenshots/incremental/phase-NN_<name>.png` (git-ignored); final `screenshots/showcase/showcase_NN_<name>.png` through `saveShowcase`.

Phone (`C:/Projects/shatteredarchive-mobile/dsl-client`; the repo's `CLAUDE.md` is read first):
- Tests: `pnpm test -- --runInBand` (the app's `jest` script; the root repo has no test script); filtered output as above.
- Typecheck: `pnpm exec tsc --noEmit` (the app has no typecheck script); lint: `pnpm lint` (`expo lint`).
- Parity: `node C:/Projects/ShatteredArchive/scripts/check-soh-parity.mjs` (checks; `--write` writes the copies).
- Emulator and device: open `docs/claude/emulator-testing.md` in ShatteredArchive first; `emulator-5554` only; origins on the local dev stack; the one reusable test account; use `node C:/Projects/Shattered-AI/tools/mobile-test/session.mjs up --planned-phase | signin | down --reset`; no credential or token printed or photographed.

## Phases

### [x] Phase 1 — Move SohGate into utils-global and make the server use it
Goal:        the hidden-input rule lives in one pure, ESM workspace package that the server imports; nothing else changes
Depends on:  nothing
Workflow:    W3

Work
- [x] 1.1 `utils/utils-global/package.json:1-10` and `tsconfig.json:5-11`: add `"type": "module"`, `"types"`, and `"types": []` in the compiler options; `src/index.ts:8` gets the `.js` extension.
- [x] 1.2 `utils/utils-global/src/soh-gate.ts` (new): move `containsSoh`, `SOH_MAX_SUPPRESS_MS` and `SohGate` from `logger-service.ts:141-238`; `containsSoh` accepts a string, a `Uint8Array` and `{data}` / `{text}` records (no `Buffer`, no Node types); export from `index.ts`.
- [x] 1.3 `services/services-server/src/logger-service.ts:141-238`: delete the moved code, import and re-export `SohGate` and `SOH_MAX_SUPPRESS_MS`; `:260` stays. `package.json:13-14` gets the dependency; `jest.config.cjs:93-95` gets the server mapper; run `pnpm install` to refresh `pnpm-lock.yaml:760-764`.
- [x] 1.4 Tests: `utils/utils-global/src/soh-gate.test.ts` and `soh-gate.cases.json` hold the moved cases (pair opens and closes, allowlist of event types, unpaired SOH resumes after 5 minutes, a SOH after the limit starts a new span, `endConnection` forgets, per-connection state) plus a `Buffer` payload, a `Uint8Array` payload and `{data}` / `{text}` records; the Logger wiring cases in `logger-service.test.ts:312+` still pass unchanged; edge cases C34 (Node side).
- [x] 1.5 Docker and lockfile proof: the Dockerfile order check for the six images, `pnpm install --frozen-lockfile`, `pnpm check:manifests`, and the build order in the toolbox including `game-server... build`; record each result.
- [x] 1.6 Docs and indexes: `docs/game-server.md:157-163` points at the new file; `utils/utils-global/.ai-context` and `src/.ai-context`, `services/services-server/src/.ai-context` record the move; end-user doc: no user-visible effect (internal move).

Sign-off
- [x] 1.S Exit gate verified and recorded in test-results.md: build (the Dockerfile order) · lint · utils-global and services-server tests green and game-server building (a failing test is fixed now) · coverage of new code · no API or UI check applies · doc-impact 0 unresolved · the After diagram of W3 matches (server half)

State on exit: the server behaves exactly as before; `utils-global` is ESM and has its first consumer; the browser consumption is not yet proven (Phase 4 owns that).

### [x] Phase 2 — Record shapes and the recorder core (pure, not wired)
Goal:        a tested recorder turns game events into server-shaped JSONL records, gated, batched and limited, against an injected store
Depends on:  Phase 1
Workflow:    W1

Work
- [x] 2.1 `utils/utils-global/src/session-log-records.ts` (new): builders and `toJsonlLine` produce exactly the server's shape (`type`, `subtype`, `level`, `timestamp`, `payload`); output records are `game:remote-server:raw` with payload `{type:'raw', data}`; sent text is `game:client:input` with payload the JSON text `{"type":"data","data":"<text>"}`; the target is a `game:client:input` record with `{"type":"connect","host","port"}`; two client-only types `game:client:session:start` and `game:client:session:end` carry the target, `startedMidConnection` and the end reason; `recordBytes` is the UTF-8 length of the line. Exported from `index.ts`.
- [x] 2.2 `apps/game-client/src/features/sessionLog/sessionLogRecorder.ts` (new): `SessionLogRecorder` with `onOpen`, `onRaw`, `onCommand`, `onClose`, `setEnabled`, `setLimit`, `flush`, `onPageHide`; one `SohGate` per session (`shouldDrop` on raw and on sent text, event types `game:remote-server:raw` and `game:client:input`, `endConnection` at the end); the gate sees every event even while logging is off, so turning logging on mid-prompt cannot record a password; pending batch capped by records and bytes; the store, clock and timers are constructor arguments; a failed write or a limit that the active session alone exceeds stops recording and calls the injected `notify`.
- [x] 2.3 Tests: `session-log-records.test.ts` with `session-log-records.cases.json` (each builder against a literal line, raw ANSI and BEL kept byte for byte: C8, C9); `sessionLogRecorder.test.ts` with a controllable clock and an in-memory store double: modes and limits; SOH pair drops the middle (C31), unpaired SOH heals after 5 minutes, reset at end (C12); idempotent end (C11); mid-connection start (E2) and off (E3); batch cap flush (C10, E5); quota error stops with a notice and keeps earlier records (C32); limit deletes oldest finished sessions and never the active one (C32); timestamps (E13).
- [x] 2.4 Docs and indexes: `utils/utils-global/src/.ai-context` entry for the records module; `apps/game-client/src/features/sessionLog/.ai-context` created (why the gate sees events while logging is off; why the active session is never evicted); end-user doc: none yet (the feature is not reachable).

Sign-off
- [x] 2.S Exit gate verified and recorded in test-results.md: build · typecheck · lint · utils-global and game-client tests green · coverage of new code (every branch of the recorder) · no API or UI check · doc-impact 0 unresolved · the After diagram of W1 matches the recorder half

State on exit: the recorder exists and is tested; nothing calls it, so the app behaves as before.

### [x] Phase 3 — The IndexedDB store, the file builder and the fake IndexedDB
Goal:        sessions and chunks persist in `sa_session_logs_v1` and can be listed, read, downloaded as a Blob and deleted, with the same behaviour in memory and in IndexedDB
Depends on:  Phase 2
Workflow:    W1

Work
- [x] 3.1 `apps/game-client/src/testing/fakeIndexedDb.ts` (new): a hand-written fake of the parts used (open with upgrade, transactions, object stores with `keyPath`, get, put, delete, getAll, cursor, `IDBKeyRange.bound`, injectable errors including a quota error and a blocked upgrade).
- [x] 3.2 `.../sessionLog/sessionLogStore.ts` (new): the `SessionLogStore` interface (create a session, append a chunk and update the summary in one transaction, finish, list, read chunks in order, delete a session and its chunks in one transaction, total bytes) with `indexedDbSessionLogStore` (model `audio-asset-store.ts:2-53`) and `memorySessionLogStore`; the summary carries `id`, `host`, `port`, `startedAt`, `endedAt?`, `lastWriteAt`, `records`, `bytes`, `startedMidConnection` and updates by spreading (C5); status (`recording`, `complete`, `interrupted`) is computed on read (E4, C33).
- [x] 3.3 `.../sessionLog/sessionLogFile.ts` (new): `buildSessionBlob` builds Blob parts from the chunks one at a time (E9); `sessionFileName` returns `sa-session-<yyyymmdd-hhmmss>-<host>-<port>.jsonl` with unsafe characters replaced.
- [x] 3.4 Tests: one contract suite run against both stores with `describe.each` (create, append in order, list newest first, delete removes chunks, totals, the unknown-field case C5, interrupted and recording statuses with a double clock E4, a blocked upgrade E11, an open that fails E1, a quota error on append C32); file tests for the blob and the name (E9).
- [x] 3.5 Docs and indexes: `sessionLog/.ai-context` gains the schema and why chunks are separate rows (a session can be longer than one record's practical size, and a delete is one transaction); end-user doc: none yet.

Sign-off
- [x] 3.S Exit gate verified and recorded in test-results.md: build · typecheck · lint · game-client tests green · coverage of the store's success and error paths · no API or UI check · doc-impact 0 unresolved · the After diagram of W1 matches the store half

State on exit: the store works and is tested; the app still does not record.

### [x] Phase 4 — Settings, wiring and the browser proof
Goal:        a player with logging on gets sessions stored from real events, and the production bundle contains the shared package
Depends on:  Phase 3
Workflow:    W1, W3

Work
- [x] 4.1 `.../sessionLog/sessionLogSettings.ts` (new): `always` and `limitBytes` in localStorage key `shatteredarchive.sessionLog.settings.v1`, only the values that differ from the defaults are stored (C1, C2); "this session" in sessionStorage; one write funnel (C4); subscribe, including the `storage` event (E10); limit parsing and units (E6).
- [x] 4.2 `.../sessionLog/sessionLogRuntime.ts` (new): `startSessionLog()` builds the recorder with the IndexedDB store, subscribes with keys `sessionLog::game:remote-server:open`, `...:raw`, `...:close`, `sessionLog::shatteredarchive:command-sent` (C14), flushes on `pagehide` and `visibilitychange` hidden (C33), follows settings changes (C3), shows recorder notices as a local terminal line through `shatteredarchive:write-terminal` (no game text in it), is idempotent (C15), and returns one stop function that removes every listener (C10).
- [x] 4.3 `apps/game-client/src/main.tsx:38-39`: call `startSessionLog()` after `migrateHighContrastPreference()`.
- [x] 4.4 Tests: settings tests per route (C1 to C4, E6, E10); a wiring test that dispatches the real events through `DispatchEvent` against the memory store: open, raw chunks with a SOH pair around a typed password (C31), a command (E12), a close, a second close (C11), enabling mid-connection (E2), a changed connection id after the open (C13), `pagehide` flush (C33), default-key listener before and after (C14), start twice (C15), stop (C10).
- [x] 4.5 amended: see A5. Browser proof (WSPKG-01): `pnpm --filter @shatteredarchive/game-client... build` succeeds and a search of `apps/game-client/dist` finds the SohGate code; record the command and the match count.
- [x] 4.6 Docs and indexes: `sessionLog/.ai-context` gains the event keys and why the gate runs while logging is off; end-user doc: none yet (no window).

Sign-off
- [x] 4.S Exit gate (2026-12-15) verified and recorded in test-results.md: build (including the Vite bundle) · typecheck · lint · game-client tests green · coverage · no API check · doc-impact 0 unresolved · the After diagram of W1 matches the built behaviour

State on exit: recording works for anyone who sets the storage keys by hand; there is no window yet, so the default (off) is the only state a player can reach.

### [x] Phase 5 — The Session Logs window and its menu entry
Goal:        a player reaches the window from Game > Settings, chooses a mode and a limit, and lists, downloads and deletes sessions
Depends on:  Phase 4
Workflow:    W2

Work
- [x] 5.1 `apps/game-client/src/hooks/useSessionLogs.ts` (new): list with status, refresh when the recorder changes, download (a Blob and an anchor with the file name, as `LibraryModal.tsx:320-323`), delete with the active-session refusal (E8), the storage estimate line (E14), the unavailable state (E1).
- [x] 5.2 `apps/game-client/src/components/SessionLogsModal.tsx` and `styles/SessionLogsModal.module.scss` (new): three modes (Off, This browser session, Always), the limit field with a KB/MB/GB select and a "no limit" state, the confirm before a limit deletes sessions (E7), the session list (C6), the in-window help text (what is recorded, that commands are included and password input is not, that nothing leaves the browser, how to share a file with care); `useWindowLayer` and `useResizableModal` with centred growth; tokens with literal fallbacks; height limit and scrolling list (C26).
- [x] 5.3 `MainMenuBar.tsx:140-142` and `:375-378`, `useMainMenuBar.ts:16-19,62-68,99-101`: the `Session Logs…` item and the mounted window.
- [x] 5.4 Tests: `SessionLogsModal.test.tsx` (modes write through the funnel, limit units, confirm and cancel, delete refusal while recording, download called with the right file name and content from the memory store, unavailable storage, empty list, row keys C6, Escape closes through `useWindowLayer`; asserted through text and roles C16); one test in `MainMenuBar.settings.test.tsx` in the style of lines 86-97 (C17); `useMainMenuBar` state test.
- [x] 5.5 (re-run 2026-12-16 after the game-client was rebuilt and recreated with the A7 fix: 22 of 22 checks, list height 320px at the smallest window, rows visible in `phase-05_session-logs-smallest.png`, see test-results.md) first run 2026-12-16 against the rebuilt stack (see test-results.md, 5.5 browser run); one defect found and fixed in the stylesheet (A7), the re-run after the next rebuild closes this box (deferred by the owner, A8). Original: waits on the owner rebuilding the stack (A6). UI check: Playwright against the user's rebuilt stack, connecting to the local Simulacrum or a fake server (C27, C29): open the window; screenshots `phase-05_session-logs-empty.png`, `phase-05_session-logs-recording.png`, `phase-05_session-logs-list.png`, `phase-05_session-logs-smallest.png` (C26), a lightest-theme shot (C23), one with each control and a focused empty limit (C19, C21), and a theme switch with the window open (C22); add the window to `theme-check.mjs` in `Shattered-AI` and run it (C24); search the stylesheet for themed text on a literal fill (C25). Character names in shots are codenames (C7).
- [x] 5.6 Docs and indexes: `components/.annotated`, `hooks/.annotated`, `styles` index if present; end-user help is the in-window text (decided with the owner); the developer doc follows in Phase 6.

Sign-off
- [x] 5.S Exit gate verified and recorded in test-results.md (2026-12-16): build · typecheck · lint · game-client tests green · coverage · UI checks done and shots recorded · doc-impact 0 unresolved · the After diagram of W2 matches the built window

State on exit: the whole web feature works for a player; documentation and privacy text are not written yet.

### [ ] Phase 6 — Web documentation, privacy text and the final checks
Goal:        the web feature is documented for developers and players, the privacy statements agree with what is stored, and every web check is green
Depends on:  Phase 5
Workflow:    W1, W2, W3

Work
- [x] 6.1 `docs/game/session-logs.md` (new): how it is wired (the diagrams of W1 to W3 as built), the record format, the gate, the limit rules, the IndexedDB schema, and a "For players" section in plain language (modes, what is and is not recorded, where the file goes, that a file holds game text and names so share with care); `docs/game-client.md:253-270,384-418` links it and documents `shatteredarchive:command-sent`.
- [x] 6.2 `PRIVACY.md:40-45` and `deploy/privacy.html:706-713,556+`: the client can keep a local session log on the player's device when the player turns it on, nothing is sent, the player deletes it in the window (C30); the data inventory (what, why, where, how long) is written in the doc and the three texts are read against it.
- [x] 6.3 Indexes: `docs/game/.ai-context`, `features/sessionLog/.ai-context` final, `components/.annotated`, `hooks/.annotated`, `deploy/` index if one exists; `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved, each hit updated or recorded as `checked, still accurate`.
- [x] 6.4 Final checks for every touched web package with coverage: `utils-global`, `services-server`, `game-server` build, `game-client` typecheck, lint, tests, `pnpm check:theme-skins`, `pnpm check:theme-parity`, `pnpm check:local-only`, `pnpm check:private-names`, `pnpm test:guards`; a scan of committed fixtures for registered test names (C7, C28).
- [x] 6.5 Final showcase shots through `saveShowcase`: `showcase_01_session-logs-window.png`, `showcase_02_downloaded-session.png` (the file's first lines with codename text), `showcase_03_menu-entry.png`.
- [ ] 6.6 deferred: the owner chose to continue and test later (A8). Owner sign-off of the web part, recorded before Phase 7 starts (the owner may also sign off the whole plan at the end).

Sign-off
- [x] 6.S Exit gate (2026-12-16) verified and recorded in test-results.md: build · typecheck · lint · all tests of the touched packages · coverage · UI check done · doc-impact 0 unresolved · the After diagrams of W1 to W3 match the built behaviour

State on exit: the web feature is complete and documented; the phone app is unchanged.

### [x] Phase 7 — Phone: the shared copies, the parity check and the settings store
Goal:        the phone has the same gate and record builders as the web (proven identical) and a settings store that cannot overwrite before it has loaded
Depends on:  Phase 6 (the owner's web sign-off)
Workflow:    W3, W4

Work
- [x] 7.1 `scripts/check-soh-parity.mjs` and its test (model: `scripts/check-locator-parity.mjs`): writes `features/session-log/soh-gate.ts`, `session-log-records.ts` and both cases files into the phone repo with a header naming the source, and fails when a copy differs; without the phone repo next to this one it says so and passes; `package.json` gets `check:soh-parity` and the test joins `test:guards` (C37).
- [x] 7.2 `dsl-client/features/session-log/session-log-settings-storage.ts` (new): AsyncStorage with a synchronous cache and load / get / save / subscribe (model `features/connection/background-connection-storage.ts:1-60`); `always`, `limitBytes`; "this session" in memory only (E16); writes refused until the load has succeeded and a failed load is not "off" (C36).
- [x] 7.3 `dsl-client/features/session-log/session-log-recorder.ts` (new): the same state machine as the web recorder over the copied gate and builders, with the file store injected; the phone-only differences are listed in a comment.
- [x] 7.4 Tests (`__tests__/session-log-*-test.ts`): the shared cases files run against the copies (C37); settings with a delayed load and a failing read (C36); the recorder cases of Phase 2 that apply (C31, C11, C12, C10, C32).
- [x] 7.5 Docs and indexes: `features/session-log/.ai-context` created; mobile `docs/reference/mobile.md` storage key list; end-user doc: none yet.

Sign-off
- [x] 7.S Exit gate (2026-12-16) verified and recorded in test-results.md: `check-soh-parity` and `test:guards` green · phone tests, typecheck and lint green · coverage of new code · doc-impact 0 unresolved (ShatteredArchive) and the phone's own docs updated · the After diagram of W3 matches

State on exit: the phone code exists and is unreachable from the app; the web app is unchanged.

### [x] Phase 8 — Phone: the file store and the connection wiring
Goal:        a phone session is recorded to chunk files from real socket events, and the buffer can be exported
Depends on:  Phase 7
Workflow:    W4

Work
- [x] 8.1 amended: see A10. Read `dsl-client/features/connection/telnet-socket.ts` and `lookup_docs` for the `expo-file-system/legacy` calls (`writeAsStringAsync`, `readDirectoryAsync`, `deleteAsync`, `getInfoAsync`); record what a `line` event's text holds (terminator or not) and what `final` partials are, because the output record's `data` must reproduce the stream. If the legacy API cannot do what the store needs, stop and ask (deferred: waits on this read).
- [x] 8.2 `dsl-client/features/session-log/session-log-store.ts` (new): one folder per session in the app's document directory, one numbered chunk file per flush (no append is needed) and a `meta.json` rewritten with the summary; list, read in order, delete the folder, total bytes; failures `try`/`catch` and fall back (typescript standard); unknown-field spread (C5).
- [x] 8.3 amended: see A10 (raw text from the socket's `onRaw` tap, not `line` events). `connection-manager.ts:245-295,311-320,392-401`: recorder calls at connect (`onOpen`), for `line` and final `partial` events before `routeTextEvent`, at `close`, at `disconnect()` and at a replaced socket (`if (replaced) this.endSession();`), and in `noteSent` for the physical send; `initialize()` hydrates the settings next to the other `load…()` calls (line 106-111); the PORT-01 table lists each event and its producer (C35).
- [x] 8.4 `dsl-client/features/session-log/session-log-export.ts` and `features/book-editor/import-export.ts:14-25`: a helper that shares a file with a chosen extension and MIME type; `exportPlayBuffer(snapshot)` (the caller passes `getOutputSnapshot()`; colour codes removed, see test-results) writes the snapshot (`connection-manager.ts:175-178`) as text and shares it; a stored session is shared as `.jsonl`.
- [x] 8.5 Tests: store contract against a fake file system; wiring test with a stub socket that emits `connect`, lines with a SOH pair around a password, a command through `noteSent`, a replaced socket, a close (C31, C11, C35); interrupted session after a simulated kill (E15); `exportPlayBuffer` content equals the snapshot and an empty buffer is refused (E17); merged-manifest permission comparison (PRIVACY-02 reason checked: no dependency, `app.json` or lockfile changed in the phone repo, so the merged manifest cannot have gained a permission; no prebuild was run).
- [x] 8.6 Docs and indexes: `features/session-log/.ai-context`, `features/connection/.ai-context` mention; mobile `docs/features/session-logs.md` (developer part).

Sign-off
- [x] 8.S Exit gate verified and recorded in test-results.md (2026-12-16): phone tests, typecheck and lint green · coverage · no UI check yet (no screen) · doc-impact for the phone docs · the After diagram of W4 matches the wiring half

State on exit: recording works behind the settings store (default off); no screen reaches it yet.

### [x] Phase 9 — Phone: the Settings section, documentation and device verification
Goal:        a phone player turns logging on, sees and shares or deletes stored sessions, and exports the play buffer
Depends on:  Phase 8
Workflow:    W4

Work
- [x] 9.1 `dsl-client/components/session-log/SessionLogSection.tsx` (new), the hook `features/session-log/use-session-logs.ts` and `session-log-limit.ts` (new, added by A11) and `app/(tabs)/settings.tsx:589-600`: a "Session Logs" section between Background Connection and Timing Diagnostics with the three modes, the limit with KB, MB, GB, a list (status, size, Share, Delete with a confirm), the unavailable and still-loading states, and an "Export play buffer" row; in-section help text equal in substance to the web window.
- [x] 9.2 Tests (`__tests__/SessionLogSection-test.tsx`): every mode and limit write goes through the settings store (C36), share and delete call the store and export helper, the delete confirm, the refusal while recording, the buffer row disabled when empty (E17); the PORT-05 table of web behaviours against phone tests is filled in (C38).
- [x] 9.3 Documentation: mobile `docs/features/session-logs.md` (player section too), `docs/reference/mobile.md`, repo `CLAUDE.md` layout, `docs/playstore/` data-safety text checked against the data inventory (C30; recorded as `checked, still accurate` if nothing is collected).
- [x] 9.4 Device check: open `docs/claude/emulator-testing.md`; preflight and `signin` through the tool, dev stack only; on `emulator-5554` turn logging on, connect to the local Simulacrum, send a command, open the section, share a session, export the buffer; shots `phase-09_*.png`; the checks that need a physical device are listed as not run with an owner (C39).
- [x] 9.5 Final showcase shots (`showcase_04_phone-session-logs.png`, `showcase_05_phone-export-buffer.png`) and the full phone checks with coverage.

Sign-off
- [x] 9.S Exit gate verified and recorded in test-results.md (2026-12-16): phone build, typecheck, lint, tests · coverage · device check done and recorded · doc-impact 0 unresolved · the After diagram of W4 matches the built behaviour

State on exit: web and phone both ship the feature.

## Risks and rollback

- **The hidden-input rule is copied to the phone.** The parity script and the shared cases make a difference fail the guards; a mismatch is a failing check, not a surprise in a log.
- **Moving the module format of utils-global.** It had no importers, so nothing else changes; Phase 1 proves the six server images' build order and a frozen install, and Phase 4 proves the browser bundle. If the Vite build cannot consume the package, stop and ask before choosing between a Vite alias to the source (as the jest projects do) and another package.
- **A recording of typed commands** is the Restricted-data risk of scope.md. Mitigations: the shared gate sees events while logging is off, the marker records are never stored, the 5-minute self-heal mirrors the server, and the window says what is recorded. A password typed where the game sends no SOH (an engine change) would be recorded; the in-window text says so.
- **Storage growth** is the owner's choice (no limit by default): a failed write stops with a notice (C32).
- **Rollback.** Web: remove the `startSessionLog()` call in `main.tsx` and the menu entry; stored data stays in the player's browser until they delete it (the window cannot be reached then, so a one-line note in `docs/game/session-logs.md` names the database for manual deletion). Server: revert Phase 1 as one commit; the lockfile change reverts with it. Phone: the section and the wiring are separate phases and revert independently.
- **Unknowns carried from the scope**: the phone file API behaviour (Phase 8.1), the Vite handling of the package (Phase 4.5), IndexedDB behaviour in private browsing across the supported browsers (E1, tested with the fake only; a real-browser check is listed in test-results.md as run or not run).

## Plan amendments

### A1 — 2026-12-15 — Phase 1: utils-global needs its own jest config (minor)
Original plan: tests for `utils-global` run through the existing script `jest --config ../../jest.config.cjs --testPathPatterns utils/utils-global`.
Found: the root config collects tests only under `-server` / `-client` paths, so that script ran "No tests found" (baseline). A test file in `utils/utils-global/src` is never collected.
Change: `utils/utils-global/jest.config.cjs` (new, modelled on `services/copilot-core/jest.config.cjs`), the package `test` script now `jest --config ./jest.config.cjs --runInBand --passWithNoTests`, and `utils/utils-global` added to `LOCAL_CONFIG_PACKAGES` and `LOCAL_CONFIG_IGNORES` in the root `jest.config.cjs` so a repo-wide run includes it once. `tsconfig.json` also gets `exclude` for `src/**/*.test.ts` (as copilot-core) so tests are not built into `dist`.
Wider impact: none on other packages; the generic server and client projects never matched this path. Phase 2 (`session-log-records` tests) and the phone parity reuse the same config.
Edit-map rows amended: `utils/utils-global/package.json`, `utils/utils-global/tsconfig.json`, `jest.config.cjs`, `utils/utils-global/src/soh-gate.test.ts`.

### A2 — 2026-12-15 — Phase 1: no `sdks-server` package, and which index file records the move (minor)
Original plan: the build order lists `sdks-server`; the index entry goes in `services/services-server/src/.ai-context`.
Found: `pnpm --filter @shatteredarchive/sdks-server build` matches no workspace project and no Dockerfile builds it, so the order is types-global, types-server, utils-global, utils-server, services-server, then `game-server...`. The folder's per-file note for `logger-service.ts` lives in `services-server/src/.annotated`, and the folder-level `.ai-context` says nothing the move changes, so the move is recorded in `.annotated`.
Also: `docs/game-server.md` sits at lines 150-163 (not 157-161); the pnpm-lock importer entry is at 765-767.

### A3 — 2026-12-15 — Phase 2: the store interface moves up, typed text never toggles, four recorder methods added (minor)
Original plan: `sessionLogStore.ts` and its interface are Phase 3 (3.2); 2.2 feeds the gate with event types `game:remote-server:raw` and `game:client:input` and lists the recorder methods `onOpen`, `onRaw`, `onCommand`, `onClose`, `setEnabled`, `setLimit`, `flush`, `onPageHide`.
Found and changed:
- The recorder depends on the store contract and on the status rule, so `sessionLogStore.ts` is created in Phase 2 with the types, the `SessionLogStore` interface, `INTERRUPTED_AFTER_MS` and the pure `sessionStatus(summary, now)`; the recorder tests use an in-memory double with failure injection. Phase 3 adds `indexedDbSessionLogStore` and `memorySessionLogStore` to the same file and tests status through the contract suite (E4, C33). Status is a pure function of the summary and a clock rather than something the store computes.
- Only raw text can open or close a hidden span (`sohToggleEventTypes: ['game:remote-server:raw']`). Typed text is still dropped while a span is open. Reason: on the server the client message reaches the gate JSON-escaped, so a typed SOH can never toggle there; the clients keep that behaviour so a stray character in a pasted command cannot desync the gate. The tests cover both directions (CLOGREC-01 holds: markers are never stored).
- Methods added beyond the list, needed by Phases 4 and 5: `enforceLimit()` (the window deletes finished sessions after the owner confirms a lower limit, E7), `activeSessionId()` (E8), `subscribe()` (the list refreshes), `dispose()` (the runtime's stop function, C10). A `game:client:input` connect record follows the session start marker so the target is readable the way the server logs it.
- `session-log-records.ts` also exports `buildConnectRecord`, `toIsoTimestamp` and `SessionLogRecord`.
Wider impact: none outside the Edit map; `sessionLogStore.ts` was already in it for Phase 3.
Edit-map rows amended: `.../sessionLog/sessionLogStore.ts`, `utils/utils-global/src/session-log-records.ts`, `.../sessionLog/sessionLogRecorder.ts`.

### A4 — 2026-12-15 — Phase 3: a retry in the recorder for a blocked database, a one-chunk-per-transaction read, a fake that fails at commit (minor)
Original plan: 3.1 a fake with injectable errors `including a quota error and a blocked upgrade`; 3.2 the store with a cursor-style read; E11 says the recorder retries once on the next flush.
Found and changed:
- E11's "the recorder retries once on the next flush" had no owner in Phase 2's recorder (A3). The recorder now keeps a chunk the store refused as `blocked`, arms its flush timer, and writes that chunk first on the next flush; a second refusal stops the session with the notice like any other failure. Three recorder tests cover it (kept and written in order, retried from the timer, stopped on the second refusal). The code is in Phase 3 because the `blocked` error kind comes from the store.
- `readChunks` reads one chunk per read-only transaction (`getAll(range, 1)` from the next sequence number) instead of walking a cursor: a cursor transaction held open across the consumer's awaits would end mid-download.
- The fake also fails at commit (`failNextCommit`): a full disk usually reports as a transaction abort with no request error, which is the path a plain request failure never reaches. It also reports AbortError on the requests still waiting when a transaction aborts, which is how the store's "first error wins" rule is proved. It can close a connection silently and abort without an error.
- A connection the browser closed under the store is forgotten on the failed `transaction()` call, so the next call reopens instead of failing until a reload.
- `SessionLogStoreError` (kinds unavailable, blocked, quota, missing, failed; fixed messages) and `isStoreErrorKind` live in `sessionLogStore.ts`; Phase 5's window uses the kinds to say why logging is unavailable (E1, E11).
Wider impact: none outside the Edit map (the recorder file is Phase 2's, amended here).
Edit-map rows amended: `.../sessionLog/sessionLogStore.ts`, `apps/game-client/src/testing/fakeIndexedDb.ts`, `.../sessionLog/sessionLogRecorder.ts`.

### A5 — 2026-12-15 — Phase 4: the Vite proof builds to a scratch folder, the real-browser IndexedDB check moves to Phase 5, C14 is reworded (minor)
- **Original (4.5):** build the client and search `apps/game-client/dist`. **Changed:** the Vite build ran with `--outDir` pointing at the session scratch folder, so the folder the user's stack may serve from is not overwritten. Same bundle, same search.
- **Original (C14, Phase 4 test):** "a default-key listener registered before and after still receives each event". **Changed:** the event bus keeps one listener per key and the default key is per event name, so two default-key listeners replace EACH OTHER by the bus's own rule; that is not something the recorder can change. The test now proves what the classifier is for: a default-key listener of another feature receives the event, and the recorder still records both while that listener is registered and after it is unbound.
- **Original (4.5, real-browser IndexedDB check):** listed in "Risks" as run or not run. **Not run in Phase 4:** the unit tests use the hand-written fake, and a real browser needs the rebuilt client from the user's stack. It is owned by the Phase 5 UI check (open the window, record a session, reload, download), which runs against that stack. `deferred: Phase 5.5, waits on the user's rebuilt stack`.
- **Index note:** `apps/game-client/src/.annotated` already holds four separate `/main.tsx` entries in HEAD, and the index hook rejects any write to that file because of them (IDX-2 on lines that were not touched). The `main.tsx` context went into `sessionLog/.ai-context` instead and `.annotated` is unchanged. Merging the four entries is a separate clean-up of someone else's index.
- **Wider impact:** none outside the Phase 4 files. `main.tsx` gained one import and one call.

### A6 — 2026-12-15 — Phase 5: the window is mounted only while open, a shared eviction helper, a format file, a delete confirm, and a recorder defect fixed (minor)
- **Original (5.2):** one modal component. **Changed:** the exported `SessionLogsModal` returns null when closed and mounts `SessionLogsWindow` only while open; the limit field is its own component keyed by the stored limit. Why: resetting state in effects on open adds `react-hooks/set-state-in-effect` warnings, and the repo's lint cap is 300 warnings with 296 in use. Same behaviour: every open starts from the stored settings.
- **Original (5.1/5.2):** the sessions a limit would delete are worked out in the window. **Changed:** `evictionCandidates` moved into `sessionLogStore.ts` and the recorder's eviction now calls it, so the confirm text and the deletion cannot disagree (E7). `sessionLogFormat.ts` (new) holds `formatBytes` and `limitToField` so the window file exports only a component (react-refresh lint). Both are files outside the Phase 5 edit map, inside the same feature folder.
- **Added behaviour:** deleting a finished session asks first (Delete, then Confirm delete or Cancel), because a deleted log cannot be recovered. A session being written is refused on the first click (E8), as planned.
- **Defect found by the window's live-update test:** the recorder notified its subscribers when a session was decided on, before the store held it, so a window that refreshed on that notice read an empty list. It now notifies after the create is written. Pinned by a recorder test. Wider impact: none on the recorded data; the number of notifications at session start is the same.
- **5.5 deferred:** the UI check needs the owner's rebuilt client. The client served on the local stack holds no "Session Logs" text, so it is the build from before this work. `deferred: 5.5, waits on the owner rebuilding the stack`. The Phase 4 real-browser IndexedDB check (A5) is part of the same run.

### A7 — 2026-12-16 — Phase 5.5: the browser run found the session list collapsing on a short window (minor)
- **Found by:** `session-logs-check.mjs` (Shattered-AI/tools/browser-test) at a 360 by 420 viewport (C26): with four sessions recorded the list was 0px tall, so the rows were unreachable; the check "the list keeps a usable height" failed with `0px`.
- **Cause:** `.body` in `SessionLogsModal.module.scss` is a flex column with `overflow-y: auto`; `.list` had `min-height: 0` and its own overflow, so the flex algorithm shrank it to nothing instead of letting `.body` scroll. jsdom does no layout, so no unit test could see it.
- **Change:** `.list` gets `flex-shrink: 0` and loses `min-height: 0` (one rule, one file in the Edit map). The list keeps its natural height up to its `max-height: 320px`, and the body scrolls.
- **Wider impact:** none outside the window's stylesheet. The fix is not live until the owner rebuilds the game-client, so 5.5 stays open for the re-run of the same script (the check must then report a list height of at least 60px, and the smallest-window shot must show the rows).
- **Tooling edits (sibling repo, `Shattered-AI/tools/browser-test`):** `session-logs-check.mjs` (new, the Phase 5.5 script) and `theme-check.mjs` reads `APP_URL` from the environment (default unchanged), because `localhost:30080` is not served on this machine; the audit ran against the local dev origin `https://game-client.shatteredarchive.dev/`.

### A8 — 2026-12-16 — The owner defers the re-run of the Phase 5.5 browser check and the web sign-off, and continues the implementation (approved by user 2026-12-16)
- **Original:** 5.5 closes with the browser run, and 6.6 records the owner's web sign-off before Phase 7 starts.
- **Decision:** the owner has not redeployed, tried the window on the stack as it stands ("session log seems to work, initially"), and chose to defer the testing step and continue implementing. The plan already allows the owner to sign off the whole plan at the end (6.6).
- **Effect:** 5.5 (the re-run after the A7 fix is deployed) and 6.6 stay unticked with `deferred: waits on the owner redeploying the game-client`, and Phase 5's sign-off box (5.S) and heading stay open with them. Phase 6's other boxes and its sign-off are done. Phase 7 starts without 6.6; nothing in Phases 7 to 9 changes the web code. The deferred re-run is a gate for the final sign-off: it must pass (list height of at least 60px at the smallest window, the rows visible in `phase-05_session-logs-smallest.png`) before the plan is signed off.
- **Wider impact:** none on scope or contracts.

### A9 — 2026-12-16 — Phase 7: a store-contract file, the phone-only differences of the recorder, and the shape of the settings store (minor)
- **Original (7.2, 7.3):** `session-log-settings-storage.ts` and `session-log-recorder.ts`, with "the file store injected". No file named the store contract.
- **Changed:** a third new file, `dsl-client/features/session-log/session-log-store-types.ts` (the `SessionLogStore` interface, `SessionSummary`, `SessionChunk`, `sessionStatus`, `evictionCandidates`, `SessionLogStoreError`), so the recorder and the Phase 8 file store depend on one definition. The tests added are `__tests__/session-log-store-types-test.ts`.
- **Phone-only differences from the web recorder, listed in the recorder's header as 7.3 asks:** `onBackground()` replaces `onPageHide()`; no "blocked database, retry once" path (a file store has no second process holding it, so the `blocked` error kind does not exist); `sessionStatus` takes the active session id instead of a clock (one process writes, so any session without an end marker that is not the active one was cut off, E15); `evictionCandidates` is every session but the active one. The web's 2-minute "another tab may still be writing" rule has no phone equivalent.
- **Settings store shape (7.2):** `loadSessionLogSettings()` returns whether the read succeeded and can be retried; `getSessionLogSettingsState()` returns `{ load: 'loading' | 'ready' | 'failed', settings }`; `effectiveSessionLogMode()` is Off unless the load is `ready` (a storage that cannot be read records nothing, and the screen says so instead of showing Off); `saveSessionLogSettings()` returns `{ ok: true }` or `{ ok: false, reason: 'not-loaded' | 'write-failed' }` and leaves memory unchanged on a failed write. Text in storage that is not JSON counts as a successful read of the defaults (it must not lock the settings); only a read that throws is `failed`.
- **Wider impact:** none outside the phone folder. The Phase 8 store implements the store-contract file, and Phase 9's screen reads `getSessionLogSettingsState()` and handles both refusal reasons.

### A10 — 2026-12-16 — Phase 8: the recorder is fed raw text from the socket, not completed lines (significant, approved by user 2026-12-16)
- **Found by (8.1):** reading `dsl-client/features/connection/telnet-socket.ts:166-270` and `game-socket.ts`. A `line` event is one completed line with the carriage returns removed and no terminator; a non-final `partial` is a preview of text still arriving (it is sent again in full as a `line`); a `final` partial is a prompt the server ended with GA or EOR, or what was left at close, and is never sent again. The SOH marks stay in the text. The socket keeps an unterminated tail in `lineBuffer` across reads, so the opening mark of a password prompt that is not ended by GA or EOR (`Password:` plus SOH) is held until the next newline arrives, and it reaches a listener merged with the closing mark, after the player has already typed and sent the password. A gate fed lines would therefore see the typed password before the opening mark (the password is stored, a failure of C31), and the merged record holds both marks but toggles the gate once, which leaves the gate hiding later output for up to 5 minutes.
- **Original (8.3):** recorder calls for `line` and final `partial` events before `routeTextEvent`.
- **Changed (approved):** the socket taps the raw text. `IGameSocket` (`game-socket.ts`) gains an optional `onRaw?: ((text: string) => void) | null`; `TelnetSocket` (`telnet-socket.ts`) calls it in `flushInner` for each plain-text segment, decoded and with its carriage returns kept, before the line splitting, so the recorder sees the same read-sized chunks the web client and the server see, in the same order as the typed commands. No event and no existing consumer changes (it is a separate optional callback, not a new event type). `connection-manager.ts` sets `telnet.onRaw` for the socket it creates (ignored once that socket is replaced).
- **Files beyond the Edit map (all in the phone repo, minor in themselves):** `telnet-socket.ts` and `game-socket.ts` (the tap); `session-log-sink.ts` (new: a dependency-free dispatcher the connection manager calls, so the manager does not import the file system and its tests are unaffected); `session-log-service.ts` (new: builds the recorder over the file store, follows the settings, flushes when the app goes to the background, shows the fixed notices); `app/_layout.tsx` (starts the service beside `connectionManager.init()`).
- **PORT-01 table (C35):** see Phase 8's block in test-results.md: each event or call the recorder depends on and its phone-side producer, with a test per producer.
- **`expo-file-system/legacy` (8.1):** read from the installed package's typings (the docs hub had nothing): `documentDirectory`, `makeDirectoryAsync(uri, { intermediates })`, `writeAsStringAsync`, `readAsStringAsync`, `readDirectoryAsync` (names only), `deleteAsync(uri, { idempotent })` (recursive for a directory), `getInfoAsync`. There is no append, so a chunk is one file per flush, as the plan says. Sharing one stored session concatenates its chunks into one string for one file; a phone session is small enough for that, and the limit is the player's size limit.
- **Wider impact:** the Phase 9 screen and the export helper use the same store and service; the socket test file gains a case for the tap.

### A11 — 2026-12-16 — Phase 9: the section's logic lives in two feature files, and two Settings tests stub the section (minor)
- **Original plan:** Phase 9.1 names `components/session-log/SessionLogSection.tsx` and `app/(tabs)/settings.tsx` only.
- **Changed:** the limit parser, the byte text and the "which sessions would a lower limit delete" rule are a phone port of the web's, in `features/session-log/session-log-limit.ts`, and the state and actions of the section are `features/session-log/use-session-logs.ts`, as the web has `hooks/useSessionLogs.ts`. Both are tested on their own (`session-log-limit-test.ts`, `use-session-logs-test.tsx`) as well as through the section (`components/__tests__/SessionLogSection-test.tsx`). `SettingsScreen-chat-row-test.tsx` and `SettingsScreen-hardware-keyboard-test.tsx` gain one `jest.mock` line for the section, like every other child of the screen they stub. The service's size-limit notice now says "Raise or remove the limit in Settings, Session Logs", because the recorder has already deleted the older sessions when the active one alone is over.
- **Wider impact:** none outside the phone repo; no new dependency. The web developer doc's sentence that the phone is "not yet wired" is corrected (`docs/game/session-logs.md`).

## Progress log

- 2026-12-15 plan written against feature/Autopilot-and-more @ 31d5545d; edge-case classifiers CLOGREC-01 to 03 and WSPKG-01 added with the owner's approval.
- 2026-12-15 `/implement-plan` started: item moved from `proposed/` to `active/`, `state: active`. Reason for starting now: the masking item (`2026-12-15_mask-password-input-during-soh-gate`) depends on Phase 1 of this plan.
- 2026-12-15 Phase 1 done: `SohGate` moved to `utils/utils-global/src/soh-gate.ts` (ESM package, own jest config, A1), `services-server` imports and re-exports it, utils-global 35 tests and services-server 40 tests green, game-server builds, Dockerfile order and frozen lockfile proven, doc-impact 0 unresolved. Deviations: A1 (local jest config for utils-global), A2 (no `sdks-server`; index note in `.annotated`).
- 2026-12-15 Phase 2 done: records module in utils-global (59 tests, 100% coverage for the two new modules), `SessionLogRecorder` and the store interface in game-client (46 tests, 99% branches; the guard branches that could not be reached were removed rather than left untested), game-client full suite 376 suites / 6173 tests green, typecheck and lint clean, doc-impact 0 unresolved. Deviation: A3.
- 2026-12-15 Phase 3 done: `sessionLogStore.ts` (interface, status, memory and IndexedDB stores, error kinds), `sessionLogFile.ts`, the hand-written `fakeIndexedDb.ts`; 92 tests in the folder at 100% coverage of the three feature files, game-client full suite 378 suites / 6219 tests green, typecheck and lint clean, doc-impact 0 unresolved. Deviation: A4 (recorder retry for a blocked database, one chunk per read transaction, commit-time failure in the fake).
- 2026-12-15 Phase 4 starting (settings, wiring, the browser bundle proof).
- 2026-12-15 Phase 4 done: `sessionLogSettings.ts`, `sessionLogRuntime.ts`, `startSessionLog()` in `main.tsx`; 172 sessionLog tests, all five source files 100% statements, branches, functions and lines; whole game-client suite green; Vite bundle contains the shared gate and the recorder (A5). The real-browser IndexedDB check moves to Phase 5.5 (A5). No classifiers proposed.
- 2026-12-15 Phase 5 code and tests done (A6): `useSessionLogs`, `SessionLogsModal`, the menu entry, the theme audit list entry; window and hook 100% covered, whole game-client suite green. 5.5 (the browser check, the audit run, the screenshots) and 5.S wait on the owner rebuilding the stack.
- 2026-12-16 Phase 5.5 browser run (A7): 21 of 22 checks passed on the rebuilt stack; the Phase 4 IndexedDB check passed (record, reload, byte-identical download); C31 held in a real browser; C22, C23, C24, C25 passed. Found the session list collapsing to 0px on a short window and fixed it in SessionLogsModal.module.scss; the re-run waits on the owner rebuilding the game-client.
- 2026-12-16 Phase 6 done (A8): `docs/game/session-logs.md`, `docs/game-client.md` (command-sent and the recorder as listener), PRIVACY.md and deploy/privacy.html (the item and three table rows), indexes; guards 325/325, utils-global 59, services-server 40, game-client 383 suites 6370 tests, typecheck and lint at baseline; three showcase shots. The owner deferred the 5.5 re-run and the web sign-off (6.6) and chose to continue; Phase 7 starts without 6.6.
- 2026-12-16 Phase 7 done (A9): scripts/check-soh-parity.mjs and its test (in test:guards, 332/332), the phone copies of the gate, the record builders and both cases files, the settings store that refuses writes before its read succeeded, the recorder port and the store contract; phone suite 254 suites 4195 tests, typecheck and eslint clean, 100% coverage of the five new files. The code is unreachable from the app.
- 2026-12-16 Phase 8.1 read the socket and the file API: the plan's line-level wiring would store a typed password (the opening SOH mark is held in the line buffer until the closing one arrives); the owner approved tapping raw text in the socket instead (A10).
- 2026-12-16 Phase 8 done (phone): file store, sink, service, raw tap and connection-manager wiring, export helpers; PORT-01 table and tests in test-results.md; 259 suites / 4257 tests, tsc and eslint clean, session-log files 100% covered. Deviation: `exportPlayBuffer` strips colour codes (plan said "as text"). Deferred still: Phase 5.5 re-run and 6.6 (A8).
- 2026-12-16 Phase 9 done (phone): the Settings → Session Logs section (modes, limit with a confirm, list, share, delete, play-buffer export), its hook and limit module (A11), docs and indexes; device check on emulator-5554 against the local dev stack and the local ROM MUD, found and fixed a stale notice; phone suite 262 suites / 4330 tests, tsc and eslint clean, session-log files 100% covered; showcase 04 and 05 taken. Web and phone both ship the feature. The phone sentence was added to PRIVACY.md and deploy/privacy.html with the owner's approved wording. Open: 5.5 re-run and 6.6 (A8, wait on the owner redeploying), the physical-device items (C39).
- 2026-12-16 Phase 5.5 re-run (A8 closed): the owner authorised me to redeploy the game-client for the rest of the session; I rebuilt the image and recreated only `shatteredarchive-game-client-1` (compose project `shatteredarchive`, experimental file, `build` then `up -d --no-deps game-client`). `session-logs-check.mjs`: 22/22 checks, 0 page problems; the smallest-window list is 320px and shows its rows. Phase 5 is ticked. Open: 6.6 (the owner's web sign-off, with the whole-plan sign-off).

## Plan sign-off
- [ ] Every phase above is ticked (work, sign-off and heading boxes)
- [ ] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved
- [ ] The After diagrams are in the developer doc(s) (docs/game/session-logs.md and the phone's docs/features/session-logs.md) and match the built behaviour
- [ ] Owner sign-off recorded: Signed off by the user on <yyyy-mm-dd>
