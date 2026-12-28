# Scope: Map editor: a free placement mode beside snap to whole cells

Item: item.md · Type: proposal · Scoped against: enhancement/routing-questing @ 522b0ef2 · Date: 2026-12-26
Data classification of this work: internal (rules: docs/standards/data-classification.md, DRAFT: owner to confirm)

## What the work is

Arranging in the map editor snaps a dragged room, subzone, area or continent to a whole cell. The item asks for a way to switch between that
and free placement. The shared map stores whole cells, so a free mode touches the stored shape, not only the drag.

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| `apps/shattered-maps-client` | The drag lands through `snap` (`Math.round`); the bar shows a "Snaps to whole cells" chip and a title that says why there is no free mode | change | `src/neutral/arrange.ts:35`, `src/neutral/components/ArrangeBar.tsx` |
| `apps/shattered-maps-server` | Validators accept whole numbers only for positions and placements | change | `src/validators.ts:82-83` (`isInt` on x, y, z, w, h; 3 `isInt` uses) |
| `services/shattered-maps-core` | The schema types positions as `number`; 14 non-test files mention `coords` | change | `src/schema.ts:170-174` (`Coords`), `src/schema.ts:207-212` (`AreaPlacement`) |
| Layout files and tools | Layout file, Builder layout and continent layout read and write positions | change | `docs/shattered-maps/map-layout.md`, `builder-layout.md`, `continent-layout.md` |
| Other viewers sharing the renderer (web game client, phone, site) | Draw whatever positions the map holds | consumer | `docs/shattered-maps/app.md` (renderer shared via `scripts/publish-map-renderer.mjs`) |
| MUD Builder | Its personal layout layers already hold positions with two decimals | related | `.ai-plans/active/2026-12-24_user-refinable-map-layouts-for-areas-and-subzones` |

## Stakeholders

The owner and map editors who arrange; players, since every viewer draws the stored positions; the Builder's users if the shared map and the
personal layers are to agree; docs readers (`app.md` "Arranging by hand", `user-guide.md`).

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| Room coordinates, area and continent placements, the arranged snapshot | Internal (the DSL map itself is private to the DSL repository) | Read, Write, Store, Send | Positions would no longer be whole numbers (if the shared map holds them) |
| Golden fixture of the server | Internal | Store | Would need a non-integer case |

## Inputs for sizing

Not sized: that is for a human. Counts: 3 `isInt` uses in the server validators; 14 core source files naming `coords`; 1 `snap`
function in the client; 4 levels that can be arranged (continent, area, subzone, room); 3 viewers besides the editor; 5 unknowns below.

## Dependencies and order

The decision where free positions live (shared map or a personal layer) comes first. If it is the shared map, the schema and server
validators change before the client, and every viewer must accept the new numbers before one is stored.

## Risks and unknowns

- Whether the shared map should ever hold in-between positions: the validators, fixture and layout file assume whole cells.
- Whether other viewers and the router assume whole cells (not looked at here; callers are an unknown).
- Which levels would allow free placement, and how overlap ("That cell is taken") is judged between cells.
- How free positions relate to the Builder's two-decimal personal layers and whether the two are to be the same thing.
- How the mode is chosen and remembered (per drag, per session, or stored).

## Out of scope

The one-room or whole-subzone drag switch (already built), personal layout layers of the Builder, and the coastal-outline continent view.

## Decisions for the human

1. **Where free positions live.** (a) In the shared map: every viewer and the schema change; (b) only in a personal layer, which already allows two decimals: the shared map stays whole cells.
2. **Which levels.** (a) Rooms only; (b) all four levels.

## Decisions recorded (2026-12-26, by the owner)

1. Where free positions live: **in the shared map**. Consequence: the schema, server validators, golden fixture, layout file and every viewer (web game client, phone, site, router callers) must accept non-integer positions; every consumer must accept them before one is stored.
2. Which levels: **all four** (continent, area, subzone, room).
