# Scope: Goal route navigation on the map, for the mobile app

Item: item.md · Type: proposal · Scoped against: ShatteredArchive `release/dev` @ 36a603ea (checked out), the web routing code read from `feature/Autopilot-and-more` @ da97d3cb (PR #210, not merged); mobile repo `main` @ 1a0b184 · Date: 2026-12-17
Data classification of this work: personal (a player's position in the game; no values are held here) (rules: docs/standards/data-classification.md, DRAFT: owner to confirm)

## What the work is

The web game client can set a destination on the map, draw the fastest route, and walk it one room at a time. The phone app (`shatteredarchive-mobile/dsl-client`)
has a map tab but no routing. The web item decided "game client only for the first version; the phone's `world-map` tab follows later", so no plan
covers mobile. This item asks for the port, after the web routing is signed off.

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| `shatteredarchive-mobile/dsl-client/features/world-map/` | Where the phone's routing logic would sit beside its position service, locator copy and map data calls. Has no route, destination or walk code today. | new | `features/world-map/` file list (no file mentions `findRoute`, `routeGraph` or a destination); `api.ts` calls only `area-links` (`api.ts:263`), not `route-areas` |
| `shatteredarchive-mobile/dsl-client/components/world-map/WorldMapScreen.tsx` (842 lines), `RoomSearch.tsx`, `FogPanel.tsx` | The map screen: where a destination would be chosen and the route shown. | change | `wc -l`; web equivalents are `WorldMapWindow.tsx`, `MapRoutePanel.tsx`, `MapRouteSettings.tsx`, `RouteWindow.tsx`, `MapLegend.tsx` |
| `shatteredarchive-mobile/dsl-client/features/world-map/html.ts` (537 lines) | The page in the map's WebView that draws the shared renderer's picture. The web client draws the route by changing the picture after it is drawn (`data-route`, a ringed goal, a route line: `WorldMapWindow.tsx:519-550`); the phone's page is separate code. | change | `html.ts:1-9`; web `WorldMapWindow.tsx:519-550` |
| `shatteredarchive-mobile/dsl-client/features/world-map/position/` | Already present: `onPlaced` arrival event (`positionService.ts:44`) and a service started with the app (`runtime.ts`), the same shape the web route service reads. | config (read only) | `positionService.ts:44`, `runtime.ts:1-5` |
| `shatteredarchive-mobile/dsl-client/features/connection/` (`connection-manager.ts`, `session-gate.ts`) | How a walk would send moves: the manager has a raw send for programs that build their own commands (used by autoleveling) and background keepalive. | change | `connection-manager.ts:423-450`, `:99`, `:136-148` |
| `shatteredarchive-mobile/dsl-client/features/emergency-stop/emergency-stop.ts` | A stopper registry like the web client's; a walk would register as a stopper. | change | `emergency-stop.ts:10,24-37` |
| `shatteredarchive-mobile/dsl-client/features/movement/` | `movement-tracker.ts` and `classify-movement.ts`, the phone's counterparts of what the web walker imports. | config (read only) | file list; web `routeWalker.ts` imports `movement/classifyMovement` |
| `services/shattered-maps-core/src/route/` (`findRoute.ts` 223 lines, `graph.ts` 126, `steps.ts` 50) | The pure route search, with no I/O. The phone cannot import this workspace; today it carries only generated copies of the `locate/` files. | change (a way to get it onto the phone) | `scripts/check-locator-parity.mjs`: `FILES = ['fingerprint.ts','locator.ts','roomText.ts','trail.ts','cases.json']`, target `features/world-map/locate` |
| `scripts/check-locator-parity.mjs` and its test | The existing copy-and-check mechanism between the repositories. | change or reuse | same file |
| `services/shattered-maps-core/src/render.ts` and the published renderer bundle (`scripts/publish-map-renderer.mjs`, written to the C# repository) | The renderer carries route fields (`route?: boolean` on rooms past the area edge: `render.ts:85-88`, route colour `#ff9f1c`) that are new on the web branch. The phone inlines the site's bundle. | config | `git diff origin/release/dev...feature/Autopilot-and-more -- render.ts` shows 17 route lines; `html.ts:6,13-16` |
| `apps/game-client/src/features/worldmap/route/` (17 source files, 2,567 lines) | The web feature being ported: search graph loader, route service, settings, destinations, walker, quest guide, tales, gate shortcuts, area metadata. | reference (not changed unless shared) | `git ls-tree` and `wc -l` on the branch |
| The C# site (separate repository) | Serves `route-areas`, `area-links` and `agent/areas`, which the web client uses; the web item made no C# change. Whether the phone may call the same endpoints, and with what limits, is unknown. | config | `docs/shattered-maps/route-guide.md:28-40` |
| `docs/shattered-maps/route-guide.md` (184 lines), `docs/features/world-map.md` in the mobile repository | Developer documentation of the feature, and the phone's map documentation (its player section has no route text). | change | both files read |

## Stakeholders

- **Phone players:** want to be guided across the map. Their phone's connection behaves differently from the browser's (background keepalive, app switching).
- **The owner:** commits both repositories, runs the generated-copy script's output, publishes the renderer bundle to the C# repository, and signs off the web routing first.
- **Web client maintainers:** the phone copy must stay in step with the web route code (a parity mechanism or a shared source).
- **The C# site:** its `route-areas` and agent endpoints would get phone traffic (edge limits not checked).
- **Documentation:** developer docs for both repositories; end-user documentation for the web routing was not found (the audience is players; see Unknowns).
- **Emergency stop users:** the stop command and button must end a phone walk, as they do on the web.

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| Player's current position (room and area ids) | Personal (gameplay data; unsure, so the higher class) | Read; Send in the `route-areas` request (`from=`, `to=`) | The phone would send position-derived ids to the site for a route, which it does not do for routing today. The web client already does. |
| Destination | Personal (same reason) | Store (memory only on the web, by design) | None if kept memory only. |
| Route options, per world (what to avoid, locked doors, quests, tales, gateposts) | Internal | Store | New phone storage (the web uses localStorage, one record per world). |
| Gate and shortcut records (casts that worked) | Personal (they follow a character's play) | Store | The web keeps them in IndexedDB (`gateRecords.ts` imports `autoleveling-idb`); where the phone would keep them is unknown. |
| Quest-master line and tale progress | Personal | Read from game text | New reading of game text on the phone. |
| Walk moves sent to the game | Personal | Send | New: the phone would send moves on its own. |
| `Walk stopped: <why>` status line | Internal | Log (printed to the player's own terminal) | New text on the phone. |

## Inputs for sizing

Not sized: that is for a human. Counted facts, with the commands that produced them:

- Repositories touched: 2 certain (ShatteredArchive, `shatteredarchive-mobile`); 1 possible (the C# site, if an endpoint or published renderer changes).
- Web source being ported: 17 files, 2,567 lines under `features/worldmap/route/` (`git ls-tree` plus `wc -l` on `feature/Autopilot-and-more`), plus 3 core search files totalling 399 lines, plus 4 web UI files and 2 stylesheets (a grep for `routeService|useRoute|MapRoutePanel|routeWalker`).
- Web tests of the feature: 17 test files beside the route code, 9 component or hook test files, 6 Playwright scripts in the item's `playwright/` folder.
- Phone files that exist and would change or be joined: `WorldMapScreen.tsx` (842 lines), `html.ts` (537), `api.ts` (283), `connection-manager.ts`, `emergency-stop.ts`.
- Phone files that do not exist: any route, destination, walker, quest guide, tale or gate-record code (`grep -rln "findRoute|routeGraph|destination"` found nothing in world-map code).
- Phone tests in the area: 10 files under `features/world-map/__tests__/`, 4 under `features/movement/__tests__/`, 2 under `features/emergency-stop/__tests__/`. The phone's tests do not cover routing.
- Web gate behaviours the walker enforces: 15 stop reasons are listed in `route-guide.md:56-66`.
- New or changed phone screens or controls: not decided (see Decisions). New storage keys: at least 1 (route options), up to 3 with gate records and shortcuts.
- Cross-repository steps: 1 existing mechanism (the locator parity script, 5 files) that does not cover the route files; 1 published renderer bundle in the C# repository.
- Documentation: 1 developer doc per repository to update; 0 end-user route documents found.
- Unknowns below: 8.

## Dependencies and order

- The web routing must be signed off first (per the owner). As of this scope its item is in `.ai-plans-completed/` on the PR branch, and PR #210 is open.
- The web code lives on `feature/Autopilot-and-more`; the checked-out `release/dev` does not contain it, so the port waits on that branch merging or works from it.
- The renderer's route fields must be in the bundle the phone inlines, which means publishing the bundle to the C# repository (the owner's step).
- Any phone copy of core code follows the existing rule: change the original, run the script with `--write`, the owner commits the sibling repository.

## Risks and unknowns

1. **A way to get the route search onto the phone is undecided.** The phone cannot import `shattered-maps-core`; today only the locator is copied. A wrong assumption here changes whether the work includes new cross-repo tooling.
2. **Does the phone know the player's room well enough to route?** It has `onPlaced` and a locator copy; whether its placement is as sure as the web's was not measured. The web walker refuses to start without a sure position.
3. **Walking in the background.** The phone has a background keepalive, but whether moves and arrivals are processed while the app is not in front was not checked.
4. **App switching or a dropped connection mid-walk:** the web ends the walk on a lost connection; the phone's reconnect behaviour during a walk is untested.
5. **Drawing the route in the phone's WebView page** is separate code from the web's drawing; whether the inlined renderer in use already has the route fields is unknown.
6. **Phone traffic to the site's route endpoints:** nginx limits for those endpoints were not checked, and the phone caches map data differently (`api.ts`: index reused 5 minutes, at most 12 areas kept).
7. **End-user documentation:** none found for the web routing; where players learn it (in-app help, a Library page) is unknown.
8. **Data classification:** the position ids sent to the site, and where gate records live, would be new phone data flows; a wrong class assumption changes what may be logged.

## Out of scope

Anything the web item excluded: mapping unmapped areas, any C# change, cloud backup of routes, options or gate records, and walking that starts by itself (only the player's own press of Walk starts a walk on the web). Also out of scope: changes to the web routing itself, and the auto-assist and Autopilot work.

## Decisions for the human

1. **What the first phone version includes.**
   - *Show only:* destination and route drawn, no walking. Smallest surface for the connection and emergency-stop questions.
   - *Show and walk:* adds guided walking, which brings in connection, background and emergency-stop behaviour.
   - *Everything the web has:* adds route options, quest-master guidance, tales and gate shortcuts.
2. **How the route code reaches the phone.**
   - *Generated copies,* extending the parity script to the route files (the existing pattern; the owner commits the sibling repository).
   - *A hand-written phone version* of the same behaviour, with shared test cases (like `locate/cases.json`).
   - *A shared package* both repositories import (a new publishing step the repositories do not have today).

## Decisions made (2026-12-17, by the owner)

1. **First phone version: show and walk.** Destination and route drawn, plus guided walking with Stop and the `~~` emergency stop. Route options,
   quest-master guidance, tales and gate shortcuts are left for a later version. This moves the gate-record and quest/tale rows of *Data touched*
   out of the first version, and keeps the connection, background and emergency-stop unknowns (2 to 4) in it.
2. **Code sharing: generated copies.** Extend `scripts/check-locator-parity.mjs` to the core route files (`findRoute.ts`, `graph.ts`, `steps.ts`),
   as for the locator. The owner commits the mobile repository's copy.
