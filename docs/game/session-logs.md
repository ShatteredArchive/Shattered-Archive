# Session Logs (Developer Notes)

This document explains the client-side **session log**: what it records, where it keeps it, how a player gets a file
back, and how it is wired, for whoever next touches `features/sessionLog/*`, `SessionLogsModal.tsx` or the hidden-input
rule. The player-facing text is in the window itself (and summarised in "For players" below).

---

## What is it?

A hosted player has no server folder to read logs from (a self-hoster's `game-server` writes JSONL files, see
`docs/game-server.md`). The session log lets the **client** keep the player's own game session on their own device and
hand it back as a file, in the same line shape the server writes.

- Opened from **Game → Settings → Session Logs…**.
- Three modes: **Off** (the default), **This browser session** (until the tab closes) and **Always** (every visit).
- An optional **size limit** in KB, MB or GB; the default is no limit.
- A list of stored sessions with a status, a size and **Download** and **Delete** (delete asks first).
- Nothing is uploaded. The data lives in the browser's IndexedDB on that device.

The phone app has the same feature, in **Settings → Session Logs**: its recorder, file store and Settings section are in
`shatteredarchive-mobile/dsl-client/features/session-log/` and its developer guide is `docs/features/session-logs.md` in that
repository. A session recorded on the phone has the same line shape as one recorded here. This document describes the web
client.

---

## Where the code is

| Piece | File | Role |
|---|---|---|
| Hidden-input gate | `utils/utils-global/src/soh-gate.ts` | Pure state machine shared by the server logger and the recorder; parity-checked copy for the phone |
| Record shapes | `utils/utils-global/src/session-log-records.ts` | Builders that equal the server's JSONL lines (`type`, `subtype`, `level`, `timestamp`, `payload`) |
| Recorder | `features/sessionLog/sessionLogRecorder.ts` | Events in, batched chunks out; store, clock and timers injected |
| Store | `features/sessionLog/sessionLogStore.ts` | The interface, `sessionStatus`, `evictionCandidates`, an in-memory store and the IndexedDB store |
| File | `features/sessionLog/sessionLogFile.ts` | `buildSessionBlob`, `sessionFileName` |
| Settings | `features/sessionLog/sessionLogSettings.ts` | Mode and limit, the one write funnel, `parseLimitInput` |
| Runtime | `features/sessionLog/sessionLogRuntime.ts` | `startSessionLog()`: listeners, settings follow, page-hide flush, local notices |
| Formatting | `features/sessionLog/sessionLogFormat.ts` | The limit-field text (kept out of the component file for the react-refresh lint rule). Byte and date text, the browser's storage estimate and the download link are shared with the Audio Files tab and live in `features/storedFiles/` (`storedFilesFormat.ts`, `storageEstimate.ts`, `downloadBlob.ts`) |
| Hook | `hooks/useSessionLogs.ts` | State for the window: list, settings, estimate, download, delete |
| Window | `components/SessionLogsModal.tsx`, `styles/SessionLogsModal.module.scss` | The UI; mounted only while open. The usage line and the list of sessions are the shared `components/StorageUsage.tsx` and `components/StoredItemList.tsx` (styles in `styles/StoredItemList.module.scss`), so a change to them is checked in both windows (`docs/game/stored-files.md`) |
| Menu | `components/MainMenuBar.tsx`, `hooks/useMainMenuBar.ts` | The `Session Logs…` item |
| Start | `main.tsx` | `startSessionLog()` after the connection-id migration, before the first render |

(`features/…` paths are under `apps/game-client/src/`.)

---

## How a session reaches storage (W1)

```mermaid
flowchart TD
    A["Socket message arrives"] --> B["emitServerRaw dispatches game:remote-server:raw"]
    B --> C["UserScriptRuntime shows it in the terminal"]
    B --> R["Recorder hears the raw event under its own listener key"]
    D["Player or script sends a command"] --> E["sendTelnetData writes to the socket"]
    E --> F["shatteredarchive:command-sent dispatched"]
    F --> R
    O["game:remote-server:open and close"] --> R
    R --> G{"SohGate: is a hidden-input span open?"}
    G -- "yes" --> X["record dropped, marker dropped"]
    G -- "no" --> Q{"is logging on? always or this session"}
    Q -- "no" --> X2["nothing stored"]
    Q -- "yes" --> P["pending batch in memory, capped"]
    P --> S["flush every second, on page hide, on session end"]
    S --> I["IndexedDB sa_session_logs_v1: chunks and session summary"]
    I --> L{"limit set and exceeded?"}
    L -- "yes" --> E1["delete oldest finished sessions, or stop with a notice if the active one alone is over"]
    L -- "no" --> OK["stored"]
```

Events the recorder listens to (it uses `SESSION_LOG_LISTENER_KEYS`, because the event bus keeps one listener per key
and the default key is per event name, so a default-key listener elsewhere would replace the recorder):

| Event | What it reads |
|---|---|
| `game:remote-server:open` | `host`, `port`, `receivedTimestamp` (the target is read from this event, never from connection state later) |
| `game:remote-server:raw` | `payload` (the text) and `receivedTimestamp` |
| `game:remote-server:close` | ends the session |
| `shatteredarchive:command-sent` | `text`: the one place a line is physically sent, so typed, script and Autopilot commands all arrive |

`shatteredarchive:command-sent` is emitted by `useGameConnection` (`sendTelnetData`) after the line is written to the
socket, with `{ text: string }`. It is listened to only by the recorder.

Also listened to: `pagehide` and `visibilitychange` (hidden), which flush the pending batch so a closing tab keeps what
it had.

Batching: a batch is written when it holds 500 records or 256 KB, or 1 second after its first record, whichever comes
first.

---

## The hidden-input rule (W3)

When the game asks for a password the server sends a SOH marker (`\u0001`) before and after the span. Text sent between
the two marks must not be stored. `SohGate` (one per connection) tracks the span:

- It sees **every** raw event whether or not logging is on, because a prompt that began before the player turned
  logging on must still hide what follows it.
- Only raw text from the game can open or close a span. Typed text is only dropped inside one.
- The marker record itself is dropped, so text sharing a record with the marker is dropped too.

```mermaid
flowchart TD
    A["utils-global soh-gate.ts, pure and ESM"] --> B["services-server Logger imports it"]
    A --> C["web recorder imports it"]
    A --> D["parity script writes a checked copy into the phone repo"]
    D --> E["phone recorder uses the copy"]
```

The server logger used to hold this class inside `logger-service.ts`. The shared cases file
(`soh-gate.cases.json`, run by `soh-gate.test.ts`) is the one description of the rule. The phone app cannot import this
workspace, so `node scripts/check-soh-parity.mjs --write` writes checked copies of `soh-gate.ts`,
`session-log-records.ts` and both cases files into `shatteredarchive-mobile/dsl-client/features/session-log/`, and
`pnpm check:soh-parity` (also in `test:guards`) fails when a copy differs. The phone's tests run the same cases files.
Without the phone repository next to this one the check says so and passes.

---

## What a file looks like

A downloaded file is JSONL, one record per line, named
`sa-session-<yyyymmdd>-<hhmmss>-<host>-<port>.jsonl` (UTC time; the host is sanitised because a server can name itself
anything). Each line has the server's fields:

```json
{"type":"game:remote-server:raw","subtype":"raw","level":"debug","timestamp":"2026-12-15T10:05:09.000Z","payload":{"type":"raw","data":"Welcome to the Example Realm.\r\n"}}
```

| `type` | Written when | `payload` |
|---|---|---|
| `game:client:session:start` | the session begins | `{ host, port, startedMidConnection }` |
| `game:client:input` | a connect or a sent line | a JSON **string**, `{"type":"connect",…}` or `{"type":"data","data":"<text>"}`, as the server logs the client's message |
| `game:remote-server:raw` | text from the game | `{ type: 'raw', data }`, kept raw (ANSI codes included) |
| `game:client:session:end` | the connection closes | `{ reason }` |

Tools that read server logs (the DSL log viewer, Copilot's log reader) accept the file.

---

## Storage

IndexedDB database `sa_session_logs_v1`, version 1:

- store `sessions`: one summary per session (keyPath `id`): host, port, `startedAt`, `endedAt`, `lastWriteAt`, `records`,
  `bytes`, `startedMidConnection`. A summary is updated by spreading, so a field added later survives an update.
- store `chunks`: one row per write (keyPath `[sessionId, seq]`), whole JSONL lines.

An append writes the chunk row and updates the summary in **one** transaction, so a refused write leaves neither. A
delete is one key range over both stores in one transaction. A download reads the chunks one transaction at a time.

Status is never stored: `sessionStatus` works it out from the summary and the clock. A session with no end that was
written in the last 2 minutes is **recording**; one with no end and older is **interrupted** (the tab or browser was
closed); one with an end is **complete**.

Settings:

| Key | Where | Holds |
|---|---|---|
| `shatteredarchive.sessionLog.settings.v1` | localStorage | `{ always?: true, limitBytes?: number }`, removed when everything is default |
| `shatteredarchive.sessionLog.thisSession.v1` | sessionStorage | `'1'` for "This browser session" |

Every route into a limit (a stored value, a hand edit, another tab's `storage` event, the typed field) goes through
`normalizeLimitBytes`, so `0`, `'0'`, `NaN` and `1.5` can never mean "limit of zero". `parseLimitInput` is strict: a typo
never becomes a limit.

---

## The size limit

- Measured in UTF-8 bytes of the stored JSONL lines.
- When a write takes the total over the limit the recorder deletes **finished** sessions, oldest first
  (`evictionCandidates` is the single ordering; the window uses it to preview).
- The session being written is never deleted, and neither is one another tab wrote to in the last 2 minutes.
- If the active session alone is over the limit it is stopped with a notice and keeps what it wrote.
- Setting a limit that would delete sessions asks first ("Delete N and set limit" / Cancel).

---

## The window (W2)

```mermaid
flowchart TD
    A["Player opens Game, Settings, Session Logs"] --> B["window: mode Off, This browser session, Always"]
    B --> C["optional size limit with KB, MB or GB"]
    B --> D["list of stored sessions with status and size"]
    D --> E["Download writes a .jsonl file in the server's record shape"]
    D --> F["Delete asks first, then removes the session"]
    D --> G["the session being written cannot be deleted while recording"]
```

- The window is mounted only while open (`SessionLogsModal` returns null when closed), so its state is fresh each time.
- The recorder tells the window about a change only **after** the store write finished, never when a session is merely
  decided on; a window that refreshes on the notice must find the row.
- If IndexedDB is unavailable (some private modes) the window says so and the modes are disabled; the game is
  unaffected.
- The recorder reports a failed write or a reached limit as one local terminal line, `[session log] …`, with fixed text
  that never holds game text.
- Uses `useWindowLayer`, `useResizableModal` and the `--sa-ui-*` theme tokens like the other windows.

---

## Tests

- `features/sessionLog/*.test.ts` (`sessionLogRuntime.test.ts` drives the real event bus against the memory store;
  `sessionLogSettings.test.ts` covers the storage keys and the `storage` event).
- `hooks/useSessionLogs.test.tsx`, `components/SessionLogsModal.test.tsx`, plus the menu tests in
  `MainMenuBar.settings.test.tsx` and `useMainMenuBar.test.ts`, and the start-order test in `main.render.test.tsx`.
- jsdom has no IndexedDB, so unit tests use `memorySessionLogStore()` and a fake IndexedDB for the real store. The
  browser check is `Shattered-AI/tools/browser-test/session-logs-check.mjs` (records fake events, reloads, downloads).
- `utils/utils-global/src/soh-gate.test.ts` and `session-log-records.test.ts` run the shared cases files; the server logger's own test in `services/services-server` still covers its use of the gate.

---

## For players

- **Where:** Game → Settings → Session Logs…
- **Modes:** *Off* records nothing. *This browser session* records every connection until you close the tab. *Always*
  records every connection, on every visit, until you turn it off.
- **What is recorded:** what the game sends you and the commands you send, one line each. Text you type while the game
  asks for a password is **not** recorded.
- **Where it is kept:** in this browser on this device. Nothing is uploaded, and another device or browser has its own
  list.
- **Getting a file:** press **Download** on a row; you get a `.jsonl` file you can open in any text editor.
- **Size:** set a limit if you want one. When it is reached the oldest finished sessions are deleted first.
- **Care:** a log can contain your character name and what happened in the game. Share one only with someone you trust.
- **Removing:** **Delete** on a row (it asks first), or clear the site's data in your browser.
