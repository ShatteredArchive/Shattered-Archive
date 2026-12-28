# Scope: Let users refine map layouts by drag and drop for continents, areas and subzones, keeping the pregenerated seeds

Item: item.md · Type: proposal · Scoped against: enhancement/routing-questing @ 522b0ef2 · Date: 2026-12-24
Data classification of this work: Internal (a player's own arrangement of rooms is Personal if it is ever tied to an account or synced; see Data touched). Rules: docs/standards/data-classification.md, DRAFT (the file says the owner has not confirmed it).

## What the work is

Users can move rooms (and later whole areas and subzones) on the world map into a layout of their own choosing, on top of the pregenerated seed layout, which stays as the starting point. The owner added on 2026-12-24 that the layout a builder exports from the MUD Builder map (`shattered-room-layout` v1, already built by the item `2026-12-24_mud-builder-add-room-on-map-drag-snap-and-back-button`) is to be importable in the DSL clients, where the coordinates can then be modified. Order chosen by the owner: the web side first, then the phone app.

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| `apps/game-client` world map window | the web DSL client's map: draws the published map, has pan/zoom drag, a per-world player layer; would gain layout import and coordinate editing | change | `src/components/WorldMapWindow.tsx` (1336 lines; pointer drag at lines 649-694 is pan only, DRAG_SLOP at 107), `src/features/worldmap/mine/layeredApi.ts` |
| `apps/game-client` player layer store | IndexedDB layer `layer|<world>` merged over the published areas; the natural place a personal layout overlay would sit | change or new | `src/features/worldmap/mine/.ai-context` (layerStore, layeredApi, shared) |
| `apps/shattered-maps-client` (the Mapper) | already loads and applies a Builder layout to the audited map (`#/` neutral viewer); its classic editor (`#/legacy`, hex and octagon views) has no drag-placement of rooms in the neutral model | change | `src/neutral/layoutApply.ts`, `src/neutral/components/LayoutPanel.tsx`, `src/ClassicApp.tsx:15-29` |
| `services/shattered-maps-core` | the shared renderer (`render.ts`), slicer, layout format reader (`builderLayout.ts`), continent layout, publishing; the renderer reaches the C# page and the phone as a generated bundle | change | `src/builderLayout.ts`, `src/render.ts`, `docs/shattered-maps/surfaces.md` (publish-map-renderer) |
| `shatteredarchive-mobile/dsl-client/features/world-map` (sibling repo) | the phone's world map: a WebView page that inlines the generated renderer and is handed an area as one JSON literal | new in a second step | `html.ts` (601 lines; page script is an array of single-quoted lines), `storage.ts` (keeps ONE area and the renderer script), `.ai-context` |
| DSL repo, C# site and `worldmap2*.js` | the website's world map page and the `/api/world-map/*` the clients read; where a shared (not per-device) layout or a synced personal layout would have to live | not decided | `docs/shattered-maps/surfaces.md` (C# page table), `world-map-api.md` |
| Docs | developer: `docs/shattered-maps/surfaces.md`, `builder-layout.md`, `app.md`, `world-map-api.md`; user: `docs/shattered-maps/user-guide.md`; game-client and mobile `.ai-context` files | change | listed paths exist |

## Stakeholders

- **Players** of the web client and the phone app: they see and edit the map. Audience of the user guide.
- **Builders**: they export the layout this work imports.
- **The owner**: publishes the served map (nothing is published until the owner says so) and decides what the world looks like for everyone.
- **Consuming surfaces**: the C# website page, the web game-client window, the Mapper, the phone. All share one renderer; a renderer change reaches them through `scripts/publish-map-renderer.mjs`.
- **The DSL repository and the mobile repository** (separate repos): needed if a bundle is republished or the phone is changed.
- **Ops/deploy**: the Mapper and the game client are containers on the dev stack; nothing here touches production compose.

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| Layout file (room numbers and cell positions) | Internal | Read (import), Write (export) | The file already exists; the clients would now read it |
| A player's personal arrangement (room positions over the seed) | Internal on the device; Personal if synced against an account | Store | New. Where it is stored and whether it ever leaves the device is a decision below |
| The published map (rooms, coordinates) | Public | Read | Unchanged unless the owner publishes a shared layout |
| The seed layout | Public | Read | Must stay intact (the item's constraint) |

## Inputs for sizing

Not sized: that is for a human. Facts counted:

- Repos touched: ShatteredArchive for the web side (3 packages: `apps/game-client`, `apps/shattered-maps-client`, `services/shattered-maps-core`); a second step touches `shatteredarchive-mobile`; a shared or synced layout would also touch the DSL repository. That is 1 to 3 repos.
- World-map test files: 23 in the game client (`features/worldmap/*.test.*`, `mine/*.test.*`, `components/WorldMapWindow*.test.tsx`: 4 window test files) and 17 in the phone app (`features/world-map/__tests__`). Count by `ls`.
- The game client's world-map code mentions `vnum` in 0 files (`grep -rln vnum`); so does the phone's world-map folder. The core schema declares `vnum?` optional on `Room` (`schema.ts:186`).
- One generated renderer bundle is shared by the C# page and the phone; the phone also keeps an older stored renderer for offline use (`html.ts` must keep working with it, `.ai-context`).
- Docs that exist: 4 developer docs under `docs/shattered-maps/` named above, 1 user guide. A developer doc for the game client's world map as its own file was not found in `docs/features/` (that folder was not listed); where the phone's map is documented is not confirmed (`.ai-context` points to `docs/features/world-map.md`).
- Uncommitted work by the owner exists in the phone repo's `features/world-map` (`position/session.ts`, `positionApi.ts`, `locate/schema.ts` and a test show modified in `git status`) and the same branch name, `enhancement/routing-questing`, is in use in both repos.
- Existing related plan items: `2026-11-19_realistic-world-and-continent-maps` (active, Phases 3 and 4 re-planned open), `2026-12-24_map-themes-with-2d-2-5d-and-3d-renderers` (proposed; same renderer), the Builder item (active, owner sign-off pending).

## Dependencies and order

1. The Builder item's layout format and the core reader exist and are tested; they are the input. Its owner sign-off is still open.
2. The web side first (owner's order). Within it, the shared renderer needs a way to draw and to let a room be moved; the renderer is shared, so it reaches the C# page and the phone only on republish.
3. The phone follows the web side (rule: finish web before porting, `docs/standards/edge-cases/web-to-app-port.md`).
4. A shared layout for everybody, or a layout that follows a player across devices, needs a server home that does not exist in this repository (C# site, DSL repo).

## Risks and unknowns

- **Room numbers do not reach the clients.** A Builder layout names rooms by game room number. The core matches on `vnum` before publishing, but no code in the game client's or the phone's world-map folder reads a `vnum`, and the map's own identity is a random room id (`schema.ts:8-9`). Whether the served room payload carries the room number was not determined (the API doc's room shape was not read to the field list). If it does not, an import in a client has nothing to match against.
- **Worlds.** A Builder area belongs to the Simulacrum (`sandbox`). The DSL (production game) rooms are a different world and no room of one is a room of the other (`docs/shattered-maps/worlds.md`). That doc says the Simulacrum exists only on the owner's machine, while the owner's note of 2026-12-13 says the Simulacrum is live in production; the doc may be out of date. "DSL clients" and "import a Builder layout" therefore may name two different worlds; which map a Builder layout applies to in the clients is unconfirmed.
- Two ideas are mixed in the item: (a) users refining the DSL world's layout of areas, subzones and rooms, and (b) a Builder layout imported in a client. They may share the editing surface but not the data.
- Moving a room on a floor changes what the renderer treats as a clean link or a chip (`classifyLink`, `continent-layout.md`): the picture can read worse after a user's move.
- The phone stores only one area and the renderer script for offline use and skips an area over about 1.5 MB (`.ai-context`); a layout overlay must fit that, and an older stored renderer must tolerate it.
- A personal layout on the device is lost with the device unless synced; the existing cloud backup carries room ids only and its document shape and caps belong to the C# site (`worldmap/.ai-context`, sync/backup.ts).
- Seed regeneration: how a user's layout meets a seed that changes (rooms added, moved, merged) is not decided.
- Data classification file is a DRAFT.

## Out of scope

- Themes and 2D/2.5D/3D rendering (the separate proposed item).
- The Builder's own map (done in the Builder item).
- Changing the pregenerated seeds or the pipeline that makes them.
- Publishing anything to the served map: that is the owner's step.
- The Simulacrum's game server or `merc-mud`.

## Decisions recorded (owner, 2026-12-24)

1. **Worlds.** A layout belongs to a world, and worlds are kept apart by the folder structure or other split the C# project already respects. The plan must find that split (the DSL repo's `wwwroot/data/world-map` layout and the site's per-world route, `worlds.md`) and follow it; no new world mechanism and no world picker in production.
2. **Storage: owner-published shared layout.** The arrangement is not a per-device preference. It is made in an editing tool, goes through the owner's publish step, and the web and mobile clients render the published result. This moves the DSL clients' share of the work from "edit in the client" to "render what was published" (and import in the editing tool); a client-side editor is not asked for.
3. **What can be arranged: every level.** The world and continent view (areas), the area view (subzones) and the rooms. The goal is to modify how each level renders in the web and mobile clients.
4. **Identifiers.** `vnum` is optional, and the existing Shattered Archive map already carries identifiers for everything (room, subzone, area, continent ids). A layout is keyed by those ids; a Builder layout's room numbers are only the bridge from the Builder's file into them.

Effect on the sections above: the "Affected areas" rows for the game client and the phone become renderers of published coordinates, the Mapper becomes the editing surface, and the open unknowns shrink to: where the C# site keeps per-world data, how a layout for areas and subzones is stored in the map model (the current model has an area `placement` and per-room coordinates), and what the existing publish step needs to carry it.

## Decisions for the human (answered above; kept for the record)

1. **Which world a Builder layout is for in the clients.**
   - Simulacrum map only: the match is on room numbers, which Builder areas have; the DSL world gets personal edits only.
   - Both worlds, with the match by room title or id instead: needs a matching rule that does not exist yet.
2. **Where a user's layout lives.**
   - On the device only (IndexedDB on the web, AsyncStorage on the phone): nothing leaves the device, lost with it.
   - Synced with the account: survives devices, but is Personal data and needs a C# endpoint in the DSL repository.
   - A shared layout the owner publishes: everybody sees it; follows the existing "owner publishes" rule.
3. **What can be moved in the first step.** Rooms within a floor only; or also whole subzones and areas on the continent view. The item names areas and subzones.
4. **Whether the room numbers must be added to the served map** (if they are not there), which changes the published payload and the C# site.
