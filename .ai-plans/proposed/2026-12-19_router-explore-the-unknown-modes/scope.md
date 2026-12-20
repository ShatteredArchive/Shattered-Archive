# Scope: Explore modes for the map router

Item: item.md · Type: proposal · Scoped against: enhancement/routing-questing @ b37f9e59 · Date: 2026-12-19
Data classification of this work: personal (rules: docs/standards/data-classification.md, DRAFT)

The working tree holds uncommitted map and router changes on top of that commit, including `route/destination.ts`,
`route/routeService.ts` and the core `route/findRoute.ts`. Line numbers below are from the working tree.

## What the work is

New modes in the map router that lead a character into what has not been explored: "where my character has not been", "where I have
not been", and "the unknown". The unknown is split into "Not well defined" (the map is confused, mixed or not well defined) and
"Far reaches" (the true edge of the map). "Character" and "I" follow the two levels fog of war already uses.

## Affected areas

Paths under `apps/game-client/src/` are shortened to `gc/`, under `services/shattered-maps-core/src/` to `core/`.

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| Game client, route feature | Choosing where an explore mode goes, deciding arrival, what happens next | change | `gc/features/worldmap/route/destination.ts:7`, `route/routeService.ts:208`, `route/routeService.ts:659` |
| Game client, visit history | Answers "has this character / have I been here" at two levels | read | `gc/features/worldmap/fog/visits.ts:20`, `fog/identity.ts`, `fog/visitRecorder.ts` |
| Game client, map and route windows | Where the modes are picked; in-app help and legend | change | `gc/components/RouteWindow.tsx`, `MapRoutePanel.tsx`, `MapHelp.tsx`, `MapLegend.tsx` |
| Shattered-maps core | Holds the uncertainty facts and an existing "where the mapped world ends" function | read, possibly change | `core/schema.ts:43`, `core/discover/classify.ts:133`, `core/route/findRoute.ts:214` |
| DSL repo, C# site | Picks which areas a route loads; involved if targets are chosen on the site | change, depends on design | `DSL/Server/Server.Dsl/AgentApi/WorldMapApi.cs:356` |
| Mobile app | Has its own visit history and router | decision needed | `shatteredarchive-mobile/dsl-client/features/world-map/{fog,route}/` |
| Docs | Developer and player documentation of the modes | change | `docs/shattered-maps/route-guide.md`, `user-guide.md`, `surfaces.md` |

## Stakeholders

- **Players** of the web client: the users of the modes, and the audience of `docs/shattered-maps/user-guide.md` and the in-app map help.
- **Mobile app users:** affected if the modes are ported.
- **Owner:** decides what "not well defined" means, publishes the map, and runs any production deploy.
- **DSL repo:** only if the site has to answer a new question (its route search mirrors the client's).
- **Map maintainers:** "Not well defined" and "Far reaches" lead players to the gaps in the map. Whether what they find feeds back into
  the map is not part of the item.

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| Visit history (room ids per world, account id and character name) | Personal | Read; stored in the browser today, sent only by the player's "Sync now" | The new modes read it for a new purpose. No change is required by the item |
| Current room and destination rooms sent to `/route-areas` | Personal (gameplay) | Send | Already sent for routes. Sending unvisited rooms chosen from the history would reveal part of the history: see Risks |
| Published map (rooms, links, link states, sources) | Public | Read | None |
| Rooms the player added (`mine` layer) | Personal | Read | None required |

## Inputs for sizing

Not sized: that is for a human.

- **Repos:** 1 certain (ShatteredArchive: the game client, possibly the core package). 2 possible (DSL for the site, shatteredarchive-mobile).
- **Modes asked for:** 3, the third split in two, so 4 distinct target rules.
- **Destination sources today:** 6 (`route/destination.ts:7`). Destinations are a list of rooms (up to 5,000) or a whole continent.
- **Site limit:** a route question names at most 200 target rooms, or one area, or one continent (`WorldMapApi.cs:356`).
- **Existing test files:** 48 under `features/worldmap/`, 16 for the map, world-map and route window components.
- **`frontierExits` callers:** none in any app; only its own tests (grep over `apps/*/src` and core).
- **Uncertainty facts in the published map**, counted in the dev stack's audited copy published 2026-12-19 (395 areas, 24,441 rooms):

| Fact | Count |
|---|---|
| Exits whose target is unknown | 767, in 120 areas |
| Exits seen leading to more than one place (conflict) | 49, in 24 areas |
| Rooms with no exits at all | 123 rooms |
| Exits marked "candidate" (not confirmed both ways) | 74,842 of 77,632 |
| Rooms known only from the community map, never from recorded walking | 21,191 |
| Rooms sharing their title with another room in the same area | 16,703 |
| Areas with no place on their continent | 2 |
| Copilot "maybe" rooms | 0 |

The site folder on this PC holds an older copy (2026-11-14, 391 areas, 563 unknown-target exits); what production serves was not checked.

- **Deploy artifacts:** the game client. The C# site only if its API changes. No new port, secret or environment variable is implied.
- **Migration or backfill:** none implied by the item.

## Dependencies and order

- The router changes for continents, areas and subzones (`.ai-plans/active/2026-12-19_route-to-continents-areas-and-subzones/`) are
  uncommitted and awaiting sign-off, in the same files this work changes.
- The "Not well defined" signals must be chosen before that mode can be planned.
- Nothing outside these repos blocks the work.

## Risks and unknowns

1. **Finding unvisited places far away.** The map index gives only a room count per area (`gc/features/worldmap/api.ts`), and a visit
   record holds no area (`fog/visits.ts`). Saying which areas still have unvisited rooms needs the areas' room lists, and the standing rule
   is that a route search never downloads the whole world. How this is answered is not determined.
2. **The history is incomplete.** It starts when recording began, and it lives in one browser unless synced. "Not been" means "not
   recorded as been". The site's sign-in tokens are opaque per the code comment (`fog/identity.ts`), so "I" is today everything this
   browser has seen.
3. **Lookalike rooms.** When the position is not certain the visit is stored as unsure. With 16,703 rooms sharing a title in their area,
   treating unsure as visited or as unvisited changes what the first two modes pick.
4. **The router does not cross unsure exits** (`core/route/findRoute.ts:214`, mirrored on the site). It can lead to the room with the
   unknown or conflicting exit, not through it. Rooms reachable only through such an exit have no route.
5. **Past the edge, nothing is remembered.** A room that is not on the map records no visit (`fog/visitRecorder.ts`), so "Far reaches"
   could send a player to the same edge again unless the player adds the room.
6. **"Candidate" alone does not mean confused.** It covers almost every exit in the map, so it cannot mark "Not well defined" by itself.
7. **Fog hides the target.** In the first two modes the destination is by definition unvisited, so with fog on the route panel cannot name
   it. Choosing it must not count as having been there (the rule in `route/destination.ts`).
8. **Danger.** Unexplored places are where walking blind has the most consequence. Whether the avoid options and level rules apply, and
   whether these modes may auto-walk, is not stated.
9. **Data flag.** If targets are picked from the visit history and sent to the site, part of that history leaves the browser outside
   "Sync now". This widens what the site receives and needs the owner's agreement if the design goes that way.
10. **Other worlds.** The Simulacrum has its own map and history; whether the modes apply there is not stated.
11. `docs/shattered-maps/surfaces.md` says an unsure position records nothing; the code stores it as an unsure visit. The doc is stale.
12. Not looked at: the walker (`route/routeWalker.ts`), the quest walk bridge, and the mobile route code beyond its file list.

## Out of scope

The item does not ask for: changing the map data or fixing confused areas, submitting discoveries to the site, new mapping of unmapped
rooms, a change to what fog of war draws, or Copilot's explorer.

Mobile is taken as a later port, following the owner's standing rule to finish the web client first.

## Related items

- `.ai-plans-completed/2026-12-05_goal-route-navigation-on-the-map/` (the router)
- `.ai-plans/active/2026-12-19_route-to-continents-areas-and-subzones/`
- `.ai-plans/active/2026-12-17_router-explains-blocked-routes-and-neighbouring-zone-gates/`
- `.ai-plans/active/2026-12-17_mobile-goal-route-navigation-on-the-map/`
- `.ai-plans/proposed/2026-08-13_game-client-world-mapping/`
- `docs/shattered-maps/discovery.md` (telling a known room from the edge of an unmapped area)

## Decisions for the human

Answered by the owner on 2026-12-19:

| Question | Answer | What it brings into scope |
|---|---|---|
| How far a mode looks | The player picks the range (area, continent or world) | All three ranges, including finding unvisited places far away (risk 1) |
| What counts as "Not well defined" | Conflicting exits, unknown-target exits, lookalike rooms, rooms never walked | Four signals. Rooms never walked alone are 21,191 of 24,441, so most of the map qualifies and an order of preference is needed |
| What "Far reaches" means | Mapped edge exits, and also places known to exist with no rooms mapped | A source of "known to exist" places; the router can lead near such a place, not into it |
| After arriving | Offer the next one: the next target is routed, the player walks or starts the walk | Arrival handling for explore modes, and a way not to offer the same target again |

Unknown added by these answers: which data says a place exists when the map holds no rooms for it. Candidates, not verified: the
site's agent area list, area names in quest text, the discovery area evidence.

**Unknown-target exits are split by surroundings** (answered the same day): a gap inside well-walked rooms is "Not well defined"; one
with nothing walked around it is "Far reaches". The rule that tells the two apart is set in the technical plan.
