# Tech plan: World map extensions, round 2

Item: item.md · Scope: scope.md · Planned against: release/dev @ a2d812d (ShatteredArchive), main @ 9407cfab (DSL), 3343d8f (shatteredarchive-mobile) · Date: 2026-11-27
Standards: docs/standards/typescript.md, csharp.md, scss.md, javascript.md (two sections added 2026-11-27)  ·  Data classification: personal
Edge-case catalog: theming-dark-mode, persisted-settings-and-defaults, shared-event-bus, pointer-interaction, world-map-identity, local-only-features, game-data-privacy, ansi-color-handling, cloud-synced-user-content, connection-lifecycle, log-tailing, live-stream-views, mobile-screen-insets, web-to-app-port, test-environments, public-page-seo  ·  Classifiers added (user-approved): CLOUDSYNC-04, EVENTBUS-02, MAPID-02

Path prefixes: `GC:` = `apps/game-client/src/`, `CORE:` = `services/shattered-maps-core/src/`, `DSL:` = `C:/Projects/DSL/Server/`, `MOB:` = `C:/Projects/shatteredarchive-mobile/dsl-client/`.

## Goal

The map tells the player which room they are in from their recent rooms and moves, shows how sure it is (dot size and opacity, and fog opacity), and the
other 22 listed changes and the log audit work on the surfaces they apply to. Measured by: the log replay reports candidates and confidence per
arrival, and each item has a test or a screenshot named in its phase.

## Owner decisions this plan follows (2026-11-27)

| Topic | Decision |
|---|---|
| Split | One plan for everything |
| Item 22 | Keep following the position while the map is closed; stop drawing and avoidable site requests |
| Item 5 | Umbrus Caelum is published for everyone |
| Surfaces | An item that names none applies to every map that lacks it |
| Item 11 | The map picture itself becomes dark |
| Item 14 | Selecting a room offers a **Description** button that opens the popup |
| Item 19 | The directions map icon opens the new map when the area is on it, else behaves as today |
| Item 23 extras | Room description matching, "I am here", and the player's own walked links are included. Sector is not used |
| Fog | Movement-based matches record visits with their confidence; less sure rooms are drawn fainter; the backup carries the confidence |

## Out of scope

- A position dot on the website or phone.
- Personal auto-mapping from scratch (`2026-08-13_game-client-world-mapping`), and the realistic world pictures plan.
- Doors for the Simulacrum's world. Open or closed door **state**: only "has a door" and "is locked" as the data records them.
- Production publish and deploy, and mobile store builds: the owner's.
- Making the look-alikes that share title, exits and description distinct without movement.
- A room popup on the phone (item 14 names the game client and Shattered Archive; say if the phone app was meant too).

## Workflows (before and after)

### W1 — Placing the player on the map        changed by: Phases 1, 2, 3

Before (entry `GC:features/worldmap/useWorldMap.ts:92`, match `GC:features/worldmap/session.ts:92-142`)

```mermaid
flowchart TD
  A["game:room-data"] --> B["window and fog recorder each call session.observe"]
  B --> C["match title and exit set in the last area"]
  C -->|"no match"| D["site title search, at most 4 areas"]
  C --> E["every match gets the same dot"]
  D --> E
```

After

```mermaid
flowchart TD
  A["game:room-data"] --> M["NEW movement tracker emits room-arrival with the move that led there"]
  T["NEW buffer of the room text"] --> P
  M --> P["NEW position service, the only caller of observe, one arrival at a time"]
  P --> S["CHANGED session finds matching rooms, search answers cached"]
  S --> L["NEW locator follows learned and map links from the previous candidates"]
  L --> C["NEW candidates each with a confidence"]
  C --> W["CHANGED window draws each dot by confidence"]
  C --> F["CHANGED fog recorder stores confidence"]
  H["NEW I am here"] --> P
  X["disconnect"] -->|"NEW reset"| P
```

### W2 — Fog of war visits and backup        changed by: Phase 5

Before (`GC:features/worldmap/fog/visitRecorder.ts:34-51`, `DSL:Server.Dsl/Maps/MapVisitSync.cs`)

```mermaid
flowchart TD
  A["room-data"] --> B["record only when exactly one exact match"]
  B --> C["visit id kept in the browser"]
  C -->|"Sync now"| D["site unions ids"]
```

After

```mermaid
flowchart TD
  A["position snapshot"] --> B["CHANGED record every shown candidate with its confidence, only upwards"]
  B --> C["sure visits as today, NEW tentative visits with a number"]
  C --> D["CHANGED rooms drawn fainter the less sure"]
  C -->|"Sync now"| E["CHANGED site merges ids and keeps the highest confidence"]
  E -->|"NEW refused by an older site"| G["send ids only and say faint rooms were not backed up"]
```

### W3 — Getting data into the published map        changed by: Phases 12, 13

Before (`CORE:publish/audited.ts:98`, `services/shattered-maps-core/scripts/publish-audited.mjs`)

```mermaid
flowchart LR
  A["community map import"] --> B["log walk verdicts"] --> C["audited file"] --> D["publish"]
```

After

```mermaid
flowchart LR
  P["published layer, slices merged"] --> Q["NEW doors from the community database"]
  Q --> R["NEW Umbrus Caelum added from the log walk"]
  R --> S["NEW log audit, newest entry wins"]
  S --> D["publish to the local audited folder"]
  S -->|"NEW local only"| H["description history files"]
  D -->|"owner step"| PR["wwwroot for production"]
```

### W4 — Reading a room's description        changed by: Phases 6, 8, 9

Before: the website and phone show plain description text in a panel (`DSL:Server.Web.Public/wwwroot/js/maps/worldmap2-page.js:453-474`); the game client shows none.

After

```mermaid
sequenceDiagram
  participant U as Player
  participant M as Map page or window
  participant S as Site API
  U->>M: select a room, press Description (NEW)
  M->>S: GET /api/world-map/room/ID/look (NEW)
  S-->>M: coloured text from the observed rooms, else the map text
  M-->>U: terminal styled popup with ANSI colours (NEW)
```

### W5 — Directions page map link        changed by: Phase 10

Before (`DSL:Server.Web.Public/Views/Directions/_RenderArea.cshtml:52-56`): the icon opens the Mapper site when the area has legacy map data.

After

```mermaid
flowchart TD
  A["area row"] --> B{"NEW area on the published map"}
  B -->|"yes"| C["NEW icon opens maps world page at that area"]
  B -->|"no"| D["as today"]
  A2["phone saved area card"] --> E["NEW Map button when the area is listed"]
```

## Standards applied

- TypeScript: pure logic in its own module, co-located tests, no new `any`, storage fails safe, effects unsubscribe and abort, local-only client code behind a build constant.
- C#: logic in `Server.Dsl`, thin controllers, `BadRequest(new { error })`, `VaryByQuery` for query endpoints, xunit with `async Task`, local-only code compiled out without `CopilotLocal`.
- SCSS: palette variables per module, `color-scheme` set on themed surfaces.
- JavaScript: website page features in new IIFE files tested with `node:test` and Playwright; new script logic in core TypeScript with a thin `.mjs`.

## Behaviour specified here (so phases do not guess)

### The locator (`CORE:locate/locator.ts`, new, pure)

Input per arrival: previous state `{candidates:[{id,weight}], trust}`; view `{title, exits, description?, move|null, changed}`; the rooms matching the title; room and learned-link lookups.

1. `fit(room)` = 1 when the exit sets are equal, 0.35 when one contains the other (hidden or closed door, stale map), else 0.1.
2. Description: when the view has one and some matches carry the same normalized text (whole, else first 100 characters), keep only those.
3. No match: result `none`, state emptied. One match: it wins (`unique`), trust 1 (0.6 when fit < 1).
4. Followed: with a move, each previous candidate follows `learned[id][dir]`, else the map link; a destination among the matches gains `weight × linkTrust` (learned 1, confirmed 1, candidate 0.9, conflict 0.5). Unchanged view with a move also keeps matching previous rooms at `weight × 0.2` (a refresh or an identical neighbour). No move and a changed view (follow, flee) spreads each previous weight over all its linked matches. No move and an unchanged view changes nothing.
5. Followed result non-empty: weights `gain × fit`, normalized. `trust = min(1, previous + 0.2)`, `× 0.7` when the winning link is a conflict, capped at 0.8 when there was no move. (amended: see A1)
6. Otherwise `matched`: the best-fit class of the matches, equal weights. Trust 1, but 0.6 when a move contradicted a non-empty previous state.
7. `confidence = weight × trust × (fit == 1 ? 1 : 0.6)`. **Sure** = exactly one candidate and confidence ≥ 0.95.

### Dot, fog and status

- Dot radius `tile × (0.12 + 0.30 × (1 − c))`, opacity `0.35 + 0.65 × c`: surer is tighter and more solid. Candidates with `c ≥ 0.02` get a dot, at most 200.
- The dot is inserted before the renderer's labels layer, so stair chevrons always paint over it. On a tile with stairs a sure dot sits `0.55 × tile / 2` below centre.
- Status: sure = **You are here**; one candidate, not sure = **You are probably here**; several = **One of N rooms (the biggest chance is the tightest dot)**.
- Fog room opacity `0.3 + 0.7 × c`; sure rooms are solid.

## Edit map

Line numbers as of the commits above. "new" = file does not exist.

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| CORE:locate/locator.ts, locate/roomText.ts | new | — | Locator; room title, description and exits from text | 1 |
| CORE:index.ts | exports | `export * from './fog.js'` | Export both | 1 |
| CORE:locate/replay.ts + services/shattered-maps-core/scripts/replay-locator.mjs | new | — | Measure candidates and confidence over logs | 1 |
| apps/copilot-server/src/world/parseRoom.ts | 100-115, 136-158 | `function describe`, `parseRoomView` | Use the core description reader | 1 |
| GC:features/movement/movementTracker.ts | 180-206 | `private onRoomData` | Emit `shatteredarchive:room-arrival` once per view | 2 |
| GC:features/worldmap/position/positionService.ts, roomTextBuffer.ts, learnedLinks.ts | new | — | Single owner of tracking | 2 |
| GC:features/worldmap/session.ts | 12-27, 78-143 | `createWorldMapSession` | Use the locator, return confidences, cache searches | 2 |
| GC:features/worldmap/useWorldMap.ts | 53-103 | `function useWorldMap` | Subscribe to the service | 2 |
| GC:pages/MainContainer.tsx | 165-172 | `startVisitRecorder` | Bind the service before the recorders | 2 |
| GC:features/worldmap/viewport.ts | 107-117 | `polygonDot` | Radius and offset from confidence and stairs | 3 |
| GC:components/WorldMapWindow.tsx | 126-153, 197-247, 331-356 | `statusText`, `floorPick`, `data-you-are-here` | Dots, status, floor follow, "I am here" | 3 |
| GC:components/MapHelp.tsx | 23-37 | `Where you are` | Help text | 3 |
| CORE:schema.ts, validate.ts | schema 212-231, validate 126-140 | `interface Link`, `function link` | `door?: 'door' \| 'locked'` | 4 |
| CORE:render.ts | 28-59, 523-583, 585-697 | `RenderView`, `glyph`, `traceLayer` | theme, certainty, beyond, rotated arrows, bigger self-loop, door glyph | 4 |
| scripts/publish-map-renderer.mjs → DSL:Server.Web.Public/wwwroot/js/maps/worldmap2.js(.sha256) | generated | — | Rebuild bundle | 4 |
| CORE:fog.ts | applyFog | `export function applyFog` | Unchanged input contract; drop `door` on stubbed links and filter `beyond` | 4 |
| GC:features/worldmap/fog/visits.ts, useVisited.ts, visitRecorder.ts | whole files | `VisitStore` | Confidence per visit | 5 |
| GC:features/worldmap/sync/backup.ts | 19-23, 79-108 | `MapBackupWorld`, `syncBackup` | `tentative`, fallback | 5 |
| DSL:Server.Dsl/Maps/MapVisitSync.cs | World class, Parse, Write | `sealed class World` | `tentative` merge by maximum | 5 |
| DSL:Server.Dsl/AgentApi/WorldMapApi.cs | 49-57, 162-233, 237-276 | `RoomIndex`, `AreaCore`, `Rooms` | `beyond` in area answers; `Look` | 6 |
| DSL:Server.Web.Public/Controllers/WorldMapControllerBase.cs | 47-68 | `[HttpGet("room/{id}")]` | `room/{id}/look` | 6 |
| DSL:Server.Web.Public/Controllers/WorldMapController.cs | 18-40 | `protected override WorldMapApi Api()` | Give the DSL world the observed-room lookup | 6 |
| GC:features/worldmap/viewport.ts, settings.ts | IDENTITY :25, settings 9-53 | `IDENTITY`, `parseSettings` | Default scale 0.7; `tutorialSeen` | 7 |
| GC:components/WorldMapWindow.tsx | 249-261, 496-509, 564-748 | `renderSvg`, `onClick`, JSX | Dark theme, legend, areas panel, selection toggle, tutorial | 7 |
| GC:components/MapAreaPicker.tsx, MapLegend.tsx, MapTutorialCard.tsx | new | — | Panels | 7 |
| GC:styles/WorldMapWindow.module.scss | 10-22, 94-112 | `.window`, `.viewport` | Border, dark surface, scrollbars | 7 |
| GC:features/worldmap/api.ts | 111-156, 286-336 | `asAreaPage`, `getArea` | Carry `beyond`; `getLook` | 8 |
| GC:components/MapRoomModal.tsx (+ scss module) | new | — | Popup with `ansiToHtml` | 8 |
| DSL:Server.Web.Public/wwwroot/js/maps/worldmap2-page.js | 244-266, 329-353, 453-474, 743-767 | `showTerrainKey`, `renderArea`, `showRoom`, click | zoom 0.7, ghosts, theme, toggle, hooks for new files | 9 |
| DSL:…/js/maps/worldmap2-picker.js, -popup.js, -tutorial.js, -help.js | new | — | Sort and filter, popup, tutorial, help | 9 |
| DSL:Server.Web.Public/Views/Maps/WorldMapV2.cshtml, wwwroot/css/worldmap2.css | 17-73; 105-145 | `wm2-controls`, `.wm2-surface` | Controls, scripts, border, dark surface | 9 |
| DSL:Server.Dsl/AgentApi/AreaWorldMapLinks.cs, Controllers/WorldMapController.cs | new; add route | — | Static area links | 10 |
| DSL:Server.Web.Public/Views/Directions/_RenderArea.cshtml | 52-56 | `Constants.ShatteredMapsUrl` | New-map link when listed | 10 |
| MOB:components/walkable-areas/WalkableAreaCard.tsx, app/(tabs)/world-map.tsx, features/world-map/api.ts | card 10-30; tab 1 | `WalkableAreaCard` | Map button and deep link | 10 |
| MOB:features/world-map/html.ts, storage.ts, components/world-map/WorldMapScreen.tsx | html 40-44, 113-216; screen 300-345 | `PAGE_SCRIPT`, `SectionList` | Phone map changes | 11 |
| CORE:publish/applyDoors.ts, publish/addArea.ts + scripts/apply-doors.mjs, add-area.mjs | new | — | Doors and Umbrus Caelum | 12 |
| CORE:import/azah.ts | 436-456 | `const link: Link` | Set `door` from `ExitKindID` 1 / 2 on future imports | 12 |
| CORE:verify/roomAudit.ts, publish/applyAudit.ts + scripts/apply-audit.mjs; apps/copilot-server/src/world/auditCli.ts, auditMain.ts | new | — | Log audit | 13 |
| DSL:Server.Web.Public/Controllers/Copilot/WorldMapHistoryController.cs, Server.Dsl/AgentApi/WorldMapHistory.cs, wwwroot/js/maps/local/worldmap2-history.js | new | — | Local-only history | 13 |
| DSL:Server.Web.Public/Server.Web.Public.csproj, docker-compose.yml, scripts/verify-prod-output.mjs | csproj 15-19, 47-50; compose 22-35; verify :24-26 | `CopilotLocal`, `FORBIDDEN_IN_PROD` | Keep history out of production | 13 |
| GC:components/MapRoomModal.tsx, apps/game-client/vite.config.ts, deploy/game-client.Dockerfile, deploy/docker-compose.shattered-archive-experimental.yml, scripts/check-local-only.mjs | vite 45-46; Dockerfile 50-62; compose 157-159; check 36-57 | `__SIMULACRUM_ADMIN_LOCAL__`, `FEATURES` | History tab behind `__MAP_HISTORY_LOCAL__` | 13 |
| docs/shattered-maps/{surfaces,user-guide,world-map-api,schema,map-backup,import-azah,verification}.md, docs/game-client.md, docs/copilot/world-memory.md; DSL docs/agent/world-map-api.md; MOB docs/features/world-map.md; `.ai-context`/`.annotated` of touched folders | — | — | Documentation, in the phase that delivers the behaviour | each |
| docs/shattered-maps/locating.md, room-popup.md, log-audit.md | new | — | Developer docs with the After diagrams | 3, 8, 13 |

Doc-impact: `check-doc-impact.mjs --files` also lists many documents that only share a generic file name (`session.ts`, `schema.ts`, `render.ts`, `backup.ts`) from
other features. Each phase records those in `test-results.md` as `unrelated change` after checking the line that matched.

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| E1 | MAPID-02 | A map link is wrong and leaves one candidate | Not sure unless rules 5-7 say so; the next contradiction lowers trust and widens | 1: wrong-link test |
| E2 | MAPID-01 | Look-alike rooms; transient contents | Candidates are never merged; contents are never used to identify; audit and Umbrus import carry no contents | 1, 12, 13 tests |
| E3 | EVENTBUS-02 | Window, fog recorder and "I am here" all want the position | Only the service calls the tracker | 2: all consumers mounted, one arrival = one step |
| E4 | EVENTBUS-01 | New listeners on `game:room-data`, raw data, command-sent | Unique keys; app listeners still receive | 2 test per event |
| E5 | CONNLIFE-02 | Disconnect mid-route | Candidates, trust, text buffer and queued arrivals cleared | 2 test |
| E6 | CONNLIFE-01, CONNLIFE-03 | Late close of a replaced socket; world switched after connect | Reset follows `subscribeSession`; learned links are read for the world of the arrival | 2 tests |
| E7 | LIVESTRM-01 | Room text buffer | At most 400 lines, cleared on each arrival and command, listener removed on unbind | 2 test |
| E8 | - | A refresh eats a queued move, then the real arrival has none | Rule 4's unchanged and no-move cases recover | 1 test replaying that order |
| E9 | - | Arrivals faster than area loads | Processed in order, never aborted; over 20 queued: drop to newest and reset; a search is skipped while a newer arrival waits | 2 test |
| E10 | - | Darkness, follow, flee, recall, teleport | Darkness keeps the state and marks the next move unknown; others widen by rules 4 and 6 | 1, 2 tests |
| E11 | - | Map unreachable or room unmapped | State emptied, last area still shown, fog records nothing | 2 test |
| E12 | ANSI-01 | Coloured room text in tracking and popup | Stripped for matching; raw kept for display; wrapped escapes rejoined first; unknown colour shows as plain text | 1, 8, 9 tests |
| E13 | ANSI-02 | BEL and OSC in room text | OSC removed before BEL; raw untouched | 1 test |
| E14 | - | Large look-alike area (200+ candidates) | Dot cap and fog writes grouped; no per-arrival full redraw of the SVG | 3, 5 tests |
| E15 | CLOUDSYNC-04 | `tentative` sent to a site without it; `door` read by an older reader | Client falls back to ids only and says so; publish doors only after readers with the field are built | 5 test; 12 order |
| E16 | CLOUDSYNC-01 | New backup field | Site accepts exactly what the client sends | 5 test and real POST |
| E17 | CLOUDSYNC-02 | Device that never loaded syncs | Merge by union and maximum, never replace | 5 two-store test |
| E18 | CLOUDSYNC-03 | Visit or learned link for a room id that left the map | Kept, not applied | 2, 5 tests |
| E19 | SETTINGS-01, -02, -04 | `tutorialSeen` added to map settings | Only a strict boolean true is stored as seen; defaults not frozen on other writes; one write path | 7 test |
| E20 | SETTINGS-03, -07 | Settings replaced or rebuilt | `parseSettings` returns the new field for every route | 7 test |
| E21 | SETTINGS-05 | Old visit records (value 1) | Read as sure with no rewrite | 5 test |
| E22 | SETTINGS-06 | Tutorial never shown vs reset | Absent = not seen; reset writes false | 7, 9, 11 tests |
| E23 | PORT-02 | Phone tutorial flag is async | Card not shown and nothing written until the read has finished; failed read is retried | 11 test |
| E24 | PORT-01 | Phone gets popup-free map plus renderer options | The phone uses the site's renderer bundle: an older cached bundle ignores new options without error | 11 test with old options |
| E26 | POINTER-01, -02, -03 | New clickable items inside the pan surface | Capture only past the drag slop; deltas taken before state update; wheel stays non-passive | 7, 8 tests and Playwright |
| E27 | - | Second click on the selected room | Clears ring, line text and traced exits; a drag does not toggle | 7, 9, 11 tests |
| E28 | TH-01, -02, -03, -04 | Dark picture, new panels, inputs, popup | Scrollbars, native controls, every state, placeholder and selection themed | 7, 8, 9, 11 screenshots |
| E29 | TH-05 | Renderer theme cached in rendered HTML | Theme is a render input, so a change redraws | 7 test |
| E30 | - | Fog on, with beyond tiles, area names, popup, picker | Nothing unvisited is named; popup only for drawn rooms; picker lists areas but opens fogged | 4, 7, 8 tests |
| E31 | - | Player's own added rooms | Take part in tracking; no popup call for them (local text shown) | 2, 8 tests |
| E32 | - | Beyond tile cell already occupied or target missing | Chip and arrow only, no overlap | 4 test |
| E33 | - | Look endpoint: unknown, malformed id, no observed text, same name in several places | 400 / 404 / map text with `source: "map"`; the variant must match the room's description or exits | 6 tests and curl |
| E34 | PRIVNAME-01 | Observed or audited text holds player names | Look answers never include objects or contents; audit and Umbrus output scanned by `check-private-names` and a unit scrub | 6, 12, 13 |
| E35 | LOCAL-02 | History routes, files and script in shared projects | Absent from the production build output | 13 `verify-prod-output.mjs` |
| E36 | LOCAL-01, -04 | New `__MAP_HISTORY_LOCAL__` constant | Only from env or build arg; own guard entry and marker | 13 guard tests, production build scan |
| E37 | LOCAL-05 | Local URLs in code or docs | Hostnames and placeholders only | 13 scan |
| E39 | - | Sandbox world | Never receives DSL observed text, doors, audit or history | 6, 12, 13 tests |
| E40 | LOGTAIL-01 | Audit reads rotated jsonl folders | Only `.jsonl`, found by listing, partial last line skipped | 1, 13 tests with a plain-text twin |
| E42 | - | Audit: newest view partial, dark or brief | Only fully parsed text of a uniquely located room counts; exits are added, never removed | 13 tests |
| E43 | - | Republish drops layout or published fields | Patches start from the published layer; placements, credits and counts compared before and after | 12, 13 check |
| E44 | INSET-01, -02 | Phone search box, help and tutorial controls | Inside safe areas, above the keyboard, reachable in landscape | 11 test and emulator capture |
| E45 | TESTENV-01, -02 | Browser and emulator checks | Dev origins only, printed first; synthetic fixtures | 9, 11, 14 |
| E46 | SEO-01, -02 | Directions and map views changed | Titles and descriptions unchanged and still pass the guard test | 9, 10 `dotnet test` |
| E47 | - | Directions area name has no or two map matches | No link; override table for known differences; count reported | 10 tests |
| E48 | - | "I am here" on a room with another title | Refused with a message; state unchanged | 3 test |
| E49 | - | Learned link recorded from a wrong guess | Written only when both ends are sure; dropped when a later sure step contradicts it | 2 tests |
| E51 | APICACHE-01 | A map API answer served from the site's response cache to the cross-origin game client | It carries the caller's CORS header (fixed locally, A8; production on the next deploy) | 3: pipeline-order guard; repeated GETs from several origins |
| E50 | MAPID-03 | A link is followed after a view that did not change, or among 6+ rooms that print alike, and is wrong | Not "sure" from the link alone (amended: see A3; was 2+ alike, A1) | 1: unchanged-view and six-alike tests; replay over all logs |
| E52 | OVERLAY-01, TH-01 | The settings menu is taller than a small map window | It scrolls inside the window with a dark bar, so the backup buttons can be reached (see A12) | 7 screenshots (menu top and bottom) |
| E53 | OVERLAY-02 | The popup is portaled to the page body, outside the app root that sets the font | It sets its own font; nothing it relied on is lost (see A14) | 8 screenshots |
| E54 | - | The map page at phone width | The floor buttons take their own row instead of running into the zoom buttons | 9 screenshot |
| E55 | INSET-01 | The map and Directions screens in landscape | The side insets are respected: nothing under the navigation bar | 11 emulator captures |

Classifiers not applicable: PORT-01 beyond E24 (no engine is ported), PORT-03 (phone map holds no character identity), LOCAL-03 (no new workspace project),
LOGTAIL-02 and -03 (nothing follows a live log), FALLBACK, ADMIN, AUTOAPPR, RUNLOOP, CMDTPL, WEBARCH, UNREAD, EXPO, WORKITEM files were not selected.

## Verification toolbox

Run from `C:/Projects/ShatteredArchive` with `pnpm --dir` / `--filter`; never a bare jest.

| What | Command |
|---|---|
| Core build, test | `pnpm --filter @shatteredarchive/shattered-maps-core build` · `... test` |
| Copilot server | `pnpm --filter @shatteredarchive/copilot-server build` · `... test` |
| Game client | `pnpm --filter @shatteredarchive/game-client test` · `pnpm typecheck` · `pnpm lint` · `pnpm --filter @shatteredarchive/game-client build` |
| Coverage | add `-- --coverage --collectCoverageFrom=<changed files>` to the package test |
| Guards | `pnpm test:guards` · `node scripts/check-local-only.mjs` · `node scripts/check-private-names.mjs` · `node scripts/publish-map-renderer.mjs --check` |
| Site | `dotnet build -c Release` and `dotnet test` on `DSL:Server.Dsl.Tests` · `node --test C:/Projects/DSL/Server/scripts/*.test.mjs` · `node C:/Projects/DSL/Server/scripts/verify-prod-output.mjs` |
| Site local deploy | `C:/Projects/DSL/Server/deploy-local.ps1`, then live calls against the local site |
| Phone | `pnpm --dir C:/Projects/shatteredarchive-mobile/dsl-client test -- --runInBand` · `... lint` |
| Browser shots | `C:/Projects/Shattered-AI/tools/browser-test` against the stack the owner runs; scripts in this folder's `playwright/` |
| Emulator | `docs/claude/emulator-testing.md` first |
| Docs | `node scripts/check-doc-impact.mjs .ai-plans/proposed/2026-11-18_world-map-extensions-round-2` (path moves to `active/`) |

**Exit gate of every phase:** build, typecheck, lint and all tests of the touched packages green; new code covered; API and UI checks done; doc-impact 0 unresolved;
results recorded in `test-results.md`.

## Items 24-26: room search and looking around (added 2026-11-27, amendment A20)

Planned against: ShatteredArchive `release/dev` @ `a2d812d` with Phases 1-12 uncommitted, DSL `main` @ `9407cfab`,
shatteredarchive-mobile `main` @ `206e63f`. Find each site by its anchor: Phase 13 may move lines.
Edge-case catalog also applied here: api-response-caching, overlay-layout. Classifiers added (user-approved): MAPID-04, MAPID-05, PORT-04.
Paths: `web:` = `apps/game-client/src/`; `core:` = `services/shattered-maps-core/src/`; `site:` = `DSL:Server/Server.Web.Public/`;
`mobile:` = `shatteredarchive-mobile/dsl-client/`.

### Behaviour

**Room search** (website, web client, phone). Part of a room title, at least 2 characters. Results are grouped by continent, then area,
with a count per area. Choosing an area opens it with every matching room marked; choosing one room centres on it. The client follows
further result pages up to 500 matches and says when more were not shown. Hand-added rooms are included where they already are.

**List and map.** The browse panel on every surface has the same two-way switch, "List" and "Map". List is continent headings with area
names. Map is the continent picture; a box opens that area. The choice is remembered on the device.

**Reset view.** Web client and phone: back to the player's area and floor, centred, following again; it also closes search and browsing
and turns peek off. Website, "Back to start": back to the continent, area, floor and zoom shown before the first search or browse step;
hidden when there is nothing to go back to.

**Fog** (web client, and new on the phone; the website has none). Off, my account, or this character, as in the web client today. With fog
on, search lists only visited rooms (faint visits count, as they do on the map).

**Peek through the fog.** A toggle shown only while fog is on. It draws the area as if fog were off, with unvisited rooms dimmed, and a
line "Peeking: not recorded". It writes and syncs nothing. It is not remembered: Reset view, closing the map or changing world turns it
off. Planning choice to confirm: a peeked room can be opened for its description, since peeking is for seeing what is around.

**Phone position.** The same position behaviour as the web client (items 22, 23): confidence-sized dot, "I am here", tracking that
continues while the map tab is closed and fetches only what placing needs.

### Workflows (before and after)

#### W6 — Finding a room by name        changed by: Phases 16, 17, 21

Before (`web:features/worldmap/api.ts:320`, used by `session.ts` only):

```mermaid
flowchart TD
  A["Player wants a room by name"] --> B["Browse area names by hand"]
```

After:

```mermaid
flowchart TD
  A["NEW player types part of a room name"] --> B["NEW search site, following pages"]
  B --> C{"NEW fog on"}
  C -->|"yes"| D["NEW keep visited rooms only"]
  C -->|"no"| E["Keep all"]
  D --> F["NEW group by continent and area with counts"]
  E --> F
  F --> G["NEW open the area with matches marked"]
```

#### W7 — Looking around and coming back        changed by: Phases 16, 18, 21

Before (`web:components/WorldMapWindow.tsx:508`, `:830`):

```mermaid
stateDiagram-v2
  Following --> Browsing: pick an area from the list
  Browsing --> Following: Reset view
```

After:

```mermaid
stateDiagram-v2
  Following --> List: browse
  Following --> Picture: NEW browse as map
  List --> Picture: NEW switch
  Picture --> List: NEW switch
  List --> Viewing: pick an area
  Picture --> Viewing: NEW pick a box
  Viewing --> Peeking: NEW peek, fog on only
  Peeking --> Viewing: NEW peek off
  Viewing --> Following: Reset view
  Peeking --> Following: NEW Reset view clears peek
```

#### W8 — Phone position and fog        changed by: Phases 19, 20

Before (`mobile:components/world-map/WorldMapScreen.tsx:135`):

```mermaid
flowchart TD
  A["Game sends room data"] --> B["Map tab ignores it"]
  C["Player opens an area"] --> D["Draw the whole area"]
```

After:

```mermaid
flowchart TD
  A["Game sends room data"] --> P["NEW position service places the player"]
  P --> V["NEW record visit in the current scope"]
  P --> T["NEW dot on the map tab"]
  C["Player opens an area"] --> F{"NEW fog on and not peeking"}
  F -->|"yes"| G["NEW draw visited rooms only"]
  F -->|"no"| D["Draw the whole area"]
```

### Edit map (items 24-26)

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| scripts/publish-map-renderer.mjs | 24-28 | `MODULES` | add `fog.js`, export `applyFog` | 15 |
| site:wwwroot/js/maps/worldmap2.js and .sha256 | generated | | republished | 15 |
| site:wwwroot/js/maps/worldmap2-search.js | new | | search, grouping, paging | 16 |
| site:wwwroot/js/maps/worldmap2-page.js | 100-200, 324-339 | `loadIndex`, `fillContinents`, `renderContinent` | list and map switch, matches marked, Back to start | 16 |
| site:wwwroot/js/maps/worldmap2-picker.js, Views/Maps/WorldMapV2.cshtml (42-47), its stylesheet | | `wm2-find` | search box, switch, button | 16 |
| web:features/worldmap/search.ts | new | | paging, fog filter, grouping | 17 |
| web:features/worldmap/api.ts | 211-229, 320-321 | `asSearch`, `async search` | offset and `nextOffset`; placing behaviour unchanged | 17 |
| web:components/MapRoomSearch.tsx | new | | search panel | 17 |
| web:components/WorldMapWindow.tsx | 340-440, 830-846 | `data-current`, `panelOpen === 'areas'` | mark matches, open from search | 17 |
| web:features/worldmap/api.ts | 20-21, 107-126 | `WorldMapIndex`, `asIndex` | area placement and area links | 18 |
| web:components/MapContinentView.tsx | new | | continent picture | 18 |
| web:components/MapAreaPicker.tsx | | | List and Map switch | 18 |
| web:features/worldmap/settings.ts | 14-52 | `fog`, `DEFAULT_SETTINGS` | remembered browse view | 18 |
| web:components/WorldMapWindow.tsx | 278-289, 508-516, 755-760 | `applyFog`, `resetView`, `Reset view` | peek, reset clears it | 18 |
| web:components/MapHelp.tsx | 51-55 | `Browse areas` | help for search, switch, peek | 18 |
| mobile:features/world-map/locate/ (locator, room text, schema types) | new | | copy of `core:locate/` | 19 |
| mobile:features/world-map/position/ (service, session, room text buffer, learned links) | new | | port of `web:features/worldmap/position/` and `session.ts` | 19 |
| mobile:features/world-map/api.ts | 141-197 | `fetchRoomArea`, `fetchIndex` | add search with paging | 19 |
| mobile:features/world-map/html.ts | 157-283 | `markSelected`, `__showArea`, `buildMapHtml` | dot and "I am here" | 19 |
| mobile:components/world-map/WorldMapScreen.tsx | 135-260 | `openArea`, `onMessage` | follow the player, Reset view | 19 |
| core:locate fixtures + mobile fixtures, scripts/check-locator-parity.mjs | new | | shared cases | 19 |
| mobile:features/world-map/fog/ (settings, visits, recorder, identity, backup) | new | | port of `web:features/worldmap/fog/` and `sync/backup.ts` | 20 |
| mobile:features/auth/cloud-sync.ts | 66 | `AUTOLEVEL_PATH` | map-visits sync and erase calls | 20 |
| mobile:features/world-map/html.ts | 232-243 | `__showArea` | apply fog in the page | 20 |
| mobile:features/world-map/search.ts, html.ts (240-340), WorldMapScreen.tsx (190-213, 342) | | `__showContinent`, `openContinent`, `TextInput` | search, List and Map switch, peek | 21 |
| docs/shattered-maps/ (new `finding-and-browsing.md`, `user-guide.md`, `surfaces.md`, `world-memory.md`) | | | developer and player docs with W6-W8 | 15-21 |
| mobile:docs/features/world-map.md | | | phone docs | 19-21 |

No server API or database change: continent comes from the index on the client, search and visit sync exist.

### Edge cases (items 24-26)

| Id | Classifier | Condition | Required behaviour | Covered by (phase, test) |
|---|---|---|---|---|
| E56 | MAPID-05 | Only visible match is on a later page; more than 500 matches | Found; cut-off line | 17, 21 search tests |
| E57 | MAPID-04 | Peek across rooms and open one | Visit store and backup unchanged | 18, 21 |
| E58 | MAPID-02, -03 | Phone dot | Confidence as on the web; the same constants | 19 fixtures |
| E59 | PORT-04 | Locator copied to the phone | Shared fixtures, parity check | 19 |
| E60 | PORT-01 | Room data, line and movement events on the phone | Each emitted by the app from sample messages | 19 |
| E61 | PORT-02 | Arrival before the phone's visit store loaded; two quick writes | Nothing overwritten; writes in order | 20 |
| E62 | PORT-03 | Character change or disconnect | "This character" scope follows, nothing filed under the old name | 20 |
| E63 | CONNLIFE-01, -02 | Reconnect | Position and learned-this-session state reset as on the web | 19 |
| E64 | EVENTBUS-02 | Movement tracker also used by Autopilot | One owner feeds it; position only subscribes | 19 |
| E65 | CLOUDSYNC-02 | Phone syncs without having visited anything | Server union keeps other devices' visits | 20 test against a fake union, live check |
| E66 | CLOUDSYNC-04 | Site older than the faint-visit field | Sends the rest, says so (as the web) | 20 |
| E67 | CLOUDSYNC-01, -03 | Phone sends `added` | Sends none; nothing of the web's added rooms is removed | 20 |
| E68 | SETTINGS-01 | Browse view and fog settings | Defaults not persisted | 18, 20 |
| E69 | SETTINGS-07 | Settings rebuilt from fields in `settings.ts` `fog:` parser | New field survives load and save | 18 |
| E70 | APICACHE-01 | Search with offsets | Two offsets and two queries return their own answers | 15 live check |
| E71 | SEO-01 | Website view changed | Title and description unchanged; guard test green | 16 |
| E72 | POINTER-01, -02, -03 | Continent boxes inside a pannable surface | Press selects, drag pans, wheel zooms | 18 unit and browser |
| E73 | OVERLAY-01 | Long result and area lists, smallest window | Panel scrolls; last row reachable | 16, 18 shots |
| E74 | OVERLAY-02 | Any new popup | Theme and font set | 18 |
| E75 | TH-01 to TH-05 | Search inputs, switch, dimmed rooms | Themed, all states, scrollbars | 16, 18 shots |
| E76 | INSET-01, -02 | Phone search box, switch, Reset view | Reachable with keyboard and in landscape | 21 emulator |
| E77 | TESTENV-01 | Phone app defaults to production | Emulator run with every origin local | 19-21 |
| E78 | LOCAL-02, -04 | Sandbox (Simulacrum) world | Phone and production never offer it; `verify-prod-output.mjs` green | 15, 19 |
| E79 | - | Older renderer cached on the phone, no `applyFog` | Fog on never draws unfogged: says the renderer needs a refresh | 20 |
| E80 | - | Query under 2 or over 100 characters; offline; stale answer after a newer one | No request or a clear line; newest wins | 16, 17, 21 |
| E81 | - | Reset view with no known position | Says so, does not jump | 18, 19 |
| E82 | - | Player moves while peeking | Real arrivals are recorded as usual, peeked rooms are not | 18 |
| E83 | - | Large visit history on the phone | Stored in per-world, per-character rows under the AsyncStorage row limit | 20 |
| E84 | - | Search used for placing the player | Behaviour unchanged by the paging parameter | 17 existing session tests |
| E85 | - | Continent with unplaced areas or none | Draws what it can, never fails | 18 |

Not applicable: PRIVNAME (published titles only), ADMIN, LOGTAIL, ANSI beyond the existing popup, LIVESTRM (no new capture buffer),
EXPO (no native module), TESTENV-02 (synthetic fixtures only).

## Phases

### [x] Phase 1 — The locator and its measurement
Goal:        A pure locator places a player from a sequence of room views, and a replay reports how well it does on the real logs.
Depends on:  nothing
Workflow:    W1

Work
- [x] 1.1 CORE:locate/locator.ts (new): the rules under "The locator", with exported types and constants
- [x] 1.2 CORE:locate/roomText.ts (new): title, description, exits line from text lines (moved from `parseRoom.ts:100-115,136-158`); `parseRoom.ts` calls it
- [x] 1.3 CORE:locate/replay.ts (new) + scripts/replay-locator.mjs: reads a jsonl folder and a published map folder, prints counts only (arrivals, candidates, sure, contradictions, recoveries)
- [x] 1.4 Tests: every rule branch; E1, E2, E8, E10, E12, E13, E40; `parseRoom.test.ts` stays green unchanged
- [x] 1.5 Run the replay over the last 7 days; record counts in test-results.md beside the baseline in scope.md (59% / 94% one candidate), and count how often a later unique room contradicts an earlier "sure"
- [x] 1.6 Docs and indexes: core and copilot-server `world/` indexes; end-user: no user-visible effect yet

Sign-off
- [x] 1.S Exit gate verified and recorded in test-results.md (2026-11-27)

State on exit: the locator exists and is measured; the client does not use it.

### [x] Phase 2 — One position service in the client
Goal:        Every room arrival is tracked once, in order, with its move and text, whether or not the map is open (items 22, 23).
Depends on:  1
Workflow:    W1

Work
- [x] 2.1 movementTracker.ts:180-206: dispatch `shatteredarchive:room-arrival {room, move|null, changed}` for every non-dark view after resolving the queue; darkness marks the next arrival's move unknown
- [x] 2.2 position/roomTextBuffer.ts (new): raw-data lines (split per line, capped) since the last command or arrival
- [x] 2.3 position/learnedLinks.ts (new): `learned|world|from|dir` in the page's mine store
- [x] 2.4 position/positionService.ts (new): queue, session reset, snapshot `get`/`subscribe`, `setHere(roomId)`
- [x] 2.5 session.ts:12-143: matches by area then search, locator, `rooms:[{id,confidence}]` ordered, `sure`, `z` from the likeliest; search answers cached per title until the map version changes
- [x] 2.6 useWorldMap.ts, visitRecorder.ts (records only `sure` until Phase 5), MainContainer.tsx:165-172
- [x] 2.7 Tests: E3-E7, E9, E11, E18 (learned), E31, E49; closed window: one tracked step, no render, no repeated search for the same unmapped title
- [x] 2.8 Docs and indexes: `features/movement`, `features/worldmap`, `pages` indexes; `docs/shattered-maps/surfaces.md`

Sign-off
- [x] 2.S Exit gate verified and recorded in test-results.md (2026-11-27)

State on exit: tracking runs and the window shows its candidates with the old dot look; "I am here" has no button yet.

### [x] Phase 3 — Showing confidence
Goal:        Dot size and opacity show confidence, chevrons stay readable, the floor follows the player, and the player can correct the position (items 2, 21, 23).
Depends on:  2
Workflow:    W1

Work
- [x] 3.1 viewport.ts:107-117: radius, opacity and offset from confidence and stairs
- [x] 3.2 WorldMapWindow.tsx:331-356: per-candidate dots inserted before `g[data-layer="labels"]`
- [x] 3.3 WorldMapWindow.tsx:126-153: status wording
- [x] 3.4 WorldMapWindow.tsx:197-247: when the likeliest room's floor changes, clear the picked floor and follow
- [x] 3.5 "I am here" button on the selected room's line (E48)
- [x] 3.6 MapHelp.tsx:23-37 and `user-guide.md` "where you are"; new `docs/shattered-maps/locating.md` with W1
- [x] 3.7 Tests: radius and opacity at c = 1, 0.5, 0.02; chevron tile offset; dot order in the DOM; floor follow after a hand-picked floor; E14, E48
- [x] 3.8 UI check: sure, probable, many-candidate and stairs states at desktop size; shots phase-03_*.png

Sign-off
- [x] 3.S Exit gate verified and recorded in test-results.md (2026-11-27)

State on exit: item 23, 2 and 21 are usable.

### [x] Phase 4 — Renderer and schema
Goal:        The shared renderer can draw dark, faded, doors, directed off-area arrows, tiles beyond the area and a visible self-loop (items 3, 7, 11, 12, 20 drawing).
Depends on:  nothing
Workflow:    none

Work
- [x] 4.1 schema.ts / validate.ts: `Link.door`
- [x] 4.2 render.ts: `view.theme` (default `light`, so the Mapper is unchanged); `view.certainty`; `view.beyond` (inactive tile one cell out, room title, area name styled apart, continent when it differs, up to two further faded rooms)
- [x] 4.3 render.ts: off-area chip holds an arrow polygon turned to the exit's direction; self-link trace drawn as a loop at least 1.2 tiles across; door and lock glyph at the join's middle (beside the chip when there is no line)
- [x] 4.4 fog.ts: stubbed links lose `door`
- [x] 4.5 Build core, publish the bundle to the DSL repo, `--check` clean, `RendererBundleTests` green
- [x] 4.6 Tests: each option on and off, all eight arrow directions, E30, E32, E29; existing render tests unchanged
- [x] 4.7 UI check: a fixture page rendered both themes with a maze, doors and beyond tiles; shots phase-04_*.png
- [x] 4.8 Docs: `schema.md`, `surfaces.md`

Sign-off
- [x] 4.S Exit gate verified and recorded in test-results.md (2026-11-27)

State on exit: new options exist; no page passes them.

### [x] Phase 5 — Fog with confidence, and its backup
Goal:        Movement-based visits are kept with a confidence, drawn fainter, and backed up.
Depends on:  2, 4
Workflow:    W2

Work
- [x] 5.1 visits.ts: `record(scope, id, confidence)` upward only; sure keys unchanged (`visit|`), tentative under `visitc|` with the number; `visited()` returns id → confidence; `byCharacter()` splits sure and tentative
- [x] 5.2 visitRecorder.ts: record every shown candidate; useVisited.ts and WorldMapWindow.tsx pass `certainty`
- [x] 5.3 MapVisitSync.cs: optional `tentative: {character: {id: 0..1}}`, merge by maximum, drop ids present in `visited`, same caps
- [x] 5.4 backup.ts:19-23,79-108: send `tentative`; on a refusal resend without it and say faint rooms were not backed up
- [x] 5.5 Tests: E14-E18, E21; `MapVisitSyncTests.cs` for shape, caps, merge, bad numbers
- [x] 5.6 API check: local `POST /api/user-content/map-visits/sync` signed in with the local test account: 200 with `tentative`; a bad number: 400
- [x] 5.7 UI check: fog on after a look-alike walk; shot phase-05_fog.png
- [x] 5.8 Docs: `map-backup.md`, `user-guide.md`, `fog/.ai-context`, MapHelp

Sign-off
- [x] 5.S Exit gate verified and recorded in test-results.md (2026-11-27)

State on exit: fog shows certainty; deploy order for production is site first.

### [x] Phase 6 — Site API: neighbours of exits and room text
Goal:        Area answers describe what lies past each off-area exit, and a room's observed coloured text can be asked for.
Depends on:  4
Workflow:    W4

Work
- [x] 6.1 WorldMapApi.cs: room index keeps titles and exits; `AreaCore` adds `beyond` for the page's off-area targets (depth 2)
- [x] 6.2 WorldMapApi.cs: `Look(id)` → `{roomId,title,rawTitle?,rawDescription?,exitsLine?,source}`; observed lookup injected, none for the sandbox
- [x] 6.3 Controllers: route `room/{id}/look`; DSL controller supplies `RoomCache`
- [x] 6.4 Tests (`WorldMapApiTests.cs`): E33, E34, E39, `beyond` shape and paging
- [x] 6.5 API check after `deploy-local.ps1`: `GET /api/world-map/area/{id}` shows `beyond`; `GET /api/world-map/room/{id}/look` 200 for observed and unobserved rooms, 400, 404
- [x] 6.6 Docs: `world-map-api.md`, DSL `docs/agent/world-map-api.md`

Sign-off
- [x] 6.S Exit gate verified and recorded in test-results.md (2026-11-27)

State on exit: data is served; no client reads it.

### [x] Phase 7 — Game client map chrome and exploring
Goal:        Items 4, 6, 8, 10, 11, 13, 16, 17, 18 work in the game client.
Depends on:  3, 4
Workflow:    none (new panels only)

Work
- [x] 7.1 Default scale 0.7 for a newly opened area (4)
- [x] 7.2 Dark theme passed to the renderer; themed border and scrollbars (10, 11)
- [x] 7.3 Legend button in the bottom-right controls with line, mark, door and terrain keys (6)
- [x] 7.4 Areas panel: continents and areas alphabetized, type to filter, open any area, Reset view returns (16, 17, 18)
- [x] 7.5 Click selects with a ring, second click clears (13)
- [x] 7.6 First map with tangled exits shows a card; dismiss stores `tutorialSeen`; settings menu offers reset (8)
- [x] 7.7 Tests: E19, E20, E22, E26, E27, E30; sort order; filter with no result
- [x] 7.8 UI check: each panel, hover, focus, disabled and overflow states (E28); shots phase-07_*.png
- [x] 7.9 Docs: MapHelp, `user-guide.md`, `components` and `styles` indexes

Sign-off
- [x] 7.S Exit gate verified and recorded in test-results.md (2026-11-27)

State on exit: no popup or beyond tiles in the client yet.

### [x] Phase 8 — Game client: past the area's edge, and the room popup
Goal:        Off-area exits show where they lead, and Description opens a terminal-styled coloured popup (items 3, 12, 14).
Depends on:  6, 7
Workflow:    W4

Work
- [x] 8.1 api.ts: carry `beyond`; add `getLook`
- [x] 8.2 Pass `beyond` to the renderer (filtered under fog)
- [x] 8.3 MapRoomModal.tsx (new) with `useWindowLayer`, `useResizableModal` and `ResizeGrip`, `ansiToHtml` for raw text, loading, error and plain-text states
- [x] 8.4 Tests: E12, E26, E30, E31; script text in a description stays text
- [x] 8.5 UI check against the local site: coloured and plain rooms, an off-area exit; shots phase-08_*.png
- [x] 8.6 Docs: new `docs/shattered-maps/room-popup.md` with W4, `user-guide.md`

Sign-off
- [x] 8.S Exit gate verified and recorded in test-results.md (2026-11-27)

State on exit: the game client has every non-data item.

### [x] Phase 9 — Website map page
Goal:        Items 3, 4, 8, 9, 10, 11, 12, 13, 14, 15, 17, 18 work on the website.
Depends on:  4, 6
Workflow:    W4

Work
- [x] 9.1 worldmap2-page.js: zoom 0.7, `ghosts`, `theme: 'dark'`, `beyond`, click toggle, selected-room Description button
- [x] 9.2 New IIFE files: picker (alphabetized, type to filter, jump), popup (ansi_up as `ViewRoom.cshtml:213` loads it), tutorial with reset, help panel
- [x] 9.3 WorldMapV2.cshtml and worldmap2.css: controls, legend with door keys, border, dark surface, scrollbars
- [x] 9.4 `node:test` files for sort, filter and tutorial-flag logic
- [x] 9.5 UI check (Playwright, after `deploy-local.ps1`): E26-E28, E45; shots phase-09_*.png
- [x] 9.6 Docs: `surfaces.md`, `user-guide.md`; SEO guard test green (E46)

Sign-off
- [x] 9.S Exit gate verified and recorded in test-results.md (2026-11-27)

State on exit: the website is complete except doors data.

### [x] Phase 10 — Directions map links
Goal:        Website and phone directions link to the map only for areas that exist on it (item 19).
Depends on:  9
Workflow:    W5

Work
- [x] 10.1 AreaWorldMapLinks.cs: built once per process from the manifest and the area cache by normalized name, with an override table
- [x] 10.2 `GET /api/world-map/area-links`; `_RenderArea.cshtml:52-56`
- [x] 10.3 Phone: cached links, Map button on a saved area, deep link into the map tab
- [x] 10.4 Tests: E47; built once (a counting fake); phone card with and without a link
- [x] 10.5 API and UI check: the route, a linked and an unlinked area; record how many areas matched; shots phase-10_*.png
- [x] 10.6 Docs: `world-map-api.md`, phone `docs/features/world-map.md`

Sign-off
- [x] 10.S Exit gate verified and recorded in test-results.md (2026-11-27)

State on exit: links live locally.

### [x] Phase 11 — Phone map
Goal:        Items 3, 4, 8, 9, 10, 11, 12, 13, 15, 17, 18, 20 work on the phone.
Depends on:  4, 6
Workflow:    none

Work
- [x] 11.1 html.ts: zoom 0.7, `ghosts`, dark theme, `beyond`, tap toggle, tutorial card, help, door keys
- [x] 11.2 WorldMapScreen.tsx: alphabetized lists with a search box; storage.ts: tutorial flag and reset
- [x] 11.3 api.ts: carry `beyond`
- [x] 11.4 Tests: E22-E24, E27, E44
- [x] 11.6a Also on the emulator: a saved Directions area with and without the Map button, and where it opens (the Phase 10 phone UI, see A16)
- [x] 11.5 Emulator check per `docs/claude/emulator-testing.md` (E28, E45); shots phase-11_*.png
- [x] 11.6 Docs: `docs/features/world-map.md`, `.ai-context`

Sign-off
- [x] 11.S Exit gate verified and recorded in test-results.md (2026-11-27)

State on exit: phone matches the website.

### [x] Phase 12 — Doors and Umbrus Caelum data
Goal:        The local published map shows the community map's doors and locks and includes Umbrus Caelum (items 5, 20).
Depends on:  4 (and 7, 9, 11 for the drawing to be seen)
Workflow:    W3

Work
- [x] 12.1 publish/applyDoors.ts + apply-doors.mjs: merge published slices (`mergeSlices`), set `door` by link id `azl<ExitId>` from `ExitKindID` 1 / 2; azah.ts:436-456 sets it on future imports
- [x] 12.2 `replay:world` over the game-server logs; publish/addArea.ts + add-area.mjs: take the rooms connected to the room "Umbrus Caelum" that the published map lacks, drop all contents and baselines, one new area on the continent of the room that leads in, add the entering exits, lay out with `layoutUnplaced`
- [x] 12.3 Publish into the **local audited folder**, never `wwwroot`; report rooms, doors, locks, unmatched link ids, placements before and after
- [x] 12.4 Tests: synthetic database rows and layers; E2, E34, E39, E43
- [x] 12.5 Check: `check-private-names`; local site shows the new area and doors; shots phase-12_*.png
- [x] 12.6 Owner review of the Umbrus Caelum room list before it is called done
- [x] 12.7 Docs: `import-azah.md`, `world-map-api.md`

Sign-off
- [x] 12.S Exit gate verified and recorded in test-results.md (2026-11-27)

State on exit: local map has the data; production unchanged.

### [x] Phase 13 — Log audit and description history
Goal:        Every room the logs reach is brought to its newest seen title and description, and the older descriptions are browsable locally only.
Depends on:  1, 8, 9, 12
Workflow:    W3

Work
- [x] 13.1 verify/roomAudit.ts + copilot-server auditCli: locate each logged view (locator), keep per uniquely located room the newest title, description, exits and each distinct earlier description with first and last day
- [x] 13.2 publish/applyAudit.ts + apply-audit.mjs: newest wins for title and description; new exits added as unknown-target; exits never removed; differences listed for review; republish to the local folder; write `history/<areaId>.json.gz`
- [x] 13.3 Local-only history: WorldMapHistoryController (`GET /api/world-map/history/{roomId}`), `WORLD_MAP_HISTORY_DIR` in the local compose only, csproj removals, `verify-prod-output.mjs` forbidden strings
- [x] 13.4 History tab in the popup (game client behind `__MAP_HISTORY_LOCAL__`, website script under `js/maps/local/`); guard entry in `check-local-only.mjs`
- [x] 13.5 Tests: E2, E34-E37, E39, E40, E42, E43; popup with no history
- [x] 13.6 Full run over all logs (a long run: started by the owner, resumable by day); report counts
- [x] 13.7 Check: `verify-prod-output.mjs`, production client build holds no marker, local history shows; shots phase-13_*.png
- [x] 13.8 Docs: new `docs/shattered-maps/log-audit.md` with W3, `verification.md`, `world-memory.md`

Sign-off
- [x] 13.S Exit gate verified and recorded in test-results.md (2026-11-27)

State on exit: audit applied locally, history local only.

### [x] Phase 14 — Whole-product check and handover
Goal:        Everything verified together, documented, photographed, and ready for the owner to publish (item 1).
Depends on:  all
Workflow:    W1-W5

Work
- [x] 14.1 Full build, lint, tests and coverage in all three repos; guards; `verify-prod-output.mjs`
- [x] 14.2 Replay measurement again; compare with Phase 1
- [x] 14.3 Showcase shots showcase_01.. of the game client, website and phone
- [x] 14.4 Publish steps written for the owner: deploy the site (accepts new backup field), publish data to `wwwroot`, deploy clients; then check production `/api/world-map/index` for the new `versionId` (item 1)
- [x] 14.5 Doc-impact 0 unresolved; After diagrams in the developer docs

Sign-off
- [x] 14.S Exit gate verified and recorded in test-results.md (2026-11-28; items 1-23, see A22)

State on exit: complete locally; production waits for the owner.

### [x] Phase 15 — Renderer bundle can apply fog
Goal:        The site's renderer bundle exposes `applyFog`, and the search endpoint's paging is confirmed.
Depends on:  nothing
Workflow:    none

Work
- [x] 15.1 `scripts/publish-map-renderer.mjs`: include `fog.js`, export `applyFog`; republish `worldmap2.js` and its hash
- [x] 15.2 Tests: the bundle exposes and runs `applyFog`; `publish-map-renderer.mjs --check`
- [x] 15.3 API check on the local site: `GET /api/world-map/search?q=..&limit=100&offset=0` then a second offset and a second query (E70)
- [x] 15.4 Docs: `world-map-api.md` (bundle exports, search paging)

Sign-off
- [x] 15.S Exit gate verified and recorded in test-results.md (2026-11-28)

State on exit: bundle ready; nothing uses `applyFog` yet.

### [x] Phase 16 — Website: room search, list and map switch, Back to start
Goal:        A website visitor can find a room by name, switch between list and continent picture, and return to where they started.
Depends on:  nothing
Workflow:    W6, W7

Work
- [x] 16.1 `worldmap2-search.js` (new) and the page: search box, grouped results, matches marked
- [x] 16.2 Picker and page: "List" and "Map" switch; "Back to start"
- [x] 16.3 `WorldMapV2.cshtml` and stylesheet
- [x] 16.4 Tests: `node:test` for paging, grouping, query limits, back-stack (E80); SEO guard test (E71)
- [x] 16.5 UI check after `deploy-local.ps1`: shots phase-16_*.png (E73, E75)
- [x] 16.6 Docs: `user-guide.md`, `surfaces.md`, new `finding-and-browsing.md`

Sign-off
- [x] 16.S Exit gate verified and recorded in test-results.md (2026-11-28)

State on exit: website complete for items 24-26.

### [x] Phase 17 — Web client: room search
Goal:        The map window finds rooms by name, respects fog and opens the chosen area.
Depends on:  nothing
Workflow:    W6

Work
- [x] 17.1 `search.ts` (new) and `api.ts` paging
- [x] 17.2 `MapRoomSearch.tsx` (new) and the window: open area, mark matches
- [x] 17.3 Tests: E56, E80, E84; grouping; fog on and off; panel
- [x] 17.4 UI check: shots phase-17_*.png
- [x] 17.5 Docs and indexes: `finding-and-browsing.md`, `user-guide.md`, indexes

Sign-off
- [x] 17.S Exit gate verified and recorded in test-results.md (2026-11-28)

State on exit: search works in the web client.

### [x] Phase 18 — Web client: continent picture, List and Map switch, peek
Goal:        The web client browses as list or picture, peeks through fog without recording, and Reset view returns.
Depends on:  17
Workflow:    W7

Work
- [x] 18.1 `api.ts` placement and area links; `MapContinentView.tsx` (new)
- [x] 18.2 Switch in the browse panel; remembered view in `settings.ts`
- [x] 18.3 Peek toggle, dimmed unvisited rooms, note line; Reset view clears peek and closes panels
- [x] 18.4 Tests: E57, E68, E69, E72, E81, E82, E85
- [x] 18.5 UI check in a real browser: click a box after a drag and after a plain press; shots phase-18_*.png (E72-E75)
- [x] 18.6 Docs and indexes: `MapHelp.tsx`, `user-guide.md`, `world-memory.md`, indexes

Sign-off
- [x] 18.S Exit gate verified and recorded in test-results.md (2026-11-28)

State on exit: web client complete for items 24-26.

### [x] Phase 19 — Phone: position tracking and Reset view
Goal:        The phone map follows the player with a confidence-sized dot and can reset to them.
Depends on:  nothing
Workflow:    W8

Work
- [x] 19.1 Copy `core:locate/` into `features/world-map/locate/`; shared fixtures and `scripts/check-locator-parity.mjs`
- [x] 19.2 Port the position service, session, room text buffer and learned links; app-lifetime object started with the app
- [x] 19.3 `api.ts` search; dot and "I am here" in the page; follow and Reset view in the screen
- [x] 19.4 Tests: E58-E60, E63, E64, E78, E81; tracking continues with the map tab unmounted
- [x] 19.5 Emulator check, every origin local: shots phase-19_*.png (E77)
- [x] 19.6 Docs and indexes: `docs/features/world-map.md`, indexes

Sign-off
- [x] 19.S Exit gate verified and recorded in test-results.md (2026-11-28)

State on exit: the phone knows where the player is.

### [x] Phase 20 — Phone: fog of war, visit recording and backup
Goal:        The phone records explored rooms, draws with fog and syncs with the account backup.
Depends on:  15, 19
Workflow:    W8

Work
- [x] 20.1 Port fog settings, visit store, recorder and identity (E61, E62, E83)
- [x] 20.2 Apply fog in the page; refuse to draw unfogged with an old renderer (E79)
- [x] 20.3 Backup button and erase, sent only when pressed; `cloud-sync.ts` calls
- [x] 20.4 Tests: E61, E62, E65-E68, E79, E83
- [x] 20.5 API check: sync against the local site with the one test account; a second sync returns the union (E65)
- [x] 20.6 Emulator check: shots phase-20_*.png
- [x] 20.7 Docs and indexes: `docs/features/world-map.md`, `world-memory.md`

Sign-off
- [x] 20.S Exit gate verified and recorded in test-results.md (2026-11-28)

State on exit: phone fog matches the web client.

### [x] Phase 21 — Phone: search, List and Map switch, peek
Goal:        The phone has the same search, switch and peek as the web client.
Depends on:  15, 20
Workflow:    W6, W7

Work
- [x] 21.1 `search.ts` (new) and screen: grouped results, matches marked
- [x] 21.2 "List" and "Map" switch; peek toggle; Reset view clears them
- [x] 21.3 Tests: E56, E57, E80
- [x] 21.4 Emulator check, keyboard open and landscape: shots phase-21_*.png (E76, E77)
- [x] 21.5 Docs and indexes: `docs/features/world-map.md`, indexes

Sign-off
- [x] 21.S Exit gate verified and recorded in test-results.md (2026-11-28)

State on exit: items 24-26 complete on all three surfaces.

## Risks and rollback

- **A confident wrong position.** Confidence rules and E1 limit it; the "I am here" button corrects it; the learned links are a separate store that can be cleared.
- **Locator constants are choices, not measurements.** Phase 1 reports contradictions after "sure"; change constants there before the client uses them. Logs hold no room numbers, so correctness is inferred only.
- **Fog is backed up by union.** A wrong faint visit cannot be removed by sync; "Erase backup" is the way back.
- **Republishing.** Patches start from the published layer so unpublished layout work is not shipped. The active realistic-maps plan edits placements: publish order between them is the owner's.
- **Umbrus Caelum** becomes public (owner decision); removing it later means republishing and redeploying.
- **Community map doors** may be out of date; they are shown as recorded.
- **Old phone renderer cache** draws without the new marks until it refreshes.
- Rollback: each phase is code-only except 12 and 13, which write new files into the local audited folder; keep the previous folder copy and switch back.

## Plan amendments

### A1 — Look-alike rooms are never "sure" from a link alone (Phase 1, approved by user 2026-11-27)

- Original: the rules under "The locator", 1-7.
- Change: in rule 5, when several rooms of the description-filtered matches have exactly the exits shown, trust is also capped at 0.8
  (`LOOK_ALIKE_TRUST_CAP`), so the position is not "sure" until something tells the rooms apart. Rule 4's keep at weight 0.2 stays as written.
- Why: replaying the logs, rule 4 gave 83% single candidates against the scope's 94%. Two looser variants were measured; on Gahboom Hill and the
  Spirit World (the areas the user asked to judge by) they gave far more wrong "sure" claims in the Spirit World (46 of 67, 45 of 59). The guard
  gave the fewest wrong claims (Gahboom 5 of 271, Spirit World 5 of 15). Numbers in `test-results.md`.
- Cost not shown when the choice was made: over a whole week of play "sure" falls from 66% to 50% of arrivals while the share of checkable
  claims contradicted stays about 0.5%. Phase 5 records fewer rooms as solid because of it. The cap is one constant if the user wants it changed.
- Wider impact: Phase 2's learned links are written only between two sure positions (E49), so fewer are learned inside look-alike runs; Phase 3's
  "You are probably here" shows there. New edge case E50.

### A3 — The "sure" guard narrowed (Phase 1, replaces A1's condition, approved by user 2026-11-27)

- A1's condition: not sure when 2 or more matching rooms print the same exits (cap `LOOK_ALIKE_TRUST_CAP`).
- Change: not sure when the view did not change after the move, or when 6 or more matching rooms print the same exits (`UNSETTLED_TRUST_CAP`
  0.8, `MANY_LOOK_ALIKES` 6). The rest of the rules is unchanged.
- Why: the user asked for a deeper review of A1 and whether it should apply to mazes only. Over all 403 logs A1 removed 9.5 points of "sure"
  and the claims it removed were wrong less often than those it kept; no area-based "maze" rule helped. The chosen rule: sure on 65.5% of
  arrivals, wrong 0.44% of checkable claims (68.1% and 0.64% with no guard). Table in `test-results.md`.
- Wider impact: as A1, with far fewer positions held back.

### A4 — Races fixed in two Copilot server tests (Phase 1, minor, not in the Edit map)

- `bootstrap.toggle.test.ts` and `bootstrap.test.ts` (both last changed by #168) failed intermittently at the Phase 1 gate: each asserted something
  the server writes a moment after the thing the test waited for (the "model loaded" log line, the second registered character, the replay after
  a restart, whose view count carries over). Test waits only; no production code and no assertion changed.

### A5 — Plan toolbox command for the phone tests is wrong (before Phase 10, minor)

- `pnpm --dir <mobile> test -- --runInBand` passes `--` to Jest, which finds no tests and exits 0. Use `pnpm --dir <mobile> test --runInBand`.

### A6 — Small additions (Phase 2, minor)

- `setHere(area, roomId)` takes the area as well as the room: the window has the loaded area of the tile, and the session may not.
- A move whose links all lead out of the last area makes the session search the site even when the last area has the title (otherwise a
  same-named room there would be matched instead of the one walked to).
- Candidates in more than one area are answered as `ambiguous`, as before; the walk keeps all of them and the next room settles it.
- The repeated room data the game sends before every prompt does no work unless it brought a description or the last answer was "unavailable".
- A learned link is followed only when its target is in an area already seen.
- Also changed, not in the Edit map: `world.ts` exports `subscribeMapWorld` (the service restarts on a world change); the tracker forgets its
  last room when unbound; `matchInArea` is replaced by `titledRooms`; four window tests now dispatch inside `act()` or wait for the add-room
  places (they clicked a button a pending render removed).
- Test files in the Edit map's folders were updated for the new answers; `useWorldMap.test.tsx` lost the cases that now live in
  `position/positionService.test.ts` (order, abort, failure).

### A7 — Live check on the Simulacrum, and what it changed (Phase 3, user approved the rebuild and the Simulacrum 2026-11-27)

- The user: "You rebuild, deploy, and run again simulacrum". The `game-client` service of the experimental compose file is rebuilt and recreated
  for UI checks; the walk uses the Copilot plan's test account and walker character, in a visible browser (`playwright/phase-03-simulacrum.mjs`).
- The several-rooms status line was cut off at the default width: `WorldMapWindow.module.scss` (`.statusText`) now wraps it. Wording unchanged.
- The "I am here" button appears for the selected room beside the status line.
- Found, not part of this work: the C# site loses the CORS header on responses served from its response cache (E51). The check script puts the
  header back in its own browser; the product is unchanged pending the user's decision.

### A8 — The site's CORS header on cached answers (found in Phase 3, approved by user 2026-11-27: "Fix now")

- Not in the plan: DSL `Server.Web.Public/Program.cs` ran `UseResponseCaching()` before `UseRouting().UseCors()`; now after. New guard
  `Server.Dsl.Tests/PipelineOrderGuardTests.cs`. Deployed locally with `deploy-local.ps1`; **production needs the owner's deploy**.
- Production was checked with three GETs of `/api/world-map/index` (user approved): the first carried the header, both cached copies did not. The
  published data there is current (version `9f932136ab4d0122`, 391 areas, as in the repository).
- Item 1 ("the map is not published in production"): this is the likely cause of what was seen; not proven, since the original sighting was not
  reproduced. Phase 14.4's publish steps must include the site deploy.
- Classifier APICACHE-01 added (user approved): `docs/standards/edge-cases/api-response-caching.md`.

### A9 — Renderer details (Phase 4, minor)

- The off-area arrow is the existing `→` glyph rotated to the exit's direction, not a new polygon (item 3 allows "transforms or statically"):
  it looks the same, and the Mapper and the existing tests stay as they are.
- `BeyondRoom` is `{id, title, areaName, continentName?, next?: {dir, title}[]}`; the continent is given only when it differs, so the renderer need
  not know the area's own. Phase 6 answers in this shape.
- Added after looking at the pictures: a surface-coloured underlay under a faint tile; the continent name may take two lines.
- Publishing the bundle also carried #168's change to a bundled module to the website (the pre-existing mismatch).
- `validate.ts` and `fog.ts` changed as planned; `render.ts` was not Prettier-formatted before and is left so.

### A10 — Fog details (Phase 5, minor)

- A sure position is written as 1 and every other candidate is capped at 0.99, so nothing but `sure` is ever stored as sure.
- "Every shown candidate" is every candidate that gets a dot (confidence 0.02 or more, at most 200).
- The client retries without `tentative` only when the refusal says "unknown property"; other failures are reported as before.
- The site rounds a figure to three decimals and writes `tentative` only when it holds something.
- `visited()` now returns room id to confidence (`useVisited`, the window and their tests follow).

### A11 — Site API details (Phase 6, minor)

- `beyond` entries also carry `areaId`. "Depth 2" is up to two further rooms: the same way on when possible, else the first compass exit that does
  not lead back.
- The look answer's ETag includes a digest of the answer (sightings change without a publish).
- New tests are in `WorldMapBeyondAndLookTests.cs` rather than `WorldMapApiTests.cs`.

### A2 — Small additions (Phase 1, minor)

- `roomText.ts` also exports `plainRoomText` and `roomViewLines` (the cleaning that was in `parseRoom.ts`), so the client in Phase 2 cleans lines the
  same way. Copilot's view lines now also lose operating-system commands and bells.
- The core has its own small ANSI stripper: using copilot-core's would add a dependency to a production package that must not import it.
- `replay-locator.test.mjs` is added to the root `test:guards` script (`package.json`, not in the Edit map).
- The replay uses map links only; it does not simulate learned links.

### A12 — Map chrome details (Phase 7, minor)

- The area grouping and sorting is in a new `features/worldmap/areaGroups.ts`, not in the picker component (lint: a component file exports components).
- The client now passes the selected room as `trace`, so its tangled exits are drawn out; deselecting clears it.
- "Browse areas" is a header button; "Legend" is in the bottom-right controls.
- `tutorialSeen` is read only as a strict `true`, and written only when it is true or explicitly set, so no default is frozen into storage.
- Found in the UI check (E52): the settings menu had no height limit and its cloud backup part was cut off in a small window. This was already so
  before this work; Phase 7 added a button to the menu, so it is fixed here. The floors list and the add-room panel use the same dark scrollbar.

### A13 — Intermittent site test fixed (found in Phase 4; approved by user 2026-11-27)

- `ClassSiteDataCacheTests` replaces the static class cache while xUnit runs other classes beside it. It now has its own collection with parallel
  runs off. A file outside the Edit map, already holding the owner's uncommitted changes; only these lines were added.

### A14 — Popup details (Phase 8, minor)

- The popup is portaled to the page body and rendered beside the map window, not inside it, so its presses and keys never reach the map. The
  window's markup is held in `mapWindow` for that.
- `features/worldmap/roomText.ts` (new, not in the Edit map) cleans recorded text for display: wrapped colour codes rejoined, doubled line breaks
  single-spaced.
- A player's own room is answered by `mine/layeredApi.ts` with source `mine` (not in the Edit map).
- Under fog the further rooms past the edge are dropped altogether: the site gives them no id to check.
- Found in the UI check (E53): outside the app root the popup fell back to the browser's serif font.

### A15 — Website page details (Phase 9, minor)

- No separate `worldmap2-help.js`: the help is markup in the view and a few lines in the page script.
- The page keeps opening an area on its busiest floor, as before this work; the game client opens a picked area on floor 0 (user's choice).
- The floors share one frame (`align: 'slice'`) and a click on a faint room goes to its floor. The selection ring is gold on the dark picture.
- New tests are `Server/scripts/worldmap2-page-parts.test.mjs`; `RendererBundleTests.cs` also pins the script order and the popup's one innerHTML.
- Found in the UI check: the page's own scrollbar was light (now dark on this page only) and the phone-width controls overlapped (E54).

### A16 — Directions links (Phase 10, minor)

- A link is keyed by area id **and** continent: Directions ids repeat across continents (temples, chapels).
- A secret area is never linked. Names match without a leading or trailing article; 14 spellings are in an override table.
- The links live in `WorldMapController` (the view reaches it with an injected host environment); the base controller's `Respond` became protected.
- New phone files not in the Edit map: `features/world-map/areaLinks.ts`, `useAreaMapLinks.ts`. The map screen's list got its own abort controller,
  so opening an area on arrival does not cancel it.
- The phone's Map button has component tests but no emulator capture yet: added to Phase 11 (11.6a).

### A17 — The continent picture ignored the dark theme (found before Phase 11; fixes Phases 4 and 9)

- The renderer drew continent box names, the "Not placed yet" line and the empty message in the browser's default black. In the dark theme they now
  use the dark palette (boxes and link lines too); the light picture is as before. Phase 9 had no screenshot of a continent: one is added
  (phase-09_13). The bundle was republished and the site redeployed locally; the legend line follows.

### A18 — Phone map details (Phase 11, minor)

- `features/world-map/areaGroups.ts` (new, not in the Edit map) holds the list order and search.
- With an older stored renderer the page keeps the map card light, so its dark ink stays readable (E24).
- Found on the emulator (E55): in landscape the navigation bar covered the right side of the map screen and the Directions screen; both now respect
  the side insets. This was already so before this work.
- Observed, unchanged: an area opens at the top-left corner of its floor's rooms, which for an irregular area (Abaddon) shows few rooms until Fit or
  a drag. It was so before at full size too.

### A19 — Umbrus Caelum: duplicates, and two rooms the map already has (Phase 12; merge approved by user 2026-11-27)

- The walked layer holds a record per time a player's place could not be told: 288 connected records the map lacks, about 28 rooms. User's choice:
  merge records of one title with the same description or exits whose walked exits never lead to different places ("Merge to ~28"). The rooms and
  their record counts go to the user for review (12.6).
- The walked "Eclipse Tower Gateway" and "Eclipse Tower" are the published "tower gateway" and "Common Room of Eclipse Tower" of Storm Keep (the
  first by identical description, the second by position and near-identical text, given to the command with `--is`): by the plan's own rule they
  are not lacking and are not added. The new area hangs above the common room. Their titles are Phase 13's to update.
- An exit is added on a published room only where a walk went in through it; a walk back out is not taken as proof of a way in.
- Also done in the new code: the area gets a free box on its continent beside the area it is entered from.
- Doors on up or down exits (365 of 3,619) are on the map data but not drawn: there is no space between two floors' tiles for a mark.

### A20 — Items 24-26 added: room search and looking around (requested by user 2026-11-27)

- Change: new section "Items 24-26" (behaviour, W6-W8, edit map, E56-E85) and Phases 15-21. Phase 14 now also covers them and runs after
  Phase 21; Phase 13 is unchanged.
- Added to Phase 14: its builds, coverage and showcase shots include items 24-26, and the publish steps say the site (renderer bundle) is
  deployed before the phone app that uses phone fog.
- Risks: the phone work copies the locator and ports position, fog and backup, so changes to the web versions must be carried over
  (PORT-04 guards the locator only). Peek shows what fog hides by design.

### A21 — Log audit as built (Phase 13; written as a second A20, renumbered 2026-11-28)

- **Staged, not published** (user, 2026-11-27: "Run, stage the publish, document clearly everything for review"): the result is in
  `world-map/staged-2026-11-27/published`; the local audited map still holds Phase 12's data. The history files are installed locally for the review.
- Believed views also include the only room of a title whose text is still the published one (so an exit can be learned) and a renamed room matched
  by its whole description; a view with another room's long text is ignored.
- `apply-audit.mjs --hold` keeps chosen rooms' title and text: for night, weather or event variants that "newest wins" would otherwise take.
- The history reader is `Controllers/Copilot/WorldMapHistory.cs`, compiled into the test project, not a class in `Server.Dsl` as planned.
- `replay.ts` gained an `onView` hook so the audit reuses its movement rules.
- Found in the UI check: world-map answers now send `Vary: Origin` always; without it a browser gave the website's cached answer to the web
  client, which failed CORS for up to five minutes (completes A8; production needs the site deploy).

### A22 — Whole-product check (Phase 14, 2026-11-28)

- **Scope:** Phase 14 was run for items 1-23. Phases 15-21 (items 24-26, A20) are not built; the plan's note that Phase 14 also covers them and runs
  after them is not met: it must be repeated for them when they are built.
- **Publish steps** are in `review-and-publish.md` (item folder), replayed into a scratch folder: identical staged map and versionId.
- **Found in the showcase run:** the website's dropdowns drew a long area name under their arrow at phone width; `worldmap2.css` gives them room
  (classifier OVERLAY: same family, no new entry).
- **Found in the gate:** a third race in a Copilot server test (`bootstrap.test.ts` waited on `views`, which counts before the view is stored).
- **Found in the coverage run:** untested branches in `azah.ts`, `addArea.ts`, `applyAudit.ts`, `auditCli.ts` and `positionService.ts`: tests added.
- **Docs:** the W2 and W5 After diagrams were still missing from the developer docs (`map-backup.md`, `world-map-api.md`).

### A23 — Website search and browsing details (Phase 16, minor, 2026-11-28)

- Room search is its own **Find a room…** panel beside **Find an area…**; the List / Map switch is on the area panel.
- A "search or browse step" (what Back to start returns from) is the continent and area dropdowns, the area panel, a search result or a continent box; following exits and stairs is not.
- `Esc` with no room selected clears the search marks. Rooms sharing a title are numbered in the results.
- The continent picture is fitted to the panel's width and scrolls, with the open area marked and centred.
- Found and left alone: at phone width the site's shared header and footer rows reach 8px past the screen on every page (not the map's).

### A24 — Web client search details (Phase 17, minor, 2026-11-28)

- At most 500 matches are listed and at most 20 result pages are read, so that under fog a visited room on a later page is still found (E56).
- With fog on no total is shown: it would tell how many unvisited rooms match.
- The player's own added rooms are appended to the first result page only (`layeredApi.search` appended them to every page).
- Matched rooms are ringed AND filled (a ring alone could not be seen at fit zoom).
- Reset view now also closes any open panel (Phase 18.3's part, done here because the search panel needed it).

### A25 — Web client browsing details (Phase 18, minor, 2026-11-28)

- The picture's slice is built in a new `features/worldmap/continent.ts`; the picture has its own + − Fit buttons (the window's buttons act on the map behind).
- **I am here** is not offered on an unvisited room while peeking: pressing it would record the room.
- Peeked rooms are 65% with a broken outline, so they differ from the faint other floors.
- Changing the fog setting also ends a peek.
- The plan names `world-memory.md` among the docs: there is none under `docs/shattered-maps/`, so the text is in `finding-and-browsing.md` and `user-guide.md`.

### A26 — Phone position as built (Phase 19, 2026-11-28)

- **Compass words (found on the emulator):** the phone's compass sends "north", which the shared classifier does not count, so every tapped move would have had no direction. The phone's movement tracker now counts the words as moves (a whole command only); what is sent to the game is unchanged. `movement-tracker.ts` was not in the Edit map.
- The tracker also emits `room-arrival` and is bound for the app's life; the autopilot's bind for a run is then a no-op.
- `locate/` copies are generated and checked by `scripts/check-locator-parity.mjs` (`--write`); `schema.ts` beside them is hand-written. The shared cases also hold dot sizes, checked by the game client and the phone.
- The position service has no world or own-room watching (the phone has one map and no added rooms).
- The screen opens the player's area by itself while following; the area is the one the position service already holds.
- The live check used a stand-in game server on 127.0.0.1 (`playwright/fake-game-server.mjs`) walking public Althainia rooms: the Simulacrum's rooms are not on the DSL map.

### A27 — Phone fog as built (Phase 20, 2026-11-28)

- Fog and backup are one **Fog** panel on the map screen (list and area), not a settings page.
- Visits are stored as 16 AsyncStorage rows per character (E83).
- A change of fog or a new visit sends only the visited rooms to the page (`__setFog`), which redraws in place; the first version re-opened the area and lost the floor and zoom (found by the screen tests).
- Under fog the page shows no details of an unvisited room it is asked to focus.
- `cloud-sync.ts` pulls in the script engine, so the screen tests stand it in.
- Emulator sign-in: the test tool's `signin` could not scroll this slow emulator to the Log in button within its 20 s (twice). The button was scrolled to and tapped with adb, and the tool's own registry and browser sign-in code did the rest (a scratch script, same account, nothing printed). The shared tool was not changed.
- Live fog check on `world-memory.md`: as in A25, there is no such file under `docs/shattered-maps/`.

### A28 — Phone search and browsing as built; two defects found (Phase 21, 2026-11-28)

- **View jumped when peek turned on** (found on the emulator): a fogged picture holds fewer rooms, so its origin differs and the same scroll position showed another part of the area. The phone page now keeps a room at the same screen point (`redrawInPlace`), and so does the game client's placing effect (`WorldMapWindow.tsx`, a file outside Phase 21's Edit map; Phase 18's browser check missed it because nothing there had been visited).
- **Landscape keyboard hid the search** (E76): Android's full-screen editor covered everything. Both search boxes now set `disableFullscreenUI`, and the room search takes the header's space while open.
- The room search is its own full-height panel behind **Find a room** (not a second box on the list); Peek and Find a room are header buttons, and the header wraps to two rows.
- Marked rooms are cleared with a **Clear** button (the phone has no Escape) or Reset view.
- The picture view got the List / Map switch and a chip per continent; the section headers keep their own Map buttons.
- Classifier for the view jump: not proposed here; to be asked at sign-off.

### A29 — Whole-product check repeated for items 24-26 (2026-11-28)

- A22 left it owed. Run again over all three repositories after Phase 21: results and screenshots in `test-results.md`; `review-and-publish.md` updated
  (what to try, choices to confirm, and that the site's renderer bundle goes out before the phone app that uses fog).
- Found while taking the showcase shots: the continent picture filled the current area's box pale yellow, hiding its name (the player-room style
  reached it); outline only now.
- The locator replay was not repeated: the locator's code is unchanged since Phase 14 (only a test and shared cases were added).

### A30 — Two classifiers added to the catalog (2026-11-29, approved by user)

- Proposed after Phase 21 and approved by the user: POINTER-04 (a redraw from different content moves the view; A28's "to be asked at sign-off") in
  `docs/standards/edge-cases/pointer-interaction.md`, and INSET-03 (landscape keyboard hides what typing shows) in
  `docs/standards/edge-cases/mobile-screen-insets.md`. Each file's applies-when and the README index row widened to match.
- Both are already met by this work: POINTER-04 by the peek tests (`WorldMapWindow.peek.test.tsx`, mobile `html-test.ts`), INSET-03 by the Phase 21
  landscape fix and capture. No code changed.

## Progress log

- 2026-11-27 — Items 24-26 scoped and planned (A20). No code changed.

- 2026-11-27 — plan written against a2d812d / 9407cfab / 3343d8f.
- 2026-11-27 — implementation started: item moved to active; baseline green (mobile now at 206e63f, checked before Phase 10).
- 2026-11-27 — Phase 1 work 1.1-1.6 done: locator, shared room reader, log replay. Rule choice taken to the user twice; A1 approved. Replay: one
  candidate 82.8% against 59.2% before, 22 of 4,148 checkable "sure" claims contradicted. Pre-existing bundle difference noted for Phase 4.
- 2026-11-27 — Deeper review of the guard at the user's request; A3 replaces A1's condition (user approved). Over all 403 logs: sure 65.5%,
  114 of 25,629 checkable claims contradicted. MAPID-03 proposed and added (user approved). Three test races fixed (A4). Phase 1 signed off.
- 2026-11-27 — Phase 2 done: the position service owns tracking; session uses the locator; window shows its candidates with the old dot; fog records
  only sure positions. 4198 client tests green. Details in A6. No classifier proposed.
- 2026-11-27 — Phase 3 work 3.1-3.7 done (4207 client tests green). 3.8 screenshots wait for a running client with this code.
- 2026-11-27 — Phase 3 done: client rebuilt and deployed locally, walked on the Simulacrum, screenshots checked. Status line now wraps. Site CORS
  cache bug found (E51), to be decided. 4208 client tests green.
- 2026-11-27 — Phase 6 done: `beyond` and `room/{id}/look` live on the local site.
- 2026-11-27 — Phase 5 done: fog keeps less sure visits and draws them fainter; the backup carries them; endpoint and walk checked on the local stack.
- 2026-11-27 — Phase 4 done: dark theme, certainty, beyond tiles, turned arrows, larger self loop, doors; bundle republished; pictures checked.
  core 688, game client 4208, Mapper 265, site 1034 green (one intermittent site test, to be raised with the user).
- 2026-11-27 — E51 fixed at the user's word and deployed locally; production confirmed affected and awaits the owner's deploy (A8). APICACHE-01 added.

## Plan sign-off
- [x] Every phase above is ticked (work, sign-off and heading boxes)
- [x] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved
- [x] The After diagrams are in the developer doc(s) (docs/shattered-maps/...) and match the built behaviour
- [x] Owner sign-off recorded: Signed off by the user on 2026-12-10
- 2026-11-27 — Phase 7 done: dark chrome, legend, area picker, selection ring, first-time tip; settings menu now scrolls (E52). 4244 client tests green.
- 2026-11-27 — OVERLAY-01 proposed and added (user approved). Intermittent site test reproduced and fixed (user asked, A13).
- 2026-11-27 — Phase 8 done: rooms past an area's edge and the Description popup in the game client. 4268 client tests green.
- 2026-11-27 — OVERLAY-02 proposed and added (user approved). The user chose to keep opening a picked area on floor G.
- 2026-11-27 — Phase 9 done: website map page (dark, edge rooms, floors behind, area finder, help, tip, Description popup); deployed locally.
- 2026-11-27 — Phase 10 done: 318 Directions areas link to the new map (site and phone); phone emulator check moved into Phase 11.
- 2026-11-27 — Phase 11 done: phone map (dark, floors behind, edge rooms, tap toggle, tip, help, search); checked on emulator-5554 with every origin local.
- 2026-11-27 — Phase 12 done: doors and Umbrus Caelum (26 rooms) published to the local audited folder; room list reviewed by the user.
- 2026-11-27 — Phase 13 done: full log audit run and staged (18 titles, 93 descriptions, 15 exits); local-only history on site and client.
- 2026-11-28 — Phase 14 done for items 1-23: whole-product gate green in three repositories, showcase shots, review and publish document. Log audit staged, not published. Waiting for the owner to review; item stays active.
- 2026-11-28 — Phase 15 done: the site's renderer bundle exposes applyFog; search paging confirmed on the local site.
- 2026-11-28 — Phase 16 done: website room search, List / Map switch and Back to start; checked in a browser on the local site (A23).
- 2026-11-28 — Phase 17 done: room search in the game client's map window, with fog; rebuilt locally and checked in a browser (A24).
- 2026-11-28 — Phase 18 done: continent picture with the List / Map switch, peek through the fog, Reset view with no position; checked in a browser on the local stack (A25).
- 2026-11-28 — Phase 19 done: the phone follows the walk from app start, shows the dot, "I am here" and Reset view; checked on emulator-5554 with every origin local (A26).
- 2026-11-28 — Phase 20 done: fog, visit recording and account backup on the phone; checked on emulator-5554 against the local site with the one test account, whose backup was erased afterwards (A27).
- 2026-11-28 — Phase 21 done: phone room search, List / Map switch and peek; two defects found on screen and fixed (view jump under peek, also in the game client; landscape keyboard); checked on emulator-5554 (A28).
- 2026-11-28 — Phases 15-21 done and the whole-product check repeated: all 21 phases ticked. Waiting for the owner to test; item stays active.
- 2026-11-29 — Classifiers POINTER-04 and INSET-03 proposed, approved and added (A30).
- 2026-12-10 — Signed off by the user on 2026-12-10. Doc impact 0 unresolved; item moved to .ai-plans-completed.
