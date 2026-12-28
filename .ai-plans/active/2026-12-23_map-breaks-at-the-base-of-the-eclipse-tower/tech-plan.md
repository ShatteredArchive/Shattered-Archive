# Tech plan: The map breaks when walking into the base of the Eclipse tower, and recovers further in

Item: item.md · Scope: scope.md · Planned against: enhancement/routing-questing @ 522b0ef2 · Date: 2026-12-23
Standards: docs/standards/typescript.md (naming and layout, types, errors, testing), docs/standards/javascript.md ("ShatteredArchive `services/shattered-maps-core/scripts`": logic in `src/` with jest, the `.mjs` only reads arguments and files; "ShatteredArchive `scripts/`": script tests registered in `test:guards`)  ·  Data classification: personal (the owner's logs are read in Phases 2 to 4; only room titles, exit lists and counts are written into this folder)
Edge-case catalog: docs/standards/edge-cases/world-map-identity.md (MAPID), game-data-privacy.md (PRIVNAME), log-extraction-pipelines.md (LOGPIPE), test-environments.md (TESTENV)  ·  Classifiers added (user-approved): MAPID-22 (written 2026-12-23, during this planning)

## Goal

Walking from the Shadow clan recall trail into the base of the Eclipse tower, up, and through the mirror to Chamber of Repose, and back out, keeps a placed position at every room: no arrival in that stretch answers "not on the map yet". Testable four ways: (1) the local site's search finds every tower room title the game prints; (2) a log replay over the days the tower was walked counts 0 arrivals off the map for those titles (or only gaps the owner named); (3) a client test walks the real titles and exits and is placed at each step; (4) the owner walks it in play and confirms (Phase 6, the owner's step).

What is known and what is not (read this session, 2026-12-23):
- **Known:** the local site's published map (versionId `abcb8abc9b3b30de`, published 2026-12-19) holds no room titled "Eclipse Tower" or "Eclipse Tower Gateway" (`GET /api/world-map/search?q=Eclipse` returns one room, "Common Room of Eclipse Tower", in Storm Keep). `docs/shattered-maps/verification.md:94-95` counts those two titles among the most-viewed rooms the community map lacked (922 and 549 views). Chamber of Repose and The Umbral Gateway are published, in the area Umbrus Caelum, and Storm Keep (az-a276) holds "Tower Gateway" and "Common Room of Eclipse Tower" under the community map's titles. So a walk into the tower crosses titles the map does not have, and the position comes back at Chamber of Repose, the first title the map has.
- **Not known:** what the owner sees when it "breaks" (they have not said), which rooms the walk meets, and what the game prints for the rooms the map names "Tower Gateway" and "Common Room of Eclipse Tower". The owner chose (scope.md, decision 1) a one-off count job over their logs as the evidence, so Phase 1 builds it and Phase 2 runs it **with the owner's go**. Phases 3 to 5 follow the finding and are stated for the finding the code and the published map point to ("Finding A: the tower rooms are missing from the published map, or carry other titles"). A different finding stops the plan at Phase 2 for an amendment.

## Out of scope

- The red "you are here" dot that stays on the last mapped room while the position is "not on the map yet" (`WorldMapWindow.tsx:261,263,475`). It is documented design (the comment at `:261`). The owner may want it faded or hidden; that is a new item.
- Any change to the locator rules (`services/shattered-maps-core/src/locate/locator.ts`, `trail.ts`): none is planned, so no rule replay is needed beyond Phase 4.3 (MAPID-03) and the phone's parity copy stays as it is.
- The Quest tool, the Shadow route arrays and the gem stop (item `2026-12-23_quest-tool-window-and-shadow-route-fixes`); the tower is walked there by fixed commands or the route and does not wait on this item.
- Production: publishing the slices, deploying, and the owner's in-play confirmation are the owner's steps (Phase 6 boxes, `deferred:` until done).
- Publishing a typed exit `enter mirror` or `enter orb` into a clan hall unless the owner decides how a clan-only way is closed to others (MAPID-20; the map schema has no membership field, `grep -i affiliation` over `services/shattered-maps-core/src` finds nothing). Default: none published.

## Workflows (before and after)

### W1 — Placing the player on a walk into the tower        changed by: Phase 4 (the data), proved by Phase 5
Before  (entry `apps/game-client/src/features/movement/movementTracker.ts:217` `room-arrival`; `positionService.ts:135` `arrive`; `session.ts:362` `observe`)
```mermaid
flowchart TD
  A["Player steps west into the tower base: room-arrival raised (movementTracker.ts:217)"] --> B["positionService.arrive queues the arrival (positionService.ts:135)"]
  B --> C["session.observe: rooms with this title in the last area? (session.ts:378)"]
  C -->|"none"| D["Ask the site: search by title, exact title kept (session.ts:284-286)"]
  D -->|"no room has the title"| E["unmapped: lose() clears the walk (session.ts:289, 387)"]
  E --> F["Window says Not on the map yet, red dot stays on the last mapped room (WorldMapWindow.tsx:186-189, 263, 475)"]
  E --> G["Route and quest walk answer unmapped and end (routeService.ts:203)"]
  F --> H["Next arrival: a title the map has is matched by title and exits alone"]
  H --> I["Chamber of Repose is one room: sure, the map recovers (session.ts:407)"]
```
After  (amended: see A6. The built behaviour: the tower rooms are the renamed rooms with their older titles, and the client reads `matchedTitle`)
```mermaid
flowchart TD
  A["Player steps west into the tower base: room-arrival raised"] --> B["positionService.arrive queues the arrival"]
  B --> C["CHANGED: session.observe finds a room by its title or an older title in the last area"]
  C -->|"none"| D["Ask the site: search by title"]
  D -->|"CHANGED: the site answers the renamed room, with matchedTitle for an older title"| H["CHANGED: hitHasTitle keeps a hit whose title or matchedTitle is the printed one"]
  H --> E["located in Storm Keep, sure where the title is unique"]
  E --> F["Window shows the tower rooms and the red dot moves with the player"]
  E --> G["NEW typed exits: enter mirror and enter orb are published links, and an arrival through them is placed by title"]
```

### W2 — How the tower rooms reach the published map        changed by: Phases 1, 2, 3, 4
Before  (the tool that added Umbrus Caelum: `services/shattered-maps-core/src/publish/addArea.ts` header; the pipeline drawn at `docs/shattered-maps/world-map-api.md:181-197`)
```mermaid
flowchart LR
  L["Owner logs"] --> W["add-area for Umbrus Caelum (addArea.ts)"]
  W --> P["Published map: Umbrus Caelum and Storm Keep with the community map's titles Tower Gateway and Common Room of Eclipse Tower"]
  T["Game prints Eclipse Tower Gateway and Eclipse Tower"] -.->|"no room with that title"| P
```
After  (amended: see A6. The built flow; every step marked NEW or CHANGED)
```mermaid
flowchart TD
  L["Owner logs, read only with the owner's go"] --> R["NEW title report: replay-locator --titles counts arrivals off the map per title"]
  R --> F["NEW finding recorded in evidence.md: which titles are missing"]
  F --> RN["NEW retitle-rooms: the two renamed rooms keep one room each, the old titles in altTitles"]
  L --> TL["audit:typed-exits: enter orb and enter mirror, counts only"]
  TL --> TT["add-typed-links: the three typed links"]
  RN --> PM["NEW proposed-map.md: the renamed rooms and typed links, owner review gate (accepted 2026-12-23)"]
  TT --> PM
  PM --> PUB["publish-audited into the LOCAL audited folder, twice, same versionId"]
  PUB --> SITE["CHANGED site: /search answers an older title with matchedTitle, redeployed locally"]
  SITE --> CK["Checks: API search by both titles, area, route steps, replay before and after, screen"]
  CK --> OWN["Owner publishes to production and confirms in play"]
```

## Standards applied

- **TypeScript** (`docs/standards/typescript.md`): the new module `titleReport.ts` is a pure camelCase module beside `replay.ts`, with its test beside it; no new `any`; the new client test file is co-located and asserts observable `Location` answers; a swallowed failure logs nothing with game text.
- **JavaScript/MJS** (`docs/standards/javascript.md`, "services/shattered-maps-core/scripts"): the report logic is TypeScript in `src/` tested with jest; `replay-locator.mjs` only reads arguments, reads files and calls the built code; its `node:test` file is already registered in `test:guards`.
- **Formatting and lint:** `pnpm exec eslint <changed files>`; prettier only on files this plan creates (`pnpm --filter <package> run format` writes files: review `git diff`).
- **Data classification** (`docs/standards/data-classification.md`, DRAFT): item documents hold room titles, room ids, exit lists and counts only; never a log line, a description, or a character name.

## Edit map

No production client code is changed. The code read and left alone: `session.ts:284-289,362-471`, `positionService.ts:135-181`, `movementTracker.ts:184-218`, `WorldMapWindow.tsx:255-263,467-502`, `routeService.ts:203`.

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| `services/shattered-maps-core/src/locate/replay.ts` | 190-202 | `export interface ReplayView` | add `arrival: boolean` (a move or changed room data), so a consumer counts arrivals and not the repeat the game prints before every prompt | 1 |
| `services/shattered-maps-core/src/locate/replay.ts` | 467-474 | `options.onView?.({` | pass `arrival: move !== null \|\| changed`, the condition that lets a record past `:476` | 1 |
| `services/shattered-maps-core/src/locate/replay.test.ts` | new case | – | `onView` says `arrival` false for a repeat with no move and no change, true for a move, true for changed room data | 1 |
| `services/shattered-maps-core/src/locate/titleReport.ts` | new | – | `createTitleReport({ titles })` with `see(view)` and `report()`, and `titleTable(report)` (rules in Phase 1) | 1 |
| `services/shattered-maps-core/src/locate/titleReport.test.ts` | new | – | the cases listed in 1.6 | 1 |
| `services/shattered-maps-core/src/index.ts` | 49 | `export * from './locate/replay.js';` | add `export * from './locate/titleReport.js';` | 1 |
| `services/shattered-maps-core/scripts/replay-locator.mjs` | 24 | `const VALUE_FLAGS` | add `--titles`; parse it as a comma list (trimmed, empties dropped, each at least 2 characters, at least one) | 1 |
| `services/shattered-maps-core/scripts/replay-locator.mjs` | 97-112 | `export async function run` | with `args.titles`, hand `onView` to the replay and return `titles` beside the counts | 1 |
| `services/shattered-maps-core/scripts/replay-locator.mjs` | 142-160 | `async function main` | with `--titles`, print `titleTable` (after the area table when `--per-area` is also given) | 1 |
| `services/shattered-maps-core/scripts/replay-locator.test.mjs` | new cases | – | `parseArgs` for `--titles`; `run` end to end from an invented jsonl (LOGPIPE-01) | 1 |
| `.ai-plans/proposed/2026-12-23_map-breaks-at-the-base-of-the-eclipse-tower/evidence.md` | new | – | counts only: the title report, the stretches, the typed-exit counts, the finding F1 | 2 |
| `.ai-plans/proposed/2026-12-23_map-breaks-at-the-base-of-the-eclipse-tower/proposed-map.md` | new | – | the reviewed record (MAPID-16): the walked path room by room, the rooms added or renewed, the exact command lines, the typed-exit decision | 3 |
| The local audited folder `C:/Projects/DSL/GameLogs/ShatteredArchive/Docker/copilot-server/world-map/audited` (private, not in the repo) | slices + `manifest.json` | – | published again with the tower area (a copy `audited-before-eclipse-tower` is made first) | 4 |
| `.ai-plans/proposed/2026-12-23_map-breaks-at-the-base-of-the-eclipse-tower/playwright/phase-04-tower-area.mjs` | new | – | read-only shot of the new area on the maps page | 4 |
| `apps/game-client/src/features/worldmap/__fixtures__/eclipseTowerWalk.json` | new | – | the walk's rooms (id, title, exits, link ids and targets) and arrivals, from the Phase 4 API answers; no descriptions | 5 |
| `apps/game-client/src/features/worldmap/session.eclipseTower.test.ts` | new | – | the tower walk through the real session (cases in 5.2); shape of `session.test.ts:7-84` | 5 |
| `docs/shattered-maps/locating.md` | 97-101 | the replay command block | add the `--titles` argument | 1 |
| `docs/shattered-maps/locating.md` | 109-119 | `## What the player sees` | add the missing row for an unmapped room (status line "Not on the map yet", the dot stays on the last room found) and the W1 After diagram as "A walk through rooms the map lacks" | 6 |
| `docs/shattered-maps/world-map-api.md` | 181-197 | the "From the logs to the published map" diagram | add the connecting-path title check (MAPID-22) and the W2 After flow | 6 |
| `docs/shattered-maps/verification.md` | 94-95 | `The rooms Azah does not have` | one sentence: the tower rooms were added on the date of Phase 4, by which tool | 4 |
| `docs/shattered-maps/user-guide.md` | 208, 221 | "Rooms the map does not have" | checked, no change: the help for "is not on the map yet" already covers a room the map lacks; no new user-visible control | 6 |
| `services/shattered-maps-core/src/.annotated`, `services/shattered-maps-core/scripts/.ai-context`, `apps/game-client/src/features/worldmap/.ai-context` | – | – | index entries for `titleReport.ts`, the `--titles` flag, the fixture and the test (only what the code cannot tell) | 1, 5 |
| `docs/standards/edge-cases/world-map-identity.md` | end | `### MAPID-22` | already written (approved 2026-12-23, during planning) | – |

Documentation impact (`node scripts/check-doc-impact.mjs --files <the files above>`, run at planning): 17 documents name a changed file, all by the bare name `replay.ts` (the copilot-server, auth-server and log-viewer docs name their own `replay.ts`); none of them names this package's `replay.ts` by path, and the shattered-maps docs that do concern it (`locating.md`, `world-map-api.md`, `verification.md`) are rows above. 2 folder indexes are unresolved (`services/shattered-maps-core/scripts/`, `services/shattered-maps-core/src/`), both in the rows above; the third, `apps/game-client/src/features/worldmap/`, is added by Phase 5. A run that includes `session.ts` finds 86 documents that only share its bare name; `session.ts` is not changed here. Phase 6.4 reruns the check against the real changed files and records each bare-name hit as `checked, still accurate` or `unrelated change`.

## Edge cases

Catalog files applied: `world-map-identity.md`, `game-data-privacy.md`, `log-extraction-pipelines.md`, `test-environments.md`.

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| C1 | MAPID-01 | Walked records of the tower become map rooms | people, creatures and objects in a room are never carried (the `add-area` rule, `addArea.ts` header); the review list shows titles and record counts only | Phase 3.4 list read by the owner; Phase 4.6 names scan |
| C2 | MAPID-02 | After a run of unmapped arrivals the next arrival must not inherit the old position | the walk starts again: a title with look-alike rooms is not narrowed by the room before the stretch | already tested: `session.test.ts:476-489`; Phase 5.2 T2 repeats it on the tower titles |
| C3 | MAPID-03 | New rooms change what the locator can call sure around Storm Keep, Umbrus Caelum and the trail | judged on real play in the look-alike areas as well as overall, by wrong "sure" calls, before and after | Phase 2.2 (before) and Phase 4.3 (after): `--per-area` counts of sure and wrong/checked sure |
| C4 | MAPID-11 | A typed exit offered from thin evidence | a typed link is proposed only with at least 3 sightings on at least 2 days, and carries its count and first day; below that it is listed, not published | Phase 2.3 counts, Phase 3.4 decision |
| C5 | MAPID-12 | The game repeats the room data after almost any command (`open west`) and after `enter mirror` | a repeat with no move and no change is not an arrival; a placement in the room the player stood in is not the destination | Phase 5.2 T1 (repeat after `open west` keeps the room; the typed arrival is placed in the other room); `position/positionService.test.ts:147,170,345` for the service |
| C6 | MAPID-13 | The tower to hall step is the typed command `enter mirror` (and `enter orb` to another hall) | each stage says what it does: the title report ignores it (it reads titles and counts), `audit:typed-exits` counts it, `add-typed-links` carries a reviewed entry, the slice keeps it, the route search crosses it | Phase 2.3 counts, Phase 3.4 decision, Phase 4.4 route check |
| C7 | MAPID-14 | `add-area` floods from the start title through every connected room the map lacks | the dry run prints the room count and the skipped titles; a neighbour the map also lacks is kept out with `--stop-at`; the owner compares the count with what they expect before anything is published | Phase 3.3 |
| C8 | MAPID-16 | The reviewed change must survive the next rebuild | `proposed-map.md` holds the exact command lines and the reviewed typed-link list; applying twice gives the same versionId; a typed-link entry naming a missing room is refused with nothing written | Phase 4.1 (two publishes, same versionId); existing `addTypedLinks.test.ts:131` ("what is refused, with nothing added") and `addArea.test.ts` |
| C9 | MAPID-20 | The mirror and the orb lead into different clan halls | no typed link into a clan hall is published unless the owner decides how it is closed to others; unknown means closed | Phase 4.2 API assertion: no typed exit from a tower room into Chamber of Repose or Chamber of Rest unless accepted in `proposed-map.md` |
| C10 | MAPID-22 (new) | A new area leaves the rooms joining it to the mapped world off the map | the proposal lists the walked path from the trail into the hall and back, room by room, each title marked on the map, added, renewed, or a named gap; the replay then counts 0 arrivals off the map for those titles | Phase 3.4 (the path table), Phase 4.3 (replay titles) |
| C11 | PRIVNAME-01 | Evidence, proposal, working map and slices come from game text | titles, ids, exit lists and counts only; no log line, no description in the item folder; the slices' descriptions are scanned | Phase 2.5, 3.7, 4.6: `node scripts/check-private-names.mjs` reports 0 files |
| C12 | LOGPIPE-01 | A new report stage reads views from the replay, behind the replay's own filters (connection target, `.jsonl` only, the arrival filter) | a record of the new kind survives every stage; the real run prints the target and the file count | Phase 1.6 `run` end-to-end test from an invented jsonl; Phase 2.2 output shows target and files |
| C13 | TESTENV-01 | The UI check drives a page against a server | only the local site on loopback, no sign-in, no write; the origin is printed before the first request | Phase 4.5 |
| C14 | TESTENV-02 | A committed fixture built from a captured answer | the fixture holds ids, titles, exits and link targets only: no description, no host or machine name | Phase 5.1 (a test reads the fixture and asserts it has no `description` key and no host name) |
| E1 | – | Titles differ in case, spacing or article ("The Umbral Gateway") | the report matches `--titles` as case-insensitive substrings of the normalised title (`normalizeTitle` rule: lower case, whitespace collapsed) | Phase 1.6 titleReport test |
| E2 | – | The replay's `onView` fires for every room record, including the repeat before each prompt | only views with `arrival: true` are counted | Phase 1.6 replay and titleReport tests |
| E3 | – | A stretch of unmapped arrivals reaches the end of a day's file or the input | the stretch is closed with no ender (`ender: null`); it is never joined to the next day's | Phase 1.6 |
| E4 | – | No title matches, or `--titles ""`, or a 1-character needle | no match prints "no arrivals matched" and exits 0; an empty or too short needle is refused with one line | Phase 1.6 `parseArgs` and table tests |
| E5 | – | The logs hold the Simulacrum, a second DSL port and a docker host | only the DSL's own target is replayed (the existing `--target` default `dsl-mud.org:4000`); the output prints the target and the file count | Phase 2.2 |
| E6 | – | A title seen with very many exit lists or a long list of stretch enders | at most 20 exit lists per title (the rest counted as `otherLists`) and 50 enders (the rest as `otherEnders`) | Phase 1.6 |
| E7 | – | The owner has not given the go for a log pass | Phases 2 to 4 keep their unticked go boxes (`deferred: waits on the owner`); nothing is run; Phases 5 and 6 do not start | Phase 2.1, 3.1 |
| E8 | – | The evidence shows another cause (the titles are on the map and the position is unsure, or the break is something else) | stop; add Plan amendment A1 naming the finding; ask the owner; Phases 3 to 6 are not started | Phase 2.4 rule |
| E9 | – | The published map changed since planning (the owner publishes the Tempest region's slices, versionId was `abcb8abc9b3b30de`) | `add-area --published` reads the folder as it is at that time; the proposal records the versionId it was built on; an existing area id is refused (`addArea.ts` behaviour) | Phase 3.3, 4.1 |
| E10 | – | The area name must make the DSL's own "Eclipse Tower" area link to it | `GET /api/world-map/area-links` lists a row for the DSL area "Eclipse Tower" pointing at exactly one map area; two map areas with that name would drop the row | Phase 4.2 |
| E11 | – | `publish-audited.mjs` without `--out` writes into the DSL repo's `wwwroot/data/world-map` (its default, `publish-audited.mjs` `DEFAULT_OUT`), which is the production folder | every command in this plan names `--out <local audited folder>`; a check lists the production folder's `manifest.json` modification time before and after and finds it unchanged | Phase 4.1 |
| E12 | – | `--renew` changes the title and text of a published room (az17898, az17899) | the room id does not change, so learned links, learned texts and fog visits keyed by id stay valid; the report lists `renewed: id, was, now` | Phase 3.3, Phase 4.2 (the area answer keeps the ids) |
| E13 | – | The site answers from its five-minute cache after the publish | the check compares `versionId` with the one the publish printed; if it is the old one after the cache time, the owner is asked to restart the local site; the assistant does not restart processes | Phase 4.2 |
| E14 | – | The phone's copy of the locator | no file in `locate/` that the parity script copies is changed (`titleReport.ts` and `replay.ts` are not in its list) | Phase 1.S, 6.1: `node scripts/check-locator-parity.mjs` exits 0 |
| E15 | – | Hidden rooms: `docs/userscripts/room-hints/hidden-rooms.json` lists "eclipse tower" and "common room of eclipse tower" | a title seen with more than one exit list is reported with the lists, so a hidden exit shows as a second list and not as a missing room | Phase 1.6 (two lists on one title), Phase 2.3 |

Classifiers not applicable:
- MAPID-04 (looking is recorded as having been there): nothing here reveals rooms or writes visits.
- MAPID-05 (client filter over a paged result): no client filter or paging changes; the title report is offline.
- MAPID-06 (route trusted past an unknown or conflict link): no route code changes; Phase 4.4 only reads.
- MAPID-07 (a shortcut searched from every room): no shortcut edge is added.
- MAPID-08 (a learned fact stored as certain): no learning rule changes; a renewed room keeps its id (E12).
- MAPID-09 (locator work grows with history): the locator and the trail are untouched; `position/burst.test.ts` is unaffected.
- MAPID-10 (a "what blocked it" diagnosis): no diagnosis code changes.
- MAPID-15 (a destination described by a rule): no destination code changes.
- MAPID-17 (a server question built from private history): the client asks by title, as before.
- MAPID-18 (an automatic goal walks into an avoided area): no goal picker changes.
- MAPID-19 (a shortlist of areas walks through a refused passage): no narrowing stage changes.
- MAPID-21 (a player's home is taken from one source): no home logic changes (that is the Quest tool item).
- PRIVNAME-02 (real names outlive a fixture swap): nothing moves from another repository.
- TESTENV-03, -04, -05: no connection dialog, device state or request interception is used.

## Verification toolbox

- Core package (its typecheck is its build, `tsc`; it has no lint script): `pnpm --filter @shatteredarchive/shattered-maps-core build`, then `pnpm --filter @shatteredarchive/shattered-maps-core test` (jest, `--runInBand`). A narrowed run: `pnpm --filter @shatteredarchive/shattered-maps-core test -- titleReport`. Coverage of the new module: `pnpm --filter @shatteredarchive/shattered-maps-core test -- --coverage --collectCoverageFrom=src/locate/titleReport.ts`.
- Script tests: `node --test services/shattered-maps-core/scripts/replay-locator.test.mjs`; the whole set: `pnpm test:guards`.
- Game client: `pnpm typecheck` (root, `tsc -p apps/game-client/tsconfig.json --noEmit`). Tests through the package script: `pnpm --filter @shatteredarchive/game-client test` (the whole suite; run it in the background). A narrowed run while iterating: `bash -c 'cd C:/Projects/ShatteredArchive/apps/game-client && pnpm exec jest --config ../../jest.config.cjs --runInBand --testPathPatterns worldmap/session'`. Coverage of a narrowed set: add `--coverage --collectCoverageFrom=<file>`. A final `pnpm --filter @shatteredarchive/game-client build` once in Phase 6.
- Lint: `pnpm exec eslint <changed files>`; prettier `--check` on the files this plan creates.
- Phone parity: `node scripts/check-locator-parity.mjs` (no `--write`: it must exit 0 with nothing to copy).
- Title report (Phases 2 and 4, the owner's go first): `node services/shattered-maps-core/scripts/replay-locator.mjs --logs <game-server log folder> --map C:/Projects/DSL/GameLogs/ShatteredArchive/Docker/copilot-server/world-map/audited --titles "eclipse,repose,umbral,tower gateway" [--per-area --areas az-a276,umbrus-caelum,<trail area id>] [--variants --trail]`. Counts only.
- Typed-exit counts (Phase 2, go first): `pnpm --filter @shatteredarchive/copilot-server run audit:typed-exits --logs <game-server log folder> --out <private folder>/typed-exits.json`.
- Region trace (Phase 3, go first): `pnpm --filter @shatteredarchive/copilot-server run audit:region-trace --logs <game-server log folder> --out <private folder>/eclipse-tower-layer.json --method path --title "<each tower title>"`. The layer holds descriptions: it stays in the private folder.
- Map tools (Phases 3 and 4): `node services/shattered-maps-core/scripts/add-area.mjs --published <audited folder> --walked <layer> --title … --area-id eclipse-tower --area-name "Eclipse Tower" --exact [--is …] [--renew …] [--stop-at …] --out <private>/eclipse-tower-map.json`, `add-typed-links.mjs` (only if accepted), `publish-audited.mjs --in <map.json> --out <audited folder> --date 2026-12-DD` (never without `--out`, E11).
- API (local site, loopback, port 5000): `GET /api/world-map/search?q=Eclipse%20Tower`, `/index`, `/area/eclipse-tower?limit=300`, `/area-links`, `/route-areas?from=<room>&to=<room>`.
- Screen: Playwright through `C:/Projects/Shattered-AI/tools/browser-test` against `http://localhost:5000/maps/world-v2` (read only); progress shot `screenshots/incremental/phase-04_tower-area.png`.
- Names: `node scripts/check-private-names.mjs` (default matrix from the DSL data repository) over `.ai-plans/proposed/<this item>`, the changed docs and the new slices: 0 files.
- Documentation: `node scripts/check-doc-impact.mjs <item folder>`.

## Phases

### [x] Phase 1 — A title report in the replay (a tool; reads no log)
Goal:        `replay-locator.mjs --titles "<a>,<b>"` prints, counts only, how many arrivals of each matching title were off the map, sure and not sure, which exit lists they showed, and the unmapped stretches that held a matching title with the title that ended each.
Depends on:  nothing
Workflow:    W2 (the tool part)

Rules of the report (the code is written to these):
- A view counts only when `arrival` is true. A view matches when its normalised title contains the normalised needle (E1, E2).
- Per matching title: `arrivals`, `offMap` (`titled` is empty), `sure` (`sureRoomId` set), `notSure` (on the map, no sure room), and the exit lists as sorted direction strings with their counts, at most 20 lists, the rest summed as `otherLists` (E6, E15).
- A stretch is a run of consecutive arrivals that are off the map. It is kept when it holds a matching title. It records its length (a length over 20 is counted as 20), the first matching title, and the **ender**: the title of the first on-map arrival after it, with whether that arrival was sure; `ender: null` when a new day or the end of the input closed it (E3). Enders are summed by title, at most 50, the rest as `otherEnders`.
- No title matched: the table says "no arrivals matched" (E4).

Work
- [x] 1.1 `services/shattered-maps-core/src/locate/replay.ts:190-202` (`export interface ReplayView`): add `arrival: boolean` with a one-line comment (E2)
- [x] 1.2 `services/shattered-maps-core/src/locate/replay.ts:467-474` (`options.onView?.({`): pass `arrival: move !== null || changed`
- [x] 1.3 `services/shattered-maps-core/src/locate/titleReport.ts` (new): `createTitleReport`, `titleTable`, the rules above; pure, no file or clock access
- [x] 1.4 `services/shattered-maps-core/src/index.ts:49`: export `./locate/titleReport.js`
- [x] 1.5 `services/shattered-maps-core/scripts/replay-locator.mjs:24,97-112,142-160`: `--titles` parsed, handed to the replay, printed as `titleTable` (E4)
- [x] 1.6 Tests: `replay.test.ts` (`arrival` false for a repeat with no move and no change; true for a move; true for changed room data; E2) · `titleReport.test.ts` (case and spacing and article insensitive match, E1 · repeats not counted, E2 · off-map, sure and not-sure counts · one title with two exit lists, E15 · more than 20 lists gives `otherLists`, E6 · a stretch of three off-map arrivals ended by a sure room, by an unsure room, closed by a day change with `ender: null`, E3 · a stretch with no matching title is not kept · two stretches · no match gives the "no arrivals matched" line, E4) · `replay-locator.test.mjs` (`parseArgs` splits, trims and refuses an empty or 1-character needle; `run` end to end from an invented jsonl with a map holding one room, two off-map arrivals then the mapped room: the report counts 2 off-map and an ender that is sure, and prints the target and file count, C12, E5). Edge cases covered: E1 to E6, E15, C12
- [x] 1.7 amended: see A1. Docs and indexes: `docs/shattered-maps/locating.md:97-101` (the `--titles` argument, one line); `services/shattered-maps-core/src/.annotated` (`titleReport.ts`: only what the code cannot tell, for example that it reads `ReplayView` and never the log text); `services/shattered-maps-core/scripts/.ai-context` (the flag); end-user doc: no user-visible effect (a developer tool)

Sign-off
- [x] 1.S Exit gate verified and recorded in test-results.md (date): core build · core tests all green · `node --test` of `replay-locator.test.mjs` · `pnpm exec eslint` of the changed files · `node scripts/check-locator-parity.mjs` exit 0 (E14) · coverage of `titleReport.ts` 100% statements, branches, functions, lines · `pnpm typecheck` · doc-impact for this phase's files 0 unresolved · W2 After step "NEW title report" matches the tool as built

State on exit: the report exists and is tested on invented logs; no real log has been read; the game client is untouched.

### [x] Phase 2 — Evidence from the owner's logs, and the finding (needs the owner's go)
Goal:        The owner's real walks into the tower are counted by title, and one written finding says whether the tower titles are missing from the published map.
Depends on:  Phase 1
Workflow:    W2

Work
- [x] 2.1 The owner's go for a read-only pass over the game-server logs for counts, given 2026-12-23 in the session (E7)
- [x] 2.2 Build the core, then run the title report over all days with the arguments in the toolbox, adding `--per-area --areas az-a276,umbrus-caelum,<the area of the room west of which the tower lies>` (the "before" figures for C3). The output prints the target and the file count first (E5, C12)
- [x] 2.3 Run `audit:typed-exits` and take only the counts for `enter mirror` and `enter orb` (sightings, days, first day) (C4, C6); the counts file stays in the private folder
- [x] 2.4 Write `evidence.md` in the item folder: the title table, the stretch table, the typed-exit counts, and **finding F1**, decided by this rule. **Finding A:** each title the owner calls the tower base ("Eclipse Tower", "Eclipse Tower Gateway" and any other tower title the table shows) has `offMap` equal to `arrivals`, and the stretches end at a published room. Then Phases 3 to 6 go ahead. **Finding B:** a tower title is on the map and `notSure` is above 0. **Finding C:** anything else. For B or C: add Plan amendment A1 with the finding and stop for the owner (E8)
- [x] 2.5 Names scan of `evidence.md` (`node scripts/check-private-names.mjs`): 0 files (C11)
- [x] 2.6 Tests: None - this phase runs real logs and records counts; the code it uses is covered in Phase 1
- [x] 2.7 Docs and indexes: `evidence.md` only; no end-user effect

Sign-off
- [x] 2.S Exit gate verified and recorded in test-results.md (2026-12-23): the commands and the date range run · the printed target and file count recorded · names scan 0 · finding F1 written and which finding it is · no code changed, so build and tests of the touched packages unchanged and green

State on exit: a finding exists. Nothing is built from it yet.

### [x] Phase 3 — The proposed tower rooms (the owner's review gate)
Goal:        The owner has read, room by room, the path from the recall trail into the hall and back, and the rooms that would be added or renewed, and has accepted or changed it; nothing is published.
Depends on:  Phase 2, Finding A
Workflow:    W2

Work
- [x] 3.1 The owner's go for the region pass over the logs (a separate go from 2.1), given 2026-12-23 ("let's continue" to the question asking for it) (E7)
- [x] 3.2 Run `audit:region-trace --method path` for the tower titles from `evidence.md` into the private folder
- [x] 3.3 (amended: see A2, `--separate` replaces `--renew`) Dry run `add-area.mjs --published <audited folder> --walked <layer> --title <the tower base title> --area-id eclipse-tower --area-name "Eclipse Tower" --exact`, with `--is "<walked title>=<published room id>" --renew <id>` only for a published room whose walked room has the same exits and place (az17898 and az17899 are the candidates, E12), and `--stop-at` for any neighbour the map also lacks. Read the printed list: the room count, each room's record count, `renewed`, `skipped` (C7, E9)
- [x] 3.4 (amended: see A2, both names, typed exits published) Write `proposed-map.md` in the item folder (public class: titles, ids, counts): (a) the **path table**: every title walked from the nearest published room into Chamber of Repose and back, each marked on the map / added / renewed / a named gap with the owner's decision (C10); (b) the rooms added or renewed with record counts; (c) the typed exits `enter mirror` and `enter orb` with counts, days and first day from 2.3, and the decision, default **not published** (C4, C6, C9); (d) a mermaid `flowchart` of how the tower joins the trail and the hall (quoted labels); (e) the exact command lines and the versionId of the folder it was built on (C8, E9). Private working files stay outside the repo
- [x] 3.5 (superseded by 3C.5: the owner accepted the one-room proposal 2026-12-23) Owner review: the owner accepts or changes `proposed-map.md`; a change goes back to 3.3 (amended: see A4. The owner replied to the review on 2026-12-23: one room under the new name, the old names kept as titles of the same room. The two-room proposal is superseded; the review is held again at 3C.5 on the new proposal)
- [x] 3.6 (amended: see A2) Tests: `add-area --separate` and the twin-exit rule are new code: `addArea.test.ts` (3 describes, 9 cases) and `add-area.test.mjs` (1 case); `addTypedLinks.test.ts:131` covers the typed links. addArea.ts coverage 99.7% statements, 99.6% branches (the one uncovered line is older code)
- [x] 3.7 Names scan of `proposed-map.md` and of the working map file: 0 files (C11)
- [x] 3.8 Docs and indexes: `proposed-map.md` is the record; no end-user effect yet

Sign-off
- [x] 3.S (superseded by 3C.S, 2026-12-23) Exit gate verified and recorded in test-results.md (date): the dry-run output recorded (counts only) · the owner's acceptance recorded with its date · names scan 0 · every walked title is marked in the path table (no title left unmarked, C10) · code untouched, builds and tests unchanged and green

State on exit: an accepted proposal. The local site still serves the old map.

### [x] Phase 3B — Older titles on a room, in the core (added by A4)
Goal:        A published room can carry the older titles the game used to print for it; the core reads, validates, indexes, locates and writes them, and a title change found in the logs keeps the old title instead of losing it.
Depends on:  Phase 3 (the data findings), amendment A4 approved
Workflow:    W1, W2

Work
- [x] 3B.0 Re-confirm the design against the code before editing (implement-plan step 1): the exact edit sites in `schema.ts`, `validate.ts` (the strict field list, line 46), `hierarchy.ts` (index by title), `identity.ts:111` (title match), `locate/replay.ts:229-235` and `:246-258` (title index and looks), `publish/applyAudit.ts:71-81` (a newer title replaces the old), `publish/addArea.ts` (`matches`), `render.ts`, `verify/*`, `export*.ts`. Record the list in A4 as the confirmed Edit map
- [x] 3B.1 Schema: an optional `altTitles` list on a room (a cap on count and on length like `title`; the same character rule; never equal to the room's own title; none shared with another live room of the same area unless the exits tell them apart, as for titles). The field name is final after 3B.0
- [x] 3B.2 Matching: wherever a room is found by its title (locator, identity, the verify tools, the replay), the older titles count as the room's titles. Description matching is unchanged (an older description that no longer matches only lowers the sure share, as for any room today)
- [x] 3B.3 `applyAudit`: when the logs show a new title for a room, the title it replaces goes into `altTitles` (counts only in the report); a room on the hold list is still left alone
- [x] 3B.4 A tool step that renames a published room and keeps its old title: `scripts/` (the smallest addition to an existing script after 3B.0; named there)
- [x] 3B.5 Tests: concrete cases for each added branch (valid and invalid `altTitles`, found by an older title, ambiguity between an older title and another room's title, `applyAudit` keeps the old title, the report carries counts only, a map without the field is byte for byte as before); edge cases C2, E12
- [x] 3B.6 Docs and indexes: `docs/shattered-maps/schema.md`, `locating.md`, `world-map-api.md`, the `.annotated` of the folders touched; the old `--separate` path from A2 is left as built unless the owner asks for its removal
- [x] 3B.S Exit gate of the core package green and recorded in test-results.md (2026-12-23), doc-impact 0 unresolved

State on exit: the core knows older titles; no data carries them yet.

### [x] Phase 3C — The readers learn older titles, then the proposal is reviewed (added by A4)
Goal:        Every reader that finds a room by title answers for the older titles too, so the data can be published without a reader refusing it or missing the room; the owner reviews the one-room proposal.
Depends on:  Phase 3B
Workflow:    W1

Work
- [x] 3C.0 Re-confirm the readers against the code and list them in A4: the DSL repo's `WorldMapApi.cs` (`SearchCore`, the room index at `:303-304`, the index counts, `UniqueAreaByTitle`) and `worldmap2.js`; the game client's `worldmap/session.ts` (`ask`, `titledRooms`, the search filter at `:286`), `search.ts`, `route/destinations.ts`; the mobile app's `dsl-client/features/world-map/search.ts` and `route/destinations.ts` (separate repo); and any strict reader of a published slice
- [x] 3C.1 Site (DSL repo, `Server.Dsl/AgentApi/WorldMapApi.cs`, `Server.Web.Public/wwwroot/js/maps/worldmap2.js`): `/search` also matches an older title and answers the room with its **current** title and a `matchedTitle` field (an additive field); `Server.Dsl.Tests` cases; the site is deployed by the owner or with `Server/deploy-local.ps1` for the local check, never for production
- [x] 3C.2 Game client (`apps/game-client/src/features/worldmap/session.ts` and the search results): a search hit counts for the printed title when `matchedTitle` (or the current title) equals it; `titledRooms` accepts the older titles. A client reading an older site (no `matchedTitle`) behaves as today
- [x] 3C.3 Mobile (separate repo, `shatteredarchive-mobile`): the same two spots, or the recorded reason it needs none (its search is by text for the player, not by arrival title)
- [x] 3C.4 Tests in each package (`pnpm --filter <pkg> test`, `dotnet test` for the site, the mobile package's own script); the exit gate of each touched package
- [x] 3C.5 New `proposed-map.md` and `typed-links.json` for the one-room design (rename `az17899` and `az17898` in place, their old titles as older titles, the typed exits moved to the renamed room, no new area); owner review; the owner's acceptance is dated here (replaces 3.5 and 3.S) (the owner accepted the one-room proposal on 2026-12-23)
- [x] 3C.S (2026-12-23)  the exit gate of every touched package, the owner's acceptance, names scan 0, doc-impact 0 unresolved (recorded in test-results.md, Phase 3C)

State on exit: readers and tools are built, nothing published. The owner deploys the readers before the data is published (the map file with a new field must not reach a reader that rejects it).

### [x] Phase 4 — Apply it, publish locally, and check the data, the API, the replay, the route and the screen
Goal:        The local site serves the tower rooms, a replay places the logged walks in them, and the owner can see them on the map page.
Depends on:  Phase 3C (amended: see A4; was Phase 3 accepted). Boxes 4.1 to 4.8 below are written for the two-room proposal and are re-based on the one-room proposal when Phase 3C ends (the rooms are the renamed `az17899` and `az17898`, the search is checked by both the new and the older titles, no new area, the index counts are unchanged)
Workflow:    W1, W2

Work
- [x] 4.1 (done 2026-12-23 on the one-room data: both publishes gave versionId 87aa46956459e474, the production manifest time stayed 2026-11-18 08:06:04) Copy `audited` to `audited-before-eclipse-tower` (a sibling folder), run the accepted commands from `proposed-map.md`, then `publish-audited.mjs --in <map.json> --out <audited folder> --date 2026-12-DD` **twice**: the same versionId both times (C8). Before and after, record the modification time of the DSL repo's `wwwroot/data/world-map/manifest.json`: unchanged (E11)
- [x] 4.2 (done 2026-12-23 after `deploy-local.ps1` with the owner's go; the live check found a gap in my 3C.1 code, fixed in the same phase, see A5) API check on the local site: `search?q=Eclipse%20Tower` and the other tower titles return rooms of the new (or renewed) rooms with the exact titles the game prints; `area/eclipse-tower?limit=300` returns the rooms and links, the renewed ids unchanged (E12); `index` counts are the old counts plus the added rooms; `area-links` has a row for the DSL area "Eclipse Tower" pointing at the new map area (E10); no typed exit from a tower room into Chamber of Repose or Chamber of Rest unless `proposed-map.md` accepted one (C9); the answered `versionId` is the published one (E13)
- [x] 4.3 (done 2026-12-23 with the owner's separate go; the old and the new map replayed over the same 448 day files because the Phase 2 run used 88, figures in evidence.md: off the map 9,136 to 6,552, both tower titles 0 off the map, wrong counts identical) Locator replay with the owner's go: the Phase 2.2 command again over the same days. The tower titles have `offMap` 0 (or only the named gaps) (C10); the areas' sure share and the wrong/checked sure share are no worse than the Phase 2.2 figures, and the figures are recorded beside each other (C3, MAPID-03)
- [x] 4.4 (done 2026-12-23 with a scratch node script over the published slices and core's own `findRoute` and `routeSteps`, not a jest test: the steps are `w` (door), `u`, `enter mirror`; the site's `route-areas` answers found: true) Route check (read only): with typed links accepted, `route-areas?from=<trail end room>&to=umbrus-caelum-r12` answers `found: true` and the client's route steps send `enter mirror` (a scratch jest test over the real api, deleted afterwards); with none accepted, record "no route into the hall by design" (C6, C9)
- [x] 4.5 (done 2026-12-23, looked at: phase-04_tower-area.png and phase-04_tower-floor-up.png, the area is Storm Keep az-a276 because no new area was made) UI check: `playwright/phase-04-tower-area.mjs` against `http://localhost:5000/maps/world-v2` (loopback, no sign-in, no write; the origin printed first, C13): open the new area, shot `screenshots/incremental/phase-04_tower-area.png`; look at it: the tower rooms with their titles, the exits and the door on the way in
- [x] 4.6 (done 2026-12-23: repo OK 3444 files, the published map input OK) Names scan over the new slices and `.ai-plans/proposed/<this item>`: 0 files (C11)
- [x] 4.7 Tests: None - this phase publishes and checks real data; the tool code is covered in Phase 1 and the client walk in Phase 5
- [x] 4.8 (done 2026-12-23: two lines added after the unmatched-titles paragraph) Docs and indexes: `docs/shattered-maps/verification.md:94-95` (one sentence: the tower rooms are on the map since this date); no end-user doc change (the map simply has more rooms)

Sign-off
- [x] 4.S (2026-12-23) Exit gate verified and recorded in test-results.md (date): both publishes gave the same versionId · production folder unchanged · API results recorded · replay figures recorded · route check recorded · shot looked at · names scan 0 · no code changed, builds and tests unchanged and green · the After diagram of W1 (the search finds the tower rooms) matches the API answers

State on exit: the local site serves the tower. Production still has the old map until the owner publishes. To go back: copy `audited-before-eclipse-tower` over `audited`.

### [x] Phase 5 — The tower walk in the game client, from the real titles
Goal:        A test walks the real titles and exits of the tower through the real session and proves a placed position at every step; the same walk with the tower rooms removed records the break.
Depends on:  Phase 4
Workflow:    W1

Work
- [x] 5.1 (done 2026-12-23) `apps/game-client/src/features/worldmap/__fixtures__/eclipseTowerWalk.json` (new): the walk's rooms (id, title, exits, link ids with targets and states) from the Phase 4 API answers, and the arrivals of the way in and the way out (command, move, title, exits); no description key, no host or machine name (C14)
- [x] 5.2 (done 2026-12-23) `apps/game-client/src/features/worldmap/session.eclipseTower.test.ts` (new), shape of `session.test.ts:7-84` (`room`, `area`, `fakeApi`): **T1** with the published rooms, every arrival is `located` and never `unmapped`; a step whose title is unique in the fixture is `sure`; the repeat after `open west` (`changed: false`, no move) keeps the room; the typed arrival through the mirror (`move: null`) is placed by title in the other area and is sure (C5, C6); the way back out the same. **T2** the same walk with the tower rooms removed from the fixture and the search: exactly the tower titles are `unmapped`, the next title the map has is `located` and sure, and a following title with look-alike rooms is not narrowed by the room before the stretch (C2). **T3** a fixture test: no room has a `description`, no string holds a host name (C14). Edge cases covered: C2, C5, C6, C14
- [x] 5.3 (done 2026-12-23) No production code changes. If T1 fails, that is a finding: stop and add Plan amendment A2 before touching `session.ts` or `positionService.ts`
- [x] 5.4 (done 2026-12-23) Docs and indexes: `apps/game-client/src/features/worldmap/.ai-context` (the fixture folder and the test: why the walk is pinned to real titles); end-user doc: no user-visible effect of the test

Sign-off
- [x] 5.S (2026-12-23) Exit gate verified and recorded in test-results.md (date): narrowed jest run of `worldmap/session` green · `pnpm typecheck` · `pnpm exec eslint` of the new files · the whole game-client suite green (a failing test is fixed now, even if this phase did not write it) · coverage of the new test file's subject unchanged (no new production code) · doc-impact for this phase's files 0 · the After diagram of W1 matches the T1 walk as asserted

State on exit: the walk is pinned by a test; nothing in the client changed.

### [ ] Phase 6 — Final checks, documentation sweep, and the owner's steps
Goal:        Everything touched is checked together, the documents say what the code and the map do now, and what is left for the owner is listed as unticked boxes.
Depends on:  Phases 1 to 5
Workflow:    W1, W2

Work
- [x] 6.1 (done 2026-12-23) Full checks with coverage: core build and tests; `pnpm test:guards`; `node scripts/check-locator-parity.mjs`; game-client: `pnpm typecheck`, the whole suite (in the background), `pnpm exec eslint` of every changed file, prettier `--check` of the files this plan created, `pnpm --filter @shatteredarchive/game-client build`. Record the counts
- [x] 6.2 (done 2026-12-23) `docs/shattered-maps/locating.md:109-119`: add the unmapped row to "What the player sees" (status line "Not on the map yet · last seen in <area>", the dot stays on the last room found) and a short section "A walk through rooms the map lacks" holding the W1 After diagram and how the player recovers
- [x] 6.3 (done 2026-12-23) `docs/shattered-maps/world-map-api.md:181-197`: add the connecting-path title check (MAPID-22) and the W2 After flow to the diagram of how a region reaches the published map; one sentence on `--titles` in the same section
- [x] 6.4 (done 2026-12-23) `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved; every finding is updated or recorded in `test-results.md` as `checked, still accurate: <reason>` or `unrelated change: <item>` (the known folder indexes: `services/shattered-maps-core/src/`, `services/shattered-maps-core/scripts/`, `apps/game-client/src/features/worldmap/`)
- [ ] 6.5 (deferred: the owner's step) Owner step, production publish, in this order (amended: see A6): the DSL repo's current C# API (it now carries the older-title `/search`, A5), then the same slices with the same command and date into `Server/Server.Web.Public/wwwroot/data/world-map`, then the deploy (deferred: the owner's, per `docs/shattered-maps/world-map-api.md:103`; the Tempest region's slices go in the same publish)
- [ ] 6.6 (deferred: the owner's step) Owner step, confirmation in play: walk from the trail into the tower, up, through the mirror and back with the map open; the position holds at every room (deferred: waits on the owner)
- [x] 6.7 (done 2026-12-23) Tests: None - checks and documents only

Sign-off
- [ ] 6.S (deferred: waits on 6.5 and 6.6, everything else ran green 2026-12-23) Exit gate verified and recorded in test-results.md (date): build · typecheck · lint · all tests of the touched packages · coverage of new code · guards · parity · doc-impact 0 unresolved · the After diagrams of W1 and W2 are in the developer docs and match the behaviour as built

State on exit: the tower is on the local map and pinned by tests; production waits on the owner's boxes 6.5 and 6.6.

## Risks and rollback

- **The cause may not be the one the published map points to.** The owner has not said what "break" looks like. Phase 2 can show another finding; then the plan stops for an amendment, and Phases 1 and 2 are the only work done (E8).
- **No go, no fix.** Phases 2 to 4 read the owner's logs and wait on their go (E7). Phase 1 alone delivers a tool.
- **Rooms may be renamed, not missing.** The community map's "Tower Gateway" and "Common Room of Eclipse Tower" may be the rooms the game now prints as "Eclipse Tower Gateway" and "Eclipse Tower". Phase 3 decides renew or add from the walked exits and places, and the owner reviews it (E12).
- **A way into a clan hall is clan-only.** Publishing `enter mirror` could send a non-member through; the default is to publish none (C9), which leaves a route from the trail to the hall unavailable until the owner decides.
- **Two items change one folder.** The Tempest region's slices are published locally and not yet in production. This plan builds on the folder as it is (E9) and the owner publishes both together (6.5).
- **Local data rollback:** copy `audited-before-eclipse-tower` over `audited`, and the local site serves the earlier map after its cache time. Production is never touched by the assistant.
- **A stale dot is still a stale dot.** Even with the rooms on the map, any other room the map lacks shows "Not on the map yet" with the dot on the last room. Out of scope, and the owner's call.

## Plan amendments

### A1 — 2026-12-23 — Phase 1, where the `titleReport.ts` index entry goes (minor)
Original plan: Edit map and box 1.7 name `services/shattered-maps-core/src/.annotated` for the `titleReport.ts` entry. Found: that file indexes only the files directly in `src/`; `locate/` has no index. Change: a new `services/shattered-maps-core/src/locate/.annotated` holds the entry (amended: box 1.7). Wider impact: none; `src/.annotated` is recorded as checked in `test-results.md`. Also: the report JSON carries `targets` only when `--titles` is given, so the default output is byte for byte what it was.

### A2 — 2026-12-23 — Phases 3 and 4, both names get a room (significant, approved by the owner 2026-12-23)
Original plan: the candidate path for Finding A was to renew az17898 and az17899 to the new titles (`--renew`), or add the tower as new rooms, the owner to decide at the review (3.3, 3.4). Found: the owner says the newest titles and text are accurate **and the old ones must keep working** in case the game brings them back. The published map already holds the whole walk under the old names (Trail W, door, to Tower Gateway az17899, U to Common Room az17898, U to Darkmoor Ascent) and the logs show the same rooms (same exits, same opening text) under the new titles. `add-area` treats a walked room with the same long text as a published room as a renamed room and never adds it (`addArea.ts` `matches`), so neither path was possible with both names. Options put to the owner: keep old rooms and add new ones (chosen), rename the old rooms, give a room two titles (schema, locator, C# site, out of scope). Change: `AddAreaOptions.separate` and `--separate "<walked title>"` in `add-area.mjs`: the walked room is added as its own room; an exit no walk followed takes the target and door of the same exit of the published twin as a `candidate` link with only the twin's walked sources (`AddAreaReport.fromTwin`; the printed line names it). Files outside the Edit map: `services/shattered-maps-core/src/publish/addArea.ts` and `.test.ts`, `scripts/add-area.mjs` and `.test.mjs`, `src/publish/.annotated`, `docs/shattered-maps/world-map-api.md`. Also approved: publish the typed exits `enter orb` and `enter mirror` (C9: the owner decided; `typed-links.json`). Wider impact: the existing `--is`, `--same-room` and `--renew` paths are unchanged (a pin wins over `separate`; 39 addArea tests, 1058 core tests green). Production has not been touched. Phase 3 now ends with the accepted two-name proposal; boxes 3.3 and 3.4 are amended.

### A3 — 2026-12-23 — a credits request is a separate work item (recorded, not built here)
The owner also asked that Umbrus Caelum be credited to its real contributor and not to Azah, that the credit line under the map title be removed, and that credits move behind a small expandable icon in the top bar (possibly a settings or info item). That is a different change (data credit per area, the web map page and the game client's map window), so it is captured as its own proposed work item and is **not** built in this plan. See the progress log.

### A4 — 2026-12-23 — one room under the new name, the old names kept (significant, approach approved by the owner 2026-12-23; phases 3B and 3C added)
Original plan: A2 gave each name its own room (two new rooms with the old ones' exits). Found at the Phase 3 review: the owner wants **one** room under the new name on the map, with the old name still placing the player and both acting as the same link-out. A plain merge (`mergeRooms`, `aliasOf`) cannot do it: a merged-away room is skipped by the locator (`locate/replay.ts:230,251`), by the game client (`session.ts:93`) and by the web page (`worldmap2.js:245`), so the old title would stop placing. The site's `/search` matches `room.title` only (`WorldMapApi.cs:810`) and the client keeps only hits whose title equals the printed one (`session.ts:286`). Options put to the owner: keep merged-away rooms answering (existing `aliasOf`, no new field), an "also known as" title on the room (**chosen**), keep two rooms (A2). Change: a new optional `altTitles` list on a room (name final after 3B.0); readers learn it (3B, 3C); `applyAudit` keeps the title it replaces; the published tower becomes `az17899` and `az17898` renamed in place with their old titles kept, the typed exits moved onto them, no new area. Files outside the original Edit map: the core schema, validator, index, locator, audit and scripts; in the DSL repo `WorldMapApi.cs`, `worldmap2.js` and the site tests; in the game client `worldmap/session.ts` and the search results; in the mobile repo the search and destinations (or the recorded reason it needs none). Wider impact: a map file with the new field is refused by a strict reader that predates it (schema.md: doors were the same case), so the readers are deployed before the data is published; the A2 code (`--separate`, the twin rule) stays as built and tested, unused by this item's data, unless the owner asks for its removal; the typed links in `typed-links.json` move from `eclipse-tower-r2` and `eclipse-tower-r1` to the renamed ids. Production is not touched by the assistant; the owner deploys the site and publishes the data. Phase 3 boxes 3.5 and 3.S stay open and are replaced by 3C.5 and 3C.S; Phase 4 is re-based when 3C ends.
Confirmed Edit map (3B.0, 3C.0, read against the code 2026-12-23). **Core:** `schema.ts` (`Room.altTitles`, `LIMITS.maxAltTitles`), `validate.ts` (field list and checks), `identity.ts` (`roomTitleKeys`, `matchRoom`), `locate/replay.ts` (title index), `discover/classify.ts` (`titleIndex`, link check), `publish/addArea.ts` (published index), `publish/applyAudit.ts` (`olderTitles`), `publish/retitleRooms.ts` and `scripts/retitle-rooms.mjs` (new), `index.ts`. Not changed, with the reason: `verify/azahIndex.ts` and `verify/verify.ts` compare two sources by title and text (no player is placed), `render.ts` and `export*.ts` draw or export only the title, `hierarchy.ts` indexes by id. **Site (DSL repo):** `Server.Dsl/AgentApi/WorldMapApi.cs` (`RoomIndex.OlderTitles`, `SearchCore`) and `Server.Dsl.Tests/WorldMapApiTests.cs`; not changed: `worldmap2.js` and `worldmap2-page.js` (they draw the title they are given and search through `/search`), `UniqueAreaByTitle` (area names, not arrivals). **Game client:** `worldmap/session.ts` (`titledRooms`, `hitHasTitle`), `worldmap/api.ts` (`SearchHit.matchedTitle`); the route destinations and the player's own layer read titles to show them, not to place. **Mobile (repo `shatteredarchive-mobile`):** `dsl-client/features/world-map/position/session.ts`, `position/positionApi.ts`, `locate/schema.ts` (hand-written), and `__tests__/position-test.ts`; the locator copies are generated and unchanged (`check-locator-parity` OK). The mobile session says to change it together with the web's, which is why it is ported here.

### A5 — 2026-12-23 — Phase 4.2, `/search` names the older title also when the current title contains the text (minor)
Original (3C.1): a room matched by its own title was answered with `matchedTitle` null, and an older title was named only for a room the own title did not match. Found by the live check on the redeployed site: the older title "Tower Gateway" sits inside the new "Eclipse Tower Gateway", so a search for the old printed title answered `matchedTitle` null and a client keeping exact titles (the game client and the phone) would not have placed the player. Changed (DSL repo `WorldMapApi.cs` `SearchCore`): `matchedTitle` is the older title that matched (the exact one when one equals the text) whenever one matched, and null when none matched or the own title is exactly the text. Wider impact: the field is additive and the clients already accept a title or a matched title equal to the printed one (`hitHasTitle`), so no client change; `world-map-api.md` row reworded; one site test rewritten and one added (178 WorldMap tests pass). The local site was redeployed with `deploy-local.ps1` (owner's go) and the three searches re-checked.

### A6 — 2026-12-23 — Phases 5 and 6, the After diagrams and the rollout order follow the one-room build (minor)
Original: the After diagrams of W1 and W2 and box 6.5 were written for two new rooms in a new area, "nothing in the client changes", and "nothing new is needed from the C# API". Built (A4): two renamed rooms with older titles in Storm Keep, a CHANGED client (`titledRooms`, `hitHasTitle`) and phone, a CHANGED site (`/search` with `matchedTitle`, A5). The After diagrams in this plan and in `docs/shattered-maps/locating.md` are redrawn to match. Box 6.5 changes: the owner publishes the C# API **first** (it now carries the older-title search), then the same slices with the same date, then the game client and the phone are built with the session change (a client without it keeps working as today, only an older title stays "not on the map"). Phase 5 deviation: the fixture is read with `fs` (the client's tsconfig lists JSON files by folder), so no config file changed.

## Progress log

- 2026-12-23: Phases 3B and 3C built. 3B (core): `altTitles` end to end, `retitle-rooms.mjs`, core tests 1076 passed. 3C: the site's `/search` answers older titles with `matchedTitle` (177 world-map tests passed), the game client and the phone's session read them (client suite 453 suites / 7740 passed, typecheck OK, parity OK; phone world-map suite 17 / 426 passed). The one-room proposal is written (`proposed-map.md`, the old one kept as `proposed-map-two-rooms.md`); a dry run over the published folder changes exactly 2 rooms and adds 3 typed links, valid under the strict reader, names scan OK. Waiting for the owner's acceptance (3C.5). Nothing is published; the site is not redeployed.
- 2026-12-23: The owner reviewed the Phase 3 proposal and asked for one room under the new name that answers to both names. Chose "also known as" titles on the room over merged-away rooms and over two rooms. Recorded as A4; phases 3B (core) and 3C (readers, then a new owner review) added. Nothing built for it yet; nothing published.
- 2026-12-23: Phase 3 worked with the owner's direction (go for the region pass given by "let's continue"). Region trace of the tower titles: 33 moves, 8 rooms. Hall-side trace: 78 moves, 15 rooms: 22 of 24 hall-side links match the published map, the other 2 and 5 tower-side moves are the new-name moves. Amendment A2: `add-area --separate` (both names get a room) and the twin-exit rule; the owner chose it and chose to publish `enter orb` and `enter mirror`. Dry runs wrote the private working maps; `proposed-map.md` and `typed-links.json` written; names scan OK on the item folder and on a copy of the working map. Waiting for the owner's review (3.5).
- 2026-12-23: Phase 1 done (item moved to active/): `titleReport.ts`, `ReplayView.arrival`, `replay-locator.mjs --titles`, tests (core 1049 passed, script test 6, titleReport coverage 100%), docs and indexes; deviation recorded as A1. Phase 2 starts with the owner's go for a log pass (box 2.1, deferred).
- 2026-12-23: Phase 2 done with the owner's go: replay over 88 day files (target `dsl-mud.org:4000`), typed-exit counts, `evidence.md` written, names scan OK. **F1 = Finding A**: "Eclipse Tower" (268) and "Eclipse Tower Gateway" (246) are 100% off the map; every one of 264 stretches ends at a published room, sure. No code changed. Phase 3 waits on a separate owner go for the region pass (3.1).
- 2026-12-23: plan written against 522b0ef2. Research: the local site's published map (versionId `abcb8abc9b3b30de`) has no room titled "Eclipse Tower" or "Eclipse Tower Gateway"; Umbrus Caelum (26 rooms) and Storm Keep (25 rooms) read through the API; the client code paths for an unmapped arrival read. No log was read. Classifier MAPID-22 added with the owner's approval.
- 2026-12-23: the owner accepted the one-room proposal (3C.5, 3C.S ticked). Phase 4 run on the one-room data: backup `audited-before-eclipse-tower`, retitle plus typed links, local publish twice with the same versionId 87aa46956459e474, production manifest time unchanged, live API checks of the new titles, links, typed links and counts, route steps `w`, `u`, `enter mirror`, two screenshots looked at, names scan OK, one sentence in verification.md. Deferred and still open: 4.2 older-title search (needs the owner to redeploy the local site, whose running build predates the C# change) and 4.3 replay (needs the owner's separate go for the log pass). Deviation: 4.4 used a scratch node script, not a jest test.

## Plan sign-off

- [ ] Every phase above is ticked (work, sign-off and heading boxes)
- [x] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved
- [x] (2026-12-23, W1 in locating.md, W2 as the pipeline flow in world-map-api.md) The After diagrams are in the developer doc(s) (`docs/shattered-maps/locating.md`, `docs/shattered-maps/world-map-api.md`) and match the built behaviour
- [ ] Owner sign-off recorded: Signed off by the user on <yyyy-mm-dd>
