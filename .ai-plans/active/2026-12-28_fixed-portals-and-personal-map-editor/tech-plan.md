# Tech plan: Fixed portals, a personal map, named routes and reviewed submissions

Item: item.md · Scope: scope.md · Planned against: feat/quest-verminasia-rest-at-master @ bd045d33 · Date: 2026-12-28
Standards: docs/standards/typescript.md, scss.md, csharp.md  ·  Data classification: Personal
Edge-case catalog: world-map-identity, persisted-settings-and-defaults, automation-run-loops, command-templates, pointer-interaction,
overlay-layout, theming-dark-mode, service-permission-gates, react-component-tests, source-imports, api-response-caching,
privacy-compliance, game-data-privacy, local-only-features, optional-services  ·  Classifiers added (user-approved): MAPID-24, MAPID-25, MAPID-26

Line numbers are as of bd045d33 plus the uncommitted quest changes; re-find by anchor.

## Goal

A fixed portal, published or added by the player, is used by the web router and walker (`enter <keyword>`), including to another
continent. A player can add and delete portals and rooms in their own map. A shared-map editor can add portals, switch off a wrong one,
and delete entries their own account added. The quest bot reaches the ports by the map. A signed-in player can send rooms, portals and
named routes for review; nothing they send is public until a reviewer accepts it in the map editor and publishes.

## Decisions (owner, 2026-12-28)

- One item. Personal map lives in the game client. Web first; mobile is not part of this.
- Portals are defined in both the published map and the player's own map. **The player's own entry wins** over a published one with the
  same room and command.
- Users can delete their own added content **in both maps**: the server records who added each shared entry.
- A wrong published portal that the editor did not add is switched off (`state: conflict`).
- Quest port routes are replaced by map routing.
- Players send additions to the site; the owner's adhoc job brings them to the local map editor; review there, then publish. **There is
  no path from a player to the public map without a reviewer.** The player sees the outcome. Descriptions are included.
- Named routes: created by saving the shown route or by recording a walk; following is a setting (exact steps or through waypoints);
  edited routes can be sent again as a correction.

## Out of scope

The mobile app; spell portal, gate and nexus; learning a portal from play; cloud sync or direct player-to-player sharing of personal data; editing a
published room in the personal map; the route corridor for published typed links in the client-only fallback (existing behaviour).

## Workflows (before and after)

### W1 — A route search         changed by: Phases 2, 3
Before (`route/routeService.ts:402` `compute`)

```mermaid
flowchart LR
  A["Destination set"] --> B["Ask site which areas the way crosses"]
  B --> C["Route graph over published pages plus own rooms"]
  C --> D["Route skeleton keeps every loaded area"]
  C --> E["Walker sends each step"]
```

After

```mermaid
flowchart LR
  A["Destination set"] --> B["Ask site which areas the way crosses"]
  B --> B2["NEW: add areas reached through own portals"]
  B2 --> C["CHANGED: route graph lays own portals over each room when read"]
  C --> D["CHANGED: skeleton skips areas holding own rooms"]
  C --> E["Walker sends each step"]
  E --> F["NEW: a portal that did not land is left out and named"]
```

### W2 — A player adds or deletes a portal         changed by: Phase 4
Before (`components/WorldMapWindow.tsx:1250` gear menu)

```mermaid
flowchart LR
  A["Gear menu"] --> B["Add a room by hand"]
  B --> C["Own rooms list with Remove"]
```

After

```mermaid
flowchart LR
  A["Gear menu"] --> B["Add a room by hand"]
  A --> P["NEW: My portals"]
  P --> F["NEW: keyword and destination, from the room you stand in or picked"]
  F --> S["NEW: stored on this device"]
  P --> X["NEW: delete"]
```

### W3 — Saving the shared map         changed by: Phases 5, 6
Before (`apps/shattered-maps-server/src/map-routes.ts:39`)

```mermaid
flowchart LR
  A["Save"] --> B{"Anything removed"}
  B -->|"yes"| R["Refused 422"]
  B -->|"no"| C["Tier check, then store"]
```

After

```mermaid
flowchart LR
  A["Save"] --> B{"Anything removed"}
  B -->|"yes"| M{"NEW: every removed entry added by this account and unused by others"}
  M -->|"no"| R["CHANGED: refused with the reason"]
  M -->|"yes"| C["Tier check, then store"]
  B -->|"no"| C
  C --> D["NEW: record who added each new entry"]
```

### W4 — Quest bot table navigation         changed by: Phase 13
Before (`features/questing/questEngine.ts:2116` `navigateByTables`)

```mermaid
flowchart LR
  A["Quest area and room known"] --> B["Send the home's hand-written port commands"]
  B --> C["Send start_to_area"] --> D["Comb"]
```

After

```mermaid
flowchart LR
  A["Quest area and room known"] --> O{"Player override for this port route"}
  O -->|"yes"| S["Send the override commands"]
  O -->|"no"| W["CHANGED: walk by the map to the port arrival room"]
  W -->|"arrived"| C["Send start_to_area"]
  S --> C --> D["Comb"]
  W -->|"no way"| F["NEW: stop with the reason, send nothing blind"]
```

### W5 — A player's addition reaches the public map         changed by: Phases 8-12
Before: no path. Own rooms stay on the device and only their ids are backed up (`features/worldmap/sync/backup.ts:81`).

After

```mermaid
sequenceDiagram
  participant P as NEW Player client
  participant S as NEW Production site
  participant J as NEW Adhoc job
  participant E as NEW Map editor server
  participant R as Reviewer
  P->>S: signed-in submission
  J->>S: keyed export of pending rows
  J->>E: review file in a private inbox folder
  R->>E: accept or reject each item
  E->>J: outcome file
  J->>S: status accepted or rejected with a reason
  R->>E: publish
  E->>S: published map and routes files
  S->>P: status and public map
```

## Standards applied

`typescript.md`: camelCase modules in `features/`, a new helper gets its own module; no new `any`; storage fails safe with one fixed
`console.warn`; effects clean up and fetches take an `AbortSignal`; server requests validated by hand; co-located tests of concrete
behaviour. `csharp.md`: thin controller, logic in `Server.Dsl`; `BadRequest(new { error })`; per-account answers `Cache-Control:
no-store`; an unconfigured optional feature answers 404; hand-written fakes, `async Task` tests; no game text or account data in logs.
`scss.md`: styles in the component's module, dark `color-scheme`, no colours outside the variables or theme tokens.

## Edit map

`G` = `apps/game-client/src`, `WM` = `G/features/worldmap`, `MS` = `apps/shattered-maps-server/src`, `MC` = `apps/shattered-maps-client/src/neutral`.

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| `WM/mine/portalStore.ts` (new) | - | - | Own portals per world (`portals|<world>`) | 1 |
| `WM/mine/shared.ts` | 23 | `sharedLayerStore` | `sharedPortalStore` beside it | 1 |
| `WM/mine/portalOverlay.ts` (new) | - | - | Pure: lay portals over a `RouteNode` | 2 |
| `WM/route/routeGraph.ts` | 21-35, 166-193 | `RouteGraphOptions`, `expand` | `overlay` option applied to every node returned | 2 |
| `WM/route/routeSkeleton.ts` | 191, 242-247 | `absorb`, `node`, `has` | `skip(areaId)`: never held or served | 2 |
| `WM/route/routeService.ts` | 436-466, 525-583, 825-839 | `skeleton.adopt`, `ask`, `corridorFor` | Portals dep, corridor union, `overlay` | 2 |
| `WM/mine/layeredApi.ts` | 98-106, 114-117 | `getRouteAreas`, `getArea` | "cannot say" with own portals; pass `options` through (today dropped) | 2 |
| `WM/useWorldMap.ts` | 115-132, 212 | `createRouteService({`, `openRouteGraph` | Wire the store to service and graph | 2 |
| `WM/route/routeService.ts` | 153, 650-697, 776 | `shortcutFailed`, `onArrival` | `portalFailed(from, command)` | 3 |
| `WM/route/routeWalker.ts` | 48, 186-189 | `route: Pick<`, `the move was not confirmed` | Typed-step failure | 3 |
| `G/components/MapPortalsPanel.tsx` (new) | - | - | List, add, delete own portals | 4 |
| `G/components/WorldMapWindow.tsx` | 276, 872, 1250-1273 | `setAdding`, `Add a room by hand` | Menu entry, panel, Escape | 4 |
| `G/styles/WorldMapWindow.module.scss` | - | `addPanel` | Reuse; new rules only if needed | 4 |
| `WM/mine/draft.ts` | 68-83 | `findRooms` | Reused for the destination search | 4 |
| `G/components/AddRoomPanel.tsx` | 304 | `store.remove` | Removing a room also removes own portals touching it | 4 |
| `G/components/MapHelp.tsx` | 120 | `Gateposts I have used` | Help text for portals | 4 |
| `MS/authors.ts` (new) | - | - | Pure: record, prune, check removal rules | 5 |
| `MS/map-store.ts` | 19-50, ~113 | `WorkingCopy`, `readCopy`, `commit` | Optional `authors`; never in `body()` | 5 |
| `MS/map-routes.ts` | 39-95 | `removal-not-allowed` | Allow own removals; new `GET .../map/mine` | 5 |
| `MS/permissions.ts` | 16-33 | `delete: null` | `delete: 'builder'`, capability | 5 |
| `MS/world-routes.ts`, `MS/flag-routes.ts` | 181, 235 | `world.store.commit` | Keep authors across load and replace; close flags on removed targets | 5 |
| `MC/create.ts` | 159-240 | `createLink` | `createTypedLink`, `setTypedLinkState` | 6 |
| `MC/remove.ts` (new) | - | - | Pure removal of own entries | 6 |
| `MC/components/CreatePanel.tsx` | 15-22, 219-257 | `KINDS`, `kind === 'exit'` | "A portal" with map-wide destination search | 6 |
| `MC/components/RoomPanel.tsx` | 49, 91 | `linksFrom` | List portals, switch off/on, delete own | 6 |
| `MC/store.ts`, `MC/service/permissions.ts` | 121 / 275, 37-67 | `create-entry`, `neededFor` | `remove-entry`, `typed-link-state` actions | 6 |
| `MC/service/mapPatch.ts` | 74-200 | `diffMap`, `applyPatch` | Patch can say removals | 6 |
| `MC/service/draft.ts` | 43-84 | `readDraft` | Read and write removals | 6 |
| `MC/service/serviceClient.ts`, `serviceState.tsx` | 274, 220 | `readSharedMap`, `changed:` | Read `mine`, count removals in the save dialog | 6 |
| `G/features/questing/questEngine.ts` | 2127-2133 | `startPath` | Map walk to the port | 13 |
| `G/features/questing/questPorts.ts` (new) | - | - | Port key to `{area, room}` | 13 |
| `G/features/questing/questHomes.ts` | `HOME_PATHS` | `justice_bind`, `icewall_port`, `alth_port`, `alth_arena`, `tropica_port` | Empty the hand-written port paths | 13 |
| `G/components/quest/RouteCheck.tsx` | 60-75 | `applyHallOverrides` | An empty port route reads "walked by the map" | 13 |
| `G/components/ScriptingHelpModal.tsx` | 2066-2075 | `Supported areas` | Wording | 13 |
| `docs/shattered-maps/{schema,route-guide,surfaces,locating,map-editor-server,user-guide}.md` | - | - | Developer and player docs | each phase |
| `docs/game/{quest-tool,questbot}.md` | - | - | Port walking | 13 |
| `docs/game/emergency-stop.md`, `docs/game-client.md` | - | - | Checked at phase 14; change only if a statement became false | 14 |
| `WM/route/namedRoutes.ts`, `namedRouteRecorder.ts` (new) | - | - | Own routes per world; record a walk | 7 |
| `WM/route/routeSettings.ts`, `routeService.ts`, `G/components/NamedRoutesPanel.tsx` (new) | - | - | Follow setting, follow, edit, delete | 7 |
| `services/shattered-maps-core/src/submission.ts` (new) | - | - | Types, caps and validator of `map-submission/1` and named routes | 7, 8 |
| DSL `Server.Dsl/MapDiscovery/MapSubmission.cs`, `Server.Datastore/Models/MapSubmissionModel.cs` (new) | - | - | Validate, hash, store, status | 8 |
| DSL `Server.Web.Public/Controllers/MapSubmissionController.cs` (new), `ContributeController.cs` | 366-379 | `export/{kind}` | Signed-in routes; keyed export and status | 8 |
| DSL `Server.Jobs/Adhoc/SyncMapSubmissionsJob.cs` (new), `Program.cs` | 122 | `--pull-production` | `--map-submissions <site>` | 9 |
| `MS/submissions.ts`, `submission-routes.ts` (new), `publisher.ts`, `config.ts` | - | - | Inbox, decide, outbox, publish `routes.json` | 10 |
| DSL `Server.Dsl/AgentApi/WorldMapApi.cs` | 140-284 | `slice` | `GET /api/world-map/routes` | 10 |
| `deploy/docker-compose.shattered-archive-experimental.yml` | - | `shattered-maps-server` | Inbox and outbox mounts, dev stack only | 10 |
| `MC/components/SubmissionQueue.tsx` (new), `service/serviceClient.ts`, `NeutralApp.tsx` | 261-263 | `FlagQueue` | Review screen | 11 |
| `G/features/auth/cloudSync.ts`, `WM/mine/submit.ts`, `G/components/SubmitPanel.tsx` (new) | 198 | `syncMapVisitsCloud` | Send, status list, withdraw | 12 |
| `PRIVACY.md`, `docs/game/contribute.md` | - | - | What is sent and kept | 8, 12 |

Documentation impact: `check-doc-impact.mjs` also listed many files that only share the name `create.ts` or `permissions.ts`
(skills, auth and copilot docs): checked, no change.

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| E1 | CMDTPL-02 | Keyword typed by the player becomes a sent command | Only `COMMAND_PATTERN` words, 80 characters; a leading `enter ` is not doubled; no `;` or newline can be stored | P1 portalStore.test |
| E2 | - | Same room and command added twice | Refused with the reason | P1 |
| E3 | - | Destination is the portal's own room, or empty | Refused | P1 |
| E4 | - | Stored record damaged | Read as empty, a copy kept, one fixed warning | P1 |
| E5 | - | Two worlds | Portals never cross worlds | P1 |
| E6 | MAPID-23 | A portal's room was merged or removed by a republish | No route through it; listed as "room not on the map"; deletable | P2, P4 |
| E7 | MAPID-24 | Portal or own room added or removed while areas are cached | Effective on the next search, also with a new service over the same skeleton store | P2 routeService.test |
| E8 | MAPID-25 | `enter` does nothing or lands elsewhere | Left out for this destination, named, sent once | P3 |
| E9 | MAPID-26 | Site says "no way" or names only the long way's areas | Own portal way still found; no own id is sent to the site | P2 |
| E10 | MAPID-13 | A stage that knows only compass moves | Overlay, skeleton, path check, patch, authors, publish keep typed links | P2, P5, P6 |
| E11 | MAPID-06 | Published portal switched off | Never crossed; an own portal with the same command still works | P2, P6 |
| E12 | MAPID-20 | Portal only some characters can use | Editor hint says to add it to your own map; nothing published claims access | P4, P6 (text test) |
| E13 | MAPID-19 | Shortlist of areas | Union only adds areas; blocked exits still apply | P2 |
| E14 | MAPID-16 | A deleted shared entry is re-added by Replace from source | The preview counts it as added; authorship is not restored | P5 |
| E15 | MAPID-12 | First arrival after `enter` taken as the landing | Only a changed room counts; a repeated room print is ignored | P3 |
| E16 | RUNLOOP-05, -07 | Stop or disconnect while waiting on a portal | No later send or re-plan | P3 |
| E17 | RUNLOOP-06 | Sender of commands | No new sender: the existing walker and quest bot, both already under stop-all; assert stop ends a port walk | P13 |
| E18 | RUNLOOP-14 | Adding a portal | Starts no walk and sends nothing | P4 |
| E19 | GATE-01 | Delete gated only by buttons | Server refuses another account's entry (403), and an entry with no recorded author | P5 |
| E20 | GATE-02 | Stale or empty client save now that removals exist | Stale revision 409; an empty map removes others' entries and is refused | P5 |
| E21 | GATE-03, -04 | Cookie write and world id | New GET needs an account; writes keep the same-origin rule; world from the registry | P5 |
| E22 | - | Deleting a room or exit others depend on | Refused, naming the blocker; offPage links into it are checked too | P5 |
| E23 | - | Deleting an area, subzone or continent | Only when empty and added by the account | P5 |
| E24 | - | Author ids | Never in any response or published file | P5 |
| E25 | - | Removed entry has open flags, or a review log line names it | Flags closed; review panel does not crash | P5, P6 |
| E26 | SETTINGS-11 | Draft holding removals, several worlds | Round trip per world; an old version 2 draft still reads | P6 |
| E27 | - | Player override of a port route | Override is sent; no map walk | P13 |
| E28 | - | Map cannot place the player or has no way to the port | Bot stops with the reason; nothing sent | P13 |
| E29 | OVERLAY-01 | Long portal list in a small map window | Panel scrolls | P4 screenshot |
| E30 | OVERLAY-04, POINTER-08 | Typing in the panel's fields | Map keys do not fire; focus returns to the command input after closing | P4 |
| E31 | TH-01, -02, -03, -04 | New form controls in both apps | Dark scrollbar, controls, focus, hover, disabled and placeholder | P4, P6 screenshots |
| E32 | RTEST-01 | Component tests | Assert roles, text and `aria-*`, not class names | P4, P6 |
| E33 | GATE-01 | A player tries to reach the public map directly | Intake writes only its own table; the publisher reads neither table nor inbox; accept needs builder and publish is a separate action | P8, P10 |
| E34 | - | Oversized, malformed or repeated submission, or a flood | Refused whole (400, 409, 413, 429): 256 KB, 100 rooms, 200 portals, 10 routes, 20 pending per account, 1,000 pending in all | P8 |
| E35 | - | Submission refers to a room neither published nor included | Refused if not id-shaped; shown as unresolved and not acceptable in review | P8, P10 |
| E36 | APICACHE-01 | Per-account status list behind the path-only response cache | `no-store`; one account never sees another's | P8 |
| E37 | - | Export key absent or wrong | 404 or 401 as the existing export; key never logged | P8, P9 |
| E38 | SRCIMP-01 | A damaged, hostile or half-written inbox file | Strict read, size cap, plain file names, written by rename; a bad file is listed and left | P9, P10 |
| E39 | - | Job run twice, or stops between steps | No duplicate review file or acceptance; a status is sent until the site takes it | P9 |
| E40 | GATE-02 | Accepting while the map changed | `baseRevision` checked; chosen items apply all or none | P10 |
| E41 | LOCAL-02 | Inbox mounts and settings reach production | Only the dev compose sets them; unset means 404; a test reads the production compose | P10 |
| E42 | OPTSVC-01 | Self-hosted build with no site account or key | Send is offered only when signed in; everything else works | P8, P12 |
| E43 | PRIVNAME-01 | Free text holds a character or player name | The reviewer sees and can edit all text before accepting; Send shows exactly what goes | P11, P12 |
| E44 | PRIVACY-01 | New data collection | `PRIVACY.md`, help text and retention (decided rows deleted after 90 days) change with the intake | P8, P12 |
| E45 | - | Submitter withdraws | A pending row is deleted; one already pulled says it is in review | P8, P12 |
| E46 | - | Correction of a published route that changed or went meanwhile | Review shows old and new; a missing target is accepted only as a new route | P10, P11 |
| E47 | MAPID-20 | Route or portal through a members-only place | Reviewer hint; rejected with a reason | P11 |
| E48 | MAPID-06, -25 | Exact-step route with a missing or unsure step | Following stops there and names the step; never guesses | P7 |
| E49 | RUNLOOP-06, -14 | Following or recording a route | Picking sends nothing until Walk; recording sends nothing; stop-all ends the walk | P7 |
| E50 | MAPID-24 | Own route after its rooms were removed | Listed as broken, editable and deletable | P7 |
| E51 | - | Recording across a portal, a lost position or a disconnect | The portal step is kept; an unsure or lost position ends the recording with the reason | P7 |

Classifiers not applicable:
- MAPID-01, -03, -05, -08: no observation becomes a map fact and no locator rule changes. MAPID-02: no inference. MAPID-04: no visit is recorded. MAPID-07: portals leave one room, not the start. MAPID-09: locator untouched. MAPID-10: portals are not an avoid option. MAPID-11: no rule from logs is served. MAPID-14, -22: no area import. MAPID-15: destination handling unchanged. MAPID-17: covered by E9, nothing own is sent. MAPID-18, -21: no goal is chosen automatically and no home is inferred.
- SETTINGS-01 to -10: no defaults-merged settings object, migration or layered setting is added (the portal list is explicit rows only).
- RUNLOOP-01 to -04, -08 to -13, -15 to -17: existing walker timers and quest sequencing are unchanged apart from E8 and E16.
- CMDTPL-01, -03: no placeholder expansion and no app-initiated query.
- POINTER-01 to -07, -09: no pointer handling changes.
- OVERLAY-02, -03: the panel is inside the window and opens on a click.
- TH-05 to -12: no theme or token is changed.

## Verification toolbox

Run from the repo root.

- DSL: `dotnet build -c Release C:/Projects/DSL/Server/Server.sln`, `dotnet test` on `Server.Dsl.Tests` and `Server.Jobs.Tests`; local deploy `Server/deploy-local.ps1`
- Core: `pnpm --filter @shatteredarchive/shattered-maps-core build` then `... test`
- Game client: `pnpm --filter @shatteredarchive/game-client test`; types `pnpm exec tsc -p apps/game-client/tsconfig.json --noEmit`; build `... build`
- Maps server: `pnpm --filter @shatteredarchive/shattered-maps-server test`, `typecheck`, `build`
- Maps client: `pnpm --filter @shatteredarchive/shattered-maps-client test`, `typecheck`, `lint`, `build`
- Lint: `pnpm lint`. Coverage: the package test with `--coverage`.
- API: rebuild `shattered-maps-server` in the dev stack, call `https://map-editor.shatteredarchive.dev/api/...` with a local test account of builder tier.
- Screenshots: Playwright scripts in this item's `playwright/` folder, `phase-NN_<name>.png`, final `showcase_NN_<name>.png`; test characters only.

## Phases

### [x] Phase 1 — Own-portal store
Goal:        a player's portals can be stored, read and removed per world, with every bad input refused.
Depends on:  nothing
Workflow:    none

Work
- [x] 1.1 `WM/mine/portalStore.ts`: `OwnPortal {id, from, command, to, fromTitle, fromAreaId, toTitle, toAreaId, at}`, `createPortalStore(kv)` with `list/add/remove/removeTouching/subscribe/version`, serial writes and the unreadable-copy rule of `layerStore.ts:39-49`; command built from the keyword and checked with core `COMMAND_PATTERN`
- [x] 1.2 `WM/mine/shared.ts:23`: `sharedPortalStore()`
- [x] 1.3 Tests `portalStore.test.ts`: E1-E5 and concurrent adds
- [x] 1.4 Docs: `mine/.ai-context` (why a separate record and not the layer map file: its strict reader requires `from` to be a room of the file, `validate.ts:460`)

Sign-off
- [x] 1.S Exit gate verified and recorded in test-results.md (2026-12-28): build · typecheck · lint · all tests of the touched packages · coverage of new code · doc-impact 0 unresolved

State on exit: stored portals exist; nothing reads them yet.

### [x] Phase 2 — The router uses own portals
Goal:        routes go through own portals, and cached areas never hide or keep a player's addition.
Depends on:  Phase 1
Workflow:    W1

Work
- [x] 2.1 First, failing tests that show today's skeleton behaviour with an own room added or removed after its area was held (read from the code, not yet run); and one showing `withLayer.getArea` drops `{keep:false}`
- [x] 2.2 `WM/mine/portalOverlay.ts`: add `typed` edges (state confirmed) for the room's portals; replace a published typed edge of the same command; drop a portal whose destination area is not on the index
- [x] 2.3 `WM/route/routeGraph.ts:166-193`: apply `overlay` after `withoutBlocked` on skeleton and page nodes
- [x] 2.4 `WM/route/routeSkeleton.ts`: `skip(areaId)` for areas holding own rooms: not served, not absorbed, not warmed
- [x] 2.5 `WM/route/routeService.ts`: `portals` dep; subscribe and search again on change; corridor = site areas plus `areaCorridor` over `areaLinks` plus one link per portal (`fromAreaId` to `toAreaId`); same augmentation in `corridorFor`
- [x] 2.6 `WM/mine/layeredApi.ts`: `found:false` with own portals answers "cannot say" as rooms do (line 103); pass `options` to `base.getArea`
- [x] 2.7 `WM/useWorldMap.ts`: give the store to `createRouteService` and `openRouteGraph`
- [x] 2.8 Tests: `portalOverlay.test.ts`, `routeGraph.test.ts`, `routeSkeleton.test.ts`, `routeService.test.ts` (E6, E7, E9, E10, E11, E13, cross-continent way), `layeredApi.test.ts`
- [x] 2.9 Docs: `route-guide.md` (own portals, precedence, W1 After), `worldmap/.ai-context`

Sign-off
- [x] 2.S Exit gate verified and recorded in test-results.md (2026-12-28): build · typecheck · lint · all tests · coverage · doc-impact 0 unresolved · W1 After matches

State on exit: a stored portal is routed through; there is no screen to add one.

### [x] Phase 3 — A portal that does not work is left out
Goal:        a walk never repeats a portal step that did not land where the map said.
Depends on:  Phase 2
Workflow:    W1

Work
- [x] 3.1 `routeService.ts`: `portalFailed(from, command)`, kept per destination like `failed` (line 256), filtered by the overlay; in `onArrival`, a sure arrival with a changed room that is off the route right after a typed step marks it failed
- [x] 3.2 `routeWalker.ts:186-189`: for a typed step (`step.dir === null`) the timeout says which command did not take you anywhere and calls `portalFailed`
- [x] 3.3 Tests in `routeWalker.test.ts` and `routeService.test.ts`: E8, E15, E16
- [x] 3.4 Docs: `route-guide.md`, `locating.md:167-173` (note that a landing among look-alikes stays `tentative`)

Sign-off
- [x] 3.S Exit gate verified and recorded in test-results.md (2026-12-28): build · typecheck · lint · all tests · coverage · doc-impact 0 unresolved · W1 After matches

State on exit: routing and walking with portals is safe.

### [ ] Phase 4 — "My portals" in the map window
Goal:        a player adds and deletes portals and rooms without leaving the map.
Depends on:  Phase 3
Workflow:    W2

Work
- [x] 4.1 `G/components/MapPortalsPanel.tsx`: from = the room stood in (sure position only) or the picked room; keyword; destination by `findRooms` shown as title and area; list with Delete and the marks "overrides the published portal" and "room not on the map" (amended: see A1)
- [x] 4.2 `WorldMapWindow.tsx`: gear entry "My portals…", panel state, Escape order (line 872)
- [x] 4.3 `AddRoomPanel.tsx:304`: removing a room calls `removeTouching`
- [x] 4.4 `MapHelp.tsx` help text
- [x] 4.5 Tests: `MapPortalsPanel.test.tsx` (add, refuse, delete, unsure position, E12, E18, E30, E32), `AddRoomPanel.test.tsx`, `WorldMapWindow.test.tsx`
- [ ] 4.6 partial: fixture popup and list shot on the rebuilt client; the small-window and long-list shots not taken. UI check: map window at desktop and a small window, empty, filled and long list: `phase-04_portals.png`, `phase-04_portals-small.png` (E29, E31). deferred: the running game-client container was built before the panel; waits on the owner rebuilding it
- [x] 4.7 Docs: `user-guide.md` ("The map in the game client"), `surfaces.md` (beside "Your own rooms"), W2 diagram, `components/.annotated`

Sign-off
- [ ] 4.S Exit gate verified and recorded in test-results.md (<date>): build · typecheck · lint · all tests · coverage · UI check · doc-impact 0 unresolved · W2 After matches

State on exit: the personal half is complete.

### [ ] Phase 5 — Shared map server: who added what, and deleting it
Goal:        an account can remove the shared entries it added from now on, and nothing else.
Depends on:  nothing
Workflow:    W3

Work
- [x] 5.1 `MS/authors.ts`: `authors: Record<"kind:id", accountId>`; record `change.added`, delete on removal; `checkRemoval(change, map, authors, account)` with E19, E22, E23
- [x] 5.2 `map-store.ts`: optional `authors` (a copy without it reads as empty); `body()` unchanged so ids never leave
- [x] 5.3 `map-routes.ts`: use `checkRemoval`, need `delete`; `counts.removed`; audit line; `GET /api/worlds/:world/map/mine` answering `{entries}` for the signed-in account
- [x] 5.4 `permissions.ts`: `delete: 'builder'` and the capability
- [x] 5.5 `world-routes.ts`: keep authors for surviving ids on replace and load; flags on removed targets closed in both paths
- [x] 5.6 Tests: `authors.test.ts`, `map-routes.test.ts`, `permissions.test.ts`, `map-store.test.ts`, `replace.test.ts`, `world-routes.test.ts` (E14, E19-E25)
- [ ] 5.7 deferred: owner (only the owner has a role on the local maps server); anonymous 401 checked. API check: `GET .../map/mine` anonymous 401; builder adds a portal (200), sees it in `mine`, removes it (200); removing a seeded entry 403. deferred: needs the dev-stack maps server rebuilt, which is the owner's to do
- [x] 5.8 Docs: `map-editor-server.md` (removal rules, line 171 row, the new route)

Sign-off
- [ ] 5.S Exit gate verified and recorded in test-results.md (<date>): build · typecheck · lint · all tests · coverage · API check · doc-impact 0 unresolved · W3 After matches

State on exit: the server allows own removals; the editor has no button yet. Entries added before this phase have no author and cannot be deleted.

### [ ] Phase 6 — Portals and delete in the map editor
Goal:        an editor adds portals, switches off wrong ones and deletes their own entries.
Depends on:  Phase 5
Workflow:    W3

Work
- [x] 6.1 `MC/create.ts`: `createTypedLink` (command rules, `offPage` by area, no duplicate room and command), `setTypedLinkState`
- [x] 6.2 `MC/remove.ts`: remove a portal, exit (clear the slot), room (with own links to it) or empty container; refusals in words
- [x] 6.3 `CreatePanel.tsx`: "A portal", destination searched across the whole map with `find.ts`; hint of E12
- [x] 6.4 `RoomPanel.tsx`: portals of the room with switch off/on; Delete on entries in `mine`, with an inline confirm; `CreatePanel` lists own empty containers to delete
- [x] 6.5 `store.ts`, `service/permissions.ts`, `serviceClient.ts`, `serviceState.tsx`: actions, `mine`, removal counts
- [x] 6.6 `service/mapPatch.ts`, `draft.ts`: `removed: {kind,id}[]` (draft version 3, version 2 still read), so a delete does not force a whole-map draft
- [x] 6.7 Tests: `create.test.ts`, `remove.test.ts`, `CreatePanel.test.tsx`, `RoomPanel.test.tsx`, `mapPatch.test.ts`, `draft.test.ts` (E11, E25, E26)
- [ ] 6.8 partial: editor shots with scripted server answers; save, publish and route-through not run (publishing writes the owner's map folders). UI check: create a portal, switched-off portal, delete confirm: `phase-06_editor-portal.png`, `phase-06_delete.png`; save, reload, publish on the dev stack and see the game client route through it (deferred: needs the dev-stack map editor and game client rebuilt; waits on the owner)
- [x] 6.9 Docs: `user-guide.md` ("The shared map editor"), `schema.md:66-84`, `MC/.annotated`

Sign-off
- [ ] 6.S Exit gate verified and recorded in test-results.md (<date>): build · typecheck · lint · all tests · coverage · UI check · doc-impact 0 unresolved · W3 After matches

State on exit: portals can be published. Entering the real portal data is the owner's.

### [ ] Phase 7 — Named routes on the device
Goal:        a player creates, follows, edits and deletes named routes.
Depends on:  Phase 4
Workflow:    W1

Work
- [x] 7.1 Core `submission.ts`: `NamedRoute {id, name, rooms[], waypoints[], publishedId?}` with caps (name 80, 1,000 rooms, 20 waypoints) and validator
- [x] 7.2 `route/namedRoutes.ts`: per-world store with the damaged-record rule of the portal store
- [x] 7.3 Save the shown route (`RouteSummary.rooms`); `namedRouteRecorder.ts` records from placed arrivals (only through `positionService.onPlaced`, EVENTBUS rule in `worldmap/.ai-context`)
- [x] 7.4 `routeSettings.ts`: `namedRouteMode: 'exact' | 'waypoints'`, default exact; `routeService.ts`: route to the start, then follow the saved rooms, or search leg by leg through the waypoints
- [x] 7.5 `NamedRoutesPanel.tsx`: list, follow, rename, mark waypoints, record again, delete, broken mark
- [x] 7.6 Tests: store, recorder, service (both modes), walker on a followed route, panel (E48-E51)
- [ ] 7.7 partial: named-routes shot taken; recording shot not. UI check: `phase-07_named-routes.png`, `phase-07_recording.png`; docs: `route-guide.md`, `user-guide.md`, `MapHelp.tsx`, `route` and `components` indexes

Sign-off
- [ ] 7.S Exit gate verified and recorded in test-results.md (<date>): build · typecheck · lint · all tests of the touched packages · coverage of new code · UI check · doc-impact 0 unresolved

State on exit: named routes work on one device.

### [ ] Phase 8 — Production intake (DSL repo)
Goal:        the site takes a signed-in player's submission, reports its status and offers it to the owner's key.
Depends on:  Phase 7
Workflow:    W5

Work
- [x] 8.1 Core validator and its `MapSubmission.cs` twin of `map-submission/1` (rooms with title, sector, description, place and ways; portals; routes with `replaces`); one fixture file read by both test suites
- [x] 8.2 `MapSubmissionModel`, table `map_submission`: account, status `pending|in-review|accepted|rejected`, reason, payload, times; decided rows deleted after 90 days
- [x] 8.3 `MapSubmissionController` `[AuthorizeApi]`: `POST`, `GET` (own, `no-store`), `DELETE` (pending only) under `/api/map-submissions`, rate limited
- [x] 8.4 Keyed routes beside `export/{kind}`: read pending without deleting (submitter as an HMAC code, never the account id), and `POST` statuses
- [x] 8.5 `PRIVACY.md`, `docs/game/contribute.md`
- [x] 8.6 Tests: `MapSubmissionTests.cs` (E33-E37, E44, E45) and controller authorisation
- [x] 8.7 (2026-12-28: anonymous 401, signed-in post 200 and listed, export without key 401; the duplicate 409 is covered by tests only) API check after `deploy-local.ps1`: anonymous 401; signed-in post 200 and listed; duplicate 409; export without key 401

Sign-off
- [ ] 8.S Exit gate verified and recorded in test-results.md (<date>): build · typecheck · lint · all tests of the touched packages · coverage of new code · `dotnet test` · API check · doc-impact 0 unresolved

State on exit: the local site accepts submissions and no client sends them yet. Production deploy is the owner's.

### [ ] Phase 9 — The sync job
Goal:        one adhoc job moves submissions to the review inbox and outcomes back.
Depends on:  Phase 8
Workflow:    W5

Work
- [x] 9.1 `SyncMapSubmissionsJob.cs`, `--map-submissions <site> [--dry-run]` (https, or loopback): re-validate each row, write `map-submission/1` JSON by rename into `Server/map-submissions/inbox/` (git-ignored, outside every web root), set `in-review`
- [x] 9.2 Same run: read `outbox/` outcome files, send the status, move to `outbox/sent/` only after the site accepts
- [x] 9.3 `Program.cs:122` flag and usage line
- [x] 9.4 Tests in `Server.Jobs.Tests` with a fake site and temp folders (E37-E39, dry run)
- [x] 9.5 (read 1, written 1; later outcomes sent 1) Run against the local site and record the counts
- [x] 9.6 Docs: `contribute.md`

Sign-off
- [ ] 9.S Exit gate verified and recorded in test-results.md (<date>): build · typecheck · lint · all tests of the touched packages · coverage of new code · `dotnet test` · job run · doc-impact 0 unresolved

State on exit: submissions reach this machine as files.

### [ ] Phase 10 — Review and publish on the map editor server
Goal:        a builder accepts or rejects items and publishes accepted routes.
Depends on:  Phases 6, 9
Workflow:    W5

Work
- [x] 10.1 `submissions.ts`: strict read of the inbox (`MAPS_SUBMISSIONS_DIR`, unset means 404); decisions kept in the data folder
- [x] 10.2 `submission-routes.ts`: `GET /api/worlds/:world/submissions`, `POST .../:id/decide {baseRevision, accept[], edits, reason}`; builder only; apply with the `create.ts` rules (moved to core where the server needs them), record the reviewer as author (Phase 5), write the outcome file
- [x] 10.3 Named routes kept in the working copy beside the map; `publisher.ts` writes `routes.json`; `WorldMapApi.cs` serves `GET /api/world-map/routes`
- [x] 10.4 Dev compose: inbox (read only) and outbox mounts
- [x] 10.5 Tests: `submissions.test.ts`, `submission-routes.test.ts`, `publisher.test.ts`, `WorldMapApiTests.cs` (E33, E35, E38, E40, E41, E46)
- [ ] 10.6 deferred: owner (builder sign-in; accept and publish change real map data). API check: list as builder, accept one item, revision goes up, outcome file written; as trusted 403
- [x] 10.7 Docs: `map-editor-server.md`

Sign-off
- [ ] 10.S Exit gate verified and recorded in test-results.md (<date>): build · typecheck · lint · all tests of the touched packages · coverage of new code · API check · `dotnet test` · doc-impact 0 unresolved

State on exit: review works through the API and publishing carries accepted rooms, portals and routes.

### [ ] Phase 11 — Review screen in the map editor
Goal:        a reviewer sees everything submitted and decides.
Depends on:  Phase 10
Workflow:    W5

Work
- [x] 11.1 `SubmissionQueue.tsx` beside `FlagQueue` (`NeutralApp.tsx:261-263`): items with full text, place on the map, old against new for corrections; edit text before accepting; reject with a reason
- [x] 11.2 Hints for members-only ways and names in free text
- [x] 11.3 Tests: `SubmissionQueue.test.tsx` and the client reader (E31, E32, E43, E46, E47)
- [x] 11.4 (scripted server answers) UI check: `phase-11_queue.png`, `phase-11_diff.png`; docs: `user-guide.md`

Sign-off
- [ ] 11.S Exit gate verified and recorded in test-results.md (<date>): build · typecheck · lint · all tests of the touched packages · coverage of new code · UI check · doc-impact 0 unresolved

State on exit: the whole review is possible in the editor.

### [ ] Phase 12 — Send for review and published routes in the game client
Goal:        a player sends additions, sees the outcome and uses published routes.
Depends on:  Phase 11
Workflow:    W5

Work
- [x] 12.1 `mine/submit.ts` and `cloudSync.ts`: build the payload from the items the player ticks
- [x] 12.2 `SubmitPanel.tsx`: shows exactly what will be sent; sends only on a press; status list; withdraw; accepted items can be cleared from the personal map; an edited published route is sent with `replaces`
- [x] 12.3 Published routes from `/api/world-map/routes` listed with own ones
- [x] 12.4 Tests: `submit.test.ts`, `SubmitPanel.test.tsx` (E42-E45: nothing sent without the press, signed out offers no Send)
- [ ] 12.5 partial: send, job, inbox read, a rejection, job, client shows it; accept, publish and route-through left to the owner. End to end on the dev stack: send, run the job, accept, publish, run the job; the client shows accepted and routes through the portal
- [x] 12.6 UI check: `phase-12_send.png`, `phase-12_status.png`; docs: `user-guide.md`, `surfaces.md`, `MapHelp.tsx`, `PRIVACY.md` check

Sign-off
- [ ] 12.S Exit gate verified and recorded in test-results.md (<date>): build · typecheck · lint · all tests of the touched packages · coverage of new code · UI check · end to end · doc-impact 0 unresolved

State on exit: the full loop works on the dev stack.

### [ ] Phase 13 — Quest ports by the map
Goal:        the five quest port routes are walked by the map.
Depends on:  Phase 6, the real portals published, and the current quest changes committed
Workflow:    W4

Work
- [ ] 13.1 deferred: waits for the owner to publish the portals (A2). Owner: publish the Gateway portals and name the arrival room of each port (`justice_bind`, `icewall_port`, `alth_port`, `alth_arena`, `tropica_port`); run `checkPath` over today's hand-written paths to confirm each
- [ ] 13.2 amended: see A2 (file added, table empty). `questPorts.ts` with those rooms
- [x] 13.3 `questEngine.ts:2127-2133`: with no override, `walkTo(api, route, route.goToPlace(area, room), …)` (line 1344), then `start_to_area` and comb; a failure stops with the reason
- [ ] 13.4 deferred: waits for 13.1 (A2). `questHomes.ts`: empty the port paths; `RouteCheck.tsx` wording; `ScriptingHelpModal.tsx`
- [x] 13.5 Tests: `questEngine` navigation (walk then comb, override, no way, stop during the walk: E17, E27, E28), `questbot-routes` catalog with empty defaults
- [x] 13.6 Docs: `quest-tool.md`, `questbot.md`, W4

Sign-off
- [ ] 13.S Exit gate verified and recorded in test-results.md (<date>): build · typecheck · lint · all tests · coverage · doc-impact 0 unresolved · W4 After matches

State on exit: port quests need no hand-written portal commands.

### [ ] Phase 14 — Final checks
Goal:        the whole change is verified and documented.
Depends on:  Phases 1-13
Workflow:    W1-W5

Work
- [ ] 14.1 Full build, typecheck, lint, tests with coverage for core, game client, maps server, maps client and the DSL solution (partial: tests, typecheck and lint green 2026-12-28, see test-results.md; not run: a coverage pass over all packages, the other DSL test projects)
- [x] 14.2 Showcase: `showcase_01_my-portals.png`, `showcase_02_route-through-portal.png`, `showcase_03_editor-portal.png`, `showcase_04_send-and-status.png`, `showcase_05_review-queue.png`
- [x] 14.3 After diagrams in `route-guide.md`, `surfaces.md`, `map-editor-server.md`, `quest-tool.md`
- [x] 14.4 Indexes; `docs/game/emergency-stop.md` and `docs/game-client.md` checked

Sign-off
- [ ] 14.S Exit gate verified and recorded in test-results.md (<date>): all of the above green · doc-impact 0 unresolved

State on exit: ready for review.

## Risks and rollback

- A wrong portal sends a walking character elsewhere once; Phase 3 stops a repeat.
- A landing among look-alike rooms leaves the position unsure and ends the walk (`locating.md:171`). Not changed here.
- Phase 7 removes working hand-written paths: it waits for published data, and a player override still wins. Rollback: restore the path constants.
- Authorship starts empty, so nothing added earlier can be deleted by anyone; those are switched off instead (portals) or stay.
- Rollback of Phase 5: an older server ignores `authors` when reading but drops it at its next save.
- Own portals are on one device only; clearing browser data loses them.
- Publishing is the owner's step; production deploys are the owner's (the DSL site must be deployed before the job can read
  production).
- An intake open to players can be abused: caps and rate limits bound it, and turning its routes off leaves the map untouched.

## Plan amendments

### A1 — "Add fixture…" popup (requested by the user 2026-12-28, during Phase 5)
Phase 4, original: the "My portals" panel adds portals, with a destination found by name.
Change: a status-line button **Add fixture…** on a known room opens a configuration popup (`MapFixtureModal.tsx`); the fixture type is a list with Portal only; the destination is chosen from an area list and an exact room list over published and own rooms, and a missing room is added first. The popup adds, edits and removes; the panel only lists, edits (opens the popup) and deletes. `portalStore.update` added.
Why: the user asked for it. It also removes a fault of the built search: `findRooms` keeps 8 hits and `layeredApi.search` lists own rooms last, so they could be cut off.
Reading taken: "the exact room exit" is the room the portal comes out in.

### A2 — Quest ports are walked only where an arrival room is known (Phase 13, 2026-12-28)
Original: fill `questPorts.ts`, always walk by the map, empty the hand-written port paths.
Change: `questPorts.ts` is empty; a port without an entry keeps its path (13.2 and 13.4 deferred). With an entry: a player's own path still wins; when the map cannot set out the home path is sent; a walk that breaks off recalls and asks for another quest.
Why: 13.1 (the owner publishes the portals and names the arrival rooms) has not happened, and removing working paths first would break port quests. Decided without asking, as instructed ("complete the rest of the phases ... without stopping to ask").

### A3 — Smaller changes made while building Phases 8-12 (2026-12-28)
The submission builder helper `create.ts` moved from the maps client to the core. The format fixture is copied into the DSL tests and compared with this repository's when both are present.
Accepted entries are removed from the player's own map one by one. The sync job sends answers before it fetches new submissions.

## Progress log
- 2026-12-28: Phase 5 code, tests and docs done; 5.7 (live API check) and the sign-off stay open. Authorship is pruned inside MapStore.commit, so 5.5 needed no change in world-routes.ts.
- 2026-12-28: Phase 4 code, tests and docs done. 4.6 (screenshots) and the sign-off stay open until the local client is rebuilt. Phase 5 goes ahead: it does not depend on the screen.
- 2026-12-28: Phase 3 done. A failed typed exit is remembered per destination; "led elsewhere" needs a sure arrival, a changed view and no compass move.
- 2026-12-28: Phase 2 done. 2.1: the tests were written after the fix; they were then run with each fix switched off and failed. 2.8: overlay behaviour is tested through portalOverlay.test and routeService.test; routeGraph.test unchanged.
- 2026-12-28: item moved to active; baseline green (test-results.md).
- 2026-12-28: Phase 1 done. Added beyond the plan: a change that cannot be saved is refused with reason `storage`, and `remove`/`removeTouching` return false (typescript.md, storage fails safe).

## Plan sign-off
- [ ] Every phase above is ticked (work, sign-off and heading boxes)
- [ ] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved
- [ ] The After diagrams are in the developer doc(s) and match the built behaviour
- [ ] Owner sign-off recorded: Signed off by the user on <yyyy-mm-dd>
- 2026-12-28 Phase 6 code, tests and docs done; 6.8 (UI check) and sign-off deferred until the dev stack is rebuilt. Editor actions for delete and switch live in a new `components/EntryButtons.tsx` (RoomPanel renders it). `enter` alone is refused as a portal command.
