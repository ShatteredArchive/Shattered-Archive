# Scope: The map breaks when walking into the base of the Eclipse tower, and recovers further in

Item: item.md · Type: bug · Scoped against: enhancement/routing-questing @ 522b0ef2 · Date: 2026-12-23
Data classification of this work: personal (diagnosis needs the owner's game logs, which hold character names; nothing personal is written into the item) (rules: docs/standards/data-classification.md, DRAFT: the document still says "owner to confirm", and this scope follows it as written)

## What the work is

When the player walks into the base of the Eclipse tower the map "breaks" (what that looks like was not stated), and it recovers a few rooms further in.
No reproduction, log or screenshot has been captured. This scope lists what the fault could reach; it does not diagnose it.

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| `services/shattered-maps-core/src/locate/` (`locator.ts`, `trail.ts`, `variants.ts`, `fingerprint.ts`) | The pure rules that place the player from title, exits, description and the move; the "position lost", "not sure" and "re-anchor over the trail" cases live here | change, if the cause is a rule | `docs/shattered-maps/locating.md:46-90` (rules 1 to 12); 7 test files beside it and the shared `cases.json` |
| `apps/game-client/src/features/worldmap/position/` (`positionService.ts` 269 lines, `roomVariants.ts`, `learnedLinks.ts`, `roomTextBuffer.ts`) | The service that hands each arrival to the session and publishes the answer; what is learned from a sure position | change, if the cause is here | `locating.md:32-44`; 5 test files |
| `apps/game-client/src/features/worldmap/session.ts` | Picks the rooms of the arriving title, runs the locator, chooses the area to show; returns `unmapped` when nothing is found | change, if the cause is the area shown | `session.ts:46,289,307,371` (the `unmapped` statuses) |
| `apps/game-client/src/features/movement/movementTracker.ts` | Raises `shatteredarchive:room-arrival` with the move that led there; a typed command such as `open west` or `enter mirror` is not a compass move | change, if the cause is an arrival with the wrong move | `locating.md:28`, `:123-129`; MAPID-12, MAPID-13 |
| `apps/game-client/src/components/WorldMapWindow.tsx` | What the player sees when the position is lost or not sure (the dots and the window text) | change, if the "break" is how a lost position is shown | `locating.md:109` (What the player sees) |
| Map data for the Eclipse Tower area (the published map the maps service serves; `apps/web-server/src/offline/continents/Arkania/areas.json` lists the area) | The rooms the tower's arrivals are matched against: whether the entrance rooms exist, share a title, or are linked | data fix, if the cause is the data | `areas.json` lists "Eclipse Tower" and "Eclipse Clan Hall"; the 176-room seed `apps/shattered-maps-client/seed_data/mapdoc.json` has none in either area, so the published map, not the seed, is what has to be looked at |
| `apps/shattered-maps-client` and the maps service (where a map correction would be made and published) | A correction to the map goes through the placement tool and the publish step, never a hand edit of a generated file | config / data, if the cause is the data | `docs/shattered-maps/placement-tool.md`; MAPID-16 |
| `route/` (`routeWalker.ts`, `questGuide.ts`) and the quest bot | They read the position; a lost or tentative position stops a walk ("the map is not sure which room you are in") | consumers, unchanged unless the position changes | `locating.md:127-128` |

## Stakeholders

- **The owner** (saw it; supplies the lines and says what "break" looks like; signs off).
- **Players on the Shadow home**, who pass the tower on the way to the clan hall, and anyone using the map or the route guide there.
- **Quest bot users on the Shadow home** (the Quest tool item): their walks go through the tower, so a lost position stops a walk from the route.
- **Map maintainers**, if the fault is in the published map data.
- **Mobile players**, if the fix is in `services/shattered-maps-core/src/locate/`: the phone's generated copy must be kept equal (`scripts/check-locator-parity.mjs`).
- **Docs**: `docs/shattered-maps/locating.md` and `verification.md` if a rule or a finding changes.

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| The owner's game logs of a walk into the tower | Personal | Read, as counts and scrubbed forms only | None stored; reading them needs the owner's go; nothing is quoted with names |
| Room text of the tower (titles, descriptions, exits) | Public (game data) | Read | None |
| Learned links, exit lists and descriptions of the world (`learned2|` rows) | Internal | Read/Write/Store (local) | A fix could stop wrong rows being learned at the entrance; the "forget what the map learned" action exists today |
| The published map for the Eclipse Tower area | Public (game data) | Read, Write if a room or link is corrected | Written only through the placement tool and publish step |
| The player's position and visit record (fog) | Internal | Read/Write/Store | None |

No change moves data to a higher class.

## Inputs for sizing

Not sized: that is for a human. Counted facts:

- Code areas that could hold the cause: 5 (core locate rules, the position service and session, the movement tracker, the map window, the map data); at most 1 of them is expected to hold the cause, which is not known.
- Test files beside them: 7 in `services/shattered-maps-core/src/locate/`, 5 in `worldmap/position/`, 4 `WorldMapWindow*.test.tsx`, 3 `classifyMovement`/`movementTracker*` tests. None name the Eclipse tower (`grep -ri eclipse` in `apps/game-client/src/features/worldmap` and `docs/shattered-maps` found one line, in `verification.md:95`).
- Edge-case classifiers that apply: `world-map-identity.md` MAPID-02 (one candidate shown as certain), MAPID-03 (a rule tuned on average is wrong among look-alikes), MAPID-12 (first room after an action taken as the room it led to), MAPID-13 (a typed exit dropped by a compass-only stage), MAPID-16 (a correction lost at the next rebuild).
- Repos touched: 1 (`ShatteredArchive`); 2 if the locator in the core changes (the phone's generated copy).
- Owner's evidence needed: one walk into the tower with the lines kept (a count job or a scrubbed excerpt), plus a screenshot of the map at the moment it breaks.
- Deploy surface: none for a client fix; a map data correction is published through the maps service (not read in this scope).
- Unknowns: 6.

## Dependencies and order

- A reproduction (or the owner's lines for one walk into the tower) comes first; nothing here can be diagnosed without it.
- The owner's go to read the game logs, per `docs/claude/work-item-workflow.md` and the project rules.
- If the cause is in the core locator, a before and after replay is required by `locating.md:92-94` before a rule changes, and the phone's copy is regenerated.
- Related items that touched the same area: the completed goal-route plan `.ai-plans-completed/2026-12-05_goal-route-navigation-on-the-map` (position locator, Phases 9 to 13) and the active `2026-12-18_map-and-router-for-the-tempest-moonshard-region`; the Quest tool item (`2026-12-23_quest-tool-window-and-shadow-route-fixes`) walks through the tower but does not wait on this fix.

## Risks and unknowns

1. **What the "break" is.** Position lost, a wrong room, the wrong area shown, an empty map, or a route that stops: not stated.
2. **Whether the tower's entrance rooms are on the map at all.** `verification.md:94-95` names Eclipse Tower, Eclipse Tower Gateway and Chamber of Repose as most-viewed rooms the community map lacked; the published map may have added them since, which this scope did not check.
3. **Whether the entrance is a look-alike or a hidden room.** `docs/userscripts/room-hints/hidden-rooms.json` lists "eclipse tower" (2) and "common room of eclipse tower" (7); a hidden room or rooms sharing a title would explain a lost or unsure position that heals when a distinct room is reached (rules 6 and 10 in `locating.md`), but that is a hypothesis.
4. **The entrance is reached by typed commands.** The plugin walks the tower with `open west`, `w`, `u`, `enter mirror` (`questbot.plugin.ts:207`), and a mirror is not a compass move; MAPID-12 and MAPID-13 describe the faults that class of move causes. Whether the owner's walk used those commands is not known.
5. **Whether it is the locator or the data.** A wrong-way walk reported earlier was thought to be the locator and not the pathfinder, unconfirmed (item 2026-12-06).
6. **Seasonal or changed text.** The tower may print a different description at some times; the rules count variants over distinct days (`locating.md:67-71`), so a rare text could sit outside them.

Data-classification flag: none moves data to a higher class; logs stay counted or scrubbed.

## Out of scope

- Any change to the locator rules beyond what the cause needs (a rule change needs the replay, MAPID-03).
- The Quest tool, the Shadow route arrays and the gem stop (the Quest tool item).
- Adding the whole Eclipse Tower area to the map if the area is already published and the fault is elsewhere.
- Reading the owner's logs without the owner's go.

## Decisions recorded (2026-12-23, owner)

1. **Evidence: a one-off log count job.** It counts arrivals with a lost or unsure position by room title in the Eclipse Tower area across past logs, keeping no text. The job does not exist yet; the go to run it over the owner's logs is the owner's to give when it does (same terms as the gate-facts job of the 2026-12-17 item). Consequence recorded: the diagnosis waits on that job, and a screenshot of the broken map from one walk is still welcome beside it.
