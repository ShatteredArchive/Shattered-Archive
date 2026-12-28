# Copilot world memory (Developer Notes)

Copilot remembers the rooms the character walks through: what each room is called, which exits it has, which of them have been
walked and how sure we are where they lead, and what the room usually holds. The memory is a **candidate layer** in the neutral map
format of [Shattered-Maps](../shattered-maps/schema.md): evidence from this machine's own play, kept in the private data directory,
never published. Its first use is that a movement suggestion along an exit that has been walked carries the exit's confidence.

Local-only like the rest of Copilot (see the [README](README.md)); the pure rules live in `services/shattered-maps-core` and are
documented there. This page is the server side: `apps/copilot-server/src/world/`.

| File | Holds |
|---|---|
| `direction.ts` | `commandDirection`: the exit a bare movement command takes (`n`, `north`, ...) |
| `parseRoom.ts` | `parseRoomView(events, labeler)`: the feed around a `room` event becomes title, sector, exits, description and contents. The title, description and exits line are read by shattered-maps-core `locate/roomText.ts` (shared with the game client) |
| `lookup.ts` | `createNameLabeler`: says mob or item by matching a line against the Archive's creature and item names |
| `memory.ts` | `WorldMemory`: identity, evidence, baseline, the file, and the read side (`room`, `candidates`, `edgeEvidence`) |
| `feed.ts` | `createWorldFeed`: turns the pipeline's feed batches into views and gives them to a `ViewSink` (the memory, or in a replay the Azah tracer) |
| `replay.ts`, `replayCli.ts`, `replayMain.ts` | `Replay`: game-server jsonl through the same path as live play, one target only; `pnpm replay:world` writes a walked layer from years of logs |
| `typedExits.ts`, `typedExitsCli.ts`, `typedExitsMain.ts` | `pnpm audit:typed-exits`: counts the typed exits (`enter tempest` and its abbreviations) the DSL players used; the replay never makes a link of one (see "Typed exits" below) |
| `auditCli.ts`, `auditMain.ts` | `pnpm audit:rooms`: what the logs last showed of each published room (the Shattered Maps log audit, [log-audit.md](../shattered-maps/log-audit.md)); not part of the world memory |
| `regionTrace.ts`, `pathTrace.ts`, `regionTraceCli.ts`, `regionTraceMain.ts` | `pnpm audit:region-trace`: for a chosen set of room titles, counts the compass moves between rooms and writes a walked layer of just that region (see "Region trace" below). `pathTrace.ts` (the default) tells rooms apart by the moves typed and the room texts printed, `regionTrace.ts` by title, exits and description |
| `traceCli.ts`, `traceMain.ts` | `pnpm replay:trace`: walks the community map (Azah) with the logs and writes a verdict per room and link |

## How a view gets in (diagram D14)

```mermaid
sequenceDiagram
  participant Logs as game-server jsonl
  participant Red as Reducer
  participant Feed as World feed
  participant Prv as parseRoomView
  participant Api as C# agent API
  participant Mem as World memory
  participant Data as Data directory
  participant Prod as Suggestion producer
  Logs->>Red: room text, then GMCP room_data, then the prompt
  Red->>Feed: lines, command and room events
  Feed->>Prv: the events since the last command, plus the room event
  Prv->>Api: label lookup, names cached, bestiary and items
  Api-->>Prv: mob, item or unknown
  Prv->>Mem: the view, with the day, the session and the exit just taken
  Mem->>Mem: matchRoom, recordExit, recordTraversal, updateBaseline
  Mem->>Data: memory.json replaced whole, then the change is committed
  Prod->>Mem: edgeEvidence for a movement command
  Mem-->>Prod: the confidence of the exit, or none
```

The game sends the room **text first** and the GMCP `room_data` just before the prompt, so a view is the text lines that came before the
`room` event, after the previous prompt and the last command. The text of a room is: a title line, the description (indented two
spaces), a blank line, ` [Exits: north south  ]`, then the things in it: unindented lines for creatures and people, lines indented by
five spaces for objects, and an indented blank line for an object the game does not name (`unlisted`).

### What is trusted

The GMCP part (name, sector, exits) is exact and is the identity key. The text is trusted only when it can be tied to it: a line equal to
the GMCP name (case and spacing ignored), then an exits line. Each view reports one of

| `text` | Meaning | What is stored |
|---|---|---|
| `ok` | title and exits line found | description (first one wins), contents into the baseline |
| `absent` | no text before the event (brief mode, or a repeat the feed collapsed) | the room and exits, no baseline visit |
| `dark` | no exits line and the text says it is too dark | the room and exits, no baseline visit |
| `disagrees` | text with no title equal to the GMCP name, or no exits line | the room and exits, no baseline visit; the text is ignored, never guessed |

A visit with no readable contents never counts as "the room was empty": it is left out of the baseline altogether.

### Labels

Contents are labelled `mob` or `item` only when the line matches a name from the Archive, read from the local C# web server
(`COPILOT_ARCHIVE_URL`): creature names from `/api/agent/bestiary` for an unindented line, item names from `/data/items.json` for an
indented one. A name must be 5 or more characters and match as whole words. Everything else is `unknown`. The names are loaded once, in
the background, and refreshed after 6 hours; after a failed fetch nothing changes but the next try (5 minutes). With no
`COPILOT_ARCHIVE_URL` every label stays `unknown`.

People never enter the memory: a line with a flag only a person carries (`WANTED`, `KILLER`, `THIEF`, `AFK`), or a name-shaped line
("Name Surname is here") that is not a known creature, is `player` and is dropped. The heuristic can miss a person; such a line is kept as an
`unknown` label until it has been absent for three visits (it expires), in the private data directory only, and is never exported.

## Identity and evidence

All walked rooms are in one unplaced area, `walked` (continent `walked`, subzone `walked-main`): the log does not say which area a room is
in, so none is guessed. Identity then follows the rules of [schema.md](../shattered-maps/schema.md#identity), with three additions for
walking:

- **An arrival is followed only when exactly one movement command was typed since the previous view, and it was the last command.**
  Several mean a move failed or the character passed through rooms that look identical (the game sends the same `room_data`, and the
  feed collapses repeats); a failed move followed by `recall` is not an arrival by that exit. No link is recorded in those cases.
- **A title match must agree with the way back.** The room matched by title must not be the room the character just left, and its exit
  back must not already lead somewhere else. If several rooms fit, the one whose way back already leads to where the character came from
  is the room; if that is not unique, a new room is made (and counted as `ambiguous`).
- **A reconnect is a new view.** The reducer forgets the last room on a connect or a close, so the first view of a session in the same
  room as the last session is not dropped as a repeat.

The evidence for an exit is the link state of diagram D12: `candidate` 0.6 after one walk, `confirmed` 0.95 after the way back, `conflict`
0 when a walk arrived somewhere else. `edgeEvidence(roomTitle, command)` returns that number for a plain movement command out of the
room the memory is in, and `null` when there is none (not a movement, the memory is in another room, or the exit was never walked). The
producer uses it as the confidence of a `move` suggestion (`confidenceSource: 'map-evidence'`); `null` means the suggestion always asks
(`createSuggestionParts({ mapEvidence })`).

## What a room usually holds (diagram D13)

```mermaid
stateDiagram-v2
  [*] --> Transient: seen once
  Transient --> Fixture: 5 visits on 3 play days, presence ratio 0.8 or more
  Transient --> [*]: absent for 3 visits in a row
  Fixture --> WasFixture: absent for 3 visits in a row
  WasFixture --> Fixture: seen consistently again
```

`updateBaseline` of shattered-maps-core, once per room view with readable text. A **session** is the play day (the UTC date of the log
time) plus the registered codename; every room view is one visit, so two characters in the same room on the same day are two visits and
one play day. Nothing is stored without a registered character.

The four numbers are the P5 defaults and can be changed in the environment (all whole numbers except the ratio):

| Variable | Default | Meaning |
|---|---|---|
| `COPILOT_WORLD_MIN_VISITS` | `5` (1 to 1000) | visits a thing must be seen on before it can be a fixture |
| `COPILOT_WORLD_MIN_DAYS` | `3` (1 to 365) | distinct play days those sightings must span |
| `COPILOT_WORLD_MIN_RATIO` | `0.8` (above 0, at most 1) | seen visits divided by visits since it was first seen |
| `COPILOT_WORLD_DEMOTE_AFTER` | `3` (1 to 1000) | consecutive visits without it before a fixture is demoted (a transient expires) |

An unusable value stops the server at start with a message naming the variable. A changed threshold applies from the next visit on; it
does not re-judge what is stored. A demoted fixture is kept under `was` with its counts, so a wrong demotion is visible and a thing that
comes back is a fixture again with its `returns` count raised.

## The file

`<COPILOT_DATA_DIR>/world/memory.json` is `{ "v": 1, "map": <MapFile> }`, replaced whole after each visit (a temporary file, then a
rename). Views are served one at a time. **The memory changes only after the write succeeds**: a visit whose write fails (or that would
make the file larger than 60,000,000 characters, or add a room past the schema's cap) leaves the memory exactly as it was and is counted
(`writeFailures`, `refused`). A file that is not a valid version-1 map at start is copied to `memory.json.unreadable` (best effort) and the
layer starts empty; the server logs `world memory: unreadable`. Where the character is is not remembered across a restart.

## Routes

Read-only; `503` while the memory is not running. Ids are checked against the map id pattern before anything is looked up.

| Route | Answer |
|---|---|
| `GET /world/rooms/<id>` | 200 `{ id, title, sector?, vnum?, description?, visits, days, exits: [{ dir, state, confidence, to, toTitle?, traversals }], fixtures, transient, was }`; each content `{ label, kind, seen, observed, count, days, firstSeen, lastSeen, returns }`. 400 for a malformed id, 404 for an unknown room |
| `GET /world/near?title=&exits=&world=` | 200 `{ rooms }`: the walked rooms with that title, best first, each with `sameExits` (see [server-api.md](server-api.md)); the map window's "add this room from my history" reads it (`WorldMemory.near`) |
| `GET /world/candidates` | 200 the whole candidate layer as a Shattered-Maps `MapFile` (validate it with `validateMapFile`) |
| `GET /world/stats` | 200 counts: `views`, `textOk` / `textAbsent` / `textDark` / `textDisagrees`, `newRooms`, `matched`, `ambiguous`, `traversals`, `refused`, `writeFailures`, `rooms`, `links` |

## Replaying the logs

The live path reads the log as it grows; the same path can read the whole archive of `server.log-<day>.jsonl` files, oldest day first.

```mermaid
flowchart TD
  F["server.log-day.jsonl files, any folder depth"] --> R["Replay.line: the connection a record belongs to"]
  R -->|"connect to dsl-mud.org:4000, until close"| P["Pipeline.ingest"]
  R -->|"any other target, or no connection"| S["skipped, counted by target"]
  P --> W["world feed"]
  W --> M["WorldMemory (deferWrites): the walked layer"]
  W --> T["AzahTracer: verdicts on the community map"]
  M -->|"flush after each day"| L["layer file + progress file"]
```

- **Only one world per replay.** A record is used only while the current connection is the chosen target (default `dsl-mud.org:4000`); the
  logs also hold the Simulacrum, a second DSL port and a docker host, and none of their rooms may reach the DSL layer. A connect record
  that cannot be read counts as `unknown` and is never the target.
- **`replay:world --logs <folder> --out <layer file> [--from] [--to] [--target] [--max-chars] [--restart]`** keeps the layer in memory and
  writes it once per day (`WorldMemory` option `deferWrites`, then `flush()`: serializing the whole layer for each of hundreds of
  thousands of views would take hours). A progress file beside the layer lets a stopped run continue; a layer without its progress file is
  replaced, because replaying a day twice would count every view twice. The character is a fixed placeholder: no name is read or stored.
- **`replay:trace --world dsl --logs <folder> --azah <candidates folder> --out <report file>`** does not build a layer: it follows the walk on
  Azah's graph and writes the verdicts (see [verification](../shattered-maps/verification.md)). `--world dsl` is required.
- A session is one play day plus the codename, so a move that crosses midnight records no link (the rooms on both sides are still seen).
- **Typed exits.** The replay (and live play) makes a link only from a bare compass move (`direction.ts` `commandDirection`), so `enter tempest` never
  makes one. `audit:typed-exits --logs <folder> --out <counts file> [--from] [--to]` counts them instead: a typed command that was the ONE command since the
  previous room and led to a room that differs (title and exits) from the one it was typed in, by (room before, room after, longest command). Abbreviations
  (`enter t`, `enter tem`) are counted with the longest form seen. The file holds room titles, the command, the count, the days, the first day and the last month
  (an exit is offered for publication at 3 sightings on 2 days) and the connections seen by target; no character name and no line of text, and it
  belongs outside the repository. Only the DSL's own port is read; nothing typed before the login counts. Limits: a typed exit into a room that looks the
  same (title and exits) shows no new room and is not counted; the map file's typed links are written from this file by hand or by a later step (see the
  [schema](../shattered-maps/schema.md)).

- **Region trace.** The replay joins a move only when it can tell WHICH of the rooms it has seen the character is in, so a region of look-alike rooms (a desert,
  a ruin, an air volume) comes out with most exits unjoined and many copies of one room. `audit:region-trace --logs <folder> --out <layer file> --title <room title>...
  [--from] [--to]` counts the same moves (one movement command since the previous room, one session, DSL port only) with a room identified by title, exits and
  description: look-alike rooms are ONE node and every move between nodes is counted. It keeps the rooms asked for and the rooms a move joins them to, writes the
  walked layer in the replay's shape (`add-area.mjs --walked` reads it; a way walked to two places is a `conflict` only when the second is walked at least twice
  and makes up a tenth of the walks) and, beside it, `<layer>.report.json` with titles and numbers (every target of every exit, the days, the connections by
  target). Limits: two different rooms that look the same are one node, a move between look-alike rooms shows no new room and is not counted, and the layer holds
  room descriptions, so it belongs outside the repository. Typed exits (`enter tempest`) are not compass moves: `audit:typed-exits` counts them.
  `--method views` is the title, exits and description count described above. `--method path` (the default) reads what was typed and printed instead
  (`pathTrace.ts`). The game sends one room event for a run of rooms with the same room data, so a corridor of look-alike rooms is one view but several
  moves; `ApplyContext.steps` (from `feed.ts`) gives every movement command since the last view with the text printed after it. A text that is a room is a
  room passed through (counted, with its own description and the things in it), a sentence with no exits line is a refused move (not a move), and no text at
  all breaks the walk. Each unbroken stretch is laid on a grid by its moves; stretches are joined into one picture where at least two different looks lie in
  the same places (or one look that is the only room of that look on both sides), and a place with a different look than the picture holds, or with things
  that share nothing with the things already there, does not support a join. What lies at one place is one room, the same look at another place is another
  room. A gate, portal or any other command breaks the stretch: only walked paths are followed. Commands that do not move the character (`look`, `scan`, `inventory`, `group`, `say`, a harmless spell, `get`, `eat` and the like, `STILL` in `feed.ts`) do not break it, and what they print is no room's text.
  **Followed moves** count as steps: the game prints "You follow <leader>." when the leader moves, and the lines of the players leaving just before it name the exit (the leader's own line, else the one exit every player
  seen leaving took; a creature leaving is ignored, and a portal or players going different ways leave the exit unknown, which ends the walk). **Altars** anchor the rooms of a maze: a room with an altar in it (`The vernal
  altar of Spring floats here`) is one of a kind, so two walks that pass it can be laid against each other though the rooms around it look alike. The report adds `detail`: moves typed, refused, rooms passed
  through, unreadable steps, stretches, pictures joined and places that hold two looks.

## Limits to know

- Identical consecutive rooms (the same name, sector and exits) send identical GMCP, which the feed collapses, so a walk through a
  corridor of look-alike rooms shows as one room and loses the steps in between. The evidence is weaker, not wrong: no link is recorded
  for a move whose arrival is not certain.
- One area for everything walked. Placing rooms in the area they belong to, and merging a room the walker kept apart, is the owner's work
  (and Phase 21's import); `mergeRooms`, `undoMerge` and `splitRoom` of shattered-maps-core exist for it.
- The candidate layer is evidence, not truth. A production build never serves it.

## Tests

`world/replay.test.ts`, `world/replayCli.test.ts` and `world/traceCli.test.ts` cover the replay (a session to another target adds nothing, a
connection that spans two files, resuming, a layer that is too big, bad arguments), and `world/memory.test.ts` the deferred writes.

`pnpm --filter @shatteredarchive/copilot-server test`: `world/parseRoom.test.ts` (a plain room, unknown contents, a dark room, text that
disagrees with GMCP, boundaries, people), `world/lookup.test.ts` (paging, ttl, failures, caps), `world/memory.test.ts` (the fixture
rule over five visits on three days, a person never stored, demotion with `was` kept, two characters both counted, a restart, a failing
write, identity and evidence, the limits), `world/feed.test.ts` (which arrivals are followed), `suggest/producer.world.test.ts`
(confirmed edge is a high-confidence move, a walked-once edge a low one, an unwalked one asks), the `/world` routes in `app.test.ts`, and
`bootstrap.test.ts` ("world memory over the log"): the real server on a scratch log, a short walk replayed over three days, read back
over HTTP, kept across a restart, replayed again. Test fixtures use invented rooms and creatures only.

## One memory per world, and the audited map as evidence (Phase 29f)

The live feed no longer writes every view into one layer. `connect` log records carry their target (`host:port`; copilot-core `LogEvent`
`connect` and the `session` feed event), the world feed tells a `WorldRouter` (`world/router.ts`) when a connection opens or closes, and the
router sends each view to the memory of the world that connection belongs to (`world/worlds.ts`):

```mermaid
flowchart TD
  C["connect record: host:port"] --> S["session feed event with the target"]
  S --> R["WorldRouter.setTarget"]
  V["room view"] --> R
  R -->|"dsl-mud.org:4000"| F["fanOut"]
  F --> M1["world/memory.json (the DSL's walked layer)"]
  F --> T["AzahTracer on the audited map"]
  R -->|"Simulacrum targets"| M2["world/sandbox.json (the Simulacrum's layer)"]
  R -->|"no connection seen, or another game"| X["refused, never stored"]
  M1 --> E["mapEvidence: combineEvidence"]
  T --> E
  M2 --> E
  E --> P["movement suggestion confidence"]
```

- A view whose world is not known is **refused**: a server started in the middle of a session, a connection to another game or to another port of the
  DSL host adds nothing to any layer. (The cost: a session that was already open when the server started is not remembered.)
- `world/memory.json` is the DSL's layer (the one `/world/*` serves); the Simulacrum's is `world/sandbox.json`. Neither is ever continued with the
  other's views.
- If the private folder holds an audited map (`world-map/audited`, built by `build-audited.mjs`), the server loads it at start and follows the DSL walk
  on it with an `AzahTracer` (`world/audited.ts`). Once the walk has pinned the player to one room, a movement command takes the map's confidence for that
  exit: 0.95 walked both ways, 0.6 walked once, 0.4 in the community map and not walked, 0 where the walk contradicted it. `combineEvidence` merges the
  walked memory, the Simulacrum's memory and the audited map for one exit: a contradiction (0) from any source wins, otherwise the surest; null only when
  none can say. Without an audited folder the server starts as before (`audited map: none` in its log).
- These are the lessons of [verification.md](../shattered-maps/verification.md) as behaviour: trust a link by its verdict, never by the title of a room,
  and never mix worlds.
