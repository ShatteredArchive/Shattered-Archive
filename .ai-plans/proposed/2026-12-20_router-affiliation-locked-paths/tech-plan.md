# Tech plan: The map router avoids affiliation-locked paths, and players can mark a path they cannot follow

Item: item.md · Scope: scope.md · Planned against: enhancement/routing-questing @ b37f9e59 **plus the uncommitted router changes in the working
trees of all three repositories** (line numbers are as of those trees; each row has an anchor) · Date: 2026-12-20
Standards: docs/standards/typescript.md, csharp.md, scss.md, data-classification.md (DRAFT)  ·  Data classification: personal
Edge-case catalog: world-map-identity, persisted-settings-and-defaults, web-to-app-port, connection-lifecycle, shared-event-bus,
api-response-caching, automation-run-loops, theming-dark-mode, react-component-tests, mobile-screen-insets, test-environments,
privacy-compliance, overlay-layout  ·  Classifiers added (user-approved): MAPID-19, MAPID-20

## Goal

A route uses a tower's stairs into the Conclave common rooms only for a character in the clan that owns that tower, so no route crosses from one tower
to another. A player can mark a room as one they cannot go through, on web and phone, and routes then go round it for that character.

## The rules this plan builds

- **Stairs** are the exits, both ways, between the Conclave Common Room `az18052` and `az18051` (White Tower), `az24064` (Red Tower), `az24049`
  (Black Tower). **Each stair is gated to one clan**: White Robes, Red Robes, Black Robes. The gate compares the clan itself; there is no separate
  robe value (owner, 2026-12-20).
- **Clan** is the one `login_data` sends, remembered per character on the device as sent. Comparing ignores case and treats `_` and a space alike
  (`red_robes` is `Red Robes`).
- A stair is open only to its own clan. **Any other clan, no clan, a kingdom, or a clan not heard yet: all three closed** (owner, 2026-12-20).
- A **marked room** is never entered: not crossed and not reached as a destination. The room the player stands in can always be left, and a gate,
  portal or nexus of the player's own may still land in it.
- Marks are per character and per map world, at most 100, kept on the device. Their room ids (never a character name) go to the site with the route
  question (owner, 2026-12-20). Ids of rooms the player added themselves are never sent.

## Out of scope

- Locks by kingdom, alignment, god or class (none identified), and reading those from `score`.
- Offering a mark from a failed walk automatically; showing marked rooms on the map picture; syncing or sharing marks.
- Removing the stair links from the published map, or a schema field for restricted exits.
- Learning a character's clan by any means other than `login_data`.

## Workflows (before and after)

### W1: finding a route (web)        changed by: Phases 1, 3, 4
Before (`routeService.ts:448` site question, `:458` narrowed search, `:471` no way, `:481` own search)
```mermaid
flowchart TD
  A["Destination set or player moved"] --> B["Read route options and gate records"]
  B --> C["Ask the site which areas the way crosses"]
  C --> D{"Site found a way?"}
  D -->|"yes"| E["Search those areas, any mapped exit may be used"]
  D -->|"no"| F["Lift each option in turn and name the blocker"]
  D -->|"cannot say"| G["Pick areas from the area graph and search them"]
  E --> H["Show the route, which may cross tower to tower through the Conclave"]
  G --> H
```
After
```mermaid
flowchart TD
  A["Destination set or player moved"] --> B["Read route options and gate records"]
  B --> R["NEW Read the character's clan and marked rooms"]
  R --> C["CHANGED Ask the site, sending clan-gated exits and marked rooms"]
  C --> D{"Site found a way?"}
  D -->|"yes"| E["CHANGED Search those areas, gated exits and marked rooms never used"]
  D -->|"no"| F["CHANGED Lift each option, the clan gates and the marks in turn and name the blocker"]
  D -->|"cannot say"| G["CHANGED Pick areas from the area graph without the gated links, then search"]
  G --> I{"No way and rooms are marked?"}
  I -->|"yes"| J["NEW Search once more without the area shortlist"]
  I -->|"no"| H["Show the route or say why there is none"]
  J --> H
  E --> H
```

### W2: a way the player cannot follow (web and phone)        changed by: Phases 4, 6
Before (`routeWalker.ts` `onMoveFailed`)
```mermaid
flowchart TD
  A["Player walks or follows the route"] --> B["The game refuses the move"]
  B --> C["Walk stops with a line"]
  C --> D["The next search offers the same way again"]
```
After
```mermaid
flowchart TD
  A["Player sees or walks into a way they cannot use"] --> B["NEW Player presses I cannot go this way"]
  B --> C["NEW A walk in progress is stopped"]
  C --> D["NEW The room beyond the step is saved for this character"]
  D --> E["NEW The route is searched again without it"]
  E --> F["NEW Route options list the marked rooms with Allow again"]
```

### W3: finding a route (phone)        changed by: Phases 5, 6
Before (`route-service.ts:246` area shortlist, `:267` blocker)
```mermaid
flowchart TD
  A["Destination set or player moved"] --> B["Pick areas from the area graph"]
  B --> C["Search with mazes avoided and locked doors refused"]
  C --> D{"Way found?"}
  D -->|"yes"| E["Show the route"]
  D -->|"no"| F["Lift mazes, then locked doors, one at a time"]
```
After
```mermaid
flowchart TD
  A["Destination set or player moved"] --> R["NEW Read the character's clan and marked rooms"]
  R --> B["CHANGED Pick areas from the area graph without the gated links"]
  B --> C["CHANGED Search with clan gates and marked rooms too"]
  C --> D{"Way found?"}
  D -->|"yes"| E["Show the route"]
  D -->|"no"| G["NEW With marks, search once more without the area shortlist"]
  G --> F["CHANGED Lift options singly, then together, and name the blockers"]
```

## Standards applied

- TypeScript (`docs/standards/typescript.md`): a new pure helper gets its own module; storage fails safe with one `console.warn` carrying no
  values; no new `any`; subscriptions return their unsubscribe; tests co-located, every branch and error path. Phone: kebab-case modules,
  `__tests__/*-test.ts(x)`.
- C# (`csharp.md`): thin controller, logic in `Server.Dsl/AgentApi`; bad request 400 with what to fix; `VaryByQuery()`; xunit; gate
  `dotnet build -c Release` with no new warnings.
- SCSS (`scss.md`): no new colours; the new buttons and lists reuse `MapRoutePanel.module.scss` classes (`action`, `tales`, `note`).

## Edit map

Paths: **core** = `services/shattered-maps-core/src`, **web** = `apps/game-client/src`, **site** = `C:/Projects/DSL/Server`,
**phone** = `C:/Projects/shatteredarchive-mobile/dsl-client`.

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| core/route/clanGates.ts | new | - | `CLAN_GATES` (each gated exit and area link with the clan that may use it), `closedExitsFor(clan)`, `openAreaLinks(links, clan)`, `exitKey`. No imports | 1 |
| core/route/graph.ts | 93 | `shortcuts?:` in `RouteOptions` | Add `closedRooms?`, `closedExits?` | 1 |
| core/route/findRoute.ts | 97, 218 | `const avoidKinds`, `edge.door === 'locked'` | Build the two sets, skip a closed exit or an exit into a closed room for non-shortcut edges | 1 |
| core/route/cases.json | end of `cases` | `"cases"` | Shared cases for closures | 1 |
| core/index.ts | 50 | `export * from './route/graph.js'` | Export `clanGates.js` | 1 |
| scripts/check-locator-parity.mjs | 34 | `files: ['findRoute.ts'` | Add `clanGates.ts` to the route group (test updated) | 1 |
| phone features/world-map/route/shared/ | generated | - | `--write` output | 1 |
| site Server.Dsl/AgentApi/WorldMapApi.cs | 371, 380, ~448 | `RouteAreas(`, `foreach (var way in ways)` | `closedRooms`, `closedExits`: validate, skip, add to the ETag text | 2 |
| site Server.Dsl/AgentApi/WorldMapApi.cs | 491, 498, ~520 | `Approaches(`, `Barred(at.Room)` | Same two parameters in the reverse search | 2 |
| site Server.Dsl/AgentApi/WorldRouteService.cs | 38, 49 | `RouteAreas(string? world`, `Approaches(string? world` | Pass through | 2 |
| site Server.Web.Public/Controllers/WorldMapControllerBase.cs | 72, 80 | `RouteAreas(`, `Approaches(` | Two query parameters | 2 |
| site Server.Web.Public/Controllers/WorldRouteController.cs | 37, 56 | `{world}/route-areas`, `{world}/approaches` | Two query parameters | 2 |
| web features/worldmap/route/routeMarks.ts | new | - | Per-character clan record (Phase 3), marked rooms (Phase 4) over `KvStore`, shaped as `gateRecords.ts` | 3, 4 |
| web features/worldmap/route/affiliation.ts | new | - | Listens to `game:character-login` (key `routeAffiliation::login`), reads the event snapshot once, records the clan | 3 |
| web features/worldmap/api.ts | 170-197, 633-665 | `interface RouteAreasQuery`, `async getRouteAreas`, `async getApproaches` | `closedRooms?`, `closedExits?` on both queries and URLs | 3 |
| web features/worldmap/mine/layeredApi.ts | 88-107 | `const routeAreas =` | Drop the player's own room ids from `closedRooms` before the site is asked (both questions) | 4 |
| web features/worldmap/route/routeService.ts | 44, 139 | `type AvoidOption`, `LIFT_ORDER` | Add `clan` (Phase 3) and `marked` (Phase 4), last in order | 3, 4 |
| web features/worldmap/route/routeService.ts | 105 | `interface RouteServiceDeps` | `closures?: { read, subscribe }`; absent means no clan and no marks | 3 |
| web features/worldmap/route/routeService.ts | 415, 448, 618, 637, 659, 677 | `optionsFor(`, `function isOn`, `interface SearchOptions`, `function routeQuery` | Closures into the options, the site questions and `isOn` | 3, 4 |
| web features/worldmap/route/routeService.ts | 481, 504, 646 | `const graph = createRouteGraph`, `function corridorFor` | Shortlist from `openAreaLinks`; a second unfiltered graph when `clan` is lifted; retry without shortlist when rooms are marked | 3, 4 |
| web features/worldmap/route/routeSettings.ts | 84 | `export function allowPatch` | `clan` and `marked` change no setting | 3, 4 |
| web features/worldmap/useWorldMap.ts | 111 | `gates: {` | Pass `closures`; export `sharedRouteMarks`, `bindRouteAffiliation` | 3 |
| web pages/MainContainer.tsx | 216 | `bindQuestWalk()` | Bind the affiliation listener for the app's life | 3 |
| web components/MapRoutePanel.tsx | 72, 157, 231 | `OPTION_WORDS`, `route-allow` | Words for the two blockers, no Allow button when one of them is named | 3 |
| web components/MapRoutePanel.tsx | 227, 278 | `route-headline`, `className={route.steps}` | `onBlock` buttons | 4 |
| web components/RouteWindow.tsx | 191, 200 | `<MapRouteSettings`, `<MapRoutePanel` | Wire mark, unmark, walker stop, full notice | 4 |
| web components/MapRouteSettings.tsx | 165 | `{gates && (` | A "Rooms I cannot go through" list with Allow again | 4 |
| web components/MapHelp.tsx | ~97 | "The gear in the route window" | Wording (below) | 3, 4 |
| docs/shattered-maps/route-guide.md | options section, W diagrams | "The route options" | Rules, files, diagrams W1-W3 | 3, 4, 6 |
| docs/shattered-maps/user-guide.md | 150, 224 | "The map in the phone app", "Get me there" | Wording (below) | 3, 4, 6 |
| docs/shattered-maps/world-map-api.md | 22, 23, 51, 346 | `route-areas?from=` | The two parameters | 2 |
| phone features/world-map/route/route-marks.ts | new | - | AsyncStorage store and login listener | 5, 6 |
| phone features/world-map/route/route-service.ts | 26, 78, 100, 246, 267 | `AvoidOption`, `LIFT_ORDER`, `optionsFor`, `areaCorridor(` | Closures, filtered shortlist, port of `diagnose`, retry | 5, 6 |
| phone features/world-map/position/runtime.ts | 69 | `createRouteService(` | Pass `closures`, start the listeners | 5 |
| phone components/world-map/RoutePanel.tsx | 60, 78 | `const AVOIDED`, `case 'no-route'` | Words (Phase 5), mark buttons and list (Phase 6) | 5, 6 |
| phone components/world-map/WorldMapScreen.tsx | 806 | `<RoutePanel` | Wire mark, unmark, walker stop | 6 |

**Player-facing wording** (for the owner to change before Phase 3):
- Blocked by the stairs: "No way was found except through the Conclave's tower stairs, which your character cannot use."
- Blocked by marks: "No way was found without a room you marked. Allow it again in the route options."
- Buttons: "I can't go this way" (next step), "Can't go" (a step in the list), "Allow again" (the list).
- Help and guide: "A tower's stairs into the Conclave are used only when your character is in that tower's clan. If a way is shut to you, press
  I can't go this way and the route goes round that room. The marks are kept on this device for that character."

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| C1 | MAPID-19 | Shortest area path runs through a closed stair | Shortlist built without it; lifting `clan` uses the unfiltered one | P3 T: corridor and site-question tests; P5 same |
| C2 | MAPID-20 | Each of the three clans, another clan, no clan, clan not heard | Only the stair gated to that clan is open | P1 `clanGates.test.ts`; P3 service tests |
| C3 | MAPID-02 | Route is tentative | No mark button (the step may be wrong) | P4 panel test |
| C4 | MAPID-04 | Marking a room | Nothing written to visits or their backup | P4 test asserts the visit store unchanged |
| C5 | MAPID-06 | A closure and an unknown-target link | Unsure links stay unused whatever is lifted | P1 case |
| C6 | MAPID-07 | A gate lands in a closed room | Landing allowed, shortcuts still leave start rooms only | P1 case |
| C7 | MAPID-10 | Two causes together block | Both named; the smallest set | P3, P4, P5 service tests |
| C8 | MAPID-13 | A typed exit into a marked room | Skipped like a compass exit | P1 case |
| C9 | MAPID-15 | Continent destination with marked rooms | No marked room ends the search | P1 case with `goalWithin` |
| C10 | MAPID-16 | A rebuild changes the four room ids | The rule would fall silent: check ids and titles against the published map | P2 and P7 API check |
| C11 | MAPID-17 | Marked rooms include the player's own added rooms | Own ids never sent; no name in any request | P4 `layeredApi` test |
| C12 | MAPID-18 | Quest or tale chooses a destination behind a closure | Closures apply to automatic goals too | P4 service test with a `quest` destination |
| C13 | SETTINGS-07 | A row gains a field later | Stored rows are spread, not rebuilt | P4 store test |
| C14 | SETTINGS-09 | Marked list rows | Keyed by room id | P4 component test |
| C15 | PORT-01 | Phone listens to `game:character-login` | Produced on the phone (read by `chat-membership.ts:74`) | P5 test from a sample payload |
| C16 | PORT-02 | Phone search or mark before the store has loaded | Search awaits the read; a failed read refuses writes | P6 delayed and failing storage tests |
| C17 | PORT-03 | Character unknown after a session ends | No mark button; search treats the clan as none | P6 test |
| C18 | PORT-04 | Copied search files drift | `clanGates.ts` and cases are generated copies | P1 parity check |
| C19 | CONNLIFE-02 | Another character logs in | Their own record; never seen means all gates closed | P3 test |
| C20 | EVENTBUS-01 | Listening to a shared event | Own listener key; the default-key listener still runs | P3 test |
| C21 | EVENTBUS-02 | Login heard by several features | One listener records the clan | P3 test: one write per login |
| C22 | APICACHE-01 | New query parameters | Part of the cache key and ETag | P2 test: two values give two ETags; curl twice |
| C23 | RUNLOOP-07 | Mark pressed while walking | Walk stops first, nothing else is sent | P4, P6 tests |
| C24 | RUNLOOP-14 | A mark or a login changes the route | Never starts a walk | P4 test |
| C25 | TH-01, TH-03 | New list and buttons | Scrollbar themed, hover, focus and disabled states from existing classes | P4 screenshots in two themes |
| C26 | RTEST-01, RTEST-02 | New component tests | Assert text and spies passed as props, not class names | P3, P4 tests |
| C27 | INSET-01 | Phone panel grows | Buttons stay reachable above the system bar | P6 emulator shot |
| C28 | OVERLAY-01 | Smallest route window | Buttons and list reachable by scrolling | P4 shot at the smallest size |
| C29 | PRIVACY-01 | Room ids newly sent to the site | `PRIVACY.md` "Cookies and Tracking" already lists the requested path in server logs, as for gate landing rooms: checked, no change | P7 review note |
| C30 | TESTENV-01, TESTENV-03 | UI and device checks | Dev stack only, no game connection for the web script; emulator rules in `docs/claude/emulator-testing.md` | P4, P6 |
| E1 | - | Site older than the parameters | Its way fails locally, the client searches by itself and finds the detour | P3 test |
| E2 | - | Clan spelling: `black_robes`, `Black Robes`, other clans, `is_clan` false, non-string | The same clan whatever the spelling, anything else opens nothing, never a throw | P1 test |
| E3 | - | 101st mark | Refused with "You have 100 marked rooms. Allow one again first."; site rejects more than 100 | P2, P4 tests |
| E4 | - | Standing in a marked room, or destination marked | Can leave; destination reports the mark as blocker | P1 case, P4 test |
| E5 | - | Storage read fails | Gates closed, no marks, one warning, route still computed | P3 test |
| E6 | - | `login_data` sent again with the same clan | No new search, a walk is not disturbed | P3 test |

**Classifiers not applicable**

- MAPID-01, -03: no observations or tracking rules change. MAPID-05: no paged results are filtered. MAPID-08: marks are the player's own
  statements, removable, not learned. MAPID-09: locator untouched. MAPID-11: the rule is the owner's, not mined from logs. MAPID-14: no areas added.
- SETTINGS-01 to -06, -08: marks and clan are not defaults-merged settings, have no migration, no seeding and no reordering store.
- PORT-05: the port is hand written, not a patch. PORT-06: nothing is drawn on the picture.
- CONNLIFE-01, -03, -04: no sockets, no per-connection store, no game command.
- APICACHE-02: no cached markup. RUNLOOP-01 to -06, -08 to -13, -15: no timers, retries, senders, modes or combat.
- TH-02, -04 to -12: no inputs, tokens or themes change. INSET-02, -03: no rail, no text input. TESTENV-02, -04: no certificates or special device states.
- PRIVACY-02, -03: no dependencies or SDKs. OVERLAY-02 to -04: no portal, pop-up or field.

## Verification toolbox

```
pnpm --filter @shatteredarchive/shattered-maps-core build
pnpm --filter @shatteredarchive/shattered-maps-core test
node --test scripts/check-locator-parity.test.mjs
node scripts/check-locator-parity.mjs
pnpm --filter @shatteredarchive/game-client test -- worldmap MapRoute RouteWindow
pnpm --filter @shatteredarchive/game-client test -- --coverage --collectCoverageFrom=apps/game-client/src/features/worldmap/**/*.ts
pnpm exec tsc -p apps/game-client/tsconfig.json --noEmit
pnpm --filter @shatteredarchive/game-client build
pnpm lint
dotnet build C:/Projects/DSL/Server/Server.sln -c Release
dotnet test C:/Projects/DSL/Server/Server.Dsl.Tests
C:/Projects/DSL/Server/deploy-local.ps1
pnpm --dir c:/Projects/shatteredarchive-mobile/dsl-client test --maxWorkers=2
pnpm --dir c:/Projects/shatteredarchive-mobile/dsl-client exec tsc --noEmit
pnpm --dir c:/Projects/shatteredarchive-mobile/dsl-client lint
node scripts/check-doc-impact.mjs <item folder>
```

API base: `http://localhost:5000/api/world-map/route-areas` (no sign-in). Web screenshots: `playwright/conclave-route.mjs` in the item folder,
shaped on `.ai-plans-completed/2026-12-05_goal-route-navigation-on-the-map/playwright/route-guide-window.mjs` (`--dist`, player placed by the
room-arrival event and "I am here"; clan and name given by a `game:character-login` window event with placeholder values).

## Phases

### [ ] Phase 1 — The shared search knows closed exits and closed rooms
Goal:        `findRoute` never uses a closed exit or enters a closed room, and both apps hold the Conclave rule.
Depends on:  nothing
Workflow:    W1, W3

Work
- [ ] 1.1 core/route/clanGates.ts: `CLAN_GATES`, `exitKey`, `closedExitsFor(clan)` (compares clan names ignoring case, `_` and spaces alike; six
      keys, four for one of the three clans), `openAreaLinks` (drops links between `az-a281` and the area of a tower closed to the clan).
- [ ] 1.2 core/route/graph.ts:93 and findRoute.ts:97, :218: the two options and the skip for non-shortcut edges. Export from core/index.ts:50.
- [ ] 1.3 Tests: `clanGates.test.ts` (C2, E2, area links both directions); `cases.json` cases: closed exit gives the longer way, closed room,
      closed goal gives no route, start in a closed room leaves, shortcut into a closed room, typed exit, `goalWithin`, unknown-target unchanged
      (C5, C6, C8, C9, E4).
- [ ] 1.4 scripts/check-locator-parity.mjs:34 adds `clanGates.ts`; update its test; run `--write`; run the phone's tests (C18).
- [ ] 1.5 Indexes: `.ai-context` of core/route or core/src and scripts; the phone folder's index.

Sign-off
- [ ] 1.S Exit gate verified and recorded in test-results.md (<date>): core build and tests, parity check, phone tests and tsc, lint, coverage of
      clanGates.ts and the new branches, doc-impact 0 unresolved for this phase's files

State on exit: the search can be told what is closed; nothing tells it yet.

### [ ] Phase 2 — The site accepts closed rooms and exits
Goal:        `route-areas` and `approaches` pick areas and starts that respect `closedRooms` and `closedExits`.
Depends on:  nothing
Workflow:    W1

Work
- [ ] 2.1 WorldMapApi.cs:371-455: parameters `closedRooms` (at most `MaxRouteAvoids` room ids) and `closedExits` (at most 20 `from>to` pairs of
      room ids), 400 otherwise; skip in the search (not for `via` landings); include both in the ETag text.
- [ ] 2.2 WorldMapApi.cs:491-540: the reverse search: no way into a closed room, no closed exit.
- [ ] 2.3 WorldRouteService.cs:38, :49, WorldMapControllerBase.cs:72, :80, WorldRouteController.cs:37, :56: pass through.
- [ ] 2.4 Tests (`WorldMapRouteAreasTests`, `WorldMapApproachesTests`, `WorldRouteServiceTests`): detour round a closed exit and a closed room,
      `found: false` when nothing else, bad id, bad pair, too many, different ETags (C22, E3), both worlds pass the values.
- [ ] 2.5 API check after `deploy-local.ps1`: `from=az24049&to=az24064` gives cost 2; with the six stair keys in `closedExits` gives a way
      without `az-a281` (44 on the 2026-12-19 map); the same URL twice gives the same answer and `ETag`. Confirm the four room ids and titles (C10).
- [ ] 2.6 Docs: `world-map-api.md` rows 22, 23, 51, 346; `.annotated` of the controller folder.

Sign-off
- [ ] 2.S Exit gate verified and recorded (<date>): Release build with no new warnings, all `Server.Dsl.Tests`, API check, doc-impact

State on exit: the site can be told what is closed; old clients are unaffected.

### [ ] Phase 3 — Web: the tower stairs are gated to their clan
Goal:        No web route crosses from tower to tower, and a character in one of the three clans still uses their own tower's stair.
Depends on:  Phases 1, 2
Workflow:    W1

Work
- [ ] 3.1 routeMarks.ts (clan record) and affiliation.ts; `useWorldMap.ts:111` passes `closures` (clan from the record of
      `getCharacterState().name`), `MainContainer.tsx:216` binds the listener. A failed read closes all gates (E5). A login with an unchanged
      clan notifies nobody (E6).
- [ ] 3.2 api.ts:170-197, :633-665: the two parameters on both questions.
- [ ] 3.3 routeService.ts: `clan` option, closures in `optionsFor`, `isOn`, `routeQuery`, approaches; filtered shortlist and an unfiltered
      graph for lifted runs; re-search when closures change. routeSettings.ts:84.
- [ ] 3.4 MapRoutePanel.tsx: the words, and no Allow button when `clan` is among the blockers. MapHelp.tsx wording.
- [ ] 3.5 Tests: routeService (C1, C2, C7, C19, E1, E5, E6), affiliation (C20, C21), api (URL), MapRoutePanel (C26), routeSettings (`allowPatch`).
- [ ] 3.6 UI check: Black Tower third floor to Red Tower third floor with no clan shows the long way; with `red_robes` and a destination in the
      Conclave from the Red Tower shows the stair. Shots `phase-03_long-way.png`, `phase-03_no-way.png` (ocean avoided).
- [ ] 3.7 Docs and indexes: route-guide.md (rules, files, W1), user-guide.md "Get me there", `.ai-context`/`.annotated` of worldmap, components, pages.

Sign-off
- [ ] 3.S Exit gate verified and recorded (<date>): build, tsc, lint, game-client tests, coverage of new code, UI checks, doc-impact, W1 matches

State on exit: the immediate fault is fixed on the web. Marking does not exist yet; the phone still crosses.

### [ ] Phase 4 — Web: marking a room
Goal:        A player can shut a room to their character from the route window and open it again.
Depends on:  Phase 3
Workflow:    W1, W2

Work
- [ ] 4.1 routeMarks.ts: `list`, `mark` (`saved`, `full`, `unknown-character`), `unmark`, serialised writes, key
      `route-marks:v1:<world>:<character>`, rows `{ roomId, title, areaName, at }`; a title hidden by fog is stored empty.
- [ ] 4.2 routeService.ts: `marked` option, `closedRooms`, retry without the shortlist on the own-search path.
      layeredApi.ts:88-107 drops own room ids.
- [ ] 4.3 MapRoutePanel.tsx: buttons on a sure route only, not on shortcut steps, not without a character; no-way words.
- [ ] 4.4 RouteWindow.tsx stops a running walk, then marks; MapRouteSettings.tsx:165 list with Allow again and an empty state.
- [ ] 4.5 Tests: store (C13, E3, damaged rows), routeService (C4, C7, C12, E4), layeredApi (C11), panel and window (C3, C14, C23, C24).
- [ ] 4.6 UI check: `playwright/conclave-route.mjs`: mark a step, the route changes, the list shows the room, Allow again restores it. Shots
      `phase-04_mark-button.png`, `phase-04_marked-list.png`, `phase-04_marked-list-small.png`, each in the default theme and one other (C25, C28).
- [ ] 4.7 Docs and indexes: route-guide.md W2, user-guide.md, MapHelp.tsx, folder indexes.

Sign-off
- [ ] 4.S Exit gate verified and recorded (<date>): as 3.S, W2 matches

State on exit: the web feature is complete.

### [ ] Phase 5 — Phone: the tower stairs are gated to their clan
Goal:        No phone route crosses from tower to tower.
Depends on:  Phase 1
Workflow:    W3

Work
- [ ] 5.1 route-marks.ts (clan record and login listener); runtime.ts:69 passes `closures`.
- [ ] 5.2 route-service.ts: closures in `optionsFor`, filtered shortlist (unfiltered for lifted runs), port of the web's `diagnose` with
      `blockedByMany` and `nothingHelps`.
- [ ] 5.3 RoutePanel.tsx: the words.
- [ ] 5.4 Tests: route-service (C1, C2, C7, C15, C19), panel.
- [ ] 5.5 Device check on `emulator-5554` through `tools/mobile-test`: tower to tower shows the long way. Shot `phase-05_long-way.png`.
- [ ] 5.6 Docs and indexes: route-guide.md "The phone app", user-guide.md phone section, folder `.ai-context`.

Sign-off
- [ ] 5.S Exit gate verified and recorded (<date>): phone tests, tsc, lint, parity, device check, doc-impact, W3 matches for the clan gates

State on exit: both apps block the crossing. Marking is web only.

### [ ] Phase 6 — Phone: marking a room
Goal:        The phone can mark a room and allow it again.
Depends on:  Phases 4, 5
Workflow:    W2, W3

Work
- [ ] 6.1 route-marks.ts: marks as on the web, with writes refused until a read has succeeded (C16).
- [ ] 6.2 route-service.ts: `marked`, `closedRooms`, retry without the shortlist.
- [ ] 6.3 RoutePanel.tsx and WorldMapScreen.tsx:806: buttons, a folded list with Allow again, walk stopped before marking.
- [ ] 6.4 Tests: store (C16, E3), route-service (C7, E4), RoutePanel (C17, C23).
- [ ] 6.5 Device check: mark, route changes, list, allow again. Shots `phase-06_mark.png`, `phase-06_marked-list.png` (C27, C30).
- [ ] 6.6 Docs and indexes: user-guide.md phone section, folder `.ai-context`.

Sign-off
- [ ] 6.S Exit gate verified and recorded (<date>): as 5.S

State on exit: the feature is complete on both.

### [ ] Phase 7 — Full checks, docs and showcase
Goal:        Everything touched is verified together and documented as built.
Depends on:  Phases 1-6
Workflow:    W1, W2, W3

Work
- [ ] 7.1 Full test suites of core, game-client, `Server.Dsl.Tests` and the phone, with coverage of the new code.
- [ ] 7.2 API check of 2.5 again against the current map (C10); note C29 in the review.
- [ ] 7.3 Showcase shots `showcase_01_long-way.png`, `showcase_02_mark-a-room.png`, `showcase_03_phone.png`.
- [ ] 7.4 `check-doc-impact` on the item folder; After diagrams in route-guide.md match the behaviour.

Sign-off
- [ ] 7.S Exit gate verified and recorded (<date>): everything in the toolbox green

State on exit: ready for the owner's test and sign-off.

## Risks and rollback

- The router files carry uncommitted work from other items. Committing that first keeps this item's diff separable.
- Longer ways found without the Conclave have not been walked in the game. A wrong one can now be marked.
- A character whose `login_data` was never heard on a device is shown their own clan's stair as closed until it is.
- The exact clan string the game sends for each of the three clans was not observed in this session; the matcher takes both spellings found in the repos.
  Confirm with a real login before sign-off.
- Rollback: the client changes are self-contained; the site parameters are optional and ignored by older clients. Stored records use new keys.

## Plan amendments

## Progress log

## Plan sign-off
- [ ] Every phase above is ticked (work, sign-off and heading boxes)
- [ ] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved
- [ ] The After diagrams are in docs/shattered-maps/route-guide.md and match the built behaviour
- [ ] Owner sign-off recorded: Signed off by the user on <yyyy-mm-dd>
