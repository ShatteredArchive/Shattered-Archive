# Tech plan: Goal route navigation on the map, for the mobile app

Item: item.md · Scope: scope.md · Planned against: ShatteredArchive `release/dev` @ 36a603ea (web route code read from `feature/Autopilot-and-more` @ da97d3cb); `shatteredarchive-mobile` `main` @ 1a0b184 · Date: 2026-12-17
Standards: docs/standards/typescript.md (including "shatteredarchive-mobile" and its async-and-state decision of 2026-11-26), docs/standards/javascript.md ("ShatteredArchive `scripts/`" rule of 2026-12-04)  ·  Data classification: personal (a player's position; this plan holds no values)
Edge-case catalog: web-to-app-port.md, automation-run-loops.md, connection-lifecycle.md, shared-event-bus.md, world-map-identity.md, mobile-screen-insets.md, theming-dark-mode.md, pointer-interaction.md, test-environments.md, game-data-privacy.md, react-component-tests.md  ·  Classifiers added (user-approved): PORT-06 (written to `web-to-app-port.md` on 2026-12-17)

Line numbers are as of the commits above; each carries an anchor. The web route code and the core route search exist on `feature/Autopilot-and-more` (PR #210, open) and
are not on the checked-out `release/dev` working tree except the three core search files; implementation starts from that branch or its merge.

## Goal

On the phone's world-map screen a player can choose a destination (a room, a search match or an area), see the fastest route drawn on the map and listed with its steps,
and press Walk to be guided there one room at a time, with Stop and the `~~` emergency stop ending the walk. Proven by: the shared route cases passing in both
repositories, a phone walk test against a faked connection, and an emulator capture of a drawn route and a walk.

## Out of scope

Decided by the owner (scope.md, "Decisions made"): the first version is show and walk, and the route search reaches the phone as generated copies. Therefore not in this
plan: route options and their storage (defaults only), quest-master guidance, tales, gate/portal/nexus shortcuts and their records, the site's area facts (kingdoms,
dangerous areas), the `route-areas` endpoint (the phone narrows the search from the area links it already holds; see Risks), a second world, and any change to the web
routing, the C# site or the locator rules. A destination is never stored: it is memory only, as on the web.

## Workflows (before and after)

### W1 — Getting somewhere using the map        changed by: Phases 2, 4, 5

Before  (`components/world-map/WorldMapScreen.tsx:564` `onMessage`: a tapped room posts `room` from `features/world-map/html.ts:437` and nothing reads it)
```mermaid
flowchart TD
  A["Open the map tab"] --> B["Position service places the player (position/runtime.ts:31)"]
  B --> C["Screen draws the area with the red dot (WorldMapScreen.tsx:478)"]
  C --> D["Player taps a room"]
  D --> E["Page posts type room (html.ts:437)"]
  E --> F["onMessage has no room case (WorldMapScreen.tsx:564-578): nothing happens"]
```
After
```mermaid
flowchart TD
  A["Open the map tab"] --> B["Position service places the player"]
  B --> C["Screen draws the area with the red dot"]
  C --> D["Player taps a room (also after a search opened it), or presses Route in an open area's header"]
  D --> E["NEW destination store holds one destination (memory only)"]
  E --> F["NEW route service searches from the placed room over the loaded areas"]
  F --> G{"Placed room sure?"}
  G -- "yes" --> H["NEW route state route, steps listed in the panel"]
  G -- "no" --> I["NEW route state tentative: say which room (I am here)"]
  H --> J["NEW page marks the route rooms, rings the goal, draws the line"]
  I --> J
  F --> K["NEW no route, limit, error or unavailable: the panel says why"]
  H --> L["Arrival in the goal room: NEW arrived, the panel says so and Clear removes the destination"]
```

### W2 — Walking a route        changed by: Phases 3, 5

Before  (no walking exists on the phone; `connectionManager.sendProgrammatic` at `features/connection/connection-manager.ts:439` is what the autopilot uses to send)
```mermaid
sequenceDiagram
  participant P as Player
  participant M as Map screen
  P->>M: reads the map
  Note over P,M: moves are typed or tapped on the Play screen
```
After
```mermaid
sequenceDiagram
  participant P as Player
  participant S as Map screen panel
  participant W as NEW walker (app lifetime)
  participant C as connectionManager
  participant G as Game
  participant X as Position service
  P->>S: presses Walk
  S->>W: start (player press only)
  W->>W: checks sure position, in game, no fight, no emergency hold
  W->>C: sendProgrammatic next move
  C->>G: the move
  G-->>X: room data
  X-->>W: placed arrival in another room
  W->>W: pause 350 ms then next step
  P->>W: Stop or ~~ at any time
  W-->>P: terminal line Walk stopped with the reason
```

## Standards applied

- TypeScript, phone (`docs/standards/typescript.md`, "shatteredarchive-mobile"): kebab-case modules under `dsl-client/features/<area>/`, tests in `__tests__/*-test.ts(x)`, storage and
  network failures fail safe and log one fixed `console.warn` with no values. Types: no new `any` in production code.
- Async and state (decided 2026-11-26): run state and timers belong to app-lifetime objects, never a screen. The destination store, route service and walker are created with the
  position service in `features/world-map/position/runtime.ts` and the map screen only reads them; unmounting the screen stops nothing. The walk stops on Stop, `~~`, disconnect,
  character change or an end condition, and holds when the app leaves the foreground (below). A test proves the walk continues after the screen unmounts and that nothing fires after a stop.
- Hooks and effects that subscribe return their unsubscribe; every `fetch` takes an `AbortSignal` that is aborted on cleanup.
- JavaScript `scripts/` rule (decided 2026-12-04): `scripts/check-locator-parity.mjs` keeps its shape (pure exported functions, `main` only when run directly) and its sibling `.test.mjs` stays registered in `test:guards`.
- Lint: `pnpm lint` in `dsl-client` (`expo lint`) and `pnpm lint` in ShatteredArchive; neither is restated here.
- Standards not needing a new decision: none was undecided for the categories used.

Background behaviour (user decision 2026-12-17): the walk continues while the app is in the background only when "Stay connected in the background" is on; otherwise it is held and the
player resumes it. The phone already has the mechanism, `features/connection/run-hold.ts` (`registerRunHolder`, `startRunHold`), which the walker joins.

## Edit map

Phone files are under `C:/Projects/shatteredarchive-mobile/dsl-client` (written `dsl-client/…`); ShatteredArchive files are repo-relative.

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| `services/shattered-maps-core/src/route/cases.json` | new | - | Shared route cases: graphs of a few rooms, start and goal rooms, options, expected rooms and cost or failure reason | 1 |
| `services/shattered-maps-core/src/route/cases.test.ts` | new | - | Runs every case through `findRoute` and `routeSteps` | 1 |
| `scripts/check-locator-parity.mjs` | 18-19 | `export const FILES` / `const TARGET` | Becomes a list of groups (`locate` as today, `route` with `findRoute.ts`, `graph.ts`, `steps.ts`, `cases.json`); each group has its source folder, target folder and the path its schema import is rewritten to | 1 |
| `scripts/check-locator-parity.mjs` | 26-37 | `export function copyOf` | Takes the group; rewrites `../schema.js` to the group's schema path and `./<copied>.js` to `./<copied>`; still refuses an import it cannot resolve | 1 |
| `scripts/check-locator-parity.mjs` | 39-54 | `export function compare` | Loops over the groups; same result shape (names of differing files) | 1 |
| `scripts/check-locator-parity.mjs` | 56-76 | `function main` | Message names both groups | 1 |
| `scripts/check-locator-parity.test.mjs` | 7, 29-34 | `import { FILES, ...}` / `describe('compare'` | Updated for groups: the route files are copied, compared and written | 1 |
| `dsl-client/features/world-map/locate/schema.ts` | 6-11 | `export const DIRECTIONS` … `export type LinkState` | Adds `DOORS`/`Door` and `SUBZONE_KINDS`/`SubzoneKind` with the core's values | 1 |
| `dsl-client/features/world-map/route/shared/findRoute.ts`, `graph.ts`, `steps.ts`, `cases.json` | new, generated | header "COPY of ShatteredArchive …" | Written by `node scripts/check-locator-parity.mjs --write`; never edited by hand | 1 |
| `dsl-client/features/world-map/__tests__/route-cases-test.ts` | new | - | Runs the shared route cases on the phone's copy | 1 |
| `dsl-client/features/world-map/route/destination.ts` | new | - | One destination, memory only: validate, set, clear, subscribe (port of the web `destination.ts`, 95 lines) | 2 |
| `dsl-client/features/world-map/route/route-graph.ts` | new | - | The graph the search reads, built from the phone's loaded areas; its own room index; corridor from `index.areaLinks`; load cap; abort | 2 |
| `dsl-client/features/world-map/route/route-service.ts` | new | - | Searches from the placed room, keeps the route current on `onPlaced`, says why when there is none | 2 |
| `dsl-client/features/world-map/api.ts` | 154, 197 | `export async function fetchIndex` / `fetchArea` | Read only: the graph uses them through an injected `WorldMapApi`-shaped object; a bounded cache of loaded areas is added in `route-graph.ts`, not here | 2 |
| `dsl-client/features/world-map/route/route-walker.ts` | new | - | The walk: one move, wait for the placed arrival, next; end reasons; run holder; emergency stopper | 3 |
| `dsl-client/features/world-map/position/runtime.ts` | 31-47 | `export function startWorldMapPosition` | Also creates the shared destination, route service and walker, binds them, and releases them in the returned stop | 3 |
| `dsl-client/app/_layout.tsx` | 50-67 | `connectionManager.init()` / `startWorldMapPosition()` | Added by A2: imports `getCommandSettings` and calls `connectRouteWalker({ send, echo, stopKey })` beside `startWorldMapPosition()` | 3 |
| `dsl-client/features/connection/connection-manager.ts` | 439, 463 | `sendProgrammatic(line` / `writeNotice(` | Read only: the walker's send and its terminal line | 3 |
| `dsl-client/features/emergency-stop/emergency-stop.ts` | 25, 71 | `onEmergencyStop` / `isEmergencyStopHeld` | Read only: the walker's stopper and its start check | 3 |
| `dsl-client/features/connection/run-hold.ts` | 17 | `registerRunHolder` | Read only: the walker holds when the app leaves the foreground without keepalive | 3 |
| `dsl-client/features/world-map/html.ts` | 375, 399, 518-525 | `window.__setPosition` / `window.__clearMarks` / `CLEAR_MARKS_SCRIPT` / `showPositionScript` | Adds `window.__setRoute`, its script builder `showRouteScript`, and the route colours in the page style | 4 |
| `dsl-client/features/world-map/__tests__/html-test.ts` | existing | - | Route marking cases against the page script | 4 |
| `dsl-client/components/world-map/WorldMapScreen.tsx` | 564-578 | `function onMessage` | Handles `room` (the candidate), reads the route and walker state, injects the route into the page | 5 |
| `dsl-client/components/world-map/WorldMapScreen.tsx` | 463 | `<RoomSearch` | A search match offers Route here | 5 |
| `dsl-client/components/world-map/WorldMapScreen.tsx` | 684-697 | `<WebView` … `</SafeAreaView>` | The route panel is placed below the page inside the safe area | 5 |
| `dsl-client/components/world-map/RoutePanel.tsx` | new | - | Destination, status, steps, Walk, Stop, Clear | 5 |
| `dsl-client/components/__tests__/RoutePanel-test.tsx`, `WorldMapScreen` tests | new / existing | - | Panel states and the screen's wiring | 5 |
| `dsl-client/features/world-map/.ai-context`, `.annotated`; `dsl-client/components/.ai-context`, `.annotated` | existing | - | Entries for the route files and the generated copies | 6 |
| `docs/features/world-map.md` (mobile repo) | 39-56, 131 | `## Files (dsl-client)` / `## Tests` | Route section for players, files table rows, tests row | 6 |
| `docs/reference/mobile.md`, `CLAUDE.md` (mobile repo) | - | feature list / layout tree | Route entry where the world map is listed | 6 |
| `dsl-client/app/(tabs)/explore.tsx` and the page's help box in `html.ts` | existing | map help text | The route is explained to players | 6 |
| `docs/shattered-maps/route-guide.md`, `docs/shattered-maps/locating.md` | 170, 43 | `## Gotchas` / parity-script row | Phone section; parity script row names the route group | 6 |
| `docs/shattered-maps/world-map-api.md`, `docs/copilot/training-scenarios.md` | - | name `findRoute.ts` | Checked: record "still accurate" or update | 6 |
| `docs/standards/javascript.md` | `check-locator-parity.mjs` mention | - | Checked: record "still accurate" | 6 |
| `scripts/.ai-context`, `services/shattered-maps-core/src/.ai-context` (or `.annotated`) | existing | - | Entries for the parity groups and `route/cases.json` | 6 |

Documentation impact: `node scripts/check-doc-impact.mjs --files <the ShatteredArchive files above>` listed 5 docs and 2 folder indexes (all rows above). It scans only this repository; the phone's
docs are listed by hand from the phone's own `docs/features/` and `docs/reference/`.

## Edge cases

Catalog files applied: web-to-app-port (PORT), automation-run-loops (RUNLOOP), connection-lifecycle (CONNLIFE), shared-event-bus (EVENTBUS), world-map-identity (MAPID), mobile-screen-insets (INSET),
theming-dark-mode (TH), pointer-interaction (POINTER), test-environments (TESTENV), game-data-privacy (PRIVNAME), react-component-tests (RTEST).

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| E1 | PORT-01 | The ported route service and walker listen to events and import modules whose producers sit elsewhere | A table in `docs/features/world-map.md` lists each: position arrival (`onPlaced`, producer `position/positionService.ts`), a fight (`game:char-data`, produced in `features/scripts/script-engine.ts:266`), a move typed by the player (`shatteredarchive:command-sent`, `connection-manager.ts:38,403`), a refused move line (`shatteredarchive:raw-data`, `script-engine.ts:31`), session state (`connection/session-gate.ts:98,121`), emergency stop (`emergency-stop.ts`, which has no `mayStartAutomation`: the walker checks `isEmergencyStopHeld()`), send and notice (`connection-manager.ts:439,463`) | Phase 3: one test per producer feeds a sample line or event and asserts the walker's reaction |
| E2 | PORT-02 | Web code reading synchronous storage | Not applicable: v1 stores nothing (destination memory only; no options, no records) | - |
| E3 | PORT-03 | Data keyed on a character identity from a login event | Not applicable: nothing here is keyed on a character; the walker reads only the session gate | - |
| E4 | PORT-04 | Route search copied into another repository | One shared `route/cases.json` runs against both copies; the parity check fails when they differ | Phase 1 (core `cases.test.ts`, phone `route-cases-test.ts`, `check-locator-parity.test.mjs`) |
| E5 | PORT-05 | A diff applied as a patch | Not applicable: the search is a generated copy and the rest a hand port of whole modules, not a patch | - |
| E6 | PORT-06 (new) | The web decorates the renderer's picture after drawing; the phone's page is separate code | The page gets its own marking step, built on `data-room` and `data-name-of`; an older stored renderer without them draws nothing | Phase 4 (page test, emulator capture) |
| E7 | RUNLOOP-02 | A wait longer than a few seconds in a loop | The walk's waits (350 ms settle, 8000 ms step timeout) are one timer that Stop, `~~` and a hold clear at once | Phase 3 (fake timers: stop mid-wait, advance, nothing sent) |
| E8 | RUNLOOP-03 | A re-send with no cap | A move is never resent; the one exception is `open <dir>` then the same move, once per room, after "The <thing> is closed." | Phase 3 (closed once; second closed ends the walk; no resend on timeout) |
| E9 | RUNLOOP-04 | A run's timers freeze in the background | The walker registers a run holder (`run-hold.ts:17`): without "Stay connected in the background" it is held and says so; with it on it continues | Phase 3 (holder called: walk held, no send, Walk resumes from the current room); Phase 6 emulator check |
| E10 | RUNLOOP-05 | A timer or delayed command outlives the connection | A drop or session end ends the walk with one line and clears its timer | Phase 3 (drop mid-wait, advance past the timeout, nothing sent) |
| E11 | RUNLOOP-06 | A new sender of game commands is not wired to stop-all | The walker registers `onEmergencyStop('route walk', …)`; the stop sends nothing; the hold blocks a new walk | Phase 3 (engage the stop: walk ended, no further send; Walk refused while held; released: Walk allowed but not started) |
| E12 | RUNLOOP-07 | A stopped job revived by a late reply | Stop clears the timer, the pending step and the listeners first; a late arrival or `raw-data` line afterwards sends nothing | Phase 3 |
| E13 | RUNLOOP-08 | A typed-only control inside a function automation calls | `~~` is read only in `sendTypedInput`; the walker sends through `sendProgrammatic`, which never reads it | Phase 3 (a move text equal to the binding passes through `sendProgrammatic` and stops nothing) |
| E14 | RUNLOOP-11 | Two messages about one move | The walker decides on the position service's placed arrival only, after the 350 ms settle, never on a raw line | Phase 3 |
| E15 | RUNLOOP-14 | A setting or a detected line starts a sender | Nothing but the player's press of Walk starts a walk; choosing a destination, computing a route and arriving never send | Phase 3 (set destination, feed arrivals, assert zero sends; press Walk, assert the first move) |
| E16 | CONNLIFE-02 | A flag learned in a session survives it | The walker's `fighting` flag is reset at every session end to the value before anything is known | Phase 3 (fight, drop, reconnect without char data: Walk allowed by the flag) |
| E17 | CONNLIFE-04 | "Connected" taken for "in the game" | Walk is blocked until `isCharacterInGame()` and says "Connect and enter the game to walk."; a quit to the menu ends a walk | Phase 3 |
| E18 | EVENTBUS-01 | A listener added to a shared event name replaces the app's | Not applicable: the phone's `event-bus.ts` keeps a Set of handlers per name, so adding one replaces nothing | - |
| E19 | EVENTBUS-02 | Two consumers drive one tracker twice | The route service and the walker listen only to the position service's `onPlaced`, never to the room events; the visit recorder and the route service both reading one arrival still give one step each | Phase 2 and 3 (one arrival, one search, one step) |
| E20 | MAPID-02 | One surviving candidate shown as certain | A route from a position that is not sure is `tentative`, drawn dimmer with "say which room", and Walk is refused | Phase 2 (state) and 3 (refusal), Phase 5 (panel) |
| E21 | MAPID-04 | Looking at a room recorded as having been there | Choosing a destination or showing a route writes nothing to the fog visit store | Phase 2 (a spy on the store sees no write) |
| E22 | MAPID-05 | A client filter over a paged result hides matches | The steps list shows a room's title only when fog lets it through; otherwise the direction alone | Phase 5 |
| E23 | MAPID-06 | A route trusted past an unknown or conflicting link | The graph keeps each link's `state` on its edge; the shared cases include an unknown-target and a conflict link on the shortest path | Phase 1 (cases), Phase 2 (graph keeps state) |
| E24 | MAPID-07 | A shortcut searched from every room | Not applicable: no shortcuts in v1 (the copied search still enforces it and the shared cases include one) | Phase 1 (case) |
| E25 | INSET-01 | A control at a screen edge under the system bars | The panel sits inside the screen's safe-area container (`WorldMapScreen.tsx:604`), Walk and Stop reachable on a device with a gesture bar | Phase 5 (emulator capture) |
| E26 | TH-03, TH-05, TH-10 | Themed controls | The panel's buttons have pressed and disabled looks from the theme, follow a live theme change and take text and fill from the same source | Phase 5 (both themes, emulator) |
| E27 | TH-11 | A deliberately fixed surface | The map picture inside the page keeps its own colours; the route colour (#ff9f1c, as the web) is a listed fixed colour, not a token | Phase 4 (page test lists it) |
| E28 | TH-09 | Checked on touched surfaces only | The route is captured in the light and the dark theme and the page's chrome | Phase 6 |
| E29 | POINTER-04 | Redrawing a panned picture moves what the user was looking at | Marking the route never redraws or re-fits the view: attributes and a line only (unlike `__clearMarks`, which calls `draw(true)`) | Phase 4 (page test: the view's transform is unchanged after `__setRoute`) |
| E30 | TESTENV-01, TESTENV-03 | A device check defaults to production | The emulator run uses `session.mjs up` (dev origins, printed and checked before sign-in) and the local simulacrum, never the real game | Phase 6 |
| E31 | PRIVNAME-01 | Game text in fixtures or logs | Fixtures use invented room titles and the one refused-move line; the walker's notices hold reasons, never room titles or names; `console.warn` text is fixed | Phase 2, 3 (a test asserts the notice text) |
| E32 | RTEST-02 | A shared stub builds spies inside the mock factory | Phone tests create their spies outside `jest.mock` factories | Phase 5 |
| E33 | - | The destination is not on the published map | It is cleared with a visible notice, as the web does | Phase 2 |
| E34 | - | A newer search while one runs, and a late answer | The older search is aborted; its late answer is dropped | Phase 2 |
| E35 | - | Loaded areas grow without bound while the player moves | The route graph keeps at most 60 areas (the web's cap) and drops them when the published version changes | Phase 2 |
| E36 | - | The search reaches the load cap or a read fails | State `limit` or `error` with a plain sentence; never a partial route; the next arrival tries again | Phase 2 |
| E37 | - | The player closes the map screen during a walk | The walk continues (app lifetime); the terminal says it started and how to stop it (`~~`); the Play screen's emergency stop bar ends it | Phase 3, 5 |
| E38 | - | A door is shut or locked | Closed: handled by E8. Locked: the route does not cross a locked door by default; if the game reports one anyway the walk ends with a line | Phase 3 |
| E39 | - | The page lacks the renderer's room attributes (an older stored bundle) | The route is listed in the panel but not drawn; the panel says the picture cannot show it | Phase 4, 5 |
| E40 | - | A move is accepted but the player does not change room (lag, blocked) | After 8000 ms the walk ends with "the move was not confirmed"; no resend | Phase 3 |
| E41 | - | Tapping a room that is the player's own room, or the same destination twice | Same destination changes nothing; own room arrives at once | Phase 2 |

Classifiers not applicable (one line each): RUNLOOP-01 (no outer fatal timer over a lower layer's timeout), RUNLOOP-09 (no effects), RUNLOOP-10 (the search's "unknown is neutral" rule is in the shared cases), RUNLOOP-12 (no run mode list), RUNLOOP-13 (the walk ends on a fight and never reacts to one), CONNLIFE-01 (the walker reads the session gate, whose socket replacement is tested there), CONNLIFE-03 (no per-connection store), MAPID-01, -03, -08, -09 (the locator and fixtures are unchanged), INSET-02 and -03 (no edge rail; the panel has no text input), TH-01, -02, -04, -06, -07, -08, -12 (no scrollbar styling, native inputs, new token layer, literal rewriting, light-only tint or theme editor), POINTER-01 to -03 (no new pointer handling; the page's tap and pan code is unchanged), TESTENV-02 and -04 (no committed machine fixture; no special device state), PRIVNAME-02 (no repository move), RTEST-01 (phone styles are not CSS modules), the other catalog files (CLOGREC, SETTINGS, FALLBACK and so on: no stored settings, no served fallback, no recording).

## Verification toolbox

ShatteredArchive (each as its own command, one at a time; never the root `pnpm test`):
- `pnpm --filter @shatteredarchive/shattered-maps-core build`
- `pnpm --filter @shatteredarchive/shattered-maps-core test --coverage` (script carries `--runInBand`)
- `pnpm test:guards` (includes `scripts/check-locator-parity.test.mjs`)
- `node scripts/check-locator-parity.mjs` (needs the phone repository next to this one; `--write` writes the copies, which the owner commits in the phone repository)
- `pnpm lint`
- `node scripts/check-doc-impact.mjs .ai-plans/proposed/2026-12-17_mobile-goal-route-navigation-on-the-map` (the item folder)

Phone (`pnpm --dir C:/Projects/shatteredarchive-mobile/dsl-client …`; its `test` script is bare `jest`, so always add `--runInBand`; there is no `typecheck` or `build` script that applies):
- `pnpm exec tsc --noEmit`
- `pnpm lint`
- `pnpm test --runInBand --testPathPatterns "world-map|route|RoutePanel"` for a phase; `pnpm test --runInBand --coverage` for the last phase. Record counts and the exit code: on the PR branch a full run passes every test and exits 1 with a late React `act` warning from a list timer (cause not isolated); this item neither causes nor is asked to fix it, and says so if it persists.
- The Android build is behind the emulator guard and is not run by this plan.

Emulator (`docs/claude/emulator-testing.md`, followed first): `node C:/Projects/Shattered-AI/tools/mobile-test/session.mjs up --planned-phase`, then `signin`, then `down --reset`. Origins printed and checked before sign-in; the one reusable local test account; the local simulacrum only; nothing printed or photographed that holds a credential. Captures named `phase-NN_<name>.png` in `screenshots/incremental/`, the last phase `showcase_NN_<name>.png` in `screenshots/showcase/`.

## Phases

### [x] Phase 1 — The shared route search and its shared cases
Goal:        the phone holds generated copies of the core route search, and one set of cases runs against both copies.
Depends on:  nothing
Workflow:    none (groundwork)

Work
- [x] 1.1 `services/shattered-maps-core/src/route/cases.json` (new): about a dozen cases as data (rooms with exits, optional state and door, sector or subzone kind, starts, goals, options, expected rooms and cost or failure reason): shortest path, door cost, locked door refused, unknown-target and conflict links skipped (MAPID-06), a shortcut that leaves a start room only (MAPID-07), avoid sector, no route, limit.
- [x] 1.2 `services/shattered-maps-core/src/route/cases.test.ts` (new): builds the graph from each case and asserts the result of `findRoute` and the steps of `routeSteps`.
- [x] 1.3 `scripts/check-locator-parity.mjs:18-76`: groups `locate` and `route`; `copyOf` takes the group's schema import path; `compare` and `main` loop over the groups (anchors in the Edit map).
- [x] 1.4 `scripts/check-locator-parity.test.mjs:7,29-34`: the route group's files are copied with a header, a copied import is rewritten, an unresolvable import is refused, `compare` names and writes them.
- [x] 1.5 `dsl-client/features/world-map/locate/schema.ts:6-11`: add `DOORS`, `Door`, `SUBZONE_KINDS`, `SubzoneKind` with the core's values.
- [x] 1.6 Run `node scripts/check-locator-parity.mjs --write`: list the phone files it wrote for the owner (`route/shared/findRoute.ts`, `graph.ts`, `steps.ts`, `cases.json`). Uncommitted in the phone repository.
- [x] 1.7 Tests: `dsl-client/features/world-map/__tests__/route-cases-test.ts` runs the same cases on the copy (E4, E23, E24); the core cases test and the parity test above.
- [x] 1.8 Docs and indexes: `scripts/.ai-context` and `services/shattered-maps-core/src/.ai-context` entries (the two-group parity, `route/cases.json`); no user-visible effect: groundwork, the player-facing text lands in Phase 6.

Sign-off
- [x] 1.S Exit gate verified and recorded in test-results.md (2026-12-17): core build · core tests with coverage · `pnpm test:guards` · `node scripts/check-locator-parity.mjs` exits 0 · `pnpm lint` · phone `tsc --noEmit` · phone lint · phone tests for `world-map` · doc-impact for this phase's files · W-ids: none.

State on exit: the phone has the search code and proves it matches the web's on shared cases; nothing on the phone uses it yet.

### [x] Phase 2 — Destination, area graph and route service on the phone
Goal:        given a destination and the placed position, the phone computes a route and says plainly when it cannot, with no screen involved.
Depends on:  Phase 1
Workflow:    W1

Work
- [x] 2.1 `dsl-client/features/world-map/route/destination.ts` (new): validate and normalise (rooms, source, label cap), set, clear, subscribe; memory only.
- [x] 2.2 `dsl-client/features/world-map/route/route-graph.ts` (new): a graph over loaded areas using the phone's `fetchArea` (`api.ts:197`) and `fetchRoomArea` (`api.ts:147`) through an injected api; its own room index (rooms by id, links by room, subzone kind, door) built from the area's map; every link keeps its `state`; corridor from `index.areaLinks` (port of `areaCorridor`, web `routeGraph.ts:68`); cap 60 areas; an area cache bounded to that cap and dropped when `versionId` changes (E35); every request takes the search's `AbortSignal`.
- [x] 2.3 `dsl-client/features/world-map/route/route-service.ts` (new): the states of the web service reduced to `idle`, `searching`, `route`, `tentative`, `arrived`, `no-route`, `limit`, `error`, `unavailable`; listens to `position.onPlaced` only (E19); marker moves along the route on an on-route arrival; an off-route arrival searches again and the old route stays until the new one is ready; newer search aborts older (E34); default options only (mazes avoided, locked doors refused); no gates, no area facts, no `route-areas` call. A no-route answer carries the search's skip counts so the panel can say a locked door or an unsure link is the cause.
- [x] 2.4 Tests (`dsl-client/features/world-map/__tests__/route-graph-test.ts`, `route-service-test.ts`, `destination-test.ts`): destination validation and same-destination no-op (E41); graph keeps link state, builds a door edge, skips a link with no target, stops at the cap with `limit`, aborts, drops its cache on a new version (E23, E35); service reaches each state from a faked position and api, never searches from a guess (`tentative`, E20), clears a destination that is not on the map with a notice (E33), ignores a late answer (E34), reports `error` and `limit` without a partial route and retries on the next arrival (E36), makes one search per arrival with the visit recorder also bound (E19), and writes nothing to the visit store (E21). Fixtures use invented rooms (E31).
- [x] 2.5 Docs and indexes: `dsl-client/features/world-map/.ai-context` and `.annotated` entries for the route modules (why a destination is never stored, why the search starts only from a placed arrival, the cache bound); no user-visible effect yet: nothing is reachable from a screen.

Sign-off
- [x] 2.S Exit gate verified and recorded in test-results.md (2026-12-17): phone `tsc --noEmit` · phone lint · phone tests for `world-map` and the new files with coverage of the new modules · doc-impact for the phone's docs listed by hand · W1 After diagram nodes "destination store", "route service" and the states match the code.

State on exit: a route can be computed in tests; no screen, no page drawing and no walking exists.

### [x] Phase 3 — The walk, wired to the connection and every stop
Goal:        a walker moves the character along the route one placed room at a time and ends on every stop reason, started only by the player.
Depends on:  Phase 2
Workflow:    W2

Work
- [x] 3.1 amended: see A2. `dsl-client/features/world-map/route/route-walker.ts` (new): `start()` (false when blocked), `stop()`, `get()`, `subscribe()`, `bind()`; blocked reasons: tentative position, no route, `getSessionState() !== 'live'` or `!isCharacterInGame()` (E17), fighting (E16), emergency stop held (E11); each step sends the direction word through `connectionManager.sendProgrammatic` (`connection-manager.ts:439`), waits for the position service's placed arrival in another room, pauses 350 ms (E14), then continues; 8000 ms step timeout (E40); a refused move line "The <thing> is closed." is answered once by `open <dir>` and the same move (E8); ends with one terminal line `[route] Walk stopped: <why>` through `connectionManager.writeNotice` (`:463`) for: no live connection, no route, move not confirmed, position not sure, route cleared, no route from here, destination too far, map could not be read, another move typed, destination changed, a fight, a lost connection, a locked way, the emergency stop, a character change; `[route] Walking to <label>. Type ~~ to stop.` at the start (E37). The reasons that exist only for shortcuts, another world and the web's route window are not ported.
- [x] 3.2 The walker registers `onEmergencyStop('route walk', …)` while it runs (`emergency-stop.ts:25`) and joins `registerRunHolder` (`run-hold.ts:17`): held out of the foreground without "Stay connected in the background", it stops sending, keeps the route, says so and Walk resumes from wherever the player is (E9, E11).
- [x] 3.3 amended: see A2. `dsl-client/features/world-map/position/runtime.ts:31-47`: `startWorldMapPosition` creates the shared destination, route service and walker, binds them (after the position service) and releases them in the returned stop; exports accessors (`worldMapRoute()`, `worldMapWalker()`, `worldMapDestination()`) as `worldMapPosition()` does.
- [x] 3.4 Tests (`route-walker-test.ts`, `runtime-test.ts` additions), with fake timers and a faked connection, bus and position: one test per producer in E1 (a sample char-data fight, a `command-sent` of a move that is not the walker's, a closed-door line, a placed arrival, a session end); E7 stop mid-wait then advance, nothing sent; E8 closed once, then ends, no resend on timeout; E10 drop mid-wait; E11 engage the stop and assert no send and Walk refused while held and not started on release; E12 late arrival and late line after stop; E13 a move text equal to the stop binding goes out and stops nothing; E15 zero sends until Walk; E16, E17; E9 holder called with the setting off (held, one notice) and with it on (continues); the walk continues after the screen's subscribers are gone (standards decision); notice texts hold no room title (E31).
- [x] 3.5 Docs and indexes: `dsl-client/features/world-map/.ai-context`, `.annotated`, `features/emergency-stop` index entry for the new stopper key; the E1 producer table drafted for `docs/features/world-map.md` (written in Phase 6).

Sign-off
- [x] 3.S Exit gate verified and recorded in test-results.md (2026-12-17): phone `tsc --noEmit` · lint · phone tests for `world-map`, `emergency-stop`, `connection` and `movement` (nothing else regressed) with coverage of the walker · doc-impact · W2 After diagram matches the walker as built.

State on exit: a walk can be started only from code (no button); nothing the player can press exists yet, so no walk can begin in a build.

### [x] Phase 4 — The map page draws the route
Goal:        the phone's map page marks the rooms of a route, rings the goal and draws the line, without moving the view.
Depends on:  Phase 2
Workflow:    W1

Work
- [x] 4.1 `dsl-client/features/world-map/html.ts:375-399`: `window.__setRoute(json)` (state: ordered room ids still ahead, goal ids, tentative flag): sets `data-route` on those rooms and `data-destination` on the goals, marks `data-route-name` on their labels, toggles `data-route-active` on the svg when at least one route room is drawn, removes and redraws one polyline through the drawn rooms' centres in the route colour (#ff9f1c), dimmer when tentative; changes no transform and calls no redraw (E29); does nothing when the renderer wrote no `data-room` (E39). Page styles for the marks and the dimming read the existing chrome colours; the route colour is listed as a fixed colour (E27).
- [x] 4.2 `dsl-client/features/world-map/html.ts:518-525`: `showRouteScript(route | null)` builder next to `showPositionScript`; `null` clears the marks.
- [x] 4.3 Tests (`__tests__/html-test.ts`): the script marks exactly the given rooms, rings the goal, draws one line through rooms drawn side by side and none for fewer than two, dims when tentative, clears on `null`, leaves the view transform unchanged, and does nothing against a renderer output with no `data-room` (E6, E27, E29, E39); the text from the app reaches the page only as JSON through the existing literal builder (no markup from game text).
- [x] 4.4 (done 2026-12-17 in the live check, see A5: `screenshots/incremental/phase-04_route-drawn.png`, the orange line and rings on the dark picture) ~~deferred: the emulator capture needs the screen (Phase 5), see A3.~~ UI check: the page script run in the emulator's map for a fixed route is captured as `phase-04_route-drawn.png` after the screen exists (Phase 5); in this phase the page test is the proof.
- [x] 4.5 Docs and indexes: `features/world-map/.annotated` entry for `html.ts` (the route step; why it never redraws).

Sign-off
- [x] 4.S Exit gate verified and recorded in test-results.md: phone `tsc --noEmit` · lint · phone tests for `world-map` · coverage of the new page code · doc-impact · W1 After diagram nodes "page marks the route" match.

State on exit: the page can draw a route when given one; no screen supplies one yet.

### [ ] Phase 5 — The screen: choose a destination, read the route, Walk and Stop
Goal:        a player can choose a destination on the phone map, see and read the route, and start and stop a walk.
Depends on:  Phases 3 and 4
Workflow:    W1, W2

Work
- [x] 5.1 `dsl-client/components/world-map/WorldMapScreen.tsx:564-578`: `onMessage` handles `room` (the page's tapped room becomes the candidate; nothing is set yet).
- [x] 5.2 `dsl-client/components/world-map/RoutePanel.tsx` (new): shows the destination label, the state sentence (searching, route with step count, tentative with "say which room you are in", no route with the cause from the skip counts, limit, error with a retry on the next move, unavailable, arrived), the steps (direction word, "open the door" for a door, up/down for a floor change; a room title only when fog lets it through, E22), and the buttons Route here, Walk, Stop, Clear; Walk is disabled with the walker's blocked reason shown. Theme from the app's theme source, pressed and disabled looks included (E26); inside the safe-area container (E25).
- [x] 5.3 `dsl-client/components/world-map/WorldMapScreen.tsx:463,684-697`: a search match and an area row offer Route here (room destination, area destination from `destinations` rules ported from the web's `destinations.ts`); the panel is placed under the page; the route and walker state are read from the runtime accessors and injected into the page with `showRouteScript` whenever they or the shown area change; the screen subscribes and unsubscribes with its lifetime and starts nothing.
- [x] 5.4 Tests: `components/__tests__/RoutePanel-test.tsx` (each state's text and buttons, disabled Walk with its reason, fog hides a title, Stop ends a walk through a spy, Clear clears the destination; spies outside mock factories, E32); a `WorldMapScreen` test: a posted `room` message sets the candidate, Route here sets the destination, the page receives `showRouteScript` with the route's rooms, unmounting the screen leaves a walk running (E37) and its listeners released.
- [ ] 5.5 deferred (in part; A5 records what the live check on the local simulacrum did and did not show: the route, the panel, Walk and the terminal lines are done; pressing Stop and typing `~~` DURING a walk, and the background with the keepalive setting off and on, are not): the walk, Stop, `~~` and background captures need a located player, which needs a game connection to the local simulacrum with a character; what the emulator could show without one is captured. UI check (emulator, per the toolbox): in the local simulacrum, open the map, choose a room two or three rooms away, capture `phase-05_route-drawn.png` (line, ring and panel, both themes, E26, E28); press Walk, capture `phase-05_walking.png`; press Stop and capture `phase-05_stopped.png`; type `~~` during a second walk and confirm it ends with a terminal line; background the app with the keepalive setting off and on and note what the walk does (E9). Open each capture and say what is on it. If the emulator cannot reach a located state, the box stays unticked with a `deferred:` note naming what it waits on, and the page and screen tests remain the proof.
- [x] 5.6 Docs and indexes: `dsl-client/components/world-map/` and `components/.ai-context` / `.annotated` entries for `RoutePanel.tsx`.

Sign-off
- [ ] 5.S deferred with 5.5. Exit gate verified and recorded in test-results.md: phone `tsc --noEmit` · lint · phone tests for `world-map`, `components` and the new files with coverage · UI checks done or each deferred with a reason · doc-impact · W1 and W2 After diagrams match the behaviour as built.

State on exit: the feature works end to end on the phone; its player-facing documentation is Phase 6.

### [ ] Phase 6 — Documentation, indexes, final checks and showcase
Goal:        the feature is documented for players and developers in both repositories, and every touched package passes its full checks.
Depends on:  Phase 5
Workflow:    W1, W2

Work
- [x] 6.1 Mobile docs: `docs/features/world-map.md` gets a player section (choose a destination, read the route, Walk, Stop and `~~`, when it holds in the background, what the first version does not do) and the files table rows (`route/`, `RoutePanel.tsx`, the generated `route/shared/` copies) and the E1 producer table; `docs/reference/mobile.md` and `CLAUDE.md` list the route files where the world map is listed.
- [x] 6.2 In-app help (end users): the page's help box in `html.ts` and the map entry in `dsl-client/app/(tabs)/explore.tsx` say how to set a destination and walk; no technical terms.
- [x] 6.3 ShatteredArchive docs: `docs/shattered-maps/route-guide.md` gets a "Phone" section (what is shared, the generated copies, the two decisions, the v1 limits) and its W-diagrams for the phone; `docs/shattered-maps/locating.md` row for the script names both groups; `docs/shattered-maps/world-map-api.md`, `docs/copilot/training-scenarios.md` and `docs/standards/javascript.md` are checked and recorded "still accurate" or updated.
- [x] 6.4 Indexes: every `.ai-context` and `.annotated` listed in the Edit map is written with context the code cannot tell (constraints, relations, gotchas), none that restates a file name.
- [x] 6.5 Final checks, each logged: ShatteredArchive core build, core tests with coverage, `pnpm test:guards`, `node scripts/check-locator-parity.mjs`, `pnpm lint`, doc-impact for the item folder (0 unresolved); phone `tsc --noEmit`, `pnpm lint`, `pnpm test --runInBand --coverage` with coverage of every new file and any added branch that is uncovered listed.
- [x] 6.6 (done 2026-12-17, see A5; `showcase_03` is the terminal lines, not a dark-theme shot) ~~deferred: the showcase shows a route, a walk and the panel, which need a located player (a character on the local simulacrum, see A4 (5)); a showcase of the unplaced state would not show the feature, so none was made. Showcase: `screenshots/showcase/showcase_01_route-drawn.png`, `showcase_02_route-panel-walking.png`, `showcase_03_route-dark-theme.png` (opened and described; test account and fake character only).
- [x] 6.7 `test-results.md` holds every command, count and capture; the files the parity script wrote are listed for the owner to commit in the phone repository.

Sign-off
- [ ] 6.S deferred with 6.6 and 5.5. Exit gate verified and recorded in test-results.md: all of the above · W1 and W2 After diagrams are in `docs/shattered-maps/route-guide.md` and `docs/features/world-map.md` and match the built behaviour.

State on exit: complete; awaiting the owner's sign-off.

## Risks and rollback

- **The corridor from `index.areaLinks` may be too narrow or too wide.** The web asks the site (`route-areas`) which areas a long route crosses and falls back to this corridor when the site cannot say. The phone uses only the fallback in v1, which keeps its requests to what the map already loads and sends no position-derived ids to the site. If long routes often end `limit` on the emulator, a later item adds the site call (scope.md "Data touched" row for the request).
- **The phone's room index is hand-written**, so it can drift from the core's `buildIndex`. Mitigation: Phase 2 tests build expansions from an area-page fixture copied from the web's route-graph test and assert the same edges; a difference between them is a defect of the phone's index.
- **No located state on the emulator.** If the local simulacrum cannot place a character, Phase 5.5 stays deferred; the page and screen tests are then the proof and the owner is told.
- **A walk continues when the map screen is closed** (app-lifetime decision). The terminal line and `~~` and the Play screen's emergency stop bar are the stops; there is no Stop button on the Play screen for the walk itself.
- **The full phone test run exits 1** on the PR branch for a reason unrelated to this item (a late `act` warning); recorded, not fixed here.
- **Rollback:** every phase is additive. The generated copies and `runtime.ts` additions are removed by reverting the phone repository's commit; the parity script keeps `locate` working alone. Nothing here changes stored data, so no migration is involved.

## Plan amendments

### A1 — 2026-12-17 — Phase 0 (baseline): base moved after the plan
- Original: planned against `release/dev` @ 36a603ea, with the web route code read from `feature/Autopilot-and-more`.
- Changed: `release/dev` is now c31f2df6 (PR #210 merged) and the phone `main` is 1a0b184 (PR #16 merged). The web route code is on disk on the base branch. The anchors of Phases 1 to 6 were re-checked against it and still match; `services/shattered-maps-core/src/index.ts:46-48` exports the three route files.
- Wider impact: none. `scripts/check-locator-parity.mjs` is referenced by `package.json`, `docs/shattered-maps/locating.md` and `docs/standards/javascript.md` only (besides plan folders). Minor: amended and continued.

### A2 — 2026-12-17 — Phase 3: how the walker reaches the connection
- Original: 3.1 sends through `connectionManager.sendProgrammatic` and `writeNotice`; 3.3 has `runtime.ts` create the walker and bind it.
- Changed: `position/runtime.ts` is imported by screens and by tests (`WorldMapScreen-test`, `position-test`) that must not load the native TCP socket, and importing `connection-manager` there broke them (`new NativeEventEmitter()` requires a non-null argument). The walker therefore takes `send`, `echo` and `stopKey` as dependencies; `runtime.ts` exports `connectRouteWalker(connection)` and `app/_layout.tsx`, which already owns the connection manager, calls it with `sendProgrammatic`, `writeNotice` and the configured stop key. Until it is called a move is refused and the walk ends with a line.
- Also: the end reason "a character change" is not ported as its own reason (the connection drops or the character leaves the game first, and both end a walk); the emergency stop's terminal line is the manager's own, so the walker writes none; the runtime test is `route-runtime-test.ts` (a new file) rather than additions to a `runtime-test.ts` that does not exist.
- Wider impact: `app/_layout.tsx` gains one import and one call (added to the Edit map). Minor: amended and continued.

### A3 — 2026-12-17 — Phase 4: the line is one path, and where it sits
- Original: 4.1 draws "one polyline through the drawn rooms' centres".
- Changed: the line is ONE `path` element (`M`/`L` data) that starts a new `M` after a room that is not drawn, so a route that leaves the picture does not draw a false line across it. It is inserted before the player's first dot when there are dots, else before the labels layer, so the line never covers a dot or a name. 4.4 (the emulator capture) moves to Phase 5 because the page has no screen to show it on until then; the page test is this phase's proof.
- Wider impact: `__tests__/map-chrome-test.ts` pins the whole page CSS (`OLD_PAGE_CSS`); the four route rules were added to it. `__tests__/html-test.ts` gained `removeAttribute` on its fake element. Minor: amended and continued.

### A4 — 2026-12-17 — Phase 5: what the screen offers, and the page's report to the app
- Original: 5.3 "a search match and an area row offer Route here (room destination, area destination ...)"; E39 "the panel says the picture cannot show it"; 5.5 captures a walk.
- Changed: (1) the phone has no list of matches over an open area, so a search match is routed by opening it (the search already opens the area with that room focused), which makes the room a candidate with Route here; the whole area is routed by a **Route** button in the open area's header, not by an area row in the list. `destinations.ts` is the new module for both (the web's `matchDestination` is not ported). (2) For E39 the page tells the app once when its renderer wrote no `data-room` (`{type: 'route-marks', canMark}`, `html.ts` `markRoute`), which the screen keeps per destination; the panel then says the picture cannot show the route. (3) `RoutePanel` takes the chosen room with its id and calls `onRouteHere(room)`, so no handler needs a guard that cannot be reached. (4) The W1 After diagram is corrected as above (the original wording is in this entry: "Player taps a room, or picks a search match, or an area row"; "arrived, destination cleared"). (5) 5.5: the emulator reached the world map on the local dev stack and was driven by the registered test account, but placing the player needs the game's room name from a live connection, and "I am here" refuses without it, so no route, walk, Stop, `~~` or background capture was possible; those wait on a local simulacrum character and are not claimed.
- Wider impact: `components/world-map/WorldMapScreen.tsx` gains an optional `routing` prop (tests give fakes; the app uses `worldMapDestination/Route/Walker`), `features/world-map/route/destinations.ts` and `__tests__/destinations-test.ts` are new, `components/.annotated` is updated. Minor except (5), which the owner sees in the sign-off.

### A5 — 2026-12-17 — Phases 4, 5, 6: the live check on the local simulacrum
- Original: 4.4, 5.5 and 6.6 wait on a placed player. Done now, under the owner's word "for the duration of this session, you may utilize simulacrum and the rules to log in and execute commands" (emulator-5554 only, dev stack only, the one registered test account, a throwaway character; no credential printed or photographed).
- How: the relay listens inside Docker only, so a local forwarder on 127.0.0.1:65001 (adb reverse) carried the app to it. The app's automatic GMCP opening bytes arrive before the access-code line and the relay then denies the code, so the forwarder drops those three bytes (owner finding, see the summary). The player was placed with "Find a room", the first Temple Square result, "I am here".
- Shown live: the route drawn as an orange line through the rooms with the goal ringed (`phase-04_route-drawn.png`, `showcase_01`); the panel with "To <room>", "Next: east to ... · 2 steps left", Steps, Walk and Clear; Walk sent real moves and wrote `[route] Walking to ... Type ~~ to stop.` in the terminal (`phase-05_terminal-route-lines.png`, `showcase_03`); while walking the panel says "Walking. Stop, or type your stop key, ends it." with a red Stop (`showcase_02`); after one step the walk ended by itself with "Walk stopped: the map is not sure which room you are in." (the local world keeps room titles but not exits, so the player is only "probably" placed: the safety rule, `phase-05_walk-stopped-unsure.png`); "The room you are in has a different name." refuses I am here on a wrong room.
- Defects found by the live check and fixed (each with a test): (1) after a sure arrival the panel kept "You have arrived." and its Clear did nothing, because the destination had already been let go and `clear()` on an empty store announces nothing: `RouteService.dismiss()`, called by the panel's Clear; (2) one candidate read "You may be in one of 1 rooms": its own sentence; (3) the ending of a walk stayed on the panel after Clear or a new destination, against the walker's own comment ("until a new walk or destination"): the walker drops it then. Phone tests 4597 -> 4600; coverage of `route-service.ts`, `route-walker.ts`, `RoutePanel.tsx` stays 100.
- Not shown, and why: pressing Stop and typing `~~` during a walk (the walk is over within the movement tracker's 1.2 s unconfirmed-move limit or by the "not sure" rule before an adb tap can land; a game reply held by the forwarder cannot be held longer than that limit), and the background run with the keepalive off and on (needs a walk of several sure steps). They wait on a world whose rooms match the published map in exits too, or on a longer sure walk. Their proof stays the walker and runtime tests. Box 5.5 and sign-offs 5.S and 6.S stay open on this.
- Showcase names: `showcase_01_route-drawn.png`, `showcase_02_route-panel-walking.png`, `showcase_03_route-terminal-lines.png` (3 replaces "dark theme": the dark picture is in 01 and 02; the light theme was captured with an area route, `phase-05_route-area-skyhigh.png`).
- Wider impact: `route-service.ts` (new method `dismiss`), `route-walker.ts`, `RoutePanel.tsx`, `WorldMapScreen.tsx` (Clear), their tests, `docs/features/world-map.md` (Clear wording, two gotchas). Minor.

## Progress log

- 2026-12-17: plan written against ShatteredArchive `release/dev` @ 36a603ea (web code from `feature/Autopilot-and-more` @ da97d3cb) and the phone `main` @ 1a0b184. PORT-06 added to the catalog.
- 2026-12-17: item moved to `active/`; baseline recorded in `test-results.md` (the skin files were regenerated to LF first). Amendment A1 added (base moved to c31f2df6, no anchor changes).
- 2026-12-17: Phase 1 done (route cases.json and cases tests in the core and on the phone, parity script in two groups, phone schema gained Door and SubzoneKind, four route copies written). One addition to the plan: the script now refuses any `from` path it cannot resolve, multi-line imports included, because findRoute.ts has one.

- 2026-12-17: Phase 2 done (destination.ts, route-graph.ts with `createRouteMapApi`, route-service.ts; 76 new phone tests; coverage 100%). Additions to the plan: optional `sector`, `door` and subzone `kind` on the phone's hand-written schema types; `__fixtures__/route-fixtures.ts`; the destination source list is `map | search | area` (no quest or tale in v1); no-route names `mazes` or `locked` only.

- 2026-12-17: Phase 3 done (route-walker.ts, runtime wiring, `connectRouteWalker` called from app/_layout.tsx; 52 new phone tests; coverage 100%). Deviations are in A2.

- 2026-12-17: Phase 4 done except 4.4 (html.ts `__setRoute` / `markRoute` / `showRouteScript`, route CSS, 17 page tests; the emulator shot waits for the Phase 5 screen). Deviations are in A3.

- 2026-12-17: Phase 5 built (RoutePanel, destinations.ts, WorldMapScreen wiring, the page's route-marks report; 52 new phone tests; coverage 100% on the new files). The emulator check is partial and deferred: see A4 (5) and test-results.md. Phase 5 stays open.

- 2026-12-17: Phase 6 done except 6.6 (showcase): docs and in-app help written, every package check green. The plan is NOT complete: 4.4, 5.5, 5.S, 6.6 and 6.S wait on one live check (a character on the local simulacrum placed on the map), then the owner's own test and sign-off.

- 2026-12-17: live check on the local simulacrum (A5): 4.4 and 6.6 done, three defects found and fixed with tests, Stop/`~~` during a walk and the background run not reachable on that world; 5.5, 5.S and 6.S stay open.

## Plan sign-off

- [ ] Every phase above is ticked (work, sign-off and heading boxes)
- [ ] `node scripts/check-doc-impact.mjs .ai-plans/proposed/2026-12-17_mobile-goal-route-navigation-on-the-map` reports 0 unresolved
- [ ] The After diagrams are in the developer doc(s) (docs/shattered-maps/route-guide.md, docs/features/world-map.md) and match the built behaviour
- [ ] Owner sign-off recorded: Signed off by the user on <yyyy-mm-dd>
