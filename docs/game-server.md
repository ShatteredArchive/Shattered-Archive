- [Overview](#overview)
- [Folder Path](#folder-path)
- [Connections](#connections)
- [WebSocket Protocol](#websocket-protocol)
  - [Endpoint](#endpoint)
  - [Client → Server Messages](#client--server-messages)
  - [Server → Client Messages](#server--client-messages)
  - [Connection Lifecycle](#connection-lifecycle)
- [Configuration](#configuration)
- [Logging](#logging)

---

# Overview

The game server is a thin WebSocket-to-Telnet proxy. It accepts browser WebSocket connections and tunnels them to a MUD server over Telnet. It has no game logic; it is purely a transport bridge.

Multiple clients may connect simultaneously. Each WebSocket connection is independent and maintains its own Telnet session.

# Folder Path

- `apps/game-server`

# Connections

- **Inbound:** Browser game clients via WebSocket at `/ws/game`
- **Outbound:** MUD servers via Telnet (default: `dsl-mud.org:4000`)
- **Sibling:** `apps/web-server` (separate process; game-server does not call it directly)

---

# WebSocket Protocol

## Endpoint

```
ws://<host>/ws/game        (HTTP)
wss://<host>/ws/game       (HTTPS)
```

The game client connects to the same host it was served from, using `window.location.host`.

---

## Client → Server Messages

All messages are JSON-encoded strings.

### `connect` — initiate a MUD connection

Must be the **first message** sent after the WebSocket opens.

```ts
{
  type: 'connect';
  host: string;  // e.g. "dsl-mud.org"
  port: number;  // e.g. 4000
}
```

If the target is not on the allowlist (see Configuration), the server closes the WebSocket with an error message.

### `data` — send text to the MUD

```ts
{
  type: 'data';
  data: string;  // Raw command text, e.g. "look\n"
}
```

---

## Server → Client Messages

All messages are JSON-encoded strings.

### `raw` — MUD text output

```ts
{
  type: 'raw';
  data: string;  // Raw telnet data (may contain ANSI codes, partial lines, etc.)
}
```

### `gmcp` — GMCP packet

```ts
{
  type: 'gmcp';
  data: string;  // GMCP payload, e.g. "char_data {\"hp\":100,...}"
}
```

### `error` — server-side error

```ts
{
  type: 'error';
  message: string;
}
```

### `close` — server closed the MUD connection

```ts
{
  type: 'close';
  reason?: string;
}
```

---

## Connection Lifecycle

```
1. Browser opens WebSocket to /ws/game
2. Browser sends:  { type: 'connect', host: 'dsl-mud.org', port: 4000 }
3. Server validates host:port against allowlist
4. Server establishes Telnet connection to host:port
5. Telnet data received  →  { type: 'raw', data: '...' }  →  browser
6. GMCP packet received  →  { type: 'gmcp', data: '...' }  →  browser
7. Browser sends:  { type: 'data', data: 'look\n' }
8. Server forwards data over Telnet to MUD
9. MUD disconnects  →  { type: 'close', reason: '...' }  →  browser WebSocket closes
```

---

# Configuration

Controlled via environment variables:

| Variable | Default | Description |
|---|---|---|
| `PORT` | (required) | HTTP/WS server port |
| `GAME_PROXY_ALLOW_ALL` | `false` | Set `"true"` to bypass the host allowlist |
| `GAME_PROXY_ALLOWLIST` | `"dsl-mud.org:4000"` | Comma-separated `host:port` entries allowed as Telnet targets |
| `LOG_FILE_PATH` | `./log/server.log` | Plain text log output |
| `JSON_LOG_FILE_PATH` | `./log/server.log.jsonl` | JSONL structured log output |
| `LOG_MAX_FILE_SIZE` | (none) | Max log file size |
| `LOG_MAX_FILES` | (none) | Max number of log files |
| `LOG_DATE_PARTITIONED` | `false` | Date-partition log files |
| `SANDBOX_LOG_TARGETS` | (none) | Comma-separated `host:port` entries (the Simulacrum's addresses). A connection whose first message names one of them is logged by a second logger, in `SANDBOX_JSON_LOG_FILE_PATH` / `SANDBOX_LOG_FILE_PATH`, never in the main folder. Both a target list and a JSONL path are needed, otherwise everything goes to one folder as before. The choice is made from the connect message, before any record of the connection is written (`connectTarget`, `isSandboxTarget`, `parseTargets` in `services/services-server/src/log-routing.ts`) |
| `SANDBOX_JSON_LOG_FILE_PATH` | (none) | JSONL output of the sandbox connections (the compose file points it at `/repo/apps/game-server/log-simulacrum/server.log.jsonl`) |
| `SANDBOX_LOG_FILE_PATH` | the JSONL path without `.jsonl` | Plain text twin of the sandbox log |
| `LOG_RESPECT_SOH` | `true` | Hide a connection's log records between a SOH control char and the next one (password echo); `false` turns it off. Self-heals after 5 minutes |

---

# Logging

Uses `@shatteredarchive/services-server` Logger with both plain-text and JSONL output.

**What the client prints is logged too.** The web client sends each line its own features print to the terminal (`[QuestBot]`, `[route]`, `[session log]` ...) as a `{"type":"client-log","source":"questbot","text":"..."}` message (`apps/game-client/src/features/connection/clientLogMessage.ts`, sent by `useGameConnection`). The gateway already writes every client message as a `game:client:input` record and forwards only `type: "data"` to the game, so the message is in the log (find it by the payload `type`) and never reaches the game, and no server change is involved. It is not sent while a hidden-input (password) span is open.

When `LOG_RESPECT_SOH` is true, a SOH (Start of Header) character in a `game:remote-server:raw` or `game:client:input` record switches logging off for that WebSocket connection (the DSL MUD brackets a password prompt with two SOH characters, the second switches it back on). Rules:

- The switch is **per connection**. A SOH on one connection never hides another connection's records (a real session, a Simulacrum session and a Copilot test can run at once).
- While it is off, **every** record of that connection is dropped, including GMCP; the SOH records themselves are never written.
- It turns itself back on **5 minutes** after it went off, so an unpaired SOH (an engine that does not send the closing one, a connection lost mid-prompt) cannot silence logging indefinitely. A SOH that arrives after that starts a new suppression.
- A connection's state is discarded when its socket closes, and the `client-closed` record is always written.
- The web client's command input and the phone app's Play command field use the same rule to mask what a player types while the span is open (`docs/game/hidden-input.md`, and the phone repository's `docs/features/hidden-input.md`).
- The decision is made once per record before winston fans it out to the console, text and JSONL transports (see `SohGate` in `utils/utils-global/src/soh-gate.ts`, which `services/services-server/src/logger-service.ts` imports and re-exports).
