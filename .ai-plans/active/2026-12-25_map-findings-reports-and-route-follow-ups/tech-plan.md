# Tech plan: Map findings the client reports, and the route follow-ups

Item: item.md · Scope: scope.md · Planned against: enhancement/routing-questing @ 522b0ef2 · Date: 2026-12-25
Standards: docs/standards/typescript.md, docs/standards/csharp.md · Data classification: internal
Edge-case catalog: none picked (no catalog file matches a report endpoint or a settings toggle); plan-specific rows below

## Goal
A refused exit, a shut gate and an unknown room are reported once, hashed, to the C# site by an opted-in local client, and the owner's job reads them from the local and the production site; the route follow-ups of the route skeleton are done.

## Out of scope
Changing the quest defaults; any production deploy; folding approved exit findings into the published map (the map tooling's step).

## Workflows (before and after)
No workflow diagram changes the route search; the report path is new:

```mermaid
flowchart LR
  W["Walker: the game refused an exit"] --> R["Reporter (local build, opted in, once per hash)"]
  M["Locator: room not on the map"] --> R
  R --> S["POST /contribute/mapexit or /contribute/mapdiscovery"]
  S --> D["Pending row, hashed"]
  D --> J["Owner's job: approve or reject"]
  P["Production site"] --> X["Export route, key guarded"] --> J
```

## Edge cases
| Id | Condition | Required behaviour | Covered by |
|---|---|---|---|
| E1 | the same finding found twice by one client | one submission (a persisted set of sent hashes) | reporter test |
| E2 | the site answers 409 | the hash is kept as sent, no retry | reporter test |
| E3 | the site is offline or answers 5xx | not marked sent, tried again the next time it is found | reporter test |
| E4 | the position is not sure | nothing is reported | reporter test |
| E5 | the setting is off, or the build is not local | nothing is built, nothing is sent | reporter test; check-local-only |
| E6 | a site without `blocked` or `rev` | the client keeps working as before | api tests |
| E7 | the export key is absent on the server | the export route answers 404 | C# test |
| E8 | a pulled row already exists locally | skipped by hash | C# test |
| E9 | the connection is metered | no warm-up unless the player allows it | settings test |

## Phases

### [x] Phase 1 — The warm-up setting, metered connections detected (item 6)
Goal: the background map warm-up is a setting, and a metered connection is left alone unless the player allows it.
Depends on: nothing

Work
- [x] 1.1 `route/routeSettings.ts`: `warmMap` (default true) and `warmMapMetered` (default false), normalised like the other flags
- [x] 1.2 `route/connection.ts` (new): `isMeteredConnection()` from `navigator.connection` (`saveData`, `type` cellular), false where the browser has none
- [x] 1.3 `routeService.ts`: `deps.skeleton.warm` becomes a function read at each warm; `useWorldMap.ts` passes the rule (setting and not metered, or metered allowed)
- [x] 1.4 `components/MapRouteSettings.tsx`: the two toggles with a one-line explanation
- [x] 1.5 Tests: settings normalisation, the connection reader, the service warms or not by the rule, the toggles render and change the store
- [x] 1.6 Docs: route-guide.md, `.ai-context`

Sign-off
- [x] 1.S Exit gate verified and recorded in test-results.md (2026-12-25)

### [x] Phase 2 — `route-areas` takes the refused exits (item 8)
Goal: the site's route search leaves out the exits the game refused, so the areas it names are those of the way round.
Depends on: nothing

Work
- [x] 2.1 C# `WorldMapApi.RouteAreasCore`, both controllers: query `blocked` = `roomId:DIR` list (at most 64 entries, ids checked), the exit skipped in the search, in the cache digest
- [x] 2.2 `api.ts` `RouteAreasQuery.blocked`, sent when not empty; `routeService.ts` passes the blocked exits of the start's search
- [x] 2.3 Tests: C# (a blocked exit changes the areas, a bad entry is 400, the digest differs), client api URL and service query
- [x] 2.4 Docs: route-guide.md, the C# API doc

Sign-off
- [x] 2.S Exit gate verified and recorded in test-results.md (2026-12-25)

### [x] Phase 3 — Refresh the route skeleton by changed area (item 7)
Goal: a new map version keeps the held areas whose published slice did not change.
Depends on: nothing

Work
- [x] 3.1 C# `Index()`: each area carries `rev` (the slice file's ETag)
- [x] 3.2 `api.ts`: `WorldMapIndex.areas[].rev` read when present
- [x] 3.3 `routeSkeleton.ts`: records carry `rev`; `adopt(versionId, revs)` keeps a record whose `rev` equals the index's, and `hydrate` reads a record of another version when its rev matches; only the other areas are warmed again
- [x] 3.4 Tests: C# index rev, skeleton keeps and drops by rev, a site without revs behaves as before
- [x] 3.5 Docs

Sign-off
- [x] 3.S Exit gate verified and recorded in test-results.md (2026-12-25)

### [x] Phase 4 — Map findings: the C# intake, the job and the production pull (items 1 to 3)
Goal: the site accepts an exit finding and a player-found room, each once by hash, and the owner's job approves them from the local database and from the production site.
Depends on: nothing

Work
- [x] 4.1 `Server.Datastore/Models/MapExitFindingModel.cs`, table registered like `map_discovery`
- [x] 4.2 `Server.Dsl/MapDiscovery/MapExitFinding.cs`: request, validator, hash (world, kind, room, direction); `POST /contribute/mapexit` (400/409/413/429/503 like the others)
- [x] 4.3 `MapDiscoveryValidator` accepts `source` `player` besides `copilot`
- [x] 4.4 `ContributeController`: export route `GET /contribute/export/{kind}` guarded by `X-Export-Key` (404 when no key is configured)
- [x] 4.5 `ProcessMapDiscoveryJob`: exit findings listed and approved at the console into one JSON file per day; `--pull-production <url>` inserts the pending rows of the site by hash
- [x] 4.6 Tests (Server.Dsl.Tests, Server.Jobs.Tests): validator, hash, duplicate, export key, pull skips known hashes
- [x] 4.7 Docs: docs/game/contribute.md

Sign-off
- [x] 4.S Exit gate verified and recorded in test-results.md (2026-12-25)

### [x] Phase 5 — Map findings: the reporter in the local client (items 1 and 3)
Goal: an opted-in local client reports a refused exit, a shut gate and an unknown room once each.
Depends on: Phase 4

Work
- [x] 5.1 `worldmap/report/mapFindings.ts`: the reporter (hash, persisted sent set, post, E1 to E5)
- [x] 5.2 core `submission.ts` and `integrate.ts` accept the player source
- [x] 5.3 Hooks: the route service's `blockExit` (missing), the walker's shut answer on an exit with no door (shut), the locator's unmapped room (unknown); wired only under `__COPILOT_LOCAL__`
- [x] 5.4 `MapRouteSettings.tsx`: the two opt-in toggles, shown only when the build allows, off by default
- [x] 5.5 Tests and `check-local-only.mjs`
- [x] 5.6 Docs: contribute.md, discovery.md

Sign-off
- [x] 5.S Exit gate verified and recorded in test-results.md (2026-12-25)

### [x] Phase 6 — The quest walks instead of recalling when the map way is shorter (item 4)
Goal: when the map's way from where the character stands to the task master is shorter than recall plus the stored path, the bot walks it.
Depends on: nothing

Work
- [x] 6.1 `questWalk.ts`: a read of the route length to a place; `questEngine.ts`: the choice at the request and the turn-in, with a setting — built for the hand-in after an Elite pickup (A3). deferred: the comparison at the request (`pq start` away from the hall, the `fromRecall` branch of `beginQuestWalk`) is not built; it waits on the owner's decision with the quest-defaults proposal below.
- [x] 6.2 Tests, docs

Sign-off
- [x] 6.S Exit gate verified and recorded in test-results.md (2026-12-25; scope: the hand-in, see A3)

## Proposal for item 5 (the quest defaults)

Proposal only: no default was changed. Today two booleans decide how a quest gets home and about: `useShortcuts` (gate casts and shortcuts on the way out) and `returnByRecall` (recall after the pickup). Each is a blunt yes or no, and the cases they get wrong are the ones where the answer depends on where the character stands.

**Proposed shape.** One travel policy, `auto` | `recall` | `map`, default `auto`. Under `auto` the bot compares the expected moves of the options that are open right now and takes the cheapest:
1. recall, then the stored home path (what `returnByRecall: true` does always);
2. the map's way from where the character stands (the whole-map skeleton gives the length without a request; Phase 6 already does this comparison for the hand-in);
3. a gate cast (mana and lag priced as moves) and the map's way from the gate's landing room.
`recall` and `map` force one option; the old booleans stay as overrides so no saved setting changes meaning.

**Measure before changing anything.**
1. Instrument which branch is taken and why, in one status line per decision. The case to explain first is "the gate check says ok, and the bot recalled anyway".
2. Replay the owner's hand-run quests through the replay harness (`walkScenarios` over the game-server log walks) and score each policy: moves, time, mana, and whether the walk arrived.
3. Change a default only if `auto` is equal or better on those walks, and say so in the item before it ships.

**Why not change the defaults now.** The hand-in comparison is new and has had no live quest run; the request-time comparison is not built. The data to choose between the policies comes from running both.


## Risks and rollback
Each phase is independent and reverts alone; Phases 4 and 5 add a table and a route, a revert leaves the rows unread.

## Plan amendments
- **A1 (2026-12-25, Phase 4).** Planned: extend `ProcessMapDiscoveryJob` with the exit findings and one JSON file per day. Built: a separate job `ProcessMapExitFindingJob` (flag `--map-exits`) that writes one file per finding, `exit_<world>_<hash16>.json`, under `MapDiscoveryContributions/exits/`. Why: the two kinds are approved differently (a room is read, an exit is a yes or no) and one file per finding keeps the hash as the file's identity. Also built (not planned): `PullProductionContributionsJob` (`--pull-production <https url> [--dry-run]`) and the export routes' delete call, so a pulled row leaves production. Wider impact: `Server.Jobs/Program.cs`, `Constants.cs`, `AppManager.cs` (table registration); docs/game/contribute.md.
- **A2 (2026-12-25, Phase 5).** Added to the plan: refused exits are kept across sessions (`route/learnedExits.ts`, key `blocked|<world>`, 30 days, 200 at most) so the walker and the route do not try the same dead exit tomorrow; `scripts/check-local-only.mjs` gained a fourth feature, "Map Findings" (marker `sa-map-findings-local-v1`, written into each sent record as `build` so it cannot be tree-shaken out); the settings fieldset is inlined under `__COPILOT_LOCAL__ &&` because a helper call kept the labels in a production bundle. A shut gate the map shows no door on is reported but not persisted for routing: the walker opens it anyway.
- **A3 (2026-12-25, Phase 6).** Planned: the choice at the request and at the turn-in. Built: the turn-in after an Elite pickup only (`returnToMaster` with `recallMoves`, setting `walkWhenShorter`, default on, Elite return only). deferred: the request-time comparison, see 6.1.

## Progress log
- 2026-12-25: item, scope and plan written from the owner's answers.
- 2026-12-25: Phases 1 to 3 built and tested (settings and metered detection, `blocked` on `route-areas`, rev-based skeleton adopt).
- 2026-12-25: Phase 4 built; C# deployed to the LOCAL stack with `deploy-local.ps1`; live API check recorded in test-results.md. Production not deployed.
- 2026-12-25: Phase 5 built; game-client container rebuilt and redeployed; a production-mode build was checked to hold none of the feature's strings.
- 2026-12-25: Phase 6 built for the hand-in; request-time comparison deferred (A3). Quest-defaults proposal written; no default changed.

## Plan sign-off
- [x] Every phase above is ticked (Phase 6 carries one `deferred:` note, A3)
- [x] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved (2026-12-25)
- [ ] Owner sign-off recorded: Signed off by the user on <yyyy-mm-dd>
