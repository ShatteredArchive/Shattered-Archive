# Scope: Fixed portals the router uses, and a personal map editor with no back end

Item: item.md · Type: proposal · Scoped against: feat/quest-verminasia-rest-at-master @ bd045d33 · Date: 2026-12-28
Data classification of this work: Personal (rules: docs/standards/data-classification.md, DRAFT)

The working tree had uncommitted quest changes when this was read (`questHomes.ts`, `questEngine.ts` and others).

## What the work is

Fixed portals are in-game warp points, used with `enter {keyword}`, that may lead on or off the continent (not the spell portal). The item
asks to define which rooms have them and where they lead, so the router and the quest bot can use them. It also asks for a lightweight
map editor that keeps a player's own map in their own store, with no back-end server.

## What already exists

| Capability | State | Evidence |
|---|---|---|
| A way on that is a typed command (`typedLinks`: from room, command, to room, state) | Exists, at most 2,000 per map | `services/shattered-maps-core/src/schema.ts:265`, `:73`; `docs/shattered-maps/schema.md:66` |
| Web router and walker cross it and send the command | Exists | `docs/shattered-maps/route-guide.md:48`, `:402-411` |
| The site's route-area search crosses it | Exists | DSL repo `Server/Server.Dsl/AgentApi/WorldMapApi.cs:367-377` |
| Adding them | Command-line script over a reviewed list, fed by a count of game logs | `services/shattered-maps-core/scripts/add-typed-links.mjs`; `src/publish/addTypedLinks.ts:7-8` (at least 3 sightings on 2 days) |
| Adding or editing them in the map editor | Not found. The editor carries them through saves; its create form makes compass exits only | `apps/shattered-maps-client/src/neutral/create.ts:159-166`; `service/mapPatch.ts:183-188` |
| Mobile router | Does not use them: the route graph builds `exit` edges, and the map client keeps no `typedLinks` | mobile repo `dsl-client/features/world-map/route/route-graph.ts:302`; no match in `api.ts` |
| A player's own rooms on their device, merged over the published map | Exists (compass exits; no typed links in the add-room code) | `apps/game-client/src/features/worldmap/mine/`; `docs/shattered-maps/surfaces.md:194-208` |
| A map editor that runs with no server | Exists on the `maps.` dev host: work is kept in browser `localStorage` | `docs/shattered-maps/app.md:26`, `:66`; `src/neutral/persist.ts:11-14` |

So the routing part of portals is largely built for the web. What is visibly missing is a way to define them without a script, the portal
data itself, and mobile support.

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| `services/shattered-maps-core` | Map schema, validation, search, publish | change if portals need more than `typedLinks` holds | `src/schema.ts:265`, `src/route/graph.ts:29` |
| `apps/shattered-maps-client` | Define and edit portals; possible base for the personal editor | new / change | `src/neutral/create.ts:168`, `components/CreatePanel.tsx` |
| `apps/shattered-maps-server` | Accepts and classifies saved typed links | possible change | `src/change-classifier.ts:65`, `src/replace.ts:54` |
| `apps/game-client` world map | Uses portals in routes; holds the personal layer | change | `features/worldmap/api.ts`, `route/routeNodes.ts`, `route/routeGraph.ts`, `mine/` |
| `apps/game-client` questing | Quest routes write `enter …` steps by hand | change if the quest bot should route by the map | `features/questing/questHomes.ts`, `pathCheck.ts:61-79` |
| DSL repo (C# site) | Publishes the map and searches route areas | possible change | `WorldMapApi.cs:140`, `:258`, `:367` |
| `shatteredarchive-mobile` | Route graph ignores typed links | change, if mobile is wanted | `route/route-graph.ts:302` |
| `apps/copilot-server` | Counts typed exits from logs | none expected; a source of portal data | `src/world/typedExits.ts` |
| Docs | Developer and player documentation | change | `docs/shattered-maps/` (`schema.md`, `route-guide.md`, `surfaces.md`, `user-guide.md`), `docs/game/quest-tool.md` |

## Stakeholders

- Players of the web client: routes start taking portals; a new personal map tool.
- Mobile players: get neither unless the mobile app is included.
- The owner: supplies or reviews portal data and publishes the map; production deploys are the owner's.
- Map contributors with edit rights (builder and trusted tiers): a new thing to edit and review if portals go in the editor.
- DSL repo and mobile repo: changes there have to stay in step with the shared search rules.

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| Portal definitions (room id, keyword, destination room) | Public | Read, write, store, publish | New entries in the published map |
| Game logs used to count typed exits | Personal | Read locally | No change if portals keep coming from the reviewed count; the logs stay private |
| A player's personal map (rooms they added, portals they define, any notes) | Personal (it reflects where a character has been) | Write, store on the device | No server storage asked for. Export or sharing would widen who can read it |
| Cloud backup of explored and added room ids (existing) | Personal | Send, on a button press | Only ids travel today (`features/worldmap/.ai-context`, `sync/`). Keep it so |

## Inputs for sizing

Not sized: that is for a human.

- Repos reached: 3 (this one, DSL for the site, shatteredarchive-mobile).
- Files here that mention typed links or typed edges: 46 across `apps/` and `services/`, tests and fixtures included (185 matches for
  `typedLinks|TypedLink|asTypedLinks|'typed'`).
- `enter …` steps in `questHomes.ts`: 8 distinct commands (`alth`, `ark`, `gaming`, `ice`, `mirror`, `new`, `portal`, `tropica`).
- Portal data: one reviewed list found in this repo with 3 entries (`enter orb`, `enter mirror`), in
  `.ai-plans/active/2026-12-23_map-breaks-at-the-base-of-the-eclipse-tower/typed-links.json`. No `typedLinks` found in JSON under the DSL
  repo's `Server/`.
- Test files: game-client world map 60, map editor 57, maps core 63, maps server 34.
- New screens: at least a portal form; the personal editor's screens depend on decision 2.
- Schema: no change needed for a plain portal; a change is needed for conditions or membership (see risks).

## Dependencies and order

- Portal data has to exist before routing shows any difference.
- A reader older than `typedLinks` rejects a strict read of a file that carries it (`schema.md:81-82`): publish only after readers are built.
- Several map editor and router items are still active (list in `item.md`); they touch the same files.
- Quest changes on the current branch are uncommitted and touch `questHomes.ts`.

## Risks and unknowns

- Whether the published or production map holds any typed link: not determined.
- How many fixed portals the game has, and whether any have conditions (level, affiliation, cost, random or changing destination).
- `typedLinks` has no membership field, so a portal only some players can use (a clan hall) cannot be published
  (`MAPID-20`, the eclipse tower item's `evidence.md:81`).
- The route corridor fallback reads compass links only; an area reached only by a portal loads under the load cap alone
  (`route-guide.md:409-410`). Off-continent routes through portals were not tried.
- Gate shortcuts are limited to the same continent; how a portal to another continent combines with them was not checked.
- The browser-only editor uses `localStorage`, which holds a few megabytes; the DSL map is about 30 MB (`app.md:69`). A personal copy of
  the whole map would not fit there.
- How the personal layer behaves when the published map later gains the same room or portal: not checked for portals.
- A wrong portal sends a walking character somewhere unexpected.

## Out of scope

- The spell portal, gate and nexus.
- Automatic mapping from play (`2026-08-13_game-client-world-mapping`).
- Affiliation-locked path avoidance (`2026-12-20_router-affiliation-locked-paths`).
- Any server storage or account for personal maps.

## Decisions for the human (answered by the owner, 2026-12-28)

1. **One item** covers both parts.
2. The personal map editor is **in the game client**, extending the on-device own-rooms layer (`features/worldmap/mine/`). The browser-only
   map editor page is not the base, so its storage limit does not apply.
3. **Both** define portals: editors publish them for everyone, and players add missing ones to their own map, which their router uses.
4. **Web first, mobile later.** The mobile app is out of scope for this item; its router skips typed exits until it is ported.

Where the tables above list the mobile repo or a standalone editor, these answers replace them.

## Added scope: submissions, review and named routes (2026-12-28)

This replaces "Any server storage or account for personal maps" under *Out of scope*: a player's map stays on the device, and only what
they press Send on goes to the site.

| Area | Role | Kind | Evidence |
|---|---|---|---|
| DSL `Server.Web.Public`, `Server.Dsl` | Signed-in intake, the player's status list, keyed export | new | `Controllers/ContributeController.cs:366-379` (export routes), `Controllers/UserContentController.cs:24-49` (signed-in account), `Server.Dsl/MapDiscovery/ContributeExport.cs` |
| DSL `Server.Jobs` | Adhoc job: pull, write review files, send outcomes back | new | `Adhoc/PullProductionContributionsJob.cs` (pulls and deletes today), `Program.cs:122` |
| `apps/shattered-maps-server` / `-client` | Review queue, accept or reject, publish named routes | new | `flag-routes.ts`, `components/FlagQueue.tsx` (queue pattern) |
| `apps/game-client` | Named routes, Send for review, status | new | `features/worldmap/route/`, `mine/` |
| `PRIVACY.md` | What is sent, stored and for how long | change | - |

Data: submissions (room titles, descriptions, ways, route names) with the submitting account on the site are **Personal**: written and
stored by the site, sent by the player, read by the owner's job and by reviewers. Free text may hold character names. The public map
receives only what a reviewer accepted. No account id leaves the site (an opaque submitter code does).

Risks: an intake open to any signed-in player needs caps and rate limits; an accepted description is public; a route through a clan hall
would publish a way only members can use (MAPID-20).

Stakeholders added: players who submit, the owner as reviewer and publisher, and whoever deploys the production site.
