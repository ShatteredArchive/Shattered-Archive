# Test results: Map editor: a free placement mode beside snap to whole cells

## Baseline (2026-12-26, before Phase 1)
Commands: `pnpm --filter @shatteredarchive/shattered-maps-core build` and `test` · `pnpm --filter @shatteredarchive/shattered-maps-server test` · `pnpm --filter @shatteredarchive/shattered-maps-client test` (client run earlier the same day).
Results: core 61 suites / 1215 tests pass · server 29 suites / 512 tests pass after fixing one flaky test of the earlier role-grant work (`role-routes.test.ts`, "answers 503 while the roles file cannot be read": the corrupt roles file could get the same modification time as the write before it, so the store did not notice; the test now sets a later time) · client 52 suites / 1079 tests pass.

## Phase 1 — One position rule in the core (2026-12-26)
Commands: `pnpm --filter @shatteredarchive/shattered-maps-core test` (also `test --coverage --collectCoverageFrom=src/positions.ts --collectCoverageFrom=src/validate.ts --collectCoverageFrom=src/mapLayout.ts`) · `pnpm exec tsc --noEmit -p .` and `pnpm exec eslint <changed files>` in the core package · `node scripts/check-doc-impact.mjs --files <phase files>`
Results: build OK (tsc) · typecheck OK · lint OK · tests 1261/1261 (62 suites) · coverage `positions.ts` 100/100/100/100, `validate.ts` 100/100/100/100, `mapLayout.ts` 99.65/99.48/100/100 (line 330, an older branch of `layoutFromMaps`'s `box`, not in this change).
Tests added/updated: `positions.test.ts` (new: rounding, no negative zero, accepted and refused values, `tooClose`, and the table feeding one set of values to the strict map reader and the layout file), `validate.test.ts` (three cases moved to the two-decimal rule), `mapLayout.test.ts` (write keeps free positions, refuses three decimals, parse messages, `layoutFromMaps` keeps hundredths and counts only real rounding, a fractional block round trip through `applyMapLayout`).
Edge cases covered: E3 (the readers agree: the table test), E12 (every whole-number test still passes unchanged), E13 (0.1 + 0.2, 1.005, rounding), E14 (1e-7, NaN, Infinity, strings, beyond the limit), HANDOFF-01 (one rule for both readers in core; the server validator joins in Phase 2).
Classifiers proposed / approved and added / declined: none.
API: none in this phase.
Incremental screenshots: none (no UI in this phase).
Docs: `services/shattered-maps-core/src/.annotated` (`/positions.ts`), `docs/shattered-maps/schema.md` and `map-layout.md` (the statements that said whole numbers / whole cell). The `--files` doc-impact run lists 21 docs that share a file NAME with other packages (`positions.ts`, `validate.ts`): checked, still accurate for `docs/shattered-maps/app.md`, `builder-export.md`, `builder-layout.md` (the Builder file keeps whole cells, on purpose), `discovery.md`, `import-azah.md`, `placement-tool.md`, `user-guide.md`, `world-map-api.md`, `map-editor-server.md` (all describe other files of those names or behaviour that changes in Phases 2 to 7) and the `docs/standards/**` hits (same word match, no statement about positions). Index `services/shattered-maps-core/src/`: `.annotated` updated.
Skipped verification: none.

## Phase 2 — The server decides, behind a host flag (2026-12-26)
Commands: `pnpm --filter @shatteredarchive/shattered-maps-core build` · `pnpm --filter shattered-maps-server typecheck` · `pnpm --filter shattered-maps-server test` (and `test --coverage --collectCoverageFrom=src/validators.ts --collectCoverageFrom=src/config.ts --collectCoverageFrom=src/app.ts --collectCoverageFrom=src/map-routes.ts --collectCoverageFrom=src/map-store.ts`) · `pnpm exec eslint <the changed server files>`
Results: build OK · typecheck OK · lint OK · tests 528/528 (29 suites) · coverage `validators.ts`, `config.ts`, `app.ts`, `map-routes.ts`, `map-store.ts` all 100/100/100/100
Tests added/updated: `validators.test.ts` (decimal golden fixture read with the flag on and refused with it off, the path named; whole-cell golden identical either way; a decimal found in each of the continent box, area box x y w h and room coords; maps with no boxes or coords; seed record follows the flag; `z` stays whole; the shared table feeds the same values to the map reader and the seed reader against `isPosition`), `config.test.ts` (FREE_PLACEMENT only exactly `true`), `app.test.ts` (whoami carries `freePlacement` for signed-out and signed-in, two existing shapes updated), `map-store.test.ts` (a copy saved with decimals reads back), `map-routes.test.ts` (new describe: 422 from trusted, builder and owner with the flag off and the stored file byte-identical, the seed record alone 422 `invalid-arranged`, 200 with the flag on and the decimals served back, 401 and 403 unchanged with the flag on, a third decimal refused with the flag on, a whole-cell save unchanged with the flag off)
Edge cases covered: E1 (route test, all three tiers, stored bytes identical) · E2 (200 with the flag on, 401 and 403 unchanged) · E3 (the shared table: map reader, seed reader and `isPosition` agree; the core table of Phase 1 covers the layout file) · E4 (the flag-off refusal names the first decimal; an older build's own refusal is by construction since its reader is integer-only, not provable here without an older build; the rollout order is written in `map-editor-server.md`) · E11 (config test; the compose files do not set it, guard in Phase 7) · E12 (the existing whole-cell tests pass unchanged, the golden fixture reads identically)
Classifiers proposed / approved and added / declined: none.
API: the route tests run the real express app on an ephemeral port: `PUT /api/worlds/dsl/map` with a decimal, flag off -> 422 `{ error: "free-placement-off", message, at }`; flag on -> 200 `{ revision: 2, saved: true, change: { added: 0, modified: 1, removed: 0 } }`; `GET /api/whoami` now carries `freePlacement: false|true`.
Incremental screenshots: none (no UI in this phase).
Docs: `docs/shattered-maps/map-editor-server.md` (whoami field, the PUT row, the `FREE_PLACEMENT` variable and its rollout order), server `src/.annotated` (config, validators, the second golden fixture). Doc-impact run with `--files`: the other hits are basename matches. checked, still accurate: docs/copilot/server-api.md, docs/copilot/teacher-loop.md, docs/game/simulacrum-admin.md (they name Copilot's own `validators`, unrelated change: map-editor-free-placement-mode); docs/shattered-maps/map-editor-server.md (updated above). The server folder is untracked, so the INDEX line about `apps/shattered-maps-server/src/` is answered by the `.annotated` edits above.
Skipped verification: none.

## Phase 3 — The shared renderer draws decimal positions (2026-12-26)
Commands: `pnpm --filter @shatteredarchive/shattered-maps-core build` · `... exec tsc -p tsconfig.json --noEmit` · `pnpm --filter @shatteredarchive/shattered-maps-core test` (and `test --coverage --collectCoverageFrom=src/positions.ts --collectCoverageFrom=src/layout.ts --collectCoverageFrom=src/hierarchy.ts --collectCoverageFrom=src/render.ts`) · `node --test scripts/publish-map-renderer.test.mjs` · `node scripts/publish-map-renderer.mjs` then `--check` · `pnpm test:guards` · `pnpm --filter shattered-maps-server test` · `pnpm --filter shattered-maps-client test` and `typecheck` · `pnpm exec eslint <changed files>`
Results: build OK · typecheck OK (core, client) · lint OK · tests core 1277/1277 (63 suites), server 528/528, client 1079/1079 (52 suites), guards 364/364, renderer script 14/14 · coverage `positions.ts`, `layout.ts`, `hierarchy.ts` 100/100/100/100, `render.ts` 100/99.78/100/100 (the one uncovered branch is line 895, not touched by this phase)
Tests added/updated: `render.free.test.ts` (new: a room at a decimal position drawn where it is, 0.5 cell = 50 px; two rooms half a cell apart stay two tiles; a whole-cell map's tile points unchanged; a room between cells in the way of a link makes a twist, one at the lower edge does not; the beyond tile is left out when a room between cells sits in the window of its cell, drawn when half a cell further; `classifyLink` with a set and with `Places`, edges), `positions.test.ts` (`Places`: keys, floors, window edges, half a cell), `layout.test.ts` (a neighbour of a room between cells lands one cell on with no float noise 0.14 -> 1.14 and the result passes the strict reader; a room between cells blocks the cell its exit leads to; another floor does not), `hierarchy.test.ts` (room slice neighbours of a room between cells), `scripts/publish-map-renderer.test.mjs` (positions.js in the order, and the real bundle draws decimals), `MapLayoutPanel.test.tsx` (wording after Phase 1: rounds to two decimals)
Edge cases covered: E17 (render.free.test.ts, and the same through the real bundle: no crash, no NaN, tiles not merged, drawn at their decimal positions) · E12 (every existing core, client and server test passes unchanged; the whole-cell tile points asserted verbatim) · E13/E14 from Phase 1 still hold (layout rounds derived positions)
Classifiers proposed / approved and added / declined: none.
API: none in this phase.
Incremental screenshots: none (the renderer's output is asserted as SVG text; the editor is photographed in Phases 6 and 7).
Docs: `docs/shattered-maps/surfaces.md` (module list of the bundle), `docs/shattered-maps/continent-layout.md` (the in-the-way rule), core `src/.annotated` (`/positions.ts`: `Places` and the bundle constraint). Doc-impact with `--files` lists many basename matches; checked, still accurate: docs/shattered-maps/discovery.md, legend.md, room-popup.md, terrain.md, worlds.md, verification.md, placement-tool.md, placement-tool-how-to.md, import-azah.md, user-guide.md, world-map-api.md, finding-and-browsing.md (they name `render.ts`/`layout.ts` for what a picture shows, which is unchanged for whole cells; the new behaviour is the rule in continent-layout.md), docs/shattered-maps/map-layout.md (the position rule was updated in Phase 1), docs/themes/*.md and docs/toolbox/move-vitals.md (unrelated change: map-editor-free-placement-mode, other files with the same names). `worldmap2.js` and its `.sha256` were regenerated in the DSL repo and are uncommitted there.
Skipped verification: none.

## Phase 4 — Every other reader accepts them (2026-12-26)
Commands: `pnpm --filter game-client test` (the package script runs the whole suite) · `pnpm --filter game-client exec tsc --noEmit -p tsconfig.json` · `pnpm exec eslint apps/game-client/src/features/worldmap/api.test.ts` · read-only `Grep`/`Read` of the C# site and the phone
Results: typecheck OK · lint OK · tests game-client 502 suites / 8627 tests pass · no production code changed in this phase, so no coverage to measure
Tests added/updated: `apps/game-client/src/features/worldmap/api.test.ts` (a placement with decimals on a continent and an area is kept exactly; an area page's room with `coords` {1.5, 0.25, 2} is returned unchanged)
Edge cases covered: E17 (the game client's parse keeps and passes decimals on) · E18 (found before the flag is turned on, nothing to hand to the owner)
Sibling readers, read-only (no file in either repository was changed in this phase): C# site `Server/Server.Dsl/AgentApi/WorldMapApi.cs` line 271 passes `area["placement"]` through as untyped JSON, no other C# file under `Server` reads `coords` or `placement` of the world map, and the page scripts `wwwroot/js/maps/worldmap2-page.js` and `worldmap2-search.js` read only `coords.z`. Phone `dsl-client/features/world-map/api.ts` checks a placement with `Number.isFinite` and the rest of that folder reads only `coords.z`; the phone loads the renderer from the site, and an older stored one draws decimals too (it multiplies by the pitch) with the older occupancy rounding.
Classifiers proposed / approved and added / declined: none.
API: none in this phase.
Incremental screenshots: none (no UI in this phase).
Docs: game client `src/features/worldmap/.ai-context` (the free-placement note). Doc-impact run with `--files` on the two changed files: 0 docs, 0 indexes unresolved.
Skipped verification: none.

## Phase 5 — The editor lands things freely, four levels, half a cell apart (2026-12-26)
Commands: `pnpm --filter shattered-maps-client test` (and `test --coverage --collectCoverageFrom=src/neutral/arrange.ts --collectCoverageFrom=src/neutral/arrangeDrag.ts --collectCoverageFrom=src/neutral/components/SliceView.tsx --collectCoverageFrom=src/neutral/store.ts`) · `pnpm --filter shattered-maps-client typecheck` · `pnpm exec eslint <the changed client files>`
Results: typecheck OK · lint OK · tests 1101/1101 (52 suites) · coverage `arrange.ts` 100/100/100/100 (after one more test for a room with no floor), `arrangeDrag.ts` 100/100/100/100, `store.ts` 100/100/100/100, `SliceView.tsx` 100/98.82/100/100 (the three uncovered branches, lines 215, 533 and 548, are old code in the room list and the link text, not touched here)
Tests added/updated: `arrange.test.ts` (`land` in both modes with awkward values; free moves of an area, a continent, a room, an unplaced room and a block, a block with rooms between cells without float noise; the grid edge in free mode; the half-cell refusal in both axes, exactly half a cell allowed, the landed value compared, a room between cells blocking a whole-cell drop, another floor and another area ignored, the whole block refused for one close room, a room that stays put never refused, a room with no floor treated as floor 0), `arrangeDrag.test.ts` (`cellsMoved` in free mode, no -0), `store.test.ts` (a free move lands on decimals with a whole-cell seed, no mode is snap, a refused free move stages nothing, undo and put back return the exact decimals), `service/mapPatch.test.ts` (a free move round-trips through JSON in a draft patch), `SliceView.arrange.test.tsx` (existing expectations carry `'snap'`; free drops report 1.5 and 0.5 with `'free'`; `freeAllowed` false always snaps even with Alt; Alt on the pointer event makes a drop free; Alt changed between the last move and the drop recomputes; the outline follows the free landing; the press still decides pan or arrange, with and without Alt)
Edge cases covered: E5 (arrange.test.ts, store.test.ts) · E6 (the whole block refused, arrange.test.ts) · E7 (SliceView.arrange.test.tsx, the last test, in the free way) · E8 (Alt read from the pointer event only: SliceView.arrange.test.tsx; no key listener was added, so no shortcut can fire with a modifier) · E13 (`land` with 0.1+0.2, 1.005, 7.005) · E15 (store.test.ts) · E16 (mapPatch.test.ts) · classifiers POINTER-05, POINTER-07, POINTER-08 (as above)
Classifiers proposed / approved and added / declined: none.
API: none in this phase.
Incremental screenshots: none (the page does not offer the free way yet; Phase 6 photographs it).
W1 After diagram: the "another one within half a cell on this floor?" step is `near()` in `arrange.ts`; it matches. The mode reaches `moveTarget` only through `arrange-move`; the page passes none yet.
Docs: neutral `.annotated` (arrange, arrangeDrag, SliceView). Developer and user docs (`app.md`, `user-guide.md`) change with the switch in Phase 6 and are written in Phase 7. Doc-impact run with `--files`: checked, still accurate: docs/shattered-maps/user-guide.md and docs/shattered-maps/finding-and-browsing.md (the page still snaps and says whole cells), docs/shattered-maps/legend.md, docs/standards/edge-cases/map-legend.md, docs/standards/edge-cases/pointer-interaction.md (the classifiers POINTER-05, 07 and 08 were applied, not changed), docs/themes/*.md, docs/game/themes.md, docs/superpowers/*, .claude/skills/implement-plan/SKILL.md (unrelated change: map-editor-free-placement-mode, other files that share the file name arrange.ts or SliceView.tsx).
Skipped verification: none.

## Phase 6 — The switch (2026-12-26)
Commands: `pnpm --filter shattered-maps-client test` (and `test --coverage --collectCoverageFrom=` for `placementMode.ts`, `arrangeDrag.ts`, `ArrangeBar.tsx`, `serviceClient.ts`, `NeutralApp.tsx`, `SliceView.tsx`) · `pnpm --filter shattered-maps-client typecheck` · `pnpm exec eslint <the changed client files>` · dev client rebuilt with the documented compose command (`up -d --build --no-deps shattered-maps-client`) · `bash -c 'cd /c/Projects/Shattered-AI/tools/browser-test && node map-editor-view-check.mjs'`
Results: typecheck OK · lint OK · tests 1120/1120 (53 suites) · coverage `placementMode.ts` 100/100/100/100, `arrangeDrag.ts` 100/100/100/100, `ArrangeBar.tsx` 100/100/100/100, `serviceClient.ts` 100/100/100/100, `NeutralApp.tsx` 100/99.2/100/100 and `SliceView.tsx` 100/98.82/100/100 (the uncovered branches, NeutralApp line 195 and SliceView lines 215, 533 and 548, are old code unrelated to this phase) · browser check: ALL OK
Tests added/updated: `placementMode.test.ts` (new: snap by default and for anything but exactly `free`, a failing read, a failing write, real storage; `free` written and `snap` removes the key, no other key touched), `ArrangeBar.test.tsx` (the switch only while arranging with the host flag, snap pressed first, the chip and the sentence follow the way, reports the choice, nothing without the flag even with `free` passed, nothing without a way to report; the old chip-title test updated), `serviceClient.test.ts` (`freePlacement` only when exactly true, `anonymous()` false), `service/ServiceGate.test.tsx` (new describe, six tests through the whole gate: flag off shows no switch and an Alt drop still snaps and saves whole; flag on shows it, Free lands 1.5 and 0.5 and saves so; Alt on one drop; the key is its own and snap removes it; a stored free is used when the host allows it and ignored when not), `arrangeDrag.test.ts` (the origin-aware rounding)
Edge cases covered: E7 (the press still decides: SliceView.arrange.test.tsx last test and the browser section) · E8 (Alt held on one drop in ServiceGate and in the browser, read from the pointer event) · E9 (own key, only free stored, absent is snap: placementMode.test.ts and ServiceGate) · E10 (the key has no world in it, one choice per browser; the draft keys are untouched) · E11 (the client treats the flag as the host's: a stored free is ignored without it) · E5 in the browser (a drop that would land a quarter cell from two rooms was refused with the alert text, the room did not move) · POINTER-05/07/08 again in the browser
Classifiers proposed / approved and added / declined: none.
API: none in this phase (the server's answers are scripted in the page, so this checks the editor; the server's own answers were checked in Phase 2).
Incremental screenshots: phase-06_free-mode.png (looked at: the bar shows "A drop lands" with Snap to cells and Free pressed, the chip "Lands between cells", the sentence "it lands where you let go", the room dropped between two others, and the notice "Moved 1 room."; the labels of two rooms half a cell apart run into each other on the picture, the tiles do not)
W1 After diagram: matches the built behaviour (the mode is chosen in the bar, Alt overrides for one drop, the drop lands in the mode, the half-cell test refuses or accepts).
Docs: neutral `.annotated` (serviceClient, placementMode, viewSettings untouched) and `components/.annotated` (ArrangeBar); `docs/shattered-maps/app.md` and `user-guide.md` are written in Phase 7. Doc-impact run with `--files`: checked, still accurate: docs/standards/typescript.md (it names `serviceClient.ts` as an example only: unrelated change: map-editor-free-placement-mode); the three INDEX lines are answered by the `.annotated` edits above (the client folders are untracked, so the git-based check cannot see them), and `src/styles/ArrangeBar.module.scss` only has one comment changed.
Skipped verification: none.

## Phase 7 — Documentation, guards and showcase (2026-12-26)
Commands: `node --test scripts/check-map-editor-deploy.test.mjs` · `pnpm test:guards` · `pnpm --filter shattered-maps-core build | test --coverage --collectCoverageFrom=<positions, render, layout, hierarchy, mapLayout, validate>` · `pnpm --filter shattered-maps-server build | typecheck | test --coverage --collectCoverageFrom=<validators, config, app, map-routes, map-store>` · `pnpm --filter shattered-maps-client typecheck | lint | test --coverage --collectCoverageFrom=<arrange, arrangeDrag, placementMode, ArrangeBar, serviceClient>` · `pnpm --filter game-client test` · `pnpm --filter copilot-server build | test` · `pnpm exec eslint apps/shattered-maps-server/src services/shattered-maps-core/src` · dev server and client rebuilt with the documented compose command · `SHOWCASE=1 node C:/Projects/Shattered-AI/tools/browser-test/map-editor-view-check.mjs`
Results: builds OK (core, server, Copilot server) · typecheck OK (server, client) · lint OK (client `--max-warnings=0`, server and core eslint) · tests: core 63 suites / 1278 tests, server 29 / 528, client 53 / 1120, game client 502 / 8632, Copilot server 85 / 1325, guards 365 (21 in the deploy guard file) · coverage: core `positions.ts`, `layout.ts`, `hierarchy.ts`, `validate.ts` 100/100/100/100, `mapLayout.ts` 100/100/100/100 (one test added in this phase), `render.ts` 100 stmts / 99.78 branches (line 895, the `route = false` default of `faded`, old code); server five changed files 100/100/100/100; client five changed files 100/100/100/100 · browser check ALL OK
Tests added/updated: `scripts/check-map-editor-deploy.test.mjs` (the production compose never carries `FREE_PLACEMENT`, in the server service or anywhere in the file: E11) · `services/shattered-maps-core/src/mapLayout.test.ts` (a box counts as rounded when only one of x, y, w, h had more than two decimals, four cases: the coverage of the Phase 1 counting branch)
Edge cases covered: E11 (the guard test; the client side was proven in Phase 6) · every other row was proven in its own phase (see the phases above)
Classifiers proposed / approved and added / declined: none.
API: none in this phase (checked in Phase 2).
Incremental screenshots (progress, git-ignored): phase-06_free-mode.png
Final showcase screenshots (shipped with the PR): showcase_01_free-mode.png (the switch on Free, the chip "Lands between cells", a room dropped half a cell between two others in the Tower Keep area; looked at: the labels of two rooms half a cell apart run into each other, the tiles do not), showcase_02_between-cells.png (two rooms between cells at 1.5 and 3.5, the second dropped with Alt held while Snap to cells is chosen, the chip "Snaps to whole cells", the hint "Alt held: where you let go"; looked at). No phase-* file is in showcase/ and no showcase_* file is in incremental/.
Docs: developer: `docs/shattered-maps/schema.md` (the position rule in the number rule), `map-layout.md` (two decimals in a layout file, the arrange-by-whole-cells diagram), `map-editor-server.md` (the flag row names its guard; new section "Positions between cells (FREE_PLACEMENT)" with the rollout order readers first and the W2 After diagram), `app.md` (the "no free mode" text replaced by the switch, the Alt rule, the overlap rule and the W1 After diagram; the zoom and refusal sentences), `world-map-api.md` (placement numbers may carry two decimals) · end user: `docs/shattered-maps/user-guide.md` (the switch, Alt for one drop, the half-cell rule, the refusal sentence); `finding-and-browsing.md` and `surfaces.md` were read: they make no statement about snapping (surfaces.md got its module list in Phase 3). Earlier phases updated: `map-editor-server.md`, `surfaces.md`, `continent-layout.md`, the core, server, neutral and components `.annotated` files and the game client worldmap `.ai-context`. Verified against the code: the Alt rule (`landModeOf`: Alt only turns Free on for that drop), the storage key and its values (`placementMode.ts`), the refusal texts (`arrange.ts`), the labels (`ArrangeBar.tsx`), the variable and its default (`config.ts`). A first draft of two sentences said Alt does "the other way" (it would force snap while Free is chosen): found when checking against `landModeOf` and corrected before this record.
Skipped verification: none.

### Final state
Build, typecheck, lint, tests and coverage: as in Results above, one package at a time through the package scripts. `pnpm test:guards`: 365 pass, 0 fail.
Files changed by this item: core `positions.ts` (new), `schema.ts` untouched (the owner has uncommitted edits there: its two comments about whole cells were not changed), `validate.ts`, `mapLayout.ts`, `layout.ts`, `hierarchy.ts`, `render.ts` and their tests (`render.free.test.ts` is new); server `config.ts`, `app.ts`, `validators.ts`, `map-routes.ts`, `map-store.ts`, `fixtures/working-copy.golden-free.json` (new) and their tests; client `neutral/arrange.ts`, `arrangeDrag.ts`, `store.ts`, `placementMode.ts` (new), `NeutralApp.tsx`, `components/ArrangeBar.tsx` (+ scss), `SliceView.tsx`, `MapLayoutPanel.tsx`, `service/serviceClient.ts` and their tests; game client `features/worldmap/api.test.ts`; `scripts/publish-map-renderer.mjs` (+ test) and `scripts/check-map-editor-deploy.test.mjs`; the DSL repository's `worldmap2.js` and `worldmap2.js.sha256` (regenerated, uncommitted there: the owner commits); the sibling repository's `tools/browser-test/map-editor-view-check.mjs` (untracked, mine); the six docs above and the `.annotated` / `.ai-context` files named in the earlier phases.
Documentation sweep: `node scripts/check-doc-impact.mjs <item folder>` lists 168 docs and 7 folder indexes, all from the whole working tree (other work, and name matches on common words such as layout and render). Each is recorded below; the docs of this feature (the six above) were changed, not just checked. After these lines: 0 unresolved.

Docs the script lists (checked, none holds a statement this item makes stale):

- .ai-code-review/20261002-0900-crafting-helper-v1.0.0-review.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- .ai-code-review/20261017-1350-pr160-crafting-helper/bugfix-proposal.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- .ai-code-review/20261017-1350-pr160-crafting-helper/findings.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- .ai-code-review/20261017-1350-pr160-crafting-helper/fix-log.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- .ai-code-review/20261017-1350-pr160-crafting-helper/poc/results-after-fix.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- .ai-code-review/20261017-1350-pr160-crafting-helper/poc/results-before-fix.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- .ai-code-review/20261017-1350-pr160-crafting-helper/poc/results-host-base.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- .ai-code-review/20261017-1350-pr160-crafting-helper/poc/results-host-before-fix.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- .ai-code-review/20261017-1350-pr160-crafting-helper/review.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- .ai-rules.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- .claude/skills/copilot-teach/SKILL.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- .claude/skills/copilot-train/SKILL.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- .claude/skills/pr-package/SKILL.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- .claude/skills/pr-review/SKILL.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- .claude/skills/propose-work/SKILL.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- .claude/skills/qdigest/SKILL.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- .claude/skills/qplan/SKILL.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- .claude/skills/qwen/SKILL.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- .claude/skills/report-bug/SKILL.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- .claude/skills/scope-work/SKILL.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- .claude/skills/shattered-plugin/SKILL.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- .claude/skills/tech-debt/SKILL.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- .claude/skills/tech-plan/SKILL.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- .github/copilot-instructions.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- ai-template/plugin-authoring.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- apps/auth-server/README.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- apps/dsl-color-preview/README.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- apps/dsl-log-preview/README.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- apps/dsl-log-viewer/README.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- apps/psd-viewer-client/README.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- apps/psd-viewer-server/README.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- CLAUDE.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- CODE_OF_CONDUCT.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- CONTRIBUTING.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- deploy/docker notes.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- deploy/well-known/shattered-archive-hub.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/agent/README.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/architecture/Emitted Events.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/auth-client.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/auth-server.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/claude/ai-indexes-and-completion-gate.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/claude/dependencies-and-pnpm.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/claude/docker-pinning.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/claude/emulator-testing.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/claude/qwen-delegation.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/claude/tool-lookup.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/claude/work-item-workflow.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/claude/working-posture.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/command-shortcuts.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/context.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/copilot/auditing.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/copilot/characters.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/copilot/claude-training.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/copilot/client.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/copilot/connection-labels.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/copilot/exploration.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/copilot/fight-safety.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/copilot/hints.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/copilot/log-pipeline.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/copilot/models.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/copilot/needs.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/copilot/persona-feedback.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/copilot/README.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/copilot/training-scenarios.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/copilot/trust-and-approval.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/copilot/world-memory.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/definitions.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/deploy/docker-setup.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/deploy/repo-setup.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/deploy/ubuntu-setup.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/docker.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/dsl-log-viewer/app.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/dsl-log-viewer/user-guide.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/game/chat-panes.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/game/custom-panels.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/game/gmcp-parity.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/game/hidden-input.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/game/library-sync.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/game/organizations.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/game/plugin-config.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/game/scripting-and-sharing.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/game/session-logs.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/game/stored-files.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/game/theme-creator.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/game/user-account.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/game/user-equipment.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/game/user-library.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/game/voice-dictation.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/github/dependabot-alerts-token.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/github/github-actions.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/github/github-signed-commits.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/mud-builder/commands.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/scripting/javascript.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/scripting/lua.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/scripting/python.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/scripting/script-samples/brewing.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/scripting/script-samples/crafting.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/scripting/script-samples/cross-language-globals.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/scripting/script-samples/damage.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/scripting/script-samples/legacy-tell-sound.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/scripting/scripting-summary.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/scrum-poker-user-guide.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/scrum-poker.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/shattered-maps/builder-export.md: checked, still accurate: it matches only on a common word or file name (layout, render, positions, schema); it makes no statement about a position being a whole cell
- docs/shattered-maps/import-azah.md: checked, still accurate: it matches only on a common word or file name (layout, render, positions, schema); it makes no statement about a position being a whole cell
- docs/shattered-maps/map-backup.md: checked, still accurate: it matches only on a common word or file name (layout, render, positions, schema); it makes no statement about a position being a whole cell
- docs/shattered-maps/placement-tool-how-to.md: checked, still accurate: it matches only on a common word or file name (layout, render, positions, schema); it makes no statement about a position being a whole cell
- docs/shattered-maps/placement-tool.md: checked, still accurate: it matches only on a common word or file name (layout, render, positions, schema); it makes no statement about a position being a whole cell
- docs/shattered-maps/room-popup.md: checked, still accurate: it matches only on a common word or file name (layout, render, positions, schema); it makes no statement about a position being a whole cell
- docs/shattered-maps/terrain.md: checked, still accurate: it matches only on a common word or file name (layout, render, positions, schema); it makes no statement about a position being a whole cell
- docs/standards/c.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/standards/csharp.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/standards/css.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/standards/data-classification.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/standards/edge-cases/admin-tooling.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/standards/edge-cases/api-response-caching.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/standards/edge-cases/client-session-recording.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/standards/edge-cases/cloud-synced-user-content.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/standards/edge-cases/command-templates.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/standards/edge-cases/connection-lifecycle.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/standards/edge-cases/expo-native-upgrade.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/standards/edge-cases/game-data-privacy.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/standards/edge-cases/game-text-state.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/standards/edge-cases/hidden-input-fields.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/standards/edge-cases/live-stream-views.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/standards/edge-cases/local-only-features.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/standards/edge-cases/log-extraction-pipelines.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/standards/edge-cases/log-tailing.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/standards/edge-cases/mobile-screen-insets.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/standards/edge-cases/moved-projects.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/standards/edge-cases/optional-services.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/standards/edge-cases/overlay-layout.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/standards/edge-cases/privacy-compliance.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/standards/edge-cases/public-page-seo.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/standards/edge-cases/push-notifications.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/standards/edge-cases/react-component-tests.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/standards/edge-cases/repo-governance.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/standards/edge-cases/second-window.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/standards/edge-cases/served-fallback-data.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/standards/edge-cases/shared-event-bus.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/standards/edge-cases/shared-workspace-packages.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/standards/edge-cases/test-environments.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/standards/edge-cases/theming-dark-mode.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/standards/edge-cases/unread-indicators.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/standards/edge-cases/web-archive-crawl.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/standards/edge-cases/web-to-app-port.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/standards/edge-cases/work-item-folders.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/standards/javascript.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/standards/kotlin.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/standards/README.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/standards/scss.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/standards/swift.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/styles/style-snippets/right-pane_gourd-left.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/superpowers/plans/2026-09-14-custom-hud-layout.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/superpowers/plans/2026-09-17-crafting-orders.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/superpowers/plans/2026-10-02-crafting-helper-v1.0.0-review-fixes.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/superpowers/specs/2026-09-14-custom-hud-layout-design.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/superpowers/specs/2026-09-17-crafting-orders-design.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/themes/creating-a-theme.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/themes/gotchas.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/themes/README.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/themes/tokens-and-palettes.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/web-client.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- docs/web-server.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- LICENSING.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- PRIVACY.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- README.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item
- SECURITY.md: unrelated change: other work in the same working tree (name match only); checked, still accurate for this item

Folder indexes the script lists (none holds a file this item changed except where said; this item's own folders, `services/shattered-maps-core/src/`, `apps/shattered-maps-server/src/`, `apps/shattered-maps-client/src/neutral/`, `apps/shattered-maps-client/src/neutral/components/` and `apps/game-client/src/features/worldmap/`, were updated in their phases):

- repo root: unrelated change: other work in the same working tree; not this item's folder
- apps/game-client/src/features/plugins: unrelated change: other work in the same working tree; not this item's folder
- apps/game-client/src/features/worldmap/fog: unrelated change: other work in the same working tree; not this item's folder
- apps/game-client/src/testing: unrelated change: other work in the same working tree; not this item's folder
- apps/mud-builder-client/src/api: unrelated change: other work in the same working tree; not this item's folder
- apps/mud-builder-server/src/routes: unrelated change: other work in the same working tree; not this item's folder
- deploy/scripts: unrelated change: other work in the same working tree; not this item's folder
