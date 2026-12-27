# Scope: Map findings the client reports, and the route follow-ups

Item: item.md · Type: proposal · Scoped against: enhancement/routing-questing @ 522b0ef2 · Date: 2026-12-25
Data classification of this work: internal (world data only; rules: docs/standards/data-classification.md)

## What the work is
Eight changes the owner chose from the follow-ups of the route skeleton: a report path for refused exits, shut gates and unknown rooms (client to C# site to the owner's job processor), and six route changes (warm-up setting, recall only when the map walk is longer, the site's `route-areas` taking refused exits, refresh by changed area, a proposal on the quest defaults).

## Affected areas
| Area | Role | Kind | Evidence |
|---|---|---|---|
| `DSL/Server/Server.Web.Public/Controllers/ContributeController.cs` | new intake `POST /contribute/mapexit`; `mapdiscovery` accepts a player source; a key-guarded export | change | `ContributeController.MapDiscovery()`, documented in docs/game/contribute.md |
| `DSL/Server/Server.Dsl/MapDiscovery/MapDiscovery.cs` | validator `source` is `copilot` only today | change | line 88 |
| `DSL/Server/Server.Datastore/Models/` | a row model for an exit finding, as `MapDiscoveryModel` | new | `MapDiscoveryModel.cs` |
| `DSL/Server/Server.Jobs/Adhoc/ProcessMapDiscoveryJob.cs` + `Program.cs` | approval of exit findings; pull of the production rows | change/new | reads `C:\Projects\DSL\Server\Data\db.sqlite` only |
| `DSL/Server/Server.Dsl/AgentApi/WorldMapApi.cs` | `route-areas` takes `blocked`; the index carries a `rev` per area | change | `RouteAreasCore`, `Index()` |
| `services/shattered-maps-core/src/discover/submission.ts`, `integrate.ts` | the strict client copy of the discovery check; the integrate step | change | `validateMapDiscovery` requires `source: 'copilot'` |
| `apps/game-client/src/features/worldmap/route/` | `routeSkeleton`, `routeService`, `routeSettings`, `routeWalker`, api | change | Phase 16 of the quest-tool item |
| `apps/game-client/src/features/worldmap/report/` | the reporter (new) | new | - |
| `apps/game-client/src/components/MapRouteSettings.tsx` | the new settings | change | - |
| `apps/game-client/src/features/questing/questEngine.ts` | recall decision (`fromRecall`, `turnIn`) | change | lines 1383, 1944 |
| docs: contribute.md, route-guide.md, discovery.md, quest-tool.md | developer docs | change | - |

## Stakeholders
The map owner (review queue, job, production pull), players who opt in (data shared), ops (C# deploy and the export key).

## Data touched
| Data | Class | Handling |
|---|---|---|
| room id, direction, kind, day of a refused exit | internal | sent by the client once per hash; no character name, no connection id |
| title, sector, description hash, exits of an unknown room | internal | as map discovery today; the description text is not sent |
| the export key | restricted | server secret, never in the repo, never logged |

## Inputs for sizing
Not sized: that is for a human. Countable facts: 3 repos (ShatteredArchive, DSL C#, the core package); 2 new HTTP routes (`mapexit`, export) plus 2 changed (`route-areas`, `mapdiscovery`/index); 1 new table; 1 new job mode; 4 client settings.

## Dependencies and order
Client warm setting and the quest engine have no server dependency. `route-areas` and the `rev` field change the C# site and the client together (the client must keep working against a site without them). The reporter needs the intake first.

## Risks and unknowns
- A false report: a refusal while the locator is wrong about the room. The client reports only from a sure position; the owner approves each row.
- The production database cannot be reached from the job today; the export route is the design chosen here, and the key has to be provisioned by the owner.
- A published bundle must not contain the reporter (the local-only guard, `scripts/check-local-only.mjs`).

## Out of scope
Changing the quest defaults (only a proposal); any production deploy.

## Decisions for the human
Recorded by the request of 2026-12-25: reports off by default and local-only; one submission per client; the job reads local and production; metered connections off by default for the warm-up.
