# Scope: World map extensions, round 2

Item: item.md · Type: proposal · Scoped against: release/dev @ a2d812d (ShatteredArchive), main @ 9407cfab (DSL), 3343d8f (shatteredarchive-mobile) · Date: 2026-11-27
Data classification of this work: personal (rules: docs/standards/data-classification.md, DRAFT)

Paths prefixed `DSL:` or `mobile:` are in those sibling repos. Item numbers are the ones in `item.md`.

## What the work is

The 23 changes the owner listed for the world map, plus a final pass that audits every room against the game logs and keeps a local-only
history of room descriptions. Item 23 was extended on 2026-11-27: use recently visited rooms and movement inputs to decide which room the
player is in, and show confidence by the size of the dot. The owner is open to further accuracy ideas.

## Current state, item by item

Checked in code and data this session. "Not present" means the search for it found nothing; no item was reproduced in a browser or on a phone.

| # | Item | State found | Evidence |
|---|---|---|---|
| 1 | Production publish | **Appears done in the repo**: manifest published 2026-11-14, 391 area files tracked, a build check requires them. What production serves was not checked | `DSL:Server/Server.Web.Public/wwwroot/data/world-map/manifest.json`, `DSL:Server/scripts/verify-prod-output.mjs:1-13` |
| 2 | Floor does not follow the player | Likely causes, not reproduced: a hand-picked floor stays until the area changes or Reset view; with several matches the floor of the first is used | `apps/game-client/src/components/WorldMapWindow.tsx:229,246,449-452,505`; `features/worldmap/session.ts:83` |
| 3 | Off-zone links | Chip with a fixed `→` glyph for every direction; no destination area or zone name drawn | `services/shattered-maps-core/src/render.ts:569-579` |
| 4 | Default zoom | A newly opened area starts at scale 1 on all three surfaces | `features/worldmap/viewport.ts:86-91`; `DSL:wwwroot/js/maps/worldmap2-page.js:345`; `mobile:dsl-client/features/world-map/html.ts:160` |
| 5 | Umbrus Caelum | Not in the published map. A room of that title is in 37 game-server log files (2026-04-25 to today); about 75 off-map room titles connect to it (rough count). Not in the server's public area list; a clan board topic names it. No match in the legacy map seed searched | `archive_areas` (no match among 491 areas); log replay below |
| 6 | Legend icon | Game client has no legend button. Website has a legend block, phone has a Key button | `WorldMapWindow.tsx:655-710`; `DSL:Views/Maps/WorldMapV2.cshtml:51`; `mobile:html.ts:44` |
| 7 | Larger loopback loops | An exit back into the same room is classed as a "twist" and shown as a chip; 612 such links are published | `render.ts:220-230` |
| 8 | Tangle tutorial card and reset | Not present on any surface | search for "tutorial" in the three map pages |
| 9 | Help / info indicator | Game client has one (`HelpInfoButton`, `MapHelp`). None found on the website page | `WorldMapWindow.tsx:576`; `WorldMapV2.cshtml` |
| 10 | Nicer border | Each surface has a plain 1px border today. Which surface is meant is not stated | `WorldMapWindow.module.scss:17`; `DSL:wwwroot/css/worldmap2.css:109` |
| 11 | Dark theme and scrollbar | Website CSS already sets dark scheme and scrollbar colours; the game window has a `color-scheme: light` surface. Needs a visual check | `worldmap2.css:113-143`; `WorldMapWindow.module.scss:100` |
| 12 | Show a few tiles of the next area | Not present; only the chip | `render.ts:569-579` |
| 13 | Second click clears highlight | A second click selects again on the website and phone; the game client has no tile highlight from a click, only status text | `worldmap2-page.js:765-766`; `html.ts:179-182`; `WorldMapWindow.tsx:506-508` |
| 14 | Room description popup with ANSI colour | No popup. Website and phone show the description in a side/inline panel; game client shows title and exits only. **The published descriptions hold no colour codes** (0 of 24,033) | map data count; `html.ts:183-186` |
| 15 | Other floors not shadowed on C# | The website and phone call the renderer without `ghosts`; the game client passes it | `worldmap2-page.js:340`; `html.ts:155`; `WorldMapWindow.tsx:258` |
| 16 | Browse other areas in game client | Not present (the window follows the player and off-area exits only) | `WorldMapWindow.tsx:460-494` |
| 17 | Alphabetize lists | Manifest order is not alphabetical (continents, and areas in 7 continents); website and phone show that order | `manifest.json`; `worldmap2-page.js:165-182`; `mobile:components/world-map/WorldMapScreen.tsx:311-313` |
| 18 | Zone selection tool | Website has continent and area dropdowns; game client has none. What else "zone selection" means is not stated | `WorldMapV2.cshtml:18-27` |
| 19 | Map link on directions page | Not present on the website or phone directions screens | `DSL:Views/Directions/`; `mobile:dsl-client/app/(tabs)/directions.tsx` |
| 20 | Door and lock icons | **The map schema has no door field** and the published links carry none. The legacy mapper draws door glyphs; its seed data holds 6 door entries | `services/shattered-maps-core/src/schema.ts:212-231`; `src/import/merc.ts:14,96`; `DslMapper/game-mapping/src/render/svgExport.ts:275-290,504-512` |
| 21 | Smaller dot | Radius is a third of the tile width | `viewport.ts:108-117` |
| 22 | No processing when map not loaded | The window's own listener exists only while open, **but fog-of-war recording places the player on every room whether or not the map is open**, by an earlier owner request; this can also call the site | `features/worldmap/fog/visitRecorder.ts:3-6,34-51`; `pages/MainContainer.tsx:168-172` |
| 23 | Which room am I in | Title + exit set, title only as fallback; last area first, then site search of at most 4 areas. No memory of previous room or movement. Same dot on every match | `session.ts:58-63,92-142`; `WorldMapWindow.tsx:339-351` |
| End | Log audit and description history | The existing log walk verifies exits and links, not descriptions. The schema's room history records create/merge/split only | `services/shattered-maps-core/scripts/build-audited.mjs:1-14`; `schema.ts:149-157` |

## Item 23: what the recent play logs show

A throwaway replay of the 15 game-server log files of the last 7 days against the published map (counts only were produced).

| Measure | Value |
|---|---|
| Room arrivals inferred | 13,547 |
| ... that match at least one published room | 12,648 (899 not on the map) |
| ... with a typed movement command / without one | 12,254 / 1,293 |
| Matched arrivals where no room had the same exit set (title-only fallback) | 1,811 |
| Movement failures seen | 350 |
| Darkness room views skipped | 509 |

| Candidates per matched arrival | Today's rule (approximated) | Following map links from the previous candidates |
|---|---|---|
| 1 | 7,463 (59%) | 11,842 (94%) |
| 2-3 | 2,982 | 397 |
| 4-10 | 1,391 | 199 |
| 11 or more | 812 | 210 |

Link following found nothing reachable 1,383 times and fell back to today's rule.

**Limits of these numbers.** One candidate is not proof it is the right room: neither the logs nor the map hold room numbers, so correctness
was not measured. Arrivals are inferred (a repeated room view with a move waiting counts as a move). The replay does not apply the app's
"more than 4 areas = ambiguous" rule, and covers all play in those files, not only leveling.

**What the published map offers** (24,358 rooms, 391 areas):

| Signal | Finding |
|---|---|
| Same title as another room of the same area | 16,730 rooms |
| ... and same exit directions | 9,899 rooms |
| ... and same sector | 9,899 rooms: **sector separates none of them** (only 8,055 rooms have one). item.md suggestion 2 has no value inside an area |
| ... and same description | 7,169 rooms: description separates about 2,700, but not the rest |
| Links by state | 1,884 confirmed, 74,792 candidate (never walk-verified), 563 unknown target, 49 conflict |

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| `apps/game-client` map window and `features/worldmap/` | Items 2, 4, 6, 8, 10, 11, 13, 14, 16, 18, 21, 22, 23 | change / new | `WorldMapWindow.tsx`, `session.ts`, `viewport.ts`, `settings.ts`, `fog/`, `mine/` |
| `apps/game-client` movement tracker | Source of movement inputs for 23 (already emits succeeded / failed) | consumer | `features/movement/movementTracker.ts:180-206` |
| `services/shattered-maps-core` | Shared renderer and schema: 3, 7, 12, 15, 20, audit and history | change | `render.ts`, `schema.ts`, `scripts/` |
| `apps/shattered-maps-client` | Also uses the renderer | consumer | `src/neutral/components/SliceView.tsx` |
| `apps/copilot-server` log replay | Existing log walk for audit and for measuring 23 | change / reuse | `src/world/traceCli.ts`, `replay.ts` |
| `scripts/publish-map-renderer.mjs` | Renderer changes reach the website only through it | config | file header |
| `DSL:Server.Web.Public` | Map page, CSS, renderer bundle, directions pages, published data: 1, 3, 4, 8-15, 17-20, history (local) | change | `Views/Maps/WorldMapV2.cshtml`, `wwwroot/js/maps/`, `wwwroot/css/worldmap2.css`, `Views/Directions/` |
| `DSL:Server.Dsl` world-map API and compose files | Door data, description history, local-only routes | change / config | `AgentApi/WorldMapApi.cs`, `Server/docker-compose*.yml` |
| `mobile:dsl-client` | Phone map and directions: 3, 4, 12-15, 17, 19, 20 | change | `features/world-map/`, `components/world-map/`, `app/(tabs)/directions.tsx` |

`apps/mud-builder-client` has its own map component (`src/features/map/WorldMap.tsx`) and was not examined.

## Stakeholders

- **Players:** game client, website and phone map users; map help text and user guide change with behaviour.
- **Owner:** curates and publishes the map, owns production deploys, mobile builds, and the logs.
- **Clans:** publishing a clan area (item 5) or history built from logs may expose things they treat as private.
- **Map data authors:** the community map is credited on screen; door or description changes alter their data.
- **Related work:** the active realistic-maps plan shares the renderer and continent pictures.
- **Docs:** `docs/shattered-maps/` (developer and `user-guide.md`), `components/MapHelp.tsx`, `mobile:docs/features/world-map.md`. The current dot behaviour is described at `user-guide.md:143` and `MapHelp.tsx:27-31`.

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| Published map (titles, exits, descriptions) | Public | Read, Write | Door state, area names on links, possibly Umbrus Caelum added |
| Owner's game-server logs | Personal | Read | Read by audit and measurement; must stay local |
| Room descriptions taken from logs | Personal until scrubbed (observed descriptions can hold player names: `DSL:Views/Library/ViewRoom.cshtml:5`) | Write, Store | **New**: history stored; publishing any of it raises exposure |
| Recent rooms and movement inputs (item 23) | Personal | Read, possibly Store | Today a browser trail and visit list exist; new storage depends on design |
| Visited room ids (fog of war, cloud backup) | Personal | Write, Send (on "Sync now") | A confident but wrong guess from item 23 would record a false visit and could be backed up |
| Tutorial-seen flag (item 8) | Internal | Store | New browser/app setting |

## Inputs for sizing

Not sized: that is for a human.

- Listed items: 23, plus the audit and history step. Repos touched: 3 (ShatteredArchive, DSL, shatteredarchive-mobile).
- Tracked files matching `world-?map|worldmap|shattered-?maps` (`git ls-files`, images, published data and plans excluded): 256 / 50 / 12.
- Test files among map paths: 61 / 1 / 4 (the DSL count misses tests not named for the map).
- Surfaces with their own map page code: 3 (game client, website, phone). Renderer consumers: 4 (those three and the Mapper).
- Schema changes implied: doors (20), description history (audit). Possibly destination area names (3) and neighbouring rooms (12).
- Data runs implied: Umbrus Caelum import (5), whole-log audit (end step), republish.
- Persisted keys implied: tutorial state (8); possibly recent-room history (23).
- Deploy artifacts: game-client image, DSL web image, renderer bundle and hash, published map data, mobile build.

## Dependencies and order

- 22 and 23 must be settled together: recent history needs rooms processed while the window is closed.
- 23 before or with 2: a wrong floor can come from the first of several matches.
- 23 and 21 share the dot's size range; 23's confidence also decides what fog of war records.
- 20 needs a source of door data before any icon work.
- 3, 7, 12, 15, 20 change the shared renderer, then need the bundle published to the DSL repo.
- The realistic-maps plan (`.ai-plans/active/2026-11-19_realistic-world-and-continent-maps`) has unticked phases in the same code.
- Outside this repo: production publish and deploy, and mobile builds, are the owner's.

## Risks and unknowns

1. Which surface each of items 4, 6, 8-11, 13, 16, 18, 21 means is mostly not stated.
2. Where door and lock state could come from. Logs show "… is closed." lines (93 in a week) and 2 "It's locked" lines, only when bumped into. The terminal exit line colours some directions differently; what that means was not determined.
3. Whether closed or hidden doors drop out of the `game:room-data` exit list.
4. What the game prints for recall, flee, portals and following; 1,293 arrivals had no typed move.
5. Whether room descriptions are printed often enough (brief mode) to be used as a signal.
6. `session.observe` is shared and called by both the fog recorder and the window for one arrival; a position tracker that keeps state could count a move twice.
7. Correctness of any confidence figure has no ground truth yet; a tight dot on the wrong room is the worst outcome.
8. Umbrus Caelum may be a clan or secret area; publishing it may not be wanted.
9. History built from logs can carry player names; it must not reach the production build or public API.
10. Whether directions-page area names match map area names (391 map areas, 491 in the server list).
11. Item 3 needs the destination's area name, which a one-area slice does not carry.
12. Item 11's "scroll bar" and item 2 were not looked at in a browser.
13. `apps/mud-builder-client`'s map and the DSL repo's old `WorldBuilder.Client/worldmap` were not examined.

## Out of scope

- New mapping from scratch or personal auto-mapping (`.ai-plans/proposed/2026-08-13_game-client-world-mapping`).
- Continent and world picture shapes (the realistic-maps plan).
- Production deploys.
- A player position dot on the website or phone: neither shows one today and the item does not ask.
- Copilot navigation behaviour.

## Decisions for the human (answered by the owner, 2026-11-27)

1. **Plan split:** one plan for all items, including the audit and history step.
2. **Item 22:** keep light tracking while the map is closed. Position following continues cheaply so fog and recent-room history stay correct; drawing and avoidable site requests stop.
3. **Umbrus Caelum:** publish for everyone. Risk 8 is accepted. Room descriptions still must not carry player names (risk 9).
4. **Surfaces:** an item that names no surface applies to every one of the three maps that lacks it.

# Items 24-26: room search and looking around (scoped 2026-11-27)

Added to this item after items 1-23 were planned. Scoped against `release/dev` @ `a2d812d` (ShatteredArchive, with this item's own work
uncommitted), `main` @ `9407cfab` (DSL), `main` @ `206e63f` (shatteredarchive-mobile). Data classification unchanged: personal.

Paths starting `web:` are under `apps/game-client/src/`; `mobile:` under `shatteredarchive-mobile/dsl-client/`; `site:` under
`DSL/Server/`.

## What the work is (24-26)

Find a room by name and see which areas have a room of that name; look around any continent or area from a text list or a layout picture,
and return quickly to where you are. The owner's decision: build what is missing and rework the existing browsing so the text list and the
layout view flip the same way on the website, the web client and the phone.

## Current state (24-26)

- **Search (24):** `GET /api/world-map/search` matches part of a room title, case-insensitive, 2-100 characters, 25 results by default
  and 100 at most; each result has the room, its title, area and subzone, but no continent (`site:Server.Dsl/AgentApi/WorldMapApi.cs:29-32,463-485`).
  The web client calls it only to place the player (`web:features/worldmap/api.ts:320-321`). No screen on any surface offers it.
- **Text lists (25, 26):** by continent on all three (`web:components/MapAreaPicker.tsx`, the website's "Find an area" panel in
  `site:Server.Web.Public/Views/Maps/WorldMapV2.cshtml:42-47`, `mobile:components/world-map/WorldMapScreen.tsx`).
- **Continent picture (26):** the shared renderer draws it (`services/shattered-maps-core/src/render.ts:457-512`). The website
  (`wwwroot/js/maps/worldmap2-page.js:324-339`) and phone (`mobile:features/world-map/html.ts:243,327`) use it. The web client does not:
  its index type carries no area placement or links between areas (`web:features/worldmap/api.ts:20-21`).
- **Reset view (25):** the web client has it (`web:components/WorldMapWindow.tsx:757`). The phone map does not follow the player, so it has
  nothing to return to. The website has no player position.

This replaces the line under *Out of scope* above that a player position on the phone is not asked for: item 25 needs it.

## Affected areas (24-26)

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| Site world-map API | Search results may need the continent | change or none | `site:Server.Dsl/AgentApi/WorldMapApi.cs:463-485`, `Controllers/WorldMapControllerBase.cs:67-72` |
| Website map page | Room search, list and picture switch | change | `site:Server.Web.Public/Views/Maps/WorldMapV2.cshtml`, `wwwroot/js/maps/worldmap2-page.js`, `worldmap2-picker.js` |
| Web client map window | Room search, continent picture, list and picture switch | new and change | `web:components/WorldMapWindow.tsx`, `MapAreaPicker.tsx`, `features/worldmap/api.ts` |
| Phone map | Room search, switch, follow the player, reset view | new and change | `mobile:components/world-map/WorldMapScreen.tsx`, `features/world-map/{api,html,storage}.ts` |
| Phone position | The web's position service has no phone counterpart; a movement tracker exists | new | `web:features/worldmap/position/positionService.ts`, `mobile:features/movement/movement-tracker.ts` |
| Docs and help | All three surfaces | change | `docs/shattered-maps/`, `web:components/MapHelp.tsx`, `mobile:docs/features/world-map.md` |

## Stakeholders (24-26)

Players on the website, web client and phone; the owner (decisions, production publish and deploy, app release); the realistic-maps work,
which changes the same continent pictures.

## Data touched (24-26)

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| Published map titles and layout | Public | Read | None |
| Search text typed by the player | Internal | Send | New: typed text goes to the site as a query parameter, so it can appear in web server access logs |
| Player's current room (phone) | Personal (gameplay) | Read, may Store on the device | New on the phone |
| Visited rooms and hand-added rooms | Personal | Read | Depends on the fog decision below |

## Inputs for sizing (24-26)

Not sized: that is for a human.

- Surfaces: 3 (website, web client, phone). Repositories: 3.
- Endpoints: 1 existing (search), none required to be new.
- New screens or panels: room search on 3 surfaces; continent picture in the web client; list and picture switch on 3.
- Existing tests in the area: web `WorldMapWindow.test.tsx`, `MapPanels.test.tsx`, `api.test.ts`; phone `WorldMapScreen-test.tsx`,
  `api-test.ts`, `html-test.ts`; site `WorldMapApiTests.cs` and the website page's `node:test` files.
- Unknowns listed below: 5.

## Dependencies and order (24-26)

- Items 1-23: Phases 13 and 14 of the tech plan are not ticked, and the work is uncommitted in the same files.
- `2026-11-19_realistic-world-and-continent-maps` is active with its later phases not ticked; it changes how continent pictures look and
  adds a world picture.
- Phone: following the player comes before reset view.

## Risks and unknowns (24-26)

Risks:

- Search can reveal rooms that fog of war hides.
- The phone map is a separate tab from the play screen, so following the player there must not depend on the tab being open.
- Rebuilding existing browsing (the redo) changes behaviour that the owner has not yet signed off.

Unknowns:

1. How a continent picture behaves at the web client window's smallest size.
2. Whether hand-added rooms should appear in search results.
3. How well a phone position service performs while the map tab is closed (item 22's light tracking was built for the web only).
4. Whether common titles exceed the 100-result limit.
5. Whether the phone keeps the search and continent pictures usable offline.

## Out of scope (24-26)

Walking to a found room or building directions to it; searching descriptions, mobs or items; drawing new continent shapes (the
realistic-maps item); production deploy.

## Decisions for the human (24-26)

Answered by the owner on 2026-11-27:

| # | Question | Decision |
|---|---|---|
| 1 | What "interactive mode" shows | **The continent picture**: areas as boxes on their continent, each opening its room map. |
| 2 | Fog of war with search and browsing | In the owner's words: "Follow fog of war setting by default, but allow a 'peek through the fog' style feature that allows the user to manually navigate the map in interactive mode to peek at what is around. These rooms are not recorded as visited, they do not lift the fog of war, they remain unvisited by the user." |
| 3 | Phone position for reset view | **Full tracking, like the web client**: a you-are-here dot that follows, confidence sizing, and Reset view back to it. |
| 4 | Reset view on the website | **Back to start**: return to the area viewed before the player went looking. |

Scope added by these answers:

- **Peek through the fog** is a new, deliberate action in interactive mode. It shows what fog hides while the player looks around. It
  records no visit and changes no fog state; the rooms are still unvisited afterwards.
- **Phone position tracking** with confidence sizing is a port of the web client's position service (items 22 and 23 behaviour).

| 5 | Does peeking apply to search | **Map only.** Search stays limited to visited rooms while fog is on. |
| 6 | Fog on the phone (the phone had none) | **Add fog to the phone**: fog of war, visit recording and its backup are ported, then peek is added to both clients. |

**Correction to the current state above:** fog of war and visit recording exist only in the web client (`web:features/worldmap/fog/`). A
search for `fog` and `visit` in the phone app finds no map code, and the website page has none.

Added by decision 6:

- Phone: visit recording (it depends on the phone position tracking of decision 3), the fog setting, drawing with fog, visit backup to the
  account and restore.
- Data: visited rooms become stored on the phone and sent to the account backup. Personal (gameplay); the web client already does both.
- The website keeps no fog: it records no visits and has nothing to hide.
