# Tech plan: Map editor: a free placement mode beside snap to whole cells

Item: item.md · Scope: scope.md · Planned against: enhancement/routing-questing @ 522b0ef2 · Date: 2026-12-26
Standards: docs/standards/typescript.md (Shattered-Maps section, Types, Errors, Security-sensitive code, Testing) · docs/standards/scss.md
Data classification: internal (the DSL map is private to the DSL repository and never committed here; fixtures are invented)
Edge-case catalog: service-permission-gates.md (GATE), layout-hand-off-files.md (HANDOFF), pointer-interaction.md (POINTER), persisted-settings-and-defaults.md (SETTINGS), local-only-features.md (LOCAL), test-environments.md (TESTENV) · Classifiers added (user-approved): none proposed

## Goal

An editor can drop a room, a subzone block, an area or a continent between whole cells. The shared map stores positions with two decimals, every
reader in this repository accepts them, and nothing stores one until the host has switched free placement on. Owner decisions bind this plan:
free positions live in the shared map; all four levels; box size (`w`, `h`) may be free too; two things on the same floor must stay at least
half a cell apart; the mode is a switch beside the "Snaps to whole cells" chip.

## Out of scope

The one-room / whole-subzone switch (built), the Builder's personal layers and `builderLayout.ts` (the Builder to Mapper file keeps whole cells:
`services/shattered-maps-core/src/builderLayout.ts:87`), the Builder exporter (`export/merc.ts` is not opened under the clean-session rule: whether
it needs whole cells is an Unknown listed under Risks), the coastal-outline continent view, resize controls for a box (the editor has none).

## Workflows (before and after)

### W1 — Dropping something while arranging        changed by: Phases 5, 6
Before (`apps/shattered-maps-client/src/neutral/arrange.ts:35` `snap`, `:44` the cell, `:92-99` the taken-cell check)
```mermaid
flowchart TD
  A["Drag ends at a point"] --> B["snap: nearest whole cell"]
  B --> C{"Cell taken on this floor?"}
  C -->|"yes"| D["Refuse: That cell is taken"]
  C -->|"no"| E["Store whole x and y"]
```
After
```mermaid
flowchart TD
  A["Drag ends at a point"] --> M{"CHANGED: mode Free, or Alt held?"}
  M -->|"no"| B["snap: nearest whole cell"]
  M -->|"yes, and the host allows it"| F["NEW: round to two decimals"]
  B --> C{"CHANGED: another one within half a cell on this floor?"}
  F --> C
  C -->|"yes"| D["Refuse: too close to another"]
  C -->|"no"| E["Store x and y"]
```

### W2 — A saved position reaching the viewers        changed by: Phases 1 to 4
Before (a position is a whole number everywhere: `services/shattered-maps-core/src/validate.ts:87` `int`, `apps/shattered-maps-server/src/validators.ts:82-83`)
```mermaid
flowchart LR
  S["Editor save"] --> V["Server validator: whole numbers only"]
  V --> W["Working copy"]
  W --> P["Publish slices"]
  P --> C["Viewers: site, game client, phone"]
```
After
```mermaid
flowchart LR
  S["Editor save"] --> V["CHANGED: validator accepts two decimals, only when the host flag is on"]
  V --> W["Working copy"]
  W --> P["Publish slices"]
  P --> C["CHANGED: every viewer draws and routes with two-decimal positions"]
```

## Standards applied

- TypeScript: hand-written validators with explicit ranges and a fixed set of fields; tests next to the code covering every branch; no new dependency.
- The server decides every write (GATE-01): the validator, not the page, refuses decimals while the flag is off.

## Edit map

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| `services/shattered-maps-core/src/schema.ts` | 170-174, 207-212 | `Coords`, `AreaPlacement` | comments: x, y, w, h are hundredths of a cell, z whole | 1 |
| `services/shattered-maps-core/src/positions.ts` (new) + test | - | - | `isPosition`, `roundPosition`, `POSITION_STEP`, `MIN_APART` (0.5), `tooClose` | 1 |
| `services/shattered-maps-core/src/validate.ts` | 87, 123, 318-335, 385-390 | `int`, `placement`, room `coords` | accept hundredths for x, y (rooms, areas, continents) and w, h; z stays whole | 1 |
| `services/shattered-maps-core/src/mapLayout.ts` | 108-134, 290 | `must be a whole number`, `key` | x, y, w, h hundredths; the cell key becomes the rounded pair | 1 |
| `services/shattered-maps-core/src/layout.ts`, `hierarchy.ts`, `render.ts` | `layout.ts:30`, `render.ts:477-479, 569` | `key`, `minX`, `occupied` | boxes and rooms drawn at decimal positions; occupancy by distance, not by key | 3 |
| `apps/shattered-maps-server/src/validators.ts` | 82-83 | `isInt` in placement and `isCoords` | accept hundredths when `FREE_PLACEMENT` is on, whole numbers only otherwise | 2 |
| `apps/shattered-maps-server/src/config.ts`, `app.ts`, `permissions.ts` | `config.ts:97`, `app.ts:68-73` | env, whoami | `FREE_PLACEMENT` host flag; `whoami.freePlacement` | 2 |
| `apps/shattered-maps-server/src/fixtures/working-copy.golden.json` (+ tests) | - | - | a second golden map with decimal positions | 2 |
| `apps/game-client/src/features/worldmap/` (`routeNodes.ts`, `search.ts`, `session.ts`), `components/WorldMapWindow.tsx` | - | `coords` uses | tolerate decimals; tests with a decimal map | 4 |
| `apps/copilot-server/src/world/pathTrace.ts` | - | `coords` use | tolerate decimals | 4 |
| `scripts/publish-map-renderer.mjs` | - | - | regenerate `worldmap2.js` for the site and the phone after Phase 3 | 3 |
| C# site (DSL repository) and the phone app (`shatteredarchive-mobile`) | - | - | verified to read decimals; a change there is the owner's | 4 |
| `apps/shattered-maps-client/src/neutral/arrange.ts` | 35, 44, 66-99 | `snap`, `cell`, `moveTarget`, `taken` | mode argument; rounding to hundredths; the half-cell rule for rooms, blocks, areas, continents | 5 |
| `apps/shattered-maps-client/src/neutral/arrangeDrag.ts`, `components/SliceView.tsx` | - | drop point | pass unsnapped drop points and the mode; Alt read from the pointer event | 5 |
| `apps/shattered-maps-client/src/neutral/components/ArrangeBar.tsx` (+ scss + test) | 66 | `Snaps to whole cells` | "Snap to cells / Free" switch beside the chip, hidden unless `whoami.freePlacement` | 6 |
| `apps/shattered-maps-client/src/neutral/NeutralApp.tsx`, `service/serviceClient.ts` | - | `grain` state, whoami reader | mode state remembered in the browser; the new whoami field | 6 |
| `docs/shattered-maps/schema.md`, `map-layout.md`, `map-editor-server.md`, `app.md`, `user-guide.md`, `world-map-api.md` | - | - | the position rule, the flag, the switch, the half-cell rule | 7 |
| `.annotated` / `.ai-context` of `services/shattered-maps-core/src`, `apps/shattered-maps-server/src`, `apps/shattered-maps-client/src/neutral` and `components` | - | - | constraints the code cannot tell | 1-7 |

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| E1 | GATE-01 | a save with decimals while `FREE_PLACEMENT` is off, from any tier | 422, the stored copy byte-identical | P2 `validators.test.ts`, `map-routes` test |
| E2 | GATE-01 | decimals with the flag on from a tier that may arrange | accepted; from a viewer 401/403 as before | P2 route tests |
| E3 | HANDOFF-01 | the Mapper layout file, the strict map reader and the server validator each read a position | the three agree on one rule (two decimals, range, whole `z`); a table test feeds the same values to all three | P1, P2 |
| E4 | HANDOFF-01 | a map with decimals read by an older build | refused whole with a reason, never silently rounded; rollout order is readers first, flag last | P2 doc and test of the reason |
| E5 | POINTER-05 | a free drop that lands too close or outside the grid range | refused with a reason, nothing moves; the half-cell rule is checked on the rounded value | P5 `arrange.test.ts` |
| E6 | POINTER-05 | a block (subzone) move where one room would land within half a cell of another | the whole move is refused | P5 test |
| E7 | POINTER-07 | the mode changes how a drag lands but never what a press moves | still decided at press; the pan/arrange matrix test passes in both modes | P5, P6 tests |
| E8 | POINTER-08 | Alt held while dropping | read from the pointer event only; no key shortcut fires with a modifier | P5 test |
| E9 | SETTINGS-01, SETTINGS-02 | the remembered mode | stored as its own key, absent means Snap, never a merged copy of defaults | P6 test |
| E10 | SETTINGS-11 | the remembered mode with two worlds | one choice per browser (it is a way of working, not a document), stated in the doc; the draft keys stay per world | P6 test |
| E11 | LOCAL-02 | the server flag | read only from the process environment, default off; production compose does not set it | P2 test, P7 guard |
| E12 | - | an integer-only map (every existing copy) | reads and saves exactly as before; the golden fixture stays byte-identical | P1, P2 golden tests |
| E13 | - | binary floating error: 0.1 + 0.2, 1.005 | positions are rounded to hundredths after every computation and compared by rounded value; a test with the known awkward values | P1 `positions.test.ts` |
| E14 | - | a position of 1e-7, NaN, Infinity, a string | refused by `isPosition` | P1 test |
| E15 | - | undo and "put this level back" after a free move | the exact stored decimals come back | P5 test |
| E16 | - | the drag draft (v2 patch) with decimals | round trips through JSON unchanged | P5 test using `mapPatch` |
| E17 | - | the renderer's occupancy checks and tangle detection with rooms between cells | no crash, no merged tiles; tiles drawn at their decimal positions | P3 `render.test.ts` |
| E18 | - | a viewer that casts positions to whole numbers (C# site, phone) | found before the flag is turned on, or listed as the owner's change; the flag stays off until then | P4 verification boxes |

Classifiers not applicable: POINTER-01 to POINTER-04, POINTER-06, POINTER-09 (no new pointer capture, wheel, redraw source, text selection or raster scale), SETTINGS-03 to SETTINGS-10 (one boolean-like preference, no migration, no row editor), LOCAL-01, LOCAL-03 to LOCAL-05 (no build flag in a shipped file, no workspace project, no second local-only feature, no machine address), GATE-02 to GATE-04 (the existing save already carries a base revision, same-origin check and closed world list; unchanged), TESTENV-02 to TESTENV-05.

## Verification toolbox

- Core: `pnpm --filter @shatteredarchive/shattered-maps-core build`, `... test` (flags without `--`, e.g. `test --coverage --collectCoverageFrom=src/positions.ts`).
- Server: `pnpm --filter @shatteredarchive/shattered-maps-server test`, `exec tsc --noEmit -p .`; client: `pnpm --filter @shatteredarchive/shattered-maps-client test`, `tsc --noEmit -p .`; game client: `pnpm --filter <its package> test`; copilot server likewise; `pnpm exec eslint <changed files>`; `pnpm test:guards`.
- Renderer: `node scripts/publish-map-renderer.mjs` then its test.
- Browser: `node map-editor-view-check.mjs` (dev origins, scripted answers), a free drop in each of the four levels; shots `phase-06_free-mode.png`.
- Docs: `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved.

## Phases

### [x] Phase 1 — One position rule in the core
Goal:        the core defines a position (hundredths, bounded, `z` whole) and its strict reader and the Mapper layout file accept it, while every whole-number map reads as before
Depends on:  nothing
Workflow:    W2

Work
- [x] 1.1 `positions.ts` (new): `isPosition`, `roundPosition`, `POSITION_STEP` 0.01, `MIN_APART` 0.5, `tooClose(a, b)`; exported from the index.
- [x] 1.2 `validate.ts` (87, 123, 318-335, 385-390) and `mapLayout.ts` (108-134, 290): x, y, w, h accept the rule; z stays whole; messages say "a number with at most two decimals".
- [x] 1.3 `schema.ts` comments.
- [x] 1.4 Tests: `positions.test.ts` (E13, E14), `validate.test.ts` and `mapLayout.test.ts` (decimals accepted, 1e-7 / NaN / strings refused, whole maps unchanged E12, the shared table E3).
- [x] 1.5 Docs and indexes: core `.annotated`; `schema.md` and `map-layout.md` update in Phase 7.

Sign-off
- [x] 1.S Exit gate verified and recorded in test-results.md (2026-12-26): build · typecheck · lint · all core tests · coverage of new code · doc-impact 0 unresolved

State on exit: the core reads decimals; no writer produces them; the server still refuses them.

### [x] Phase 2 — The server decides, behind a host flag
Goal:        the server accepts decimals only when `FREE_PLACEMENT` is on, and says so in `whoami`
Depends on:  Phase 1
Workflow:    W2

Work
- [x] 2.1 `config.ts`: `FREE_PLACEMENT` (exact `true`), `whoami.freePlacement` in `app.ts`.
- [x] 2.2 `validators.ts` (82-83): positions through `isPosition` when on, `isInt` when off. amended: see A2
- [x] 2.3 Tests: E1, E2, E3, E4, E11, E12 in `validators.test.ts`, `config.test.ts`, `app.test.ts`, the map routes; a second golden fixture with decimals.
- [x] 2.4 API check: the route tests with the real express app: a save with a decimal gets 422 with the flag off and 200 with it on; shape recorded in test-results.md.
- [x] 2.5 Docs and indexes: server `.annotated`.

Sign-off
- [x] 2.S Exit gate verified and recorded in test-results.md (2026-12-26): build · typecheck · lint · all server tests · coverage · API check · doc-impact 0 unresolved

State on exit: with the flag off (the default) nothing changes for anyone.

### [x] Phase 3 — The shared renderer draws decimal positions
Goal:        boxes and rooms at decimal positions are drawn where they are, with no merged tiles, and the site and phone renderer is regenerated
Depends on:  Phase 1
Workflow:    W2

Work
- [x] 3.1 amended: see A3. `layout.ts` (30), `hierarchy.ts`, `render.ts` (477-479, 569 and the tangle check near 329): occupancy by distance and rounded keys; tiles at their decimal positions.
- [x] 3.2 Tests: `render.test.ts` and `layout.test.ts` with a decimal map (E17), whole maps drawn exactly as before (the existing snapshots-free assertions stay).
- [x] 3.3 `node scripts/publish-map-renderer.mjs` and its test (`scripts/publish-map-renderer.test.mjs`).
- [x] 3.4 Docs and indexes.

Sign-off
- [x] 3.S Exit gate verified and recorded in test-results.md (2026-12-26): build · typecheck · lint · core tests and `pnpm test:guards` · coverage · doc-impact 0 unresolved

State on exit: every renderer user can draw decimals; no map holds them.

### [x] Phase 4 — Every other reader accepts them
Goal:        the game client, the Copilot server, the C# site and the phone are shown to read decimal positions, or the change they need is named for the owner
Depends on:  Phases 1 and 3
Workflow:    W2

Work
- [x] 4.1 amended: see A4. Game client (`features/worldmap/route/routeNodes.ts`, `search.ts`, `session.ts`, `components/WorldMapWindow.tsx`) and `apps/copilot-server/src/world/pathTrace.ts`: tests with a decimal map; fixes where a whole number is assumed.
- [x] 4.2 C# site (DSL repository) and the phone: read how each parses `coords` and `placement` (read-only), record the answer in test-results.md; a needed change is not made here and is `deferred: the owner, DSL / mobile repository`, with the flag staying off until it is done (E18).
- [x] 4.3 Tests: the game client and Copilot test files for the above; E17, E18.
- [x] 4.4 Docs and indexes.

Sign-off
- [x] 4.S Exit gate verified and recorded in test-results.md (2026-12-26): build · typecheck · lint · all tests of the touched packages · coverage · doc-impact 0 unresolved

State on exit: in-repo readers are ready; the sibling readers are verified or waiting on the owner (recorded).

### [x] Phase 5 — The editor lands things freely, four levels, half a cell apart
Goal:        the arrange logic can place at two decimals in free mode and refuses a drop closer than half a cell
Depends on:  Phase 2
Workflow:    W1

Work
- [x] 5.1 amended: see A5. `arrange.ts` (35, 44, 66-99): `snap` becomes a mode-aware `land(value, mode)`; the taken-cell check becomes `tooClose` for rooms, blocks, areas and continents; refusal reasons updated.
- [x] 5.2 `arrangeDrag.ts` and `SliceView.tsx`: pass the unsnapped drop point and the mode; Alt held means free for that drop.
- [x] 5.3 Tests: `arrange.test.ts` (E5, E6, E15, E16, both modes at every level), `arrangeDrag.test.ts`, `SliceView.arrange.test.tsx` (E7, E8).
- [x] 5.4 Docs and indexes.

Sign-off
- [x] 5.S Exit gate verified and recorded in test-results.md (2026-12-26): build · typecheck · lint · all client tests · coverage · doc-impact 0 unresolved · the After diagram of W1 matches

State on exit: free landing works when asked for; no switch yet, so the page still snaps.

### [x] Phase 6 — The switch
Goal:        with the flag on, a switch beside the snap chip chooses Snap or Free and is remembered
Depends on:  Phases 4 and 5
Workflow:    W1

Work
- [x] 6.1 `ArrangeBar.tsx` (+ scss): "Snap to cells / Free" switch; the chip text follows the mode; hidden unless `whoami.freePlacement`.
- [x] 6.2 amended: see A6. `NeutralApp.tsx`, `serviceClient.ts` (whoami reader), `serviceFakes.ts`: mode state kept in its own browser key (E9, E10).
- [x] 6.3 Tests: `ArrangeBar.test.tsx`, `NeutralApp.test.tsx`, `serviceClient.test.ts`.
- [x] 6.4 UI check: scripted-answer section in `map-editor-view-check.mjs`: switch shown only with the flag, a free drop at an area lands between cells, a too-close drop is refused; `phase-06_free-mode.png` (dev origin only, TESTENV-01).
- [x] 6.5 Docs and indexes.

Sign-off
- [x] 6.S Exit gate verified and recorded in test-results.md (2026-12-26): build · typecheck · lint · all client tests · coverage · UI check · doc-impact 0 unresolved · the After diagram of W1 matches

State on exit: feature complete behind the host flag.

### [x] Phase 7 — Documentation, guards and showcase
Goal:        the docs state the position rule, the flag and the switch, and the production defaults are guarded
Depends on:  Phase 6
Workflow:    W1, W2

Work
- [x] 7.1 Docs: `schema.md`, `map-layout.md`, `map-editor-server.md` (flag, whoami, rollout order readers first), `app.md` ("Arranging by hand": no "no free mode" text), `user-guide.md`, `world-map-api.md`; the W1 and W2 After diagrams copied in.
- [x] 7.2 `scripts/check-map-editor-deploy.test.mjs`: the production compose never sets `FREE_PLACEMENT` (E11).
- [x] 7.3 Final full checks with coverage for core, server, client, game client, Copilot server and `pnpm test:guards`; rebuild dev server and client; showcase `showcase_01_free-mode.png`, `showcase_02_between-cells.png`.

Sign-off
- [x] 7.S Exit gate verified and recorded in test-results.md (2026-12-26): all packages build, typecheck, lint, test with coverage · doc-impact 0 unresolved · W1 and W2 After diagrams in the developer doc

State on exit: complete; turning the flag on in an environment is the owner's step once Phase 4's sibling checks are green.

## Risks and rollback

- Readers I cannot change from here: the C# site and the phone (E18). The flag stays off until both are known to read decimals.
- The Builder exporter may require whole cells (not opened under the clean-session rule): a map with decimals could fail or round when sent to the Builder; unknown until the owner or a clean session checks it.
- A map saved with decimals is refused whole by any older build (E4); the rollout order is readers, then the flag.
- Rollback: switch the flag off; maps already holding decimals keep being readable by this build, and the arrange bar hides the switch. Rounding them back to whole cells would be a separate, explicit step (not built).

## Plan amendments

- **A1 (2026-12-26, Phase 1, minor)** Original: Phase 1 changes `validate.ts` and `mapLayout.ts` parsing and writing. Found: `layoutFromMaps` rounded every position to a whole cell and `applyMapLayout` added block shifts without rounding, so a free position would have been lost when a layout file was made from an edited map. Now both use `roundPosition` (Edit-map row for `mapLayout.ts` covers it; tests added). Wider impact: the Mapper layout panel "rounded" count now means "rounded to hundredths". Also: the doc-impact check lists the whole working tree (the owner's and other items' changes), so each phase runs it with `--files` on its own files and the whole-tree reconciliation is done in the last phase (as in the pan-zoom-find item's A6).

- **A2 (2026-12-26, Phase 2, minor)** Original: 2.2 changes only the seed-record readers (`isPlacement`, `isCoords`) in `validators.ts`. Found: the MAP of a save goes through core `validateMapFile`, which accepts two decimals since Phase 1, so the flag could not refuse a decimal in the map by changing those two readers alone (E1 would have failed). Now `readSaveBody(body, freePlacement)` also runs `firstFractionalPosition(map)` when the flag is off (422 `free-placement-off`, path of the first one), and `readArranged(raw, free)` takes the flag; `map-routes.ts` passes `config.freePlacement`; `map-store.ts` reads the stored copy with `free = true` so a flag rollback never leaves the file unreadable (a later save that still carries decimals is refused until they are whole). Wider impact: `map-routes.ts` and `map-store.ts` join the Edit map; the PUT table in `map-editor-server.md` gained a row. A second golden fixture `working-copy.golden-free.json` was added. Phase 6 must handle a stored decimal map on a flag-off host (the editor can read it but its saves are refused).

- **A3 (2026-12-26, Phase 3, minor)** Original: 3.1 changes `layout.ts`, `hierarchy.ts`, `render.ts`; 3.3 regenerates the bundle. Found: (a) `hierarchy.ts` and `render.ts` now import `positions.ts`, and the bundle script refuses a module outside its closure, so `positions.js` was added to `MODULES` (after `schema.js`) in `scripts/publish-map-renderer.mjs`, with its test fixture and one real-build test that draws decimals; (b) the occupancy rule is one class, `Places`, in `positions.ts` (whole-cell rooms by the rounded key as before, so every whole-cell picture is byte-identical; rooms between cells by a half-cell window with the lower edge excluded and the upper included, the same window a whole cell has), used by `classifyLink` (which still takes a plain set from `kinds.ts`), the beyond-cell search and `layoutUnplaced`; (c) Phase 1 left `MapLayoutPanel.tsx` saying "rounded to a whole cell" (the export now rounds to two decimals) and its test failed once the client ran against the rebuilt core: wording and test fixed in this phase (3.612 -> 3.61). Wider impact: `surfaces.md` and `continent-layout.md` name the module list and the in-the-way rule (updated); the C# site gets a new `worldmap2.js` and hash (an uncommitted change in the DSL repo, the owner commits it; `RendererBundleTests` compares the pair, and `--check` says up to date).

- **A4 (2026-12-26, Phase 4, minor)** Original: 4.1 expected fixes in `routeNodes.ts`, `search.ts`, `session.ts`, `WorldMapWindow.tsx` and `pathTrace.ts` where a whole number is assumed. Found by reading each: those files read only a room's `z` (whole by rule) and never `x`, `y`, `w`, `h`; `pathTrace.ts`'s `coords` are its own observation tuples, not map positions; the Copilot server reads the audited map through core `validateMapFile` and uses no position; the game client's `api.ts` `asPlacement` accepts any finite number. So no production change was needed; the evidence is two new tests in `features/worldmap/api.test.ts` (a decimal placement and decimal room coords pass through unchanged) and an `.ai-context` note. The sibling readers were read, not changed: the C# site passes `placement` through as untyped JSON (`WorldMapApi.cs`) and its page scripts read only `coords.z`; the phone checks `placement` with `Number.isFinite` and reads only `coords.z`. Neither needs the owner to change anything, so E18 is closed and the flag has no sibling blocker. Wider impact: none.

- **A5 (2026-12-26, Phase 5, minor)** Original: 5.1 turns the taken-cell check into `tooClose` "for rooms, blocks, areas and continents". Found: today only rooms and subzone blocks have a taken-cell check; a continent or an area simply takes the cell as its corner, and the seed has overlapping boxes. Adding a refusal for boxes would be a new behaviour that refuses moves allowed today, so boxes keep landing without an overlap refusal in both modes (documented in `arrange.ts` and `.annotated`); the half-cell rule applies to rooms and blocks, which is what the owner's rule ("things on the same floor") describes. Refusal texts: a drop on the very same position keeps its old text (`That cell is taken.`, `Part of it would land on a taken cell.`); a drop that is near but not on it says `That is within half a cell of another room.` / `Part of it would land within half a cell of another room.`. The seam to Phase 6 is `SliceView`'s `arrange.freeAllowed` (the host flag) and `arrange.placement` (the chosen way); `NeutralApp` still passes neither. Wider impact: `SliceView.arrange.test.tsx` expectations gained the `'snap'` argument.

- **A6 (2026-12-26, Phase 6, minor)** Original: 6.2 keeps the mode in `NeutralApp.tsx` state and its own browser key, `serviceFakes.ts` gets the whoami field. Found: (a) the key and its read and write live in a new file, `neutral/placementMode.ts` (with a test), like `viewSettings.ts`, so the rules E9 (own key, only `free` stored) and E10 (one choice per browser, no world in the key) are testable on their own; (b) `serviceFakes.ts` needed no edit, because its `WHO` answers are built from `anonymous()`, which now carries `freePlacement: false`; (c) a ServiceGate test showed a hole in Phase 5: with the snap way, a thing that sits between cells rounded the MOVEMENT to whole cells, so it landed half a cell away from the outline (1.5 + 2 = 3.5, landed on 4). `cellsMoved` now takes the origin and rounds where the thing would stand (`land(origin + movement) - origin`); for a thing on a whole cell the result is unchanged, and the outline and the landing always agree (`arrangeDrag.test.ts`); (d) the browser script `map-editor-view-check.mjs` (a file of the sibling repository) had one old assertion that the snap chip's title says "free placement"; it now says "whole cell", and the new free-placement section was added there. Wider impact: none beyond `SliceView` passing `d.origin` to `cellsMoved`.

## Progress log

- 2026-12-26 Phase 7: docs written (`schema.md`, `map-layout.md`, `map-editor-server.md` with the rollout order and the W2 diagram, `app.md` with the switch, the Alt and overlap rules and the W1 diagram, `user-guide.md`, `world-map-api.md`); a guard test keeps `FREE_PLACEMENT` out of the production compose (E11); one coverage test added in core; every package green (core 1278, server 528, client 1120, game client 8632, Copilot server 1325, guards 365); doc-impact 0 unresolved; showcase_01 and showcase_02 captured and looked at. Waiting for the owner's sign-off.
- 2026-12-26 Phase 6: `whoami.freePlacement` read by the client; `placementMode.ts` keeps the way in its own key; `ArrangeBar` shows "A drop lands: Snap to cells / Free" and the chip follows; `NeutralApp` passes `freeAllowed` and `placement` to `SliceView`; a drop from a thing between cells now rounds where it would stand (A6); dev client rebuilt, browser check ALL OK and `phase-06_free-mode.png` looked at; client 53 suites / 1120 tests.
- 2026-12-26 Phase 5: `moveTarget` and `cellsMoved` take a mode (`snap` default, `free`); the taken-cell test is `tooClose` (half a cell, same floor); `SliceView` takes `freeAllowed` and `placement` and reads Alt from the pointer event; `arrange-move` carries a `mode`; the page still passes neither, so it still snaps (A5); client 52 suites / 1101 tests.
- 2026-12-26 Phase 4: read every other reader; none needs a change (A4). Game client: two tests pin decimals through `api.ts`; Copilot, the C# site and the phone verified read-only. Game client 502 suites / 8627 tests.
- 2026-12-26 Phase 3: `Places` (one occupancy rule: whole cells by rounded key, rooms between cells by a half-cell window) used by `render.ts` and `layout.ts`; `hierarchy.ts` and `layout.ts` round derived positions; `positions.js` joins the renderer bundle and `worldmap2.js` was regenerated into the DSL repo (uncommitted there, the owner commits it); one Phase 1 fallout fixed in the client (A3); core 63 suites / 1277 tests, client 1079, server 528.
- 2026-12-26 Phase 2: `FREE_PLACEMENT` flag (`config.freePlacement`, `whoami.freePlacement`); a save with a decimal is 422 `free-placement-off` with the flag off; seed record readers follow the flag; the stored copy is always read with decimals allowed (A2); server 29 suites / 528 tests.
- 2026-12-26 Phase 1: `positions.ts` (one position rule), strict reader and layout file accept two decimals, `layoutFromMaps`/`applyMapLayout` keep free positions (an addition to the plan: they rounded to whole cells; A1); core 62 suites / 1261 tests.
- 2026-12-26 Activated by /implement-plan (moved from proposed to active).
- 2026-12-26 Plan written from scope.md decisions and the owner's answers on the overlap rule (half a cell), the switch, and box size (free too).

## Plan sign-off
- [x] Every phase above is ticked (work, sign-off and heading boxes)
- [x] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved
- [x] The After diagrams are in the developer doc(s) (docs/{service}/...) and match the built behaviour
- [ ] Owner sign-off recorded: Signed off by the user on <yyyy-mm-dd>
