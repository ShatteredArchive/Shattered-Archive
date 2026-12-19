# Scope: The router says when a selection blocks a route, and learns neighbouring-zone and gate logic from the game logs

Item: item.md · Type: proposal · Scoped against: release/dev @ c31f2df6 · Date: 2026-12-17
Data classification of this work: Personal (the game logs it learns from hold character names and gameplay; rules: docs/standards/data-classification.md, DRAFT: owner to confirm). Nothing Personal is written into any committed file: the output is per-area facts only.

## What the work is

Two changes to the route tool. First, when a route is excluded only because of the player's route options, the router says so (the owner chose a richer message than today's). Second, when the destination cannot be reached from where the player is under the chosen options, the router evaluates whether it can be reached from a port or from an area in an adjacent zone and suggests that start; the gate, portal and nexus rules that decide this (not gateable, level too high, where and when you may gate to it, e.g. Shokono, Dojia, Zaven Island) are established from the owner's game logs.

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| `apps/game-client/src/features/worldmap/route/routeService.ts` | The no-route path: lifts each avoid option in turn and names the first that helps (`blockedBy`); the place a "reachable from X" answer would be computed and published | change | `routeService.ts:339-363` (site-assisted), `:387-397` (client search), `LIFT_ORDER` at `:124`, `AvoidOption` at `:42` |
| `apps/game-client/src/components/MapRoutePanel.tsx` | Renders the no-route text; richer message and the neighbouring-start suggestion appear here | change | `MapRoutePanel.tsx:151-154` |
| `apps/game-client/src/features/worldmap/route/shortcuts.ts`, `gateRecords.ts`, `gateDetect.ts` | Gate shortcuts today: a Gate cannot reach a creature more than three levels above the caster nor cross an ocean to another continent; records are per character, per browser | change (rules read from the new facts) | `shortcuts.ts:13` (`GATE_LEVELS_ABOVE = 3`), `:34-44` |
| `apps/game-client/src/features/worldmap/route/areaMeta.ts` and `api.ts` (`AgentGatepost`, `/api/agent/areas`) | How area facts and gateposts reach the client | change | `api.ts:85-96`, `:352-373` |
| `services/shattered-maps-core/src/route/` (`findRoute.ts`, `graph.ts`) | The shared pathfinder and route options; used by every client | possible change | `findRoute.ts:85` (`RouteOptions`); no match for "oceans" under this package, so where the ocean rule lives in the shared core was not found: Unknown |
| `C:/Projects/DSL/Server/` (`Server.Dsl/AgentApi/WorldMapApi.cs`, `Server.Web.Public/Controllers/WorldRouteController.cs`, `WorldMapControllerBase.cs`) | Site side: `route-areas` (which areas a route may cross, and the `avoid`/`via` query) and `/api/agent/areas` (gateposts); where the facts would be served from | change | `docs/shattered-maps/world-map-api.md:17,50,227,272`; `route-areas` found in those three C# files and two C# test files |
| A generated data file and its script (new) | The gate rules and neighbouring-zone facts established from the logs, rerunnable | new | Owner's choice (below): generated data and the site agent API |
| `apps/web-server/src/offline/continents/` | Per-continent area data (Shokono, Dojia, ocean continents each have `areas.json`); where a continent-level fact could attach | possible change | listing of the folder: 15 continent folders plus `continent-names.json` |
| Sibling repo `shatteredarchive-mobile` (`dsl-client/features/world-map/route/`) | The phone's route has defaults only, no options, no gate shortcuts, so neither part applies there until it gains them | later (web first) | `route-guide.md:172-176`; folder lists `route-service.ts`, `route-graph.ts`, `route-walker.ts`, `destination(s).ts` |
| `docs/shattered-maps/route-guide.md`, `world-map-api.md` | Developer docs for the route options, no-route behaviour, gate rules, and the agent API | change | `route-guide.md:42-46, 84-91, 107`; `world-map-api.md:17, 50` |

## Stakeholders

- **Players of the game client** (web), and later the phone's world-map tab: see clearer no-route messages and a "start from here" suggestion.
- **The owner**: runs the log analysis, confirms the gate rules, and owns the DSL site repo the agent API lives in.
- **Other consumers of the pathfinder**: the Quest tool proposal, Autopilot and Copilot goals route through the same code; a new reachability answer should not break their use of `blockedBy`.
- **The DSL site** (`/api/agent/areas`, `route-areas`): a change there is a release of the site, and a client must keep working against a site that lacks the new facts (today a site without `/api/agent/areas` answers `unavailable` and routing still works, `route-guide.md:36`).
- **Docs**: developer doc `docs/shattered-maps/route-guide.md` and `world-map-api.md` exist; the end-user guide is `docs/shattered-maps/user-guide.md` (not read this session; whether it covers route options is an Unknown).

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| Docker game-server logs (jsonl, 439 files, 4.7 GB under the owner's `GameLogs`) | Personal | Read, once, by a local analysis script | New use. Only per-area aggregate facts leave the script; no log line, character name or timestamp is written to a committed file or served |
| Established gate and neighbouring-zone facts (per area: can be gated to, from where, level limits) | Public (game facts) | Write (generated data file), Send (agent API) | New |
| Per-character gate records (`gate-records:v1:<world>:<character>`) | Personal | Read, Store (browser only) | Unchanged; the new rules must not move them off the browser (`route-guide.md:88`) |
| Route options (`avoidOceans` and the rest) and the no-route result | Internal | Read | Unchanged in storage; the result gains fields |
| Area facts from `/api/agent/areas`, map areas and exits (`/api/world-map/neighbours/{id}`) | Public | Read | Possibly extended with new fields |

No change moves data up a class provided the analysis output is aggregate only; this is the flag to hold to.

## Inputs for sizing

Not sized: that is for a human. Counted facts:

- Repos touched: 3 (ShatteredArchive; DSL site server; shatteredarchive-mobile later). Packages: the game client, `shattered-maps-core` (possibly), `web-server` offline data (possibly).
- Files in `apps/game-client/src/features/worldmap/route/`: 34 (17 test files). Files in `services/shattered-maps-core/src/route/`: 9, of which `cases.json` and `cases.test.ts` are untracked and belong to another item.
- `blockedBy` appears in 5 TypeScript files (21 occurrences): `routeService.ts` (7), `routeService.test.ts` (9), `MapRoutePanel.tsx` (2), `MapRoutePanel.test.tsx` (2), `routeWalker.test.ts` (1). Command: Grep `blockedBy` in `*.ts,*.tsx`, count mode.
- No-route paths in `routeService.ts`: 2 (site-assisted `:353-363`, client search `:387-397`). Both lift one option at a time, in a fixed order.
- Named challenging areas in the request: 3 (Shokono, Dojia, Zaven Island). Shokono and Dojia each have a continent folder under `apps/web-server/src/offline/continents/`; Zaven Island appears in `areas.json` of the "SE Ocean" folder and in `apps/web-server/src/offline/autoleveling/areas.json`.
- New endpoints or schemas: the agent API gains at least one field; whether it is a new endpoint is an Unknown. New storage keys: none known. New script: 1. Migrations: none known. Deploy artifacts: the DSL site release; no Dockerfile or nginx change known.
- Existing tests in the area: 17 client route test files, 4 core route test files (`findRoute`, `mirror`, `steps`, `cases`), 2 C# route-areas test files.
- Unknowns: 10 (below).

## Dependencies and order

- Part 1 (richer blocked message) depends on nothing outside the client.
- Part 2 depends on the log analysis first: the rules are established before they can be coded. The analysis is a one-time, rerunnable job (decision 4); an agent reading the owner's logs needs the owner's go, because they are large and hold character names.
- Part 2 on the site (agent API) is a release of the DSL site and must come before a client that requires the field; the client must tolerate its absence.
- The Quest tool item (`2026-12-17_quest-tool-new-quest-types-and-difficulties-with-the-router`) wants the reachability answers; this item comes first.
- The phone follows the web, and only once it has route options (active item `2026-12-17_mobile-goal-route-navigation-on-the-map`).

## Risks and unknowns

1. **Why part 1 was not seen.** The web already names the blocking option (`MapRoutePanel.tsx:152-154`), with the example case "avoid oceans" covered by a test (`routeService.test.ts:464`). Not found: what the owner saw instead. Likely candidates are several options blocking together, or a path the search does not classify. Not confirmed.
2. **Lifting is one option at a time.** If two options together block a route and neither alone opens it, the result is `blockedBy: null` and the text says nothing useful (`routeService.test.ts:478` asserts `null`, `:865-874` shows the order). A wrong assumption here means a richer message that still stays silent in the combined case.
3. **Walking adjacency is already known; gate adjacency is not.** The mapper has area-to-area links through off-page exits (`GET /api/world-map/neighbours/{id}`, `world-map-api.md:17`), which gives walking neighbours. It has no record of where a Gate, Portal or Nexus may be cast from or to, apart from the gateposts of `/api/agent/areas` and one character's own records. The ocean case needs the second kind.
4. Where the ocean rule lives in the shared pathfinder: the client sets `avoidOceans` (`routeService.ts:566`) but a search for "oceans" in `services/shattered-maps-core/src` found nothing, so the rule is probably enforced on the site's side or by sector kinds. Not traced.
5. Whether the logs hold enough: not measured. A search of the log folder for the literal `cast gate` returned no files in this session, which more likely means the search shape was wrong (log records are JSON with escapes, see the owner's note on false negatives) than that there are no casts. Unverified either way.
6. Whether the rules in the logs are stable: the game owner changes rules (the quest was just changed); a rule read from logs can go stale, so the generated file needs a date and a rerun path.
7. Starting points: "a port" and "an area in an adjacent zone" need a definition in the data (which areas are ports, which zones are adjacent by sea).
8. Time and place rules for gating ("when and where you can gate to them") are not enumerated; what they are is part of the analysis.
9. Whether the end-user guide covers route options and where a new message would be documented.
10. The DSL repo has its own conventions (the owner keeps it separate and clean-room); changes there are the owner's to release.

## Out of scope

- Planning or walking a two-leg route to the suggested start (the owner chose suggestion only).
- Phone changes beyond what the mobile item already delivers; web first.
- The Quest tool, new quest types, the quest master return (separate item).
- Changing the avoid options themselves or their defaults.
- Sizing, scheduling, committing or deploying: the user commits; production deploys are the owner's.

## Decisions for the human

Answered on 2026-12-17:

1. **Part 1 covers**: gaps and a richer message (the combined-options case and the phone gap, plus naming what allowing the option would use). Consequence: the existing `blockedBy` contract grows, so its five consumers are rechecked.
2. **Offer shape**: suggestion only. Consequence: no walker or route-splicing work; the panel names a start and the player chooses.
3. **Where the facts live**: a generated data file from the log analysis, served through the site agent API, and the mapper's existing off-page links are the walking-adjacency source ("the mapper should already sort of know this"). Consequence: a DSL-site release is part of the work; the walking half is confirmed to exist (item 3 under Risks), the gate half does not.

4. **Log analysis and what ships** (owner's answer): production has no game logs, so it must ship only a light dataset: each area's neighbouring zones, the neighbours of those neighbours, and, where applicable, a few confirmed gate posts. The dataset is generated once by a script that can be rerun periodically for new information; a C# ad-hoc job is acceptable for it. Consequence: the logs are never a runtime input, the shipped file is small and aggregate, and the log read is the owner's rerunnable job, not part of the served product. Whether the job is C# (in the DSL server repo) or a script here, and who runs it, is left for the tech plan; nothing was said about an agent reading the 4.7 GB corpus, so none does without the owner's go.
