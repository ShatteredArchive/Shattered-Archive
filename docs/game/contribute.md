# Contribute Feature

- [Contribute Feature](#contribute-feature)
  - [Overview](#overview)
  - [Identify (Item Identification)](#identify-item-identification)
    - [Workflow](#workflow)
    - [API: POST /contribute/identify](#api-post-contributeidentify)
  - [Creature Lore](#creature-lore)
    - [Workflow](#workflow-1)
    - [API: POST /contribute/creaturelore](#api-post-contributecreaturelore)
  - [Map discovery (Copilot)](#map-discovery-copilot)
  - [Shared Design Notes](#shared-design-notes)
  - [Server Implementation](#server-implementation)
  - [Client Components](#client-components)
  - [Events Used](#events-used)

---

## Overview

The Contribute feature allows players to submit game data back to the Shattered Archive project. Currently supports two types:

1. **Identify** — submits the output of the `identify` command for an item
2. **Creature Lore** — submits `lore` and `look` output for a creature, tagged to a continent and area

Both features capture live game output by briefly listening to `shatteredarchive:raw-data`, then POST the result to the Shattered Archive Remote Server (`Server.Web.Public`, deployed at `https://shatteredarchive.com`).

Submissions are stored with `status: "pending"` and await moderator review.

---

## Identify (Item Identification)

### Workflow

1. User opens the **Identify** modal (menu bar → Contribute → Identify)
2. User types a **short description** (item name as it appears in inventory, e.g. `sword`)
3. User clicks **Capture** — the modal:
   - Starts listening to `shatteredarchive:raw-data`
   - Sends `c id <short>` to the MUD via `shatteredarchive:send-command`
   - Collects incoming lines for ~1 second
   - Stops when blank lines trail the output (trailing blank + next blank = end of identify block)
4. User reviews captured lines (can delete individual lines)
5. User optionally fills in a **long description**
6. User clicks **Submit** — POSTs to `/contribute/identify`

**Identity requirement:** The character name is read from `window.__SA_IDENTITY__.characterName`, which is populated via GMCP `login_data`. If the character name is not available, submit is blocked.

### API: POST /contribute/identify

**Endpoint:** `https://shatteredarchive.com/contribute/identify`

**Request body:**

```json
{
  "connectionId": "string (max 128)",
  "characterName": "string (max 64)",
  "timestamp": "ISO 8601 string (optional)",
  "short": "string (max 120) — item short name",
  "long": "string (max 512, optional) — item long description",
  "description": "string (max 40000) — raw identify output (may contain ANSI)"
}
```

**Responses:**

| Status | Meaning |
|---|---|
| `200` | `{ ok: true, hash, receivedAt }` — accepted |
| `400` | Validation error — `{ error: "..." }` |
| `409` | Duplicate — this exact content was already submitted |
| `413` | Payload too large (> 10 KB) |
| `429` | Too many pending items in queue (> 1000) |
| `503` | Database error — retry later |

**Deduplication:** The server hashes the ANSI-stripped, normalized `long + description` fields via SHA-256. If the hash already exists in the database, the submission is rejected as a duplicate.

---

## Creature Lore

### Workflow

1. User opens the **Creature Lore** modal (menu bar → Contribute → Creature Lore)
2. User selects a **continent** and **area** from dropdowns (fetched from web-server)
3. User fills in the creature's **short name** and optionally a **long description**
4. User clicks **Start Capture** — the modal runs two auto-sequenced captures:
   - **Lore capture:** Sends `lore <short>`, collects lines for ~2 seconds
   - **Look capture:** After a brief delay, sends `look <short>`, collects lines for ~2 seconds
5. User reviews/edits captured lore and look text
6. User clicks **Submit** — POSTs to `/contribute/creaturelore`

**Identity requirement:** Same as Identify — requires `window.__SA_IDENTITY__.characterName` from GMCP.

### API: POST /contribute/creaturelore

**Endpoint:** `https://shatteredarchive.com/contribute/creaturelore`

**Request body:**

```json
{
  "connectionId": "string (max 128)",
  "characterName": "string (max 64)",
  "timestamp": "ISO 8601 string (optional)",
  "short": "string (max 120) — creature short name",
  "long": "string (max 512, optional) — creature long description",
  "continent": "string (max 96)",
  "area": "string (max 128)",
  "creatureLore": "string (max 40000, optional) — lore output (ANSI ok)",
  "creatureLook": "string (max 40000, optional) — look output (ANSI ok)"
}
```

At least one of `creatureLore` or `creatureLook` must be provided.

**Responses:** Same status codes as Identify.

**Deduplication:** SHA-256 of ANSI-stripped, normalized `long + creatureLore + creatureLook`.

---

## Map discovery (Copilot)

Not a player feature: Copilot (the local training companion, never part of a production build) sends rooms it found beside a room the map knows, so a person can
approve them. Two routes, one per world, and a payload is accepted only by the route of its own world (the Simulacrum's rooms are never DSL data):

| Route | World | Where it exists |
|---|---|---|
| `POST /contribute/mapdiscovery` | `dsl` | every build; refuses any payload whose `world` is not `dsl` |
| `POST /contribute/mapdiscovery/sandbox` | `sandbox` (the Simulacrum) | only the `CopilotLocal=true` build (`Controllers/Copilot/SandboxMapDiscoveryController.cs`); a production build has no such route and `Server/scripts/verify-prod-output.mjs` fails if its name is in a production dll |

**Request body** (camelCase; at most 64 KB; no character name, no connection id, no description text, a map finding is about the world, not the player):

```json
{
  "world": "dsl | sandbox (the connection's, never typed)",
  "source": "copilot",
  "session": "letters, digits, _ and - (max 64)",
  "day": "YYYY-MM-DD",
  "anchor": { "roomId": "a room of that world's map layer (az... for the DSL, mr... for the Simulacrum)", "title": "max 120" },
  "rooms": [
    {
      "key": "payload-local name, 1-16 lower-case letters or digits",
      "title": "max 120, no control characters",
      "sector": "lower-case sector name (optional)",
      "descKey": "hex hash of the description (optional)",
      "seen": 1,
      "exits": [{ "dir": "N|NE|E|SE|S|SW|W|NW|U|D", "toKey": "a room of this payload (optional)", "toTitle": "what the game's exit command names (optional)" }]
    }
  ]
}
```

At most 60 rooms and 10 exits per room; every `toKey` names a room of the payload. The client's strict copy of the checks is `validateMapDiscovery` in
`services/shattered-maps-core/src/discover/submission.ts`; the server's is `MapDiscoveryValidator` (`Server.Dsl/MapDiscovery/MapDiscovery.cs`).

**Responses:** 200 `{ ok, hash, receivedAt }`; 400 a problem (a payload of another world, an anchor room of another world's map, a malformed field); 409 already
exists; 413 over 64 KB; 429 more than 1000 pending; 503 the store failed.

**Deduplication:** SHA-256 of the world, the anchor and every room (title, sector, desc key, exits) in a fixed order, case and spacing folded, so the same finding
sent again, by another session or on another day or with other counts, is one row.

**Storage and approval:** a pending row in the `map_discovery` table (`MapDiscoveryModel`; the stored payload holds the `world` the endpoint accepted it under beside
the request). `dotnet run --project Server/Server.Jobs -c Release -- --map-discoveries` (also part of the full jobs run) shows each pending row with its anchor and
rooms and asks `approve` or `reject` at the console (answers can be piped in; with no more input the rest stay pending). A row whose request world differs from the
stored world, or that names a world the job does not know, is skipped and left pending. An approved row is written as one `map-discovery/1` JSON file, in the folder of
its own world only: the DSL's in `Server.Web.Public/MapDiscoveryContributions/`, the Simulacrum's in the private `sandbox-source/discoveries/` folder beside the Simulacrum's
map (outside every web root), carrying `verify: "Simulacrum-found, to be verified on the DSL"`, which it keeps for good. A rejected row writes nothing. Folding the
files into a map is the map tooling's job, see [discovery.md](../shattered-maps/discovery.md).

A discovery's `source` is `copilot` (the training companion) or `player` (a client that was allowed to share unknown rooms, see below); the hash ignores the source, so the
same finding from either is one row.

---

## Map exit findings (clients)

A client that walks the map learns where the map is wrong about an exit: the game refused it from a room the client was sure of (`kind: "missing"`, "Alas, you cannot
go that way."), or it was shut where the map has no door (`kind: "shut"`). The client reports each such exit once. About the world, not the player: no character
name, no connection id.

`POST /contribute/mapexit` (every build; the DSL world only). Body (camelCase, at most 4 KB):

```json
{ "world": "dsl", "kind": "missing | shut", "roomId": "az...", "dir": "N|NE|E|SE|S|SW|W|NW|U|D", "title": "the room's title in the map, max 120", "day": "YYYY-MM-DD", "source": "player" }
```

**Responses:** 200 `{ ok, hash, receivedAt }`; 400 a problem; 409 already exists (a client keeps a 409 as "sent"); 413 over 4 KB; 429 more than 1000 pending; 503 the store failed.
**Deduplication:** SHA-256 of world, kind, room and direction, so another client, or the same one on another day, reports the same exit once.
**Storage:** a pending row in `map_exit_finding` (`MapExitFindingModel`; intake, validator, hash and contribution file in `Server.Dsl/MapDiscovery/MapExitFinding.cs`).
**Approval:** `dotnet run --project Server/Server.Jobs -c Release -- --map-exits` asks `approve` or `reject` for each pending row (answers can be piped in) and writes one
`map-exit-finding/1` JSON file per approved row into `Server.Web.Public/MapDiscoveryContributions/exits/`.

### Reading the production site's submissions

Clients of this machine's own site fill the local database; clients of the production site fill production's. One approval therefore needs both:

`dotnet run --project Server/Server.Jobs -c Release -- --pull-production https://<production site> [--dry-run]` reads the pending `map_exit_finding` and `map_discovery`
rows from production and stores each one it does not hold yet in the local database (a row held in any state, a rejected one too, is not stored again), then asks
production to delete every row now held locally, so production's pending cap never fills. `--dry-run` stores and deletes nothing. The rows are checked as the intake
checks them (payload parses, request valid, content matches its hash); a row that fails stays on production and is reported. Then `--map-exits` and `--map-discoveries` approve as always.

The routes behind it, `GET /contribute/export/{mapexit|mapdiscovery}` (up to 500 pending rows) and `POST /contribute/export/{kind}/delete` (`{ "keys": [hash, ...] }`), need the
header `X-Export-Key`. The key is a server secret (Restricted): on the site it is read from the environment variable `CONTRIBUTE_EXPORT_KEY`, or the file named by
`CONTRIBUTE_EXPORT_KEY_FILE` (a docker secret), at least 24 characters; the job reads `CONTRIBUTE_EXPORT_KEY` or `Server/secrets/contribute-export-key.txt` (git-ignored).
A site with no key configured answers 404 to both routes; a wrong key is 401. The key is never logged and never committed.

---

## Map and route submissions

A signed-in player can send rooms, fixed portals and named routes from their own map for review. The document is
`map-submission/1`: `services/shattered-maps-core/src/submission.ts` reads it, and `MapSubmission.cs` in the DSL
repository (`Server.Dsl/MapSubmissions/`) is its twin. Change both together; both test suites read the fixture
`services/shattered-maps-core/src/fixtures/map-submission.json` (the DSL repository keeps a copy and compares it).

The site stores them in `map_submission` and publishes nothing from it.

| Route | Who | Answer |
|---|---|---|
| `POST /api/map-submissions` | signed in, `application/json` | 200 `{id, status}`; 400, 409 (same content waiting), 413, 415, 429 |
| `GET /api/map-submissions` | signed in | own submissions with status and reason, `no-store` |
| `DELETE /api/map-submissions/{id}` | signed in, own | 204 while `pending`; 409 once in review or decided; 404 |
| `GET /contribute/export/map-submissions` | export key | pending rows; the sender is a keyed code |
| `POST /contribute/export/map-submissions/status` | export key | `{updates:[{id,status,reason}]}`; a decision is final |

Limits: 256 KB, 100 rooms, 200 portals, 10 routes, 20 waiting per account, 1,000 waiting in all, 10 posts per hour.
Decided rows are removed after 90 days.

---

## Shared Design Notes

- **ANSI codes are preserved** in stored payloads. Hashing uses ANSI-stripped text for deduplication, but storage keeps raw ANSI.
- **Capture timing:** Both features use a brief time window (1-2 seconds) plus trailing-blank detection to bound the capture. The MUD reliably ends identify/lore/look blocks with two blank lines.
- **Identity is GMCP-derived.** `window.__SA_IDENTITY__` is set when `game:character-login` fires (GMCP `login_data`). If the player hasn't logged in or GMCP isn't active, the character name will be missing and submission is blocked.
- **No auth.** The contribute endpoints accept anonymous submissions. The connection ID and character name are stored for moderation but not cryptographically verified.
- **Pending backlog limit:** The server rejects new submissions when there are more than 1000 pending items awaiting review, to prevent runaway queue growth.

---

## Server Implementation

The C# controller is at:
```
Server.Web.Public/Controllers/ContributeController.cs
```

Key classes:
- `ContributeIdentifyRequest` — request model for identify submissions
- `ContributeCreatureLoreRequest` — request model for creature lore submissions
- `ContributeController.Identify()` — `POST /contribute/identify`
- `ContributeController.CreatureLore()` — `POST /contribute/creaturelore`
- `ContributeController.MapDiscovery()` — `POST /contribute/mapdiscovery` (the DSL world); the intake, validator, hash and contribution file are in `Server.Dsl/MapDiscovery/`, the approval job is `Server.Jobs/Adhoc/ProcessMapDiscoveryJob.cs`
- `ContributeController.MapExit()` — `POST /contribute/mapexit`; `ContributeController.Export()` and `ExportDelete()` — the key-guarded export (`Server.Dsl/MapDiscovery/ContributeExport.cs`); the jobs are `Server.Jobs/Adhoc/ProcessMapExitFindingJob.cs` and `PullProductionContributionsJob.cs`

Storage uses `DBManager.SaveData<ItemIdentificationModel>` and `DBManager.SaveData<CreatureLoreModel>` from `Server.Datastore`.

---

## Client Components

| File | Purpose |
|---|---|
| `apps/game-client/src/components/ContributeIdentifyModal.tsx` | Identify capture + submit UI |
| `apps/game-client/src/components/ContributeCreatureLoreModal.tsx` | Creature lore capture + submit UI |
| `apps/game-client/src/styles/ContributeIdentifyModal.module.scss` | Identify modal styles |
| `apps/game-client/src/styles/ContributeLoreModal.module.scss` | Lore modal styles |

Both modals are rendered in `MainContainer.tsx` and opened via the main menu bar.

---

## Events Used

| Event | Direction | Purpose |
|---|---|---|
| `shatteredarchive:raw-data` | Listen | Capture raw game output during the capture phase |
| `shatteredarchive:send-command` | Emit | Send `c id <short>`, `lore <short>`, `look <short>` to the MUD |
| `shatteredarchive:identity-updated` | Listen | Update displayed character name when GMCP login_data arrives |
| `game:character-login` | (upstream) | Triggers `shatteredarchive:identity-updated` via UserScriptRuntime |
