# A room's description, and what lies past an area's edge

Two things the game client's map shows from the site beyond the area's own rooms.

## The description popup

Selecting a room offers **Description**, which opens the room's text in a terminal-styled popup.

```mermaid
sequenceDiagram
  participant U as Player
  participant M as Map window
  participant L as Own rooms (this device)
  participant S as Site API
  U->>M: select a room, press Description
  M->>L: is it a room the player added?
  alt a room of the player's own
    L-->>M: title and description held on the device
  else any other room
    M->>S: GET /api/world-map/room/ID/look
    S-->>M: coloured text from observed rooms, else the map text
  end
  M-->>U: popup with ANSI colours
```

| File | Role |
|---|---|
| `components/MapRoomModal.tsx`, `styles/MapRoomModal.module.scss` | the popup |
| `features/worldmap/roomText.ts` | `displayText`: puts recorded text right before the colour converter |
| `features/worldmap/api.ts` (`getLook`) | the call; the answer is not kept, because what play has seen changes without a publish |
| `features/worldmap/mine/layeredApi.ts` | answers for the player's own rooms without a call |
| `@shatteredarchive/utils-client/ansi-to-html` | colour codes to HTML |

The `source` of an answer is `observed` (as the game printed it), `map` (plain text of the published map) or `mine` (the player's own room). The route is
described in `world-map-api.md`.

Things to keep:

- The text is set as HTML. It is safe only because the converter escapes every character of its input (`escapeXML`); `MapRoomModal.test.tsx` runs the
  real converter on markup to hold that.
- Recorded descriptions often carry every line's break twice. `displayText` single-spaces such a text only when it has no single break at all.
- The popup is a portal to the page body, rendered beside the map window and not inside it, so a press or key in it never reaches the map. Being
  outside the app's root, it sets its own font.
- It is a layer of the shared window stack: Escape closes it first. The map window's own Escape handling does the same when the focus is still in it.

## Past the edge

An area answer carries `beyond`: for each room an exit out of the area lands in, its title, area name, continent name when it differs, and up to two
rooms further on. `getArea` joins the pages, leaving out entries that are not as documented. The window hands them to the renderer, which draws a faded
room one cell out where the cell is free (`data-beyond`, clickable like the arrow). Further rooms are drawn smaller, named on hover only. Only the floor
shown has them, and up or down exits have none.

Under fog of war only a visited room past the edge is given to the renderer, without its further rooms: the site sends no id for those, so there is
nothing to check them against.

## Tests

`MapRoomModal.test.tsx`, `features/worldmap/roomText.test.ts`, `features/worldmap/api.test.ts`, `features/worldmap/mine/layeredApi.test.ts`,
`WorldMapWindow.test.tsx` ("past the edge, and the room's description"). The renderer's own tests are in
`services/shattered-maps-core/src/render.options.test.ts`.
