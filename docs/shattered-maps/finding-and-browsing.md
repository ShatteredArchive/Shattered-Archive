# Finding a room and looking around

How a player finds a room by name, browses areas as a list or a picture, and gets back to where they were. The player-facing text is in
[user-guide.md](user-guide.md).

## Rules every surface follows

- **Room search** takes part of a room's title, 2 to 100 characters, through `GET /api/world-map/search` ([world-map-api.md](world-map-api.md)).
- It follows the result pages (`nextOffset`) up to **500** matches and says when there were more.
- Matches are grouped by continent, then area, with a count per area; both are in alphabetical order. The continent comes from the index.
- Choosing an area opens it with every matching room marked; choosing one room goes to it.
- Only the newest search is shown: starting one aborts the one before.
- Where a destination can be set (game client), continents, areas and named parts of areas whose name holds the text are listed above the rooms
  (**Places**), at most 20 with a count of the rest. They come from the index alone, so fog does not hide them, and a part is always named with its area.
- The browse panel has a two-way switch, **List** (continent headings and area names) and **Map** (a continent's picture, where a box opens its
  area). The choice is kept on the device and nothing is stored until the player presses a switch button.

```mermaid
flowchart TD
  A["player types part of a room name"] --> B["search the site, following pages up to 500"]
  B --> C{"fog on (game client and phone)"}
  C -->|"yes"| D["keep visited rooms only"]
  C -->|"no"| E["keep all"]
  D --> F["group by continent and area with counts"]
  E --> F
  F --> G["open the area with the matches marked"]
```

## Game client (the map window)

| File (`apps/game-client/src/`) | Role |
|---|---|
| `features/worldmap/search.ts` | following the pages, the fog filter, grouping, which floor to open |
| `components/MapRoomSearch.tsx` | the panel (the magnifier in the title bar), with **Places** above the room matches |
| `components/WorldMapWindow.tsx` | opens the chosen area, rings the matches (`data-match`), the status line; a **Go** beside a match or an area sets the route destination from the matches the panel already holds (never a second request; see [route-guide.md](route-guide.md)) |

- At most 500 matches are listed and at most 20 result pages (2,000 matches) are read. With fog on most matches may be hidden, so the pages are
  followed past the 500th match looked at; what is still beyond the limit is said, not shown.
- With fog on only visited rooms are listed (less sure visits count, as they do on the map), and the player's own room. No total is shown.
- Rooms the player added by hand are found: `mine/layeredApi.ts` adds them to the **first** result page only.
- The rings stay while that area is shown. `Esc` clears them before it closes the window; **Reset view** clears them and closes any open panel.
- A visit recorded while the panel is open does not search again; switching fog on or off does.

Tests: `search.test.ts`, `MapRoomSearch.test.tsx`, `WorldMapWindow.search.test.tsx`. Browser check: `.ai-plans/.../playwright/phase-17-search.mjs`.

### Browsing, peek and Reset view

```mermaid
stateDiagram-v2
  [*] --> Following
  Following --> List: browse
  Following --> Picture: browse as map
  List --> Picture: switch
  Picture --> List: switch
  List --> Viewing: pick an area
  Picture --> Viewing: press a box
  Viewing --> Peeking: peek, fog on only
  Peeking --> Viewing: peek off
  Viewing --> Following: Reset view
  Peeking --> Following: Reset view
```

- `components/MapAreaPicker.tsx` holds the List / Map switch; the choice is `settings.browse`, written only when the player sets it. The list shows
  each area's named parts under it (the manifest's `subzones`) and offers **Go** on a continent heading, an area and a part.
- `components/MapContinentView.tsx` draws the picture from the index alone (`features/worldmap/continent.ts`: placements and `areaLinks`); no
  area is loaded until a box is pressed. A drag pans and chooses nothing; the pointer is captured only once a press becomes a drag.
- Under fog both views still name every area; the opened area is fogged.
- **Peek** is component state, never stored: closing the map, another world, a fog change or Reset view ends it. It draws the unfogged area and
  marks unvisited rooms (`data-unvisited`). Nothing is written to the visit store. **I am here** is not offered on an unvisited room, because
  pressing it would record it. Real arrivals are recorded as usual while peeking.
- **Reset view** with no known position says so and keeps the picture.

Tests: `MapContinentView.test.tsx`, `WorldMapWindow.peek.test.tsx`. Browser check: `.ai-plans/.../playwright/phase-18-browse.mjs`.

## Phone app

| File (`shatteredarchive-mobile/dsl-client/`) | Role |
|---|---|
| `features/world-map/search.ts` | following the pages, the fog filter, the list's rows |
| `components/world-map/RoomSearch.tsx` | the panel (**Find a room**) |
| `components/world-map/WorldMapScreen.tsx` | the List / Map switch, the continent chips, Peek, Reset view |
| `features/world-map/html.ts` | the match rings, peeked rooms, and keeping the view in place |

- **Places** (continents, areas and the named parts of areas) come above the room matches, each with **Go**; the **List** has **Go** on every continent heading, area and part, and its box matches part names. Either sends the route there.
- The same limits and fog rule as the game client. The panel takes the whole screen height, and Android's full-screen keyboard editor is turned off
  (`disableFullscreenUI`), or no match could be seen in landscape.
- **Map** shows a continent's picture with a chip per continent; the choice is stored only when the switch is pressed, and the map tab then opens on
  the picture unless it is showing the player or an area asked for.
- Peek ends with Reset view, a fog change, going back to the list and leaving the tab.

## Keeping the view when the fog changes

A fogged picture holds fewer rooms than the whole one, so its origin is elsewhere and the same scroll position would show a different place.
Turning peek on or off (and a newly visited room) keeps a room that is in both pictures at the same point of the screen: `WorldMapWindow.tsx`
(the placing effect) and `redrawInPlace` in the phone's `html.ts`.

## Website (`/maps/world-v2`)

| File (DSL repo, `Server.Web.Public/wwwroot/js/maps/`) | Role |
|---|---|
| `worldmap2-search.js` | the search panel; paging, grouping, the 500 limit, the floor to open, and the "Back to start" memory |
| `worldmap2-picker.js` | the area panel and its List / Map switch (`localStorage` `wm2.browse`) |
| `worldmap2-page.js` | navigation, the continent picture (`drawContinentPicture`), the blue match rings (`markMatches`), Back to start |

- An area opened from a search shows the floor holding the most matches. The rings stay while that area is open; `Esc` with no room selected clears them.
- **Back to start** returns the continent, area, floor, zoom and scroll shown before the **first** search or browse step: the continent and area
  dropdowns, the area panel, a search result, or a box on a continent. Following an exit, stairs or a chip is not a step. The button is hidden when
  there is nothing to return to. The website has no player position, so "start" means where the visitor was looking.
- The website has no fog of war, so it lists every match.

Tests: `Server/scripts/worldmap2-page-parts.test.mjs` (`node --test`). Browser check:
`.ai-plans/.../playwright/phase-16-search.mjs`.
