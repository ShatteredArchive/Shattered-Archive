# Scope: The map legend shows only the keys that apply to what is on screen

Item: item.md · Type: proposal · Scoped against: ShatteredArchive `release/dev` @ c31f2df6; DSL (C# site) `main` @ d0b4356e3 · Date: 2026-12-18
Data classification of this work: public (map drawings, marks and code; rules: docs/standards/data-classification.md, DRAFT: owner to confirm)

## What the work is

The legend under the C# site's world map (`/maps/world-v2`) is a fixed list. The owner wants it to list only the keys for marks that are on
the map being viewed, and to change as the viewer moves (floor, area, continent, and what is on the screen) so keys appear and disappear
with their marks. The terrain key under it already does this per floor; the rest does not.

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| DSL repo, `Server.Web.Public/Views/Maps/WorldMapV2.cshtml` | holds the legend: a `<details class="wm2-legend">` with the terrain list plus a fixed `<ul>` of 16 rows (one is a how-to text for clicking a maze room, not a mark) | change | `WorldMapV2.cshtml:84-105` |
| DSL repo, `wwwroot/js/maps/worldmap2-page.js` | draws each picture (`show`, `renderArea`, `renderContinent`) and already writes the terrain key from the picture (`showTerrainKey`); it also owns zoom, pan and floor changes | change | `worldmap2-page.js:263-294`, `:370`, `:386`, `:761-841` |
| DSL repo, `wwwroot/css/worldmap2.css` | legend and terrain-key styles (`hidden` handling already exists for the terrain list) | change (if rows are hidden or grouped differently) | `worldmap2.css:171-190`, `:222-242` |
| ShatteredArchive `services/shattered-maps-core/src/render.ts` | draws every mark and tags most of them with a `data-` attribute (`data-state`, `data-door`, `data-stairs`, `data-tangled`, `data-pill`, `data-offpage-to`, `data-beyond`, `data-oneway-from`, `data-area-link`, `data-kind`, `data-sectors`); it is shared by the C# page, the game window, the Mapper and the phone | change only if the picture must name its marks (see Decisions) | `render.ts:149-150, 657, 686, 700, 716, 766, 789, 915, 956` |
| ShatteredArchive `scripts/publish-map-renderer.mjs`, DSL `worldmap2.js` + `.sha256` | the renderer reaches the C# page as a generated bundle with a pinned hash; a core change means a republish, and a hand edit of the bundle fails a test | config (only with a core change) | `publish-map-renderer.mjs:1-12`; `Server.Dsl.Tests/RendererBundleTests.cs` |
| ShatteredArchive `apps/game-client/src/components/MapLegend.tsx` | the game window's own legend: a fixed list of 15 rows in four groups (Lines 3, Exits 7, Route 3, You 2) plus all terrains | change, only if the owner wants it included | `MapLegend.tsx:20-78, 104-118`; mounted at `WorldMapWindow.tsx:1146` |
| ShatteredArchive `apps/shattered-maps-client/src/neutral/components/SliceView.tsx` | the Mapper's legend; shows five rows always and five more only when the picture's markup contains the matching attribute, so it is a working example of the idea | none (reference) | `SliceView.tsx:119-131` |
| Docs | the legend is described in the user guide and the C# page doc | change | `docs/shattered-maps/user-guide.md:134, 143, 194`; `surfaces.md:48`; `terrain.md:47` |

## Stakeholders

- **Players** reading the public map page: fewer, relevant keys (continents such as Icewall, areas such as the Citadel).
- **The owner**: decides the meaning of "on the screen" and whether the game window and the Mapper are in or out; production publish and deploy are the owner's step.
- **Players of the game window and the phone app**, if the shared renderer changes (they draw the same picture).
- **Developers**: the DSL repo carries the page and its tests; this repo carries the renderer and the docs.

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| The map picture (SVG markup) and its mark attributes | public | read in the browser | the page would read marks from it to decide which legend rows to show |
| Which legend rows are shown | public | none stored | not stored; recomputed per picture |
| Player or account data | n/a | none | none |

## Inputs for sizing

Counts and facts only. Not sized: that is for a human.

- Repos touched: 1 certain (DSL, the C# site); 1 more (ShatteredArchive: docs, and the renderer if it must name its marks); 2 more consumers of the shared renderer if the core changes (the game window, the phone repo `shatteredarchive-mobile`, which also reads `data-sectors` in `dsl-client/features/world-map/html.ts`).
- Legend rows on the C# page: 16 plus the terrain key (`WorldMapV2.cshtml:88-103`). Of these, 13 name a mark the renderer already tags with an attribute; 3 do not map one to one: the "?" gap and "→" off-page stubs (drawn as text glyphs at `render.ts:706`; no attribute seen on them in the search), and the click-a-maze-room how-to (an instruction, not a mark).
- Picture levels that draw different marks: continent (area boxes and area-to-area arrows, `render.ts:461`) and area floor; the legend today mixes both in one list (`WorldMapV2.cshtml:101`).
- Existing tests: the C# page script `worldmap2-page.js` is not loaded by `Server/scripts/worldmap2-page-parts.test.mjs` (it loads the picker, popup, tutorial, history and search scripts); 4 and 2 mentions of the page in `RendererBundleTests.cs` and `RetiredBetaMapTests.cs`; the renderer has 392 lines of `render.test.ts` plus `render.tags.test.ts`, `render.tangle.test.ts` and others; the game-client legend has tests in `MapPanels.test.tsx` (5 mentions of "legend") and `WorldMapWindow.test.tsx` (10).
- Searches used: `legend` in `Views/Maps/WorldMapV2.cshtml`, `worldmap2-page.js`, `worldmap2.css`; `data-` attributes in `render.ts`; `legend` in `docs/shattered-maps`.
- Documentation surfaces: developer doc `docs/shattered-maps/surfaces.md` (page files), `terrain.md` (terrain key); end-user doc `docs/shattered-maps/user-guide.md` (legend explained), the in-page help and first-time tip (`worldmap2-tutorial.js`; not read in this scoping); audience: site visitors.
- Deploy surface: C# site static files (view, JS, CSS) and, with a core change, the regenerated bundle and hash; no migration, no new endpoint, no new storage key seen.
- Unknowns: 5 (below).

## Dependencies and order

- A change inside the DSL repo alone (the page reading marks from the picture it just drew) needs nothing first.
- A change to the shared renderer needs the bundle republished (`node scripts/publish-map-renderer.mjs`) and the hash accepted by the C# tests; the game window builds from the workspace core. Correction found while planning: the phone does not rebuild; it fetches the site's `worldmap2.js` at run time (`dsl-client/features/world-map/api.ts:272`), so it only receives the new attribute and ignores it.
- The active item `2026-11-19_realistic-world-and-continent-maps` also changes the maps; overlap on `render.ts` and the page script has not been checked.

## Risks and unknowns

1. **"On the screen"** is not defined: the drawn floor (the whole picture, which can be larger than the visible window) or only the part inside the scrolled and zoomed viewport. The picture is one SVG sized to the whole floor (`render.ts:946-958`, `worldmap2-page.js:296-308`); the viewport is the scroll box. Not determined: whether a viewport test is possible without a cost on every pan.
2. **Marks without an attribute**: the "?" gap and "→" off-page stubs were not confirmed to have a stable attribute; a wrong assumption would hide a key whose mark is shown.
3. **A mark that appears later without a redraw** (a selected maze room draws traces, `data-trace`; hover or search rings): not examined whether they need legend rows to appear.
4. **Empty legend**: what the legend shows when nothing applies is undecided (hidden, or a one-line note).
5. **Game window and phone**: whether they should follow is undecided; the phone's legend was not read (a text search for "legend" in `dsl-client/features/world-map` found nothing).
- Wrong assumption cost: if a key is dropped while its mark is visible, a player meets an unexplained mark, which is worse than today's long list.

## Out of scope

Not asked for: redesigning the legend's look, adding keys for marks that have none today, changing how marks are drawn, a legend for the room panel, or changes to the terrain key (already per floor).

## Decisions for the human

Answered by the owner on 2026-12-18: decision 1 = **(a) the drawn floor or continent**; decision 2 = **(c) all three legends**. Decision 3 = **(b) in the shared renderer**
(the owner asked for a recommendation, then confirmed it; the reasons are at the end of this section).

1. **What "on the screen" means.**
   - (a) The drawn floor or continent: keys change when the player changes floor, area or continent. Matches the existing terrain key; one check per drawing.
   - (b) The visible viewport: keys also change as the player pans and zooms within a floor. Closest to the request's wording; the page must check the marks inside the viewport after each pan or zoom.
2. **Which maps change.**
   - (a) The C# site's page only, as the request names it.
   - (b) The C# page and the game window's legend (`MapLegend.tsx`), which is also a fixed list.
   - (c) All three legends, bringing the Mapper's partly filtered list in line.
3. **Where the knowledge of "which marks are drawn" lives.**
   - (a) In the page script, by reading the picture's attributes (the Mapper's method; changes only the DSL repo, but the gap and off-page stubs need a way to be detected).
   - (b) In the renderer, which would list its marks on the root element like `data-sectors`; every consumer can then use one list, at the cost of a core change, a republished bundle and the phone and game window rebuilds.

### Reasons for decision 3 (recommended, confirmed by the owner on 2026-12-18)

**(b) In the shared renderer**, because decision 2 puts three legends (a vanilla-JS page, a React window, the Mapper) on the same question, and the phone draws the same
picture. Reading attributes in each consumer repeats the detection three times in two styles, and the "?" and "→" stubs have no attribute to read (unknown 2).
One list on the picture's root element, tested once in core, gives every legend the same answer. The cost, as listed in *Dependencies and order*: a core change, a
republished bundle with its hash, and rebuilds of the game window and phone.
