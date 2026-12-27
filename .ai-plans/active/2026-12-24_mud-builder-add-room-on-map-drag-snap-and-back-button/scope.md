# Scope: MUD Builder area map: add a room on the map, drag it into place and link it, snap to grid, and a back button to the same map spot

Item: item.md · Type: proposal · Scoped against: enhancement/routing-questing @ 522b0ef2 · Date: 2026-12-24
Data classification of this work: internal (rules: docs/standards/data-classification.md, DRAFT: owner has not confirmed it)

## What the work is

On the MUD Builder's Map tab (area mode), a builder can add a room, drag it to a place on the map and link it there, with a snap to grid so
rooms line up the way the map already orders them. After a double click on a room opens the room editor, a back button returns the builder
to the same spot on the map. Requested as a feature on the area builder; the item records two parts as "probably" (snap to grid, back button).

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| `apps/mud-builder-client/src/features/map/MapPage.tsx` (1225 lines) | The Map tab. Holds the pan/zoom view box, the "Edit exits" mode (drag a room onto another to add an exit), the staged-ops list, the save pipeline, and the open-room action | change | `MapPage.tsx:100` (view state), `:215-224` (exit drag), `:240` and `:492` (open room), `:723` (staged `ops`), `:869-872` (`applyOps`) |
| `apps/mud-builder-client/src/features/map/layout.ts` | Pure BFS layout: a room's grid cell is computed from the exits' compass directions, not stored | change or new rule | `layout.ts:5-14`, `:35-46` (direction deltas); deterministic from the lowest vnum |
| `apps/mud-builder-client/src/features/map/exit-edit.ts` | Staged exit operations (`addExit`, `updateExit`, `removeExit`) applied to the in-memory area model; `inferDirection` picks a door from two cells | change (a room-add op would sit beside them) | `exit-edit.ts:23` (`ExitOp`), `:131` (`applyOps`), `:169` (`inferDirection`) |
| `apps/mud-builder-client/src/App.tsx` | Section switching by one `section` state; a map room open sets `roomsTarget` and switches to the Rooms tab, so `MapPage` unmounts and loses its view and selected area | change | `App.tsx:61`, `:166-173` |
| `apps/mud-builder-client/src/features/areas/model-ops.ts` and `AreasPage.tsx` | Existing "add room" on the Areas tab: `nextFreeVnum` (null when the declared vnum range is full), `newRoomTemplate`, `addRoom` | reuse or change | `AreasPage.tsx:59-69`; `model-ops.ts:41`, `:88`, `:314` |
| `services/merc-area/src/types.ts` | `Room` has no coordinate field; `.are` files are parsed and emitted with order preserved. Per Decision 1 the `.are` format is not changed | none (checked, stays as is) | `types.ts:231-246` |
| `apps/mud-builder-server/src/routes/areas.ts` and `map.ts` | Area read/save (`PUT` with conditional `baseHash`, 409 on a stale hash) and the map projection the client lays out; a likely home for a server-side overlay (Unknown 8) | change or new, depending on Unknown 8 | `areas.ts:131-178`, `map.ts` |
| `apps/mud-builder-client/src/features/map/map.css` | Styles for the map and edit mode | change | 444 lines |
| `docs/mud-builder/README.md` | Developer/user doc section "Map exit editor: drag-to-connect, edit, and delete (Phase 14b)" | change | `README.md:698` |

## Stakeholders

- Area builders using the MUD Builder (the requesters and users of the feature).
- The owner, who sets the request's priority and owns the MUD Builder and the `.are` file format decisions.
- The MUD Builder server (`apps/mud-builder-server`) and `services/merc-area`, which parse and emit the area files the game loads, if the work needs to persist a position.
- The game server and any tool reading `.are` files, if the file format changes.
- Documentation: `docs/mud-builder/` (developer doc exists; the end-user audience is builders and admins).
- Before touching MUD Builder, merc-area or merc-mud files, the repo-split and clean-room note in memory applies (a dirty-files list); the plan must read it.

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| Area files (rooms, exits, vnums) | Internal | Read and write through the existing save endpoint | A new room and a new exit are written by the same path as today |
| A room's map position (overlay, not in the `.are` file) | Internal | Store | New data: no store holds it today. Where it lives is Unknown 8 |
| View state for the back button (pan, zoom, area, selected room) | Internal | Held in the browser session | New; kept in memory or session storage depending on Decision 3 |
| Builder identity / roles on save | Personal or Restricted (session) | Read by the existing auth | No change expected |

No Personal or Restricted data is added by the request. Nothing is logged.

## Inputs for sizing

Not sized: that is for a human. Countable facts:

- Packages touched at minimum: 1 (`mud-builder-client`); 2 if the overlay is stored on the server (`+ mud-builder-server`). `services/merc-area` is not touched (Decision 1). Sibling repos: 0 found.
- Existing test files in the map area: 5 (`MapPage.test.tsx` 772 lines, `WorldMap.test.tsx`, `exit-edit.test.ts`, `layout.test.ts`; server `routes/map.test.ts`); `model-ops.test.ts` covers the add-room helpers.
- `MapPage.tsx` already has 8 test `describe` blocks for view, spawn overlay, live toggle and edit mode.
- Existing add-room code to reuse: 1 path (Areas tab, `AreasPage.tsx:59`).
- Map-tab folder has `.annotated` but no `.ai-context`; indexes for any touched folder need an update.
- Unknowns listed below: 9.
- Migration or backfill: none implied; the overlay is optional per room and the BFS layout remains the fallback.

## Dependencies and order

- Room creation needs a free vnum in the area's declared range (`nextFreeVnum` returns null when full); the Map tab has no way today to extend the range.
- Dragging a staged room needs the Map tab's edit mode (staged ops, preview, save, conflict check by `baseHash`) to stay the single save path.
- The back button depends on how the room editor is reached (see Decision 3); the Rooms tab is a separate section of the same `App`.
- The proposal `2026-12-24_user-refinable-map-layouts-for-areas-and-subzones` is about user-refinable layouts on other maps; it shares the idea of placing rooms but is a different app. No ordering required, but a stored-position decision should be made once for both if they will share it.

## Risks and unknowns

1. Where a dragged position lives: the layout is computed from exits and the `Room` type has no coordinate. If the room is placed only to pick a door direction (`inferDirection`), nothing is stored and a reload recomputes the cell; if the builder expects the room to stay where they dropped it, a stored position is needed. Not determined.
2. "Snap to grid": the current layout uses integer cells, so a grid exists in the layout, but whether a snapped drop must match the cell a BFS reload would give was not tested. A drop that disagrees with what the BFS computes would move after save.
3. A new room with no exit is a separate component in the layout (components are stacked below one another); how a placed-but-unlinked room is shown was not checked.
4. A room placed on a cell with no compass relation to its neighbours (a cell not adjacent to the room it links to) cannot be expressed as an exit direction; up and down are ring-placed with no compass delta (`layout.ts:40-41`).
5. Vnum range exhaustion: the add action must handle `nextFreeVnum` null the way the Areas tab does.
6. Back button semantics: browser back, an in-app button, or both; what "same spot" restores (pan, zoom, area, selected room, edit mode, unsaved staged ops). Unsaved staged ops and the discard confirmation (`guardDiscard`, `MapPage.tsx:901-905`) interact with leaving the tab.
7. Callers of `MapPage` props other than `App.tsx` were not searched across sibling repos.
8. Where the overlay lives and who sees it: in the server next to the area (shared by all builders of the area) or per builder (browser storage). Not determined; the server has no overlay store today (a search of `apps/mud-builder-server/src/routes` found none).
9. How the overlay interacts with exit edits and the BFS layout: a pinned room whose exits later change direction, a pinned room whose area file is changed outside the builder, and an overlay entry for a deleted room.

Points 1 and 2 are answered by Decision 1 and 2 (the overlay and the grid modes) but their edge cases remain.

A wrong assumption on 1 would force a rework of what is stored and of the file format; a wrong assumption on 6 changes how `App.tsx` keeps the Map tab mounted or what state it keeps.

## Out of scope

- Other apps' maps (game-client, Maps viewer, mobile) and the world-level map of the builder.
- Map themes and the 2D/2.5D/3D renderer (separate item).
- User-refinable layouts for continents, areas and subzones outside the builder (separate item).
- Cross-area exit creation (the current edit mode leaves it out, `MapPage.tsx:874-877`).
- Deleting or renaming rooms from the map (not asked).
- Publishing or deploying (the owner's).

## Decisions for the human

Answered by the owner on 2026-12-24:

1. **Position storage: an overlay, not the `.are` file.** The room layout is visual to the mapping system only; it is an augmentation that
   overlays the underlying system. Consequence for the scope: `services/merc-area` parse/emit and the `.are` format are not changed, and the
   game server and `.are` consumers are not affected. The overlay still needs a home (Unknown 8 below) and a rule for when an exit change
   moves a room the overlay has pinned.
2. **Snap to grid: both modes.** Snap to the layout's integer cells and free placement are both supported (a toggle). Consequence: free
   placement is a position the exit-direction model cannot express, so it exists only in the overlay (consistent with decision 1).
3. **Back button: both.** An in-app back control on the room editor that returns to the Map tab with the previous view restored, and
   browser-history back. Consequence: the app has no router (`App.tsx` uses one `section` state), so tab switches become history entries.

Still open for the plan: Unknown 8 and 9 below.

### Scope update, 2026-12-24 (owner's answers while `/tech-plan` was run; these widen the scope above)

4. **Two layers, one shared "core" layout (answers Unknown 8).** A shared layout per area is the core file to work from. Each builder can also
   reorganise the map as they like in a personal layout and save it to the shared space. Consequence: two stores and a "save to shared" action.
5. **The layout must reach the existing world-map flow.** The output has to be consumable by the web game client, the mobile app and the C# server
   through the established flows, so that both the Builder (native) and the Mapper (`apps/shattered-maps-client`, an ad hoc way to access and modify
   map design for the game clients) can use it. The established flow found: the Simulacrum's neutral map file is built from the area files
   (`services/shattered-maps-core/scripts/import-merc.mjs`), rooms without a position are placed by `layoutUnplaced`
   (`services/shattered-maps-core/src/layout.ts`), `publish-audited.mjs` writes the slices, and the C# site serves them on
   `/api/world-map/*` to the website, the game client window and the phone. The neutral file stores a room's position as `coords` and its
   strict reader accepts whole numbers only (`services/shattered-maps-core/src/validate.ts:387`). Consequence: the shared layout is whole
   cells, and a free (fractional) personal position is rounded when it is saved to shared.
6. **Mapper link: the pipeline plus a two-way file.** The hand-off is a file (the Mapper's page rules allow no call to the Builder,
   `docs/shattered-maps/builder-export.md`). The Builder exports and imports a layout file; the Mapper loads one and exports one; a script applies a
   layout to the audited map before `publish-audited.mjs`. Consequence: shattered-maps-core and shattered-maps-client join the affected areas.
7. **Snap and free placement are both supported; the back button is both an in-app control and browser history** (Decisions 2 and 3 above).

New affected areas from 4 to 6: `services/shattered-maps-core` (new pure module and script; `import/merc.ts` is on the clean-session list of files
not to open and is left alone), `apps/shattered-maps-client` (a panel and a store action), the C# site is read-only in this work (it already serves
`coords`), `docs/shattered-maps/`. New unknowns: how an area file and a room number map to the neutral map's area and room ids (to be read from
fixtures, not from `import/merc.ts`); whether the world a layout applies to must be checked as `build-sandbox.mjs` does; whether the merc-mud
repository ignores a new `maplayout/` folder inside its area directory (not checked: `merc-mud` is on the do-not-open list).
