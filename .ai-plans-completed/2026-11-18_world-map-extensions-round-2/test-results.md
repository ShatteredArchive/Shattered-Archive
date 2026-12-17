# Test results: World map extensions, round 2

## Baseline (2026-11-27, before Phase 1)

Commits: ShatteredArchive `a2d812d` (release/dev) · DSL `9407cfab` (main) · shatteredarchive-mobile `206e63f` (the plan was written against `3343d8f`).
Uncommitted changes of the owner's were present in all three repos before the work started and are left alone.

| Package | Command | Result |
|---|---|---|
| shattered-maps-core | `pnpm --filter @shatteredarchive/shattered-maps-core build` / `test` | build OK · 605/605 (32 suites) |
| copilot-server | `pnpm --filter @shatteredarchive/copilot-server build` / `test` | build OK · 1078/1078 (63 suites) |
| game-client | `pnpm --filter @shatteredarchive/game-client test` / `build` | 4162/4162 (246 suites) · build OK |
| root | `pnpm typecheck` · `pnpm lint` | OK · 0 errors, 296 warnings (limit 300) |
| DSL site | `dotnet test C:/Projects/DSL/Server/Server.Dsl.Tests -c Release` | 1021/1021 |
| DSL scripts | `node --test C:/Projects/DSL/Server/scripts/*.test.mjs` | 28/28 |
| mobile | recorded before Phase 10 (first phase that touches it) | |

Pre-existing, not part of any baseline command above: `node scripts/publish-map-renderer.mjs --check` reports that the website's
`worldmap2.js` differs from the build. None of the four bundled modules (`schema`, `hierarchy`, `terrainPalette`, `render`) is changed by this
work at that point; one changed in #168 (2026-11-26) after the bundle was last published (2026-11-14). Phase 4 step 4.5 republishes it.

## Phase 1 — The locator and its measurement (2026-11-27)

Commands:
- `pnpm --filter @shatteredarchive/shattered-maps-core build`
- `pnpm --filter @shatteredarchive/shattered-maps-core exec jest --config ./jest.config.cjs --runInBand --coverage --collectCoverageFrom='src/locate/{locator,roomText,replay}.ts'`
- `node --test services/shattered-maps-core/scripts/replay-locator.test.mjs` · `pnpm test:guards`
- `pnpm --filter @shatteredarchive/copilot-server build` / `test`
- `pnpm typecheck` · `pnpm lint` · `eslint` and `prettier --write` on the changed files
- `node scripts/check-local-only.mjs` · `node scripts/check-private-names.mjs`

Results: build OK · typecheck OK · lint 0 errors, 296 warnings (as baseline) · core 658/658 (35 suites) · copilot-server 1078/1078 ·
replay script 3/3 · guards 137/137 · local-only OK · private names OK · coverage of `locator.ts`, `replay.ts`, `roomText.ts`: 100% statements,
branches, functions and lines.

Tests added: `locate/locator.test.ts`, `locate/roomText.test.ts`, `locate/replay.test.ts`, `scripts/replay-locator.test.mjs` (added to
`test:guards`). `parseRoom.test.ts` is unchanged and green.

Edge cases covered:
- E1: wrong link leaves one candidate, next move contradicts, trust drops and widens (`locator.test.ts`).
- E50 / MAPID-03: not sure after an unchanged view or among six look-alikes (`locator.test.ts`); replay over all logs, below.
- E2: look-alikes are all returned with their own ids; the locator has no contents input (`locator.test.ts`).
- E8: refresh eats the queued move, then an arrival with none (`locator.test.ts`).
- E10: darkness keeps the position and marks the next move unknown (`replay.test.ts`); follow, flee and teleport widen (`locator.test.ts`).
- E12 / ANSI-01: wrapped escape rejoined, unknown colour left as plain text (`roomText.test.ts`). "Raw kept for display" is Phases 8 and 9.
- E13 / ANSI-02: operating-system command removed before the bell; input untouched (`roomText.test.ts`).
- E40 / LOGTAIL-01: only `.jsonl`, found by listing, plain-text twin ignored, half-written last line counted and skipped
  (`replay.test.ts`, `replay-locator.test.mjs`).

Classifiers proposed / approved and added / declined: MAPID-03 proposed and added (user approved 2026-11-27).
API: none in this phase. Incremental screenshots: none (no UI).

### Replay measurement (step 1.5)

Counts only. `node services/shattered-maps-core/scripts/replay-locator.mjs --logs <game-server log folder> --map <published map folder>
--from 2026-11-20 --to 2026-11-27` (16 files, 14,076 arrivals, 13,147 on the map, 929 off it, 510 dark views, 364 movement failures,
1,546 arrivals without a typed move, 1,898 with no room of that title having the same exits).

| Candidates per arrival on the map | Rule before this work | Locator, final rules |
|---|---|---|
| 1 | 7,787 (59.2%) | 10,883 (82.8%) |
| 2-3 | 3,062 | 1,695 |
| 4-10 | 1,439 | 407 |
| 11 or more | 859 | 162 |

Sure on 8,249 arrivals (62.7%). Contradicted moves 242, sure again after one 123. **Sure claims a later one-title room could check: 5,509, of
which 16 (0.29%) were contradicted.**

Over all 403 log files (82,658 arrivals, 71,457 on the map): one candidate 84.2% (title rule 64.0%), sure 65.5%, 114 of 25,629 checkable claims
(0.44%) contradicted. These are the figures of the built code; they match the review below.

The scope's rough replay said 59% and 94%. The 59% reproduces. The 94% was plain link following, which the final rules do not do (A1).

Rule comparison that led to A1, same week (before the guard): as planned 82.8% one candidate / 66.4% sure / 28 of 5,739 contradicted ·
keep only if stuck 94.9% / 74.9% / 58 of 6,492 · never keep 94.1% / 72.9% / 45 of 6,435.

On the stretches of all 403 log files spent in two look-alike areas:

| Rule | Gahboom Hill (5,200 arrivals, 42 days): one candidate · sure · contradicted | The Spirit World (262 arrivals, 4 days): one candidate · sure · contradicted |
|---|---|---|
| As planned | 78.4% · 23.6% · 10 of 313 | 28.2% · 28.2% · 9 of 21 |
| Keep only if stuck | 84.6% · 25.4% · 17 of 325 | 69.5% · 66.4% · 46 of 67 |
| Never keep | 83.3% · 22.8% · 12 of 295 | 64.5% · 61.8% · 45 of 59 |
| As planned + guard (chosen) | 78.4% · 20.4% · 5 of 271 | 28.2% · 22.5% · 5 of 15 |

Limits: neither the logs nor the map hold room numbers, so "contradicted" is judged by walking the map's links backwards; 96% of the Spirit
World's links were never walk-verified. The replay uses map links only (no learned links) and does not apply the old rule's "more than 4 areas"
cut.

The first guard (A1) was approved on Gahboom Hill figures alone; its cost on general play was told to the user afterwards, which led to the
review below and to A3. The tables above this line that name A1 are the record of that first choice.

Docs: `services/shattered-maps-core/src/.ai-context`, `apps/copilot-server/src/world/.annotated`. Developer doc `docs/shattered-maps/locating.md`
is Phase 3 step 3.6 · no end-user effect: nothing uses the locator yet.
Skipped verification: none.

### Final gate, Phase 1 (2026-11-27, after A3)

core build OK, 658/658, 100% coverage of the three new files · copilot-server build OK, 1078/1078 in 20 consecutive runs · typecheck OK ·
lint 0 errors, 296 warnings · eslint and prettier clean on the changed files · guards 137/137 · local-only and private-names OK · doc impact 0.

Test fixes outside the phase (A4): `bootstrap.toggle.test.ts` (two waits) and `bootstrap.test.ts` (one wait). Before them the package failed
about one full run in three at the gate.

### Doc impact, Phase 1

- .ai-code-review/20261017-1350-pr160-crafting-helper/bugfix-proposal.md: unrelated change: the word "replay" in a crafting-helper review
- apps/auth-server/README.md: unrelated change: "replay protection" in auth
- docs/auth-server.md: unrelated change: "code-replay refusal" in auth
- docs/copilot/log-pipeline.md: checked, still accurate: speaks of the tailer replaying history, not changed
- docs/mud-builder/README.md: unrelated change: "re-replay" and a builder "allocator", no locator
- docs/shattered-maps/terrain.md: checked, still accurate: names parseRoomData of terrain.ts, not parseRoom.ts
- docs/shattered-maps/verification.md: checked, still accurate: the Azah tracer replay is unchanged
- docs/shattered-maps/world-map-api.md: checked, still accurate: names replay:trace only
- docs/shattered-maps/worlds.md: checked, still accurate: world targets of replay:world are unchanged
- repo root: checked, still accurate: package.json only gained a test file in test:guards; nothing for the root index
- apps/game-client/src/styles: unrelated change: LazyLoadBoundary.module.scss was untracked in the tree before this work

unrelated change (named only by files that were already modified before this work, for example the lazy-load boundary work and the nginx config): .ai-code-review/20261002-0900-crafting-helper-v1.0.0-review.md · .ai-code-review/20261017-1350-pr160-crafting-helper/findings.md · .ai-code-review/20261017-1350-pr160-crafting-helper/fix-log.md · .ai-code-review/20261017-1350-pr160-crafting-helper/review.md · .claude/skills/implement-plan/SKILL.md · .claude/skills/pr-review/SKILL.md · .claude/skills/shattered-plugin/SKILL.md · .github/copilot-instructions.md · ai-template/plugin-authoring.md · apps/dsl-color-preview/README.md · apps/dsl-log-preview/README.md · CLAUDE.md · deploy/well-known/shattered-archive-hub.md · docs/agent/services-map.md · docs/architecture/Emitted Events.md · docs/claude/ai-indexes-and-completion-gate.md · docs/claude/work-item-workflow.md · docs/context.md · docs/copilot/characters.md · docs/copilot/client.md · docs/copilot/README.md · docs/copilot/server-api.md · docs/copilot/trust-and-approval.md · docs/definitions.md · docs/deploy.md · docs/docker.md · docs/game-client.md · docs/game/chat-panes.md · docs/game/contribute.md · docs/game/gmcp-parity.md · docs/game/plugin-config.md · docs/game/simulacrum-admin.md · docs/game/user-account.md · docs/game/user-equipment.md · docs/ports.md · docs/shattered-maps/continent-layout.md · docs/shattered-maps/map-backup.md · docs/shattered-maps/surfaces.md · docs/standards/edge-cases/local-only-features.md · docs/standards/scss.md · docs/standards/typescript.md · docs/superpowers/plans/2026-09-14-custom-hud-layout.md · docs/superpowers/plans/2026-09-17-crafting-orders.md · docs/superpowers/plans/2026-10-02-crafting-helper-v1.0.0-review-fixes.md · docs/superpowers/specs/2026-09-14-custom-hud-layout-design.md · docs/superpowers/specs/2026-09-17-crafting-orders-design.md · docs/themes/creating-a-theme.md · docs/themes/gotchas.md · docs/themes/README.md · docs/web-server.md · README.md

### Review of the "sure" rule, asked for by the user (2026-11-27; the user chose "view unchanged, or 6+ alike": A3)

All 403 log files, 71,457 arrivals on the map. Every rule leaves the candidates and dots the same (one candidate 84.2%); only "sure" differs.
"Wrong" is a sure claim a later one-title room cannot have come from by the map's links (a proxy, not ground truth). "View unchanged": after
the move the game showed the same name, sector and exits as before.

| Rule: not sure when ... | Sure on | Wrong, all play | Gahboom Hill | The Spirit World |
|---|---|---|---|---|
| never held back (plan as written) | 68.1% | 168 of 26,361 (0.64%) | 10 of 312 | 9 of 21 |
| 2+ matching rooms look alike (A1, replaced) | 58.6% | 144 of 22,033 (0.65%) | 5 of 270 | 5 of 15 |
| 3+ look alike | 61.9% | 152 of 23,372 (0.65%) | 10 of 311 | 5 of 15 |
| 6+ look alike | 66.8% | 157 of 25,822 (0.61%) | 10 of 312 | 5 of 16 |
| 2+ alike, only in areas with 25%+ rooms alike | 59.3% | 151 of 22,186 (0.68%) | 10 of 312 | 5 of 15 |
| 2+ alike, only in areas with 50%+ rooms alike | 60.0% | 155 of 22,361 (0.69%) | 10 of 312 | 5 of 15 |
| view unchanged | 66.8% | 125 of 26,165 (0.48%) | 9 of 294 | 9 of 20 |
| **view unchanged, or 6+ alike (A3, built)** | 65.5% | 114 of 25,629 (0.44%) | 9 of 294 | 5 of 15 |
| view unchanged, or 3+ alike | 60.9% | 109 of 23,200 (0.47%) | 9 of 294 | 5 of 15 |
| view unchanged, or 2+ alike | 57.8% | 101 of 21,911 (0.46%) | 4 of 257 | 5 of 15 |
| view unchanged, or alike over a never-walk-verified link | 65.2% | 118 of 25,566 (0.46%) | 6 of 285 | 9 of 20 |

What each takes away from "never held back" (same claims): A1 removes 6,778 claims, wrong 0.55% against 0.65% for those it keeps. "View
unchanged" removes 938, wrong 21.9% against 0.48%. "Unchanged or 6+" removes 1,803, wrong 7.4% against 0.44%.

Split by alternate log days (A / B) the same pattern holds: A1 removed 0.62% / 0.48% (kept 0.53% / 0.81%); "view unchanged" removed 20.7% / 23.8%;
"unchanged or 6+" removed 7.4% / 7.4%.

Notes: neither Gahboom Hill nor the Spirit World is marked as a maze; Gahboom's look-alike share is 18.6%, so an area-based "maze only" rule
never reaches it, while Algoron Threadworks (52% alike, 7,439 checkable claims, 0.71% wrong) would count. Enchanted Forest has 39 wrong of 215
claims that no rule changes: the likeliest cause is wrong map links there (not checked). The combined rules were chosen after seeing the first
pass, so their figures are likely a little better than on new play; the Spirit World figures rest on 15 to 21 cases.

## Phase 2 — One position service in the client (2026-11-27)

Commands:
- `pnpm --filter @shatteredarchive/game-client test` · `build` · `pnpm typecheck` · `pnpm lint` · eslint and prettier on the changed files
- `jest --coverage` over `features/worldmap`, `features/movement`, the window and page tests
- `pnpm test:guards` · `node scripts/check-local-only.mjs` · `node scripts/check-private-names.mjs`

Results: build OK · typecheck OK · lint 0 errors, 296 warnings · tests 4198/4198 (249 suites) · guards 137/137 · local-only and private names OK ·
coverage: `session.ts`, `learnedLinks.ts`, `roomTextBuffer.ts`, `useWorldMap.ts`, `visitRecorder.ts`, `world.ts` 100% lines and branches;
`positionService.ts` 100% lines, 98% branches (one defensive guard against answering a request twice).

Tests added/updated: `position/positionService.test.ts`, `roomTextBuffer.test.ts`, `learnedLinks.test.ts`, `session.test.ts` (following, learned
links, search cache, skip, setHere, own rooms), `visitRecorder.test.ts`, `useWorldMap.test.tsx`, `movementTracker.roomCache.test.ts` (arrival
event), `WorldMapWindow.test.tsx` (doubles and timing).

Edge cases covered:
- E3 / EVENTBUS-02: service, window binding and recorder together, one arrival is one `observe` (service test).
- E4 / EVENTBUS-01: the app's other listeners of the three events still receive (service test); listener keys are per service.
- E5 / CONNLIFE-02: a drop aborts, clears the queue and text, resets the session, ignores the late answer (service test).
- E6 / CONNLIFE-01, -03: only a "down" session change resets (late closes of replaced sockets are filtered before it by `useGameConnection`); the
  world and scope of the arrival are used after a world change (service test).
- E7 / LIVESTRM-01: at most 400 lines; cleared on arrival and command; listener removed on unbind (buffer and service tests).
- E9: order kept, nothing cancelled, over 20 waiting drops to the newest, search skipped while a newer one waits (service and session tests).
- E11: unmapped or unreachable empties the walk; the recorder records nothing (session and recorder tests).
- E18 / CLOUDSYNC-03: a learned link to a room no area has is kept and not followed (session test).
- E31: a room only the player's layer holds is tracked (session test).
- E49: learned only between two sure positions, dropped when a later step disproves it (session test).
- Item 22 with the map closed: no subscriber means no render; a title is searched once (service and session tests).

API: none. Incremental screenshots: none (the window's look is unchanged; Phase 3 changes it).
Not checked: nothing was run against the live game; the description reading in the client follows the same rules as the log replay.
Docs: `docs/shattered-maps/surfaces.md`, `user-guide.md` (one sentence; the full wording is Phase 3) · indexes of `features/worldmap`,
`worldmap/fog`, `features/movement`, `pages`.
Skipped verification: none.

### Doc impact, Phase 2

- .ai-rules.md: unrelated change: matched the word "session" only
- .claude/skills/copilot-teach/SKILL.md: unrelated change: matched the word "session" only
- .claude/skills/copilot-train/SKILL.md: unrelated change: matched the word "session" only
- .claude/skills/propose-work/SKILL.md: unrelated change: matched the word "session" only
- .claude/skills/report-bug/SKILL.md: unrelated change: matched the word "session" only
- .claude/skills/scope-work/SKILL.md: unrelated change: matched the word "session" only
- .claude/skills/tech-debt/SKILL.md: unrelated change: matched the word "session" only
- .claude/skills/tech-plan/SKILL.md: unrelated change: matched the word "session" only
- docs/agent/auth-service.md: unrelated change: matched the word "session" only
- docs/auth-client.md: unrelated change: matched the word "session" only
- docs/claude/emulator-testing.md: unrelated change: matched the word "session" only
- docs/claude/tool-lookup.md: unrelated change: matched the word "session" only
- docs/claude/working-posture.md: unrelated change: matched the word "session" only
- docs/copilot/claude-training.md: unrelated change: matched the word "session" only
- docs/copilot/hints.md: unrelated change: matched the word "session" only
- docs/copilot/models.md: unrelated change: matched the word "session" only
- docs/copilot/persona-feedback.md: unrelated change: matched the word "session" only
- docs/copilot/teacher-loop.md: unrelated change: matched the word "session" only
- docs/dictation.md: unrelated change: matched the word "session" only
- docs/game-server.md: unrelated change: matched the word "session" only
- docs/game/questbot.md: unrelated change: matched the word "session" only
- docs/github/dependabot-alerts-token.md: unrelated change: matched the word "session" only
- docs/scripting/plugins.md: unrelated change: matched the word "session" only
- docs/scrum-poker-user-guide.md: unrelated change: matched the word "session" only
- docs/scrum-poker.md: unrelated change: matched the word "session" only
- docs/shattered-maps/schema.md: checked, still accurate: matched the word "session" only; the map file is unchanged
- docs/standards/data-classification.md: unrelated change: matched the word "session" only
- docs/standards/edge-cases/automation-run-loops.md: checked, still accurate: names the movement tracker's head timeout, which is unchanged
- docs/standards/edge-cases/connection-lifecycle.md: unrelated change: matched the word "session" only
- docs/standards/edge-cases/README.md: unrelated change: matched the word "session" only
- docs/standards/edge-cases/test-environments.md: unrelated change: matched the word "session" only
- docs/standards/edge-cases/web-archive-crawl.md: unrelated change: matched the word "session" only
- docs/standards/edge-cases/web-to-app-port.md: unrelated change: matched the word "session" only
- docs/standards/edge-cases/work-item-folders.md: unrelated change: matched the word "session" only
- PRIVACY.md: checked, still accurate: does not describe map storage; learned links are room ids kept in the browser only and are not backed up

## Phase 3 — Showing confidence (2026-11-27)

Commands: `pnpm --filter @shatteredarchive/game-client test` · `build` · `pnpm typecheck` · `pnpm lint` · eslint · `jest --coverage` over the
changed files · guards · local-only · private names · doc impact.

Results: build OK · typecheck OK · lint 0 errors, 296 warnings · tests 4208/4208 (one added for the page following with the map closed, `MainContainer.map.test.tsx`) · guards 137/137 · coverage `viewport.ts`, `useWorldMap.ts` 100%;
`WorldMapWindow.tsx` 100% lines, 99.7% branches (one guard for a press with no area, which the button cannot reach) · doc impact 0 unresolved.

Tests added/updated: `viewport.test.ts` (radius and opacity at 1, 0.5, 0.02, offset, tiny tile), `WorldMapWindow.test.tsx` (dot order under
labels, sizes and opacity, hardly-possible room has no dot, stairs offset, floor follow after a hand-picked floor and not without a floor change,
"I am here" accepted and refused), `MapHelp.test.tsx`.

Edge cases: E48 refused with a message, state unchanged (window and service tests). E14 dot cap constant and filter (viewport and window tests);
the SVG is not redrawn when only the position changes (existing "without redrawing the picture" test).

API: none. Docs: `docs/shattered-maps/locating.md` (new, with the workflow as built), `user-guide.md`, `surfaces.md`, in-app help
(`MapHelp.tsx`) · indexes of `components` and `docs/shattered-maps`.
UI check (3.8): `docker compose -p shatteredarchive -f deploy/docker-compose.shattered-archive-experimental.yml build game-client` then
`up -d --no-deps game-client` (the image also carries the owner's uncommitted lazy-load and nginx changes), then
`node playwright/phase-03-simulacrum.mjs`: a visible browser, local origins only, the Simulacrum, no page errors. Only the map window is
photographed.

| Shot | Seen | How the state was reached |
|---|---|---|
| `phase-03_01-temple` | sure dot low on a stair tile, arrow readable | recall |
| `phase-03_02-followed-upstairs` | the view went to floor +1 with the character (item 2) | walked |
| `phase-03_03-picked-another-floor`, `04-followed-after-pick` | picked floor, then the character moved there: dot shown | walked |
| `phase-03_05-walked-to-main-street` | sure on Main Street | walked |
| `phase-03_06-further-along` | two rooms, likelier one tighter (radius 8.8 against 15.2), status wraps | walked |
| `phase-03_07-probably`, `08-several` | wide faint dot; two equal dots | arrivals given to the real service by the script |
| `phase-03_09-selected`, `10-i-am-here` | the button on the selected room; after it, "You are here" | press |

The floor-follow shot 04 ends on the floor that had been picked, so the clearing of a hand-picked floor itself is proven by the window test, not
by the picture. The first runs showed "The map is offline": the site's cached answers had no CORS header (E51). After the site fix below (A8) the walk
was run again against the real site, with nothing added by the script: the same states and figures, no page errors. The shots kept are from that run. Two other runs failed for the character's reasons (no movement points; an exit that needs flying).

Noticed, not changed: while another floor is picked the status reads "You are here · Up 1" with the floor being looked at, not the player's (this
was so before).

Incremental screenshots: `screenshots/incremental/phase-03_01..10-*.png` (git-ignored).
Skipped verification: none.

## Site fix: CORS header on cached answers (2026-11-27, A8)

Commands: `dotnet test C:/Projects/DSL/Server/Server.Dsl.Tests -c Release` · `C:/Projects/DSL/Server/deploy-local.ps1`.
Results: guard red before the fix, green after · 1034/1034 · deployed, the deploy script's checks 0 failing.

API (local, after the deploy), `GET /api/world-map/sandbox/index`, status 200 throughout:

| Request | `Access-Control-Allow-Origin` |
|---|---|
| game client origin (fills the cache), then again (cached) | the game client's, both |
| no Origin (cached) | none |
| game client after that (cached) | the game client's |
| another allowed origin (cached) | that origin's |
| an origin not allowed (cached) | none |
| a fresh URL filled without an Origin, then the game client | the game client's |
| two different `search?q=` values | each answered for its own query |

Production, before any deploy of the fix, three GETs of `/api/world-map/index` with the game client's origin (approved by the user): header present
on the first, **absent on the two cached ones**. Body: audited, published 2026-11-14, version `9f932136ab4d0122`, 391 areas, 8 continents (same as
the repository).

Edge cases: E51 / APICACHE-01 as above. Docs: `docs/shattered-maps/world-map-api.md`, DSL `Server.Web.Public/.annotated`,
`Server.Dsl.Tests/.annotated`, `docs/standards/edge-cases/api-response-caching.md` and its index row.

## Phase 4 — Renderer and schema (2026-11-27)

Commands: core `build`, `jest --coverage` (`render`, `validate`, `fog`, `schema`) · game-client, shattered-maps-client, copilot-server `test` and
`build` · `pnpm typecheck` · `pnpm lint` · `node scripts/publish-map-renderer.mjs` then `--check` · `dotnet test` on the site.

Results: core 688/688 (36 suites), the four files 100% statements and branches · game client 4208/4208 · Mapper 265/265, build OK · Copilot
server 1078/1078 · typecheck OK · lint 0 errors, 296 warnings · bundle published and `--check` clean · site 1034/1034.
The existing render tests pass unchanged, so a picture without the new options is as before.

One site test failed once in eight runs: `ClassManaDataTests.LookupIgnoresCaseAndPunctuation_AndUnderstandsEnchantorAsEnchanter` (class data,
not touched here; three runs right after passed). Likely cause, not proven: it reads a static class cache that other test classes use in
parallel. That code holds the owner's uncommitted class work, so it is left for the owner to decide.

Tests added: `render.options.test.ts` (each option on and off, the eight arrow directions, the loop's size, doors in every place and none on
stairs, strict reader, fog).

Edge cases: E29 (theme is a render input), E30 (nothing unvisited named under fog), E32 (taken cell, missing target, stair: arrow only).

UI check: `playwright/phase-04-renderer.mjs` (fixture data, both themes). Seen: arrows pointing each way, past-the-edge rooms with area and
continent, a door on a join and beside a chip, a lock, a loop clearly visible, faint rooms. Fixed from the first pictures: a cut continent name
and lines showing through faint tiles. Shots: `screenshots/incremental/phase-04_light.png`, `phase-04_dark.png`.

Docs: `docs/shattered-maps/schema.md`, `surfaces.md` · index `services/shattered-maps-core/src/.ai-context`. No end-user effect: no page passes
the new options yet. The turned arrow does reach the website with the next site deploy.
Skipped verification: none.

### Doc impact, Phase 4

- .claude/skills/pr-package/SKILL.md: unrelated change: matched the word schema
- .claude/skills/qwen/SKILL.md: unrelated change: matched the word validate
- docs/claude/qwen-delegation.md: unrelated change: matched the word validate
- docs/game/scripting-and-sharing.md: unrelated change: matched the word schema
- docs/game/user-library.md: unrelated change: matched the word render
- docs/github/github-actions.md: unrelated change: matched the word validate
- docs/shattered-maps/app.md: checked, still accurate: the Mapper passes no new option; an off-page link is still a stub ending in an arrow
- docs/shattered-maps/builder-export.md: checked, still accurate: matched the word schema; the export does not carry doors
- docs/shattered-maps/import-azah.md: checked, still accurate: matched schema and validate; doors on import are Phase 12 (step 12.7)
- docs/standards/edge-cases/expo-native-upgrade.md: unrelated change: matched the word render
- docs/standards/edge-cases/live-stream-views.md: unrelated change: matched the word render
- docs/standards/edge-cases/mobile-screen-insets.md: unrelated change: matched the word render
- docs/standards/edge-cases/pointer-interaction.md: unrelated change: matched the word render
- docs/standards/edge-cases/public-page-seo.md: unrelated change: matched the word render
- docs/standards/edge-cases/theming-dark-mode.md: checked, still accurate: general rules for themed UI, applied here (E28 in later phases); names no renderer behaviour that changed
- docs/standards/edge-cases/unread-indicators.md: unrelated change: matched the word render
- SECURITY.md: checked, still accurate: matched the word validate; the strict map reader only gained one enumerated field

## Phase 5 — Fog with confidence, and its backup (2026-11-27)

Commands: game client `test`, `build`, `jest --coverage` over the fog and sync files · `pnpm typecheck` · `pnpm lint` · `dotnet test` on the site ·
`deploy-local.ps1` · the game-client image rebuilt and recreated · `node playwright/phase-05-fog.mjs`.

Results: game client 4223/4223 plus one assertion added after (fog tests 46/46) · build OK · typecheck OK · lint 0 errors, 296 warnings · coverage
`useVisited.ts`, `visitRecorder.ts`, `backup.ts`, `visits.ts` 100% lines and branches · site 1046/1046.

Tests added/updated: `visits.test.ts` (less sure records, old records, merge), `visitRecorder.test.ts`, `backup.test.ts` (send, take back, older
site fallback, two browsers), `useVisited.test.tsx`, `WorldMapWindow.test.tsx` (faint tile, then solid), `MapHelp.test.tsx`,
`MapVisitSyncTests.cs` (12 new).

Edge cases: E14 (grouped writes, one notice, 200 cap), E15 / CLOUDSYNC-04 (older-site fallback test; the real endpoint accepts the field), E16
(what the client sends is what the site accepts: real POST below), E17 (two browsers, one never loaded), E18 (ids that left the map are kept; the
renderer ignores certainty for rooms it does not draw), E21 (old records read as sure with no write).

API: `POST http://localhost:5000/api/user-content/map-visits/sync`, signed in with the local test account (token never left the page), world
`sandbox`, probe character `Phase5-Check`:

| Body | Status | Answer |
|---|---|---|
| sure `[A]`, tentative `{B: 0.4, A: 0.5}` | 200 | world keys `visited, added, tentative`; sure `[A]`, tentative `{B: 0.4}` |
| tentative `{B: 0.2}` | 200 | tentative still `{B: 0.4}` |
| tentative `{B: 2}` | 400 | `world 'sandbox': tentative: how sure must be over 0 and at most 1` |

The probe entry stays in the test account's backup (there is no per-entry delete).

UI check: fog on ("rooms my account has visited"), a walk and one arrival with no walk behind it: 12 rooms drawn, 8 of them faint (opacity 0.4 and
0.77), 4 solid; the browser holds 4 `visit|` and 8 `visitc|` records; no page errors. Shot `screenshots/incremental/phase-05_fog.png` (at Fit
size the fading is visible but small; the window test checks the values).

Docs: `docs/shattered-maps/map-backup.md`, `user-guide.md`, in-app help · `features/worldmap/fog/.ai-context`, DSL `Server.Dsl` index.
**Deploy order for production: the site before the game client.**
Skipped verification: none.

### Doc impact, Phase 5

- deploy/docker notes.md: unrelated change: matched the word backup
- docs/game/library-sync.md: unrelated change: matched the word backup, not the map backup
- docs/game/organizations.md: unrelated change: matched the word backup
- docs/mud-builder/commands.md: unrelated change: matched the word backup

## Phase 6 — Site API: neighbours of exits and room text (2026-11-27)

Commands: `dotnet build -c Release` · `dotnet test C:/Projects/DSL/Server/Server.Dsl.Tests -c Release` · `deploy-local.ps1` · live calls.

Results: build OK · tests 1062/1062 (16 new in `WorldMapBeyondAndLookTests.cs`).

Edge cases: E33 (400 malformed, 404 unknown, map text when nothing observed, description or exits must match among same-named sightings), E34
(an observed object name never appears in an answer), E39 (a map with no lookup answers its own text; the Simulacrum route live: `map`).

API, local site, after the deploy:

| Request | Status | Answer |
|---|---|---|
| `GET /api/world-map/area/{id}?limit=300` | 200 | `beyond` 21 entries, keys `id,title,areaId,areaName,next`; 19 with further rooms, at most 2; none on another continent in this area |
| `GET /api/world-map/room/{observed}/look` | 200 | `source: observed`; `rawTitle, rawDescription, exitsLine`; colour codes present; ETag starts with the versionId |
| `GET /api/world-map/room/{unobserved}/look` | 200 | `source: map`; plain `rawDescription` |
| `GET /api/world-map/room/Not%20A%20Room/look` | 400 | the id rule |
| `GET /api/world-map/room/zz-no-such-room/look` | 404 | no such room |
| `GET /api/world-map/sandbox/room/{id}/look` | 200 | `source: map` |

Docs: `docs/shattered-maps/world-map-api.md`, DSL `docs/agent/world-map-api.md` · DSL `AgentApi/.annotated`. No end-user effect: no page reads
the new data yet. Production needs the owner's site deploy.
Skipped verification: none.

## Phase 7 — Game client map chrome and exploring (2026-11-27)

Commands: `pnpm --filter game-client test --runInBand` · jest `--coverage` over the new and changed files · `pnpm lint` · `pnpm typecheck` ·
`docker compose ... build game-client` + `up -d --no-deps game-client` · `node playwright/phase-07-chrome.mjs`.

Results: build OK · typecheck OK · lint 0 errors, 296 warnings (limit 300) · tests 4244/4244 (250 suites) · coverage: areaGroups.ts,
MapAreaPicker.tsx, MapLegend.tsx, MapTutorialCard.tsx and settings.ts 100%; WorldMapWindow.tsx 99.77% statements, 99.73% branches, 100% lines
(the one unexecuted statement is the Phase 3 guard against "I am here" with no area).

Tests added/updated: new `MapPanels.test.tsx`; `WorldMapWindow.test.tsx` (panels and Escape, picking an area with and without a known position,
a fogged pick, selection ring and trace, the tip and its reset, opening scale 0.7, dark label colour); `settings.test.ts`; `MapHelp.test.tsx`.

Edge cases covered: E19 and SETTINGS-01/-02/-04 (strict true, no frozen default, one write path: settings tests); E20 and SETTINGS-03/-07
(`parseSettings` on every route); E22 and SETTINGS-06 (absent = not seen, reset writes false); E26 and POINTER-01/-02/-03 (drag and wheel tests,
unchanged capture rule); E27 (second click clears, a drag does not toggle); E28 and TH-01 to TH-04 (screenshots: dark scrollbars on the list,
legend and menu, themed search field and text selection, hover, keyboard focus ring, disabled controls); E30 (the picker lists every area and a
chosen one is drawn fogged); E52 (menu scrolls: screenshots of its top and bottom, `scrollHeight > clientHeight`).

How E28 was checked: headless Chromium hides scrollbars by default, so the script launches without that flag; the first set of shots, taken with
it, could not show a scrollbar or a keyboard focus ring and was replaced.

Classifiers proposed / approved and added / declined: OVERLAY-01 proposed, approved and added (new `docs/standards/edge-cases/overlay-layout.md`).
API: none in this phase.
Incremental screenshots: phase-07_01-areas, 02-areas-no-match, 03-areas-filtered-hover, 04-maze-with-tip, 05-selected-and-traced, 06-legend,
07-legend-bottom-focus, 08-settings-menu, 09-settings-menu-bottom (.png).
Docs: `MapHelp.tsx` · end user: `docs/shattered-maps/user-guide.md` · indexes: `components/.annotated`, `styles/.annotated`,
`features/worldmap/.ai-context`.
Skipped verification: none. The screenshots use the local site's map with a room fed to the page, not a game connection.

### Doc impact, Phase 7

- docs/claude/dependencies-and-pnpm.md: checked, still accurate: "settings" there means pnpm settings, not the map settings file
- docs/standards/edge-cases/auto-approval-policy.md: checked, still accurate: "settings" there is not about the map settings file
- docs/standards/edge-cases/persisted-settings-and-defaults.md: checked, still accurate: the new tutorialSeen key follows these classifiers (E19, E20, E22)

### Intermittent site test (2026-11-27, fixed at the user's request)

Cause, now proven: `ClassSiteDataCacheTests.Get_AfterInitialisingWithNull_IsEmptyNotACrash` empties the static class cache while other classes
run. With a temporary 3 s pause after emptying it, two `ClassManaDataTests` failed every time (the Enchantor lookup and the moon-affected
check); with the new non-parallel collection and the pause still in place, 28/28 passed. Pause removed; full site suite 1062/1062 three times.

## Phase 8 — Game client: past the area's edge, and the room popup (2026-11-27)

Commands: `pnpm --filter game-client test --runInBand` · jest `--coverage` over the new and changed files · `pnpm lint` · `pnpm typecheck` ·
client image build and `up -d --no-deps game-client` · `node playwright/phase-08-popup.mjs`.

Results: build OK · typecheck OK · lint 0 errors, 296 warnings · tests 4268/4268 (252 suites) · coverage: MapRoomModal.tsx, roomText.ts, api.ts,
mine/layeredApi.ts 100%; WorldMapWindow.tsx 100% lines (the one unexecuted statement is the Phase 3 "I am here" guard).

Tests added/updated: new `MapRoomModal.test.tsx`, `roomText.test.ts`; `api.test.ts` (`beyond` across pages and bad entries, `getLook`);
`layeredApi.test.ts` (own rooms answered without a call); `WorldMapWindow.test.tsx` (edge rooms drawn and clickable, fog, the button, Escape);
`draft.test.ts`, `AddRoomPanel.test.tsx` (the fakes answer the new call).

Edge cases covered: E12 and ANSI-01 (roomText and popup tests; coloured screenshot); E26 (an edge room is clickable on the pan surface); E30 (fog
test, visited and not); E31 (layeredApi test); markup in a description stays text (real converter); E28 (scrollbar, hover, themed selection,
focus on the close button); E53 (screenshots after the font fix).

API, local site: the client's own calls to `area/{id}` (with `beyond`) and `room/{id}/look` for an `observed` and a `map` room.
Classifiers proposed / approved and added / declined: OVERLAY-02 proposed, approved and added.
Incremental screenshots: phase-08_01-fit-with-beyond, 02-beyond-close, 03-popup-coloured, 04-popup-selection-hover, 05-popup-plain,
06-popup-small-top, 07-popup-small-bottom (.png).
Docs: new `docs/shattered-maps/room-popup.md` · end user: `user-guide.md`, `MapHelp.tsx` · indexes: `components/.annotated`,
`features/worldmap/.ai-context`, `mine/.ai-context`, `docs/shattered-maps/.ai-context`, `surfaces.md`.
Skipped verification: none. As in Phase 7, the screenshots use the local site's map without a game connection.

## Phase 9 — Website map page (2026-11-27)

Commands: `node --test Server/scripts/worldmap2-page-parts.test.mjs` · `dotnet test C:/Projects/DSL/Server/Server.Dsl.Tests -c Release` ·
`node Server/scripts/verify-prod-output.mjs` · `deploy-local.ps1 -NoVerify` · `node playwright/phase-09-website.mjs`.

Results: script tests 11/11 · site tests 1063/1063 · production-output check OK · deployed to the local site. The page scripts are plain
JavaScript with no lint or type step in that repository.

Tests added/updated: new `worldmap2-page-parts.test.mjs` (area order and filter, tip flag including blocked storage, room text);
`RendererBundleTests.cs` (script order; the picker and tip write no HTML; the popup only AnsiUp's escaped output).

Edge cases covered: E12 (coloured popup, text clean-up tests); E22 (tip unseen until stored, reset brings it back: tests and the browser run);
E26 and E27 (browser run: second click removes the ring and the panel; the drag rule is unchanged); E28 (dark scrollbars on the picture, the
list and the page; themed search field, selection, focus and disabled states); E45 (loopback only, printed first); E46 (SEO guard test in the
site suite; title and description unchanged); E54 (phone-width screenshot).

Browser run: opening zoom 0.70, continents sorted, 33 ghost rooms and 19 rooms past the edge on Althainia, tip shown on a maze and gone after
a click, second click lets go, popup coloured, focus on its close button, Escape closes only the popup, no page errors.
Incremental screenshots: phase-09_01-opening … 12-narrow-picker (.png).
Docs: `surfaces.md`, `user-guide.md` · index: `wwwroot/js/maps/.annotated`, `docs/shattered-maps/.ai-context`.
Classifiers proposed: none (TH-01 already covers the page scrollbar).
Not done here: the popup's text is not exercised by an automated browser test with AnsiUp unavailable (the fallback is the tested `plainText`).

## Phase 10 — Directions map links (2026-11-27)

Commands: `dotnet test C:/Projects/DSL/Server/Server.Dsl.Tests -c Release` · `node Server/scripts/verify-prod-output.mjs` ·
`deploy-local.ps1 -NoVerify` · in `shatteredarchive-mobile/dsl-client`: `pnpm test --runInBand`, `pnpm lint`, `pnpm exec tsc --noEmit`, jest
`--coverage` over the new and changed files · `node playwright/phase-10-links.mjs`.

Results: site tests 1074/1074 · production-output check OK · phone tests 2902/2902 (176 suites; baseline 2888/174) · phone lint 0 errors, 257
warnings (baseline 254: require-style imports in the new tests) · phone type check OK · coverage of the new and changed phone files 100% lines.

Tests added/updated: `AreaWorldMapLinksTests.cs` (names, none and two matches, same id on two continents, overrides checked against the published
manifest, built once, index parsing); phone `areaLinks-test.ts`, `DirectionsTab-test.tsx` (new), `api-test.ts`, `storage-test.ts`,
`WorldMapScreen-test.tsx`.

Edge cases covered: E47 (no link for none or several matches; 318 areas linked, 103 of 156 Althainia rows); E46 (site SEO guard test green;
titles unchanged).

API, local site: `GET /api/world-map/area-links` -> 200, ETag, `max-age=300`, 318 links. The three areas that had the old Mapper icon are all on
the new map.
Incremental screenshots: phase-10_01-linked-row, 02-unlinked-row, 03-map-from-link (.png).
Docs: `world-map-api.md`, DSL `docs/agent/world-map-api.md`, `user-guide.md`, phone `docs/features/world-map.md` and `.ai-context` notes.
Not done in this phase: the phone's Map button on the emulator (Phase 11, 11.6a).

### Late fix to Phases 4 and 9: the continent picture in the dark theme (2026-11-27)

Core tests 691/691 (3 new in `render.options.test.ts`: dark ink and boxes, light unchanged, empty message) · bundle republished, `--check`
clean · site tests 1074/1074 · redeployed locally · screenshot phase-09_13-continent-dark.png checked. Missed in Phase 9 because no continent
was photographed.

## Phase 11 — Phone map (2026-11-27)

Commands (in `shatteredarchive-mobile/dsl-client`): `pnpm test --runInBand` · `pnpm lint` · `pnpm exec tsc --noEmit` · jest `--coverage` over
the changed files · emulator: `node Shattered-AI/tools/mobile-test/session.mjs up --planned-phase` … `down`.

Results: tests 2916/2916 (177 suites) · lint 0 errors, 257 warnings · type check OK · coverage of areaGroups.ts, api.ts, storage.ts, html.ts and
WorldMapScreen.tsx 100%.

Tests added/updated: `html-test.ts` (dark view options, opening zoom, ghost floor tap, second tap, tip shown, put away and reset, help and key,
older renderer, what is handed over), `api-test.ts` (edge rooms), `storage-test.ts` (tip flag), new `areaGroups-test.ts`,
`WorldMapScreen-test.tsx` (search, tip flag round trip).

Edge cases covered: E22 and SETTINGS-06 (storage test; reset writes false); E24 (older renderer test); E27 (page test and emulator); E44 (search
above the keyboard, controls reachable in landscape: captures); E45 and TESTENV-01/-02 (preflight printed every origin, all loopback or the
emulator alias, before anything ran; no sign-in was needed); E55 (landscape captures after the inset fix).

Emulator (emulator-5554, Pixel8; the dev client already installed; no sign-in): a saved area on the map has the Map button and one not on it has
none; Map opens the area; Fit, room tap, second tap, help, tip reset, list, search with keyboard, landscape, a continent.
Incremental screenshots: phase-11_01-directions-map-button … 16-continent (.png). 10-search-landscape and 12-map-landscape show states before the
inset fix, and 12 and 13 carry a "not an area id" notice from a mistyped link in the test command.
Docs: phone `docs/features/world-map.md`, `features/world-map/.ai-context`.
Left in place: the saved areas added for the check were removed and the session taken down; the emulator was left running and the user closed it afterwards.

## Phase 12 — Doors and Umbrus Caelum data (2026-11-27)

Commands: `pnpm --filter @shatteredarchive/copilot-server run replay:world` (newer days, into a work copy of the walked layer) ·
`apply-doors.mjs` · `add-area.mjs` · `publish-audited.mjs` · core build and tests · `pnpm test:guards` · `pnpm lint` · `pnpm typecheck` ·
`check-private-names` · `playwright/phase-12-data.mjs`.

Results: core tests 700/700 · script tests 139/139 (with the new `add-area.test.mjs`) · lint 0 errors, 296 warnings · typecheck OK · coverage:
applyDoors.ts 100%, addArea.ts 99% statements and lines.

Data (local audited folder only; `wwwroot` untouched; previous folder kept as `audited-before-2026-11-27`):

| | before | after |
|---|---|---|
| versionId | 9f932136ab4d0122 | e9d6abd9cdd3d073 |
| areas | 391 | 392 |
| rooms | 24,358 | 24,384 |
| links | 77,288 | 77,342 |
| links marked door / locked | 0 | 2,991 / 628 (no database door exit unmatched) |

Comparison of every area before and after: no room or link lost; the only changed links gained a door (3,619); the only changed room is the one the
new area hangs from (one exit up added); placements of existing areas unchanged. An unchanged map republishes to the same versionId (checked
before applying anything).

Edge cases covered: E2 and MAPID-01 (merge rule tests; no contents carried); E34 and PRIVNAME-01 (no baseline or history in the new rooms; its
312 lines of text scanned with the name matrix, none; capitalised words read through: lore only. The walked layer records no content kind
`player`, so no player list could be built from it); E39 (the area is on the DSL map only); E43 (the comparison above).
Owner review of the room list (12.6): done 2026-11-27, "List looks right".
API, local site: index 392 areas; `area/umbrus-caelum` 26 rooms, `beyond` the common room; Storm Keep's `beyond` shows Darkmoor Ascent.
Incremental screenshots: phase-12_umbrus-floor-01 … 06, storm-keep-common-room, locked-doors, althainia-doors, continent, continent-close (.png).
Docs: `import-azah.md`, `world-map-api.md` · indexes: `src/publish/.annotated`, `src/import/.annotated`.

## Phase 13 — Log audit and description history (2026-11-27)

Commands: `pnpm audit:rooms` over all logs · `apply-audit.mjs` · `publish-audited.mjs` into the staged folder · core, copilot-server, game
client, Mapper and site test suites · `pnpm test:guards` · `pnpm lint` · `pnpm typecheck` · `verify-prod-output.mjs` · a production client
build scanned by `check-local-only.mjs` · `playwright/phase-13-history.mjs`.

Results: core 711/711 · copilot-server 1083/1083 (type check OK) · game client 4276/4276 · Mapper 265/265 · site 1078/1078 · guards 142/142 ·
lint 0 errors, 296 warnings · coverage of auditCli.ts, roomAudit.ts, MapHistory.tsx, MapRoomModal.tsx 100%.

Full audit: 256 days with logs, 3,210 rooms reached, 60,049 believed views, 66 renamed-room matches. Staged result against the local audited map:
18 titles, 93 descriptions, 15 new exits; no room or link removed; 0 texts withheld by the name matrix; history for 33 areas. versionId
`be08a564b735d28b`.

Edge cases covered: E2 (no contents read or written); E34 (name matrix, and the new texts screened for words new to the map: lore only); E35
(`verify-prod-output`); E36 (guard entry and production client scan); E37 (no local URL in code or docs); E39 (DSL connections and the DSL map
only); E40 (`.jsonl` found by listing; a partial last line is skipped: auditCli test); E42 (believed-view tests; exits only added); E43 (before
and after comparison).

API, local site: `GET /api/world-map/history/{roomId}` 200; the world-map index answers `Vary: Origin`.
Incremental screenshots: phase-13_site-history, client-history (.png).
Docs: new `docs/shattered-maps/log-audit.md` (with W3), `verification.md`, `world-memory.md`, DSL `world-map-api.md` · indexes.

## Phase 14 — Whole-product check and handover (2026-11-28, items 1-23)

Commands: build, test, lint and type check of every touched package through its package script · `pnpm test:guards` · `check-local-only.mjs` ·
`check-private-names.mjs` · `publish-map-renderer.mjs --check` · `verify-prod-output.mjs` · coverage of the changed files per package ·
`replay-locator.mjs` over all logs on the staged map · `playwright/showcase-client-panels.mjs`, `showcase-website.mjs` · emulator-5554 through
`session.mjs up --planned-phase` … `down --reset` (every origin local; no sign-in) · `check-doc-impact.mjs`.

Locator measurement, Phase 1 against now:

| | Phase 1 | Phase 14 (staged map) |
|---|---|---|
| log files / arrivals / on the map | 403 / 82,658 / 71,457 | 404 / 83,058 / 75,449 |
| one candidate (title rule) | 84.2% (64.0%) | 85.1% (65.8%) |
| sure | 65.5% | 67.5% |
| sure claims later contradicted | 114 of 25,629 (0.44%) | 119 of 27,608 (0.43%) |

Not like for like: one more day of logs, and more of the walk is on the map (the added area and the audit).

Tests added or fixed here: `bootstrap.test.ts` (race: waited on a figure counted before the write), `azah.test.ts` (doors on import),
`addArea.test.ts` (no free box; look-alikes that lead to each other; ties), `roomAudit.test.ts` (a room with no text), `auditCli.test.ts` (an older
saved audit), `positionService.test.ts` (answered once).
Found and fixed: website dropdown text under its arrow at phone width (`worldmap2.css`, redeployed locally).
Edge cases: no new rows. Classifiers proposed: none.
Skipped verification: none for what was built. Not tried: the locator against live DSL play; the phone's saved-area Map button was photographed in
Phase 11 only; no physical phone.

## Final state (2026-11-28)

| Package | Build / type check | Lint | Tests | Coverage of added or changed files |
|---|---|---|---|---|
| shattered-maps-core | OK | root | 714/714 | statements 100%, lines 100%; one unreachable fallback in `addArea.ts:329` (every new room is given coordinates) |
| copilot-server | OK | root | 1084/1084 | 100% |
| game-client | OK | root | 4277/4277 (253 suites) | lines 100%; unreachable guards `WorldMapWindow.tsx:594` (the button needs a loaded area) and the `?? ''` on a queued move (every move has a direction); other gaps in `movementTracker.ts` are older code |
| Mapper (shattered-maps-client) | OK | root | 265/265 | not changed by this work |
| root | typecheck OK | 0 errors, 296 warnings (limit 300) | guards 143/143 | |
| DSL site | OK | | 1078/1078; script tests 41/41 | not measured |
| mobile | tsc OK | 0 errors, 257 warnings | 2916/2916 (177 suites) | 100% |

Guards: local-only OK, private names OK, renderer bundle up to date, `verify-prod-output` OK (391 areas published today), doc impact 0 unresolved
(116 recorded).

### Incremental screenshots (progress, git-ignored)

- phase-03_01-temple.png
- phase-03_02-followed-upstairs.png
- phase-03_03-picked-another-floor.png
- phase-03_04-followed-after-pick.png
- phase-03_05-walked-to-main-street.png
- phase-03_06-further-along.png
- phase-03_07-probably.png
- phase-03_08-several.png
- phase-03_09-selected.png
- phase-03_10-i-am-here.png
- phase-04_dark.png
- phase-04_light.png
- phase-05_fog.png
- phase-07_01-areas.png
- phase-07_02-areas-no-match.png
- phase-07_03-areas-filtered-hover.png
- phase-07_04-maze-with-tip.png
- phase-07_05-selected-and-traced.png
- phase-07_06-legend.png
- phase-07_07-legend-bottom-focus.png
- phase-07_08-settings-menu.png
- phase-07_09-settings-menu-bottom.png
- phase-08_01-fit-with-beyond.png
- phase-08_02-beyond-close.png
- phase-08_03-popup-coloured.png
- phase-08_04-popup-selection-hover.png
- phase-08_05-popup-plain.png
- phase-08_06-popup-small-top.png
- phase-08_07-popup-small-bottom.png
- phase-09_01-opening.png
- phase-09_02-beyond.png
- phase-09_03-help.png
- phase-09_04-picker.png
- phase-09_05-picker-filtered.png
- phase-09_06-maze-tip.png
- phase-09_07-selected.png
- phase-09_08-popup-coloured.png
- phase-09_09-popup-plain.png
- phase-09_10-room-panel.png
- phase-09_11-narrow.png
- phase-09_12-narrow-picker.png
- phase-09_13-continent-dark.png
- phase-10_01-linked-row.png
- phase-10_02-unlinked-row.png
- phase-10_03-map-from-link.png
- phase-11_01-directions-map-button.png
- phase-11_02-map-from-directions.png
- phase-11_03-fit.png
- phase-11_04-room-selected.png
- phase-11_05-second-tap.png
- phase-11_06-help.png
- phase-11_07-tips-back.png
- phase-11_08-list.png
- phase-11_09-search-keyboard.png
- phase-11_10-search-landscape.png
- phase-11_11-list-landscape.png
- phase-11_12-map-landscape.png
- phase-11_13-list-landscape-insets.png
- phase-11_14-map-landscape.png
- phase-11_15-directions-landscape.png
- phase-11_16-continent.png
- phase-12_althainia-doors.png
- phase-12_continent-close.png
- phase-12_continent.png
- phase-12_locked-doors.png
- phase-12_storm-keep-common-room.png
- phase-12_umbrus-floor-01.png
- phase-12_umbrus-floor-02.png
- phase-12_umbrus-floor-03.png
- phase-12_umbrus-floor-04.png
- phase-12_umbrus-floor-05.png
- phase-12_umbrus-floor-06.png
- phase-13_client-history.png
- phase-13_site-history.png

### Final showcase screenshots (shipped with the PR)

- showcase_01_area-list.png
- showcase_02_first-time-tip.png
- showcase_03_legend.png
- showcase_04_past-the-edge.png
- showcase_05_room-description.png
- showcase_06_website-map.png
- showcase_07_website-area-search.png
- showcase_08_website-description.png
- showcase_09_directions-map-link.png
- showcase_10_website-phone-width.png
- showcase_11_phone-area-list.png
- showcase_12_phone-map.png
- showcase_13_phone-room-selected.png
- showcase_14_phone-area-search.png

### Files changed by this work

The working trees also hold other people's changes; they are left out here (see `review-and-publish.md`, section 5). `MainContainer.tsx` and
`ClassSiteDataCacheTests.cs` hold both.

ShatteredArchive:

- apps/copilot-server/package.json
- apps/copilot-server/src/bootstrap.test.ts
- apps/copilot-server/src/bootstrap.toggle.test.ts
- apps/copilot-server/src/world/.annotated
- apps/copilot-server/src/world/parseRoom.ts
- apps/game-client/src/components/.annotated
- apps/game-client/src/components/AddRoomPanel.test.tsx
- apps/game-client/src/components/MapBackupSection.test.tsx
- apps/game-client/src/components/MapHelp.test.tsx
- apps/game-client/src/components/MapHelp.tsx
- apps/game-client/src/components/WorldMapWindow.test.tsx
- apps/game-client/src/components/WorldMapWindow.tsx
- apps/game-client/src/features/movement/.annotated
- apps/game-client/src/features/movement/movementTracker.roomCache.test.ts
- apps/game-client/src/features/movement/movementTracker.ts
- apps/game-client/src/features/worldmap/.ai-context
- apps/game-client/src/features/worldmap/api.test.ts
- apps/game-client/src/features/worldmap/api.ts
- apps/game-client/src/features/worldmap/fog/.ai-context
- apps/game-client/src/features/worldmap/fog/useVisited.test.tsx
- apps/game-client/src/features/worldmap/fog/useVisited.ts
- apps/game-client/src/features/worldmap/fog/visitRecorder.test.ts
- apps/game-client/src/features/worldmap/fog/visitRecorder.ts
- apps/game-client/src/features/worldmap/fog/visits.test.ts
- apps/game-client/src/features/worldmap/fog/visits.ts
- apps/game-client/src/features/worldmap/mine/.ai-context
- apps/game-client/src/features/worldmap/mine/draft.test.ts
- apps/game-client/src/features/worldmap/mine/layeredApi.test.ts
- apps/game-client/src/features/worldmap/mine/layeredApi.ts
- apps/game-client/src/features/worldmap/session.test.ts
- apps/game-client/src/features/worldmap/session.ts
- apps/game-client/src/features/worldmap/settings.test.ts
- apps/game-client/src/features/worldmap/settings.ts
- apps/game-client/src/features/worldmap/sync/backup.test.ts
- apps/game-client/src/features/worldmap/sync/backup.ts
- apps/game-client/src/features/worldmap/useWorldMap.test.tsx
- apps/game-client/src/features/worldmap/useWorldMap.ts
- apps/game-client/src/features/worldmap/viewport.test.ts
- apps/game-client/src/features/worldmap/viewport.ts
- apps/game-client/src/features/worldmap/world.ts
- apps/game-client/src/pages/.annotated
- apps/game-client/src/pages/MainContainer.map.test.tsx
- apps/game-client/src/pages/MainContainer.tsx
- apps/game-client/src/styles/.annotated
- apps/game-client/src/styles/WorldMapWindow.module.scss
- apps/game-client/vite.config.ts
- deploy/docker-compose.shattered-archive-experimental.yml
- deploy/game-client.Dockerfile
- docs/copilot/world-memory.md
- docs/shattered-maps/.ai-context
- docs/shattered-maps/import-azah.md
- docs/shattered-maps/map-backup.md
- docs/shattered-maps/schema.md
- docs/shattered-maps/surfaces.md
- docs/shattered-maps/user-guide.md
- docs/shattered-maps/verification.md
- docs/shattered-maps/world-map-api.md
- docs/standards/edge-cases/README.md
- docs/standards/edge-cases/cloud-synced-user-content.md
- docs/standards/edge-cases/shared-event-bus.md
- docs/standards/edge-cases/web-to-app-port.md
- docs/standards/edge-cases/world-map-identity.md
- docs/standards/javascript.md
- jest.config.cjs
- package.json
- scripts/check-local-only.mjs
- scripts/check-local-only.test.mjs
- services/shattered-maps-core/src/.ai-context
- services/shattered-maps-core/src/fog.ts
- services/shattered-maps-core/src/import/.annotated
- services/shattered-maps-core/src/import/azah.test.ts
- services/shattered-maps-core/src/import/azah.ts
- services/shattered-maps-core/src/index.ts
- services/shattered-maps-core/src/publish/.annotated
- services/shattered-maps-core/src/render.ts
- services/shattered-maps-core/src/schema.ts
- services/shattered-maps-core/src/validate.ts
- services/shattered-maps-core/src/verify/.annotated
- apps/copilot-server/src/world/auditCli.test.ts
- apps/copilot-server/src/world/auditCli.ts
- apps/copilot-server/src/world/auditMain.ts
- apps/game-client/src/components/MapAreaPicker.tsx
- apps/game-client/src/components/MapLegend.tsx
- apps/game-client/src/components/MapPanels.test.tsx
- apps/game-client/src/components/MapRoomModal.test.tsx
- apps/game-client/src/components/MapRoomModal.tsx
- apps/game-client/src/components/MapTutorialCard.tsx
- apps/game-client/src/features/mapHistory/.ai-context
- apps/game-client/src/features/mapHistory/MapHistory.test.tsx
- apps/game-client/src/features/mapHistory/MapHistory.tsx
- apps/game-client/src/features/mapHistory/index.ts
- apps/game-client/src/features/mapHistory/marker.ts
- apps/game-client/src/features/worldmap/areaGroups.ts
- apps/game-client/src/features/worldmap/position/learnedLinks.test.ts
- apps/game-client/src/features/worldmap/position/learnedLinks.ts
- apps/game-client/src/features/worldmap/position/positionService.test.ts
- apps/game-client/src/features/worldmap/position/positionService.ts
- apps/game-client/src/features/worldmap/position/roomTextBuffer.test.ts
- apps/game-client/src/features/worldmap/position/roomTextBuffer.ts
- apps/game-client/src/features/worldmap/roomText.test.ts
- apps/game-client/src/features/worldmap/roomText.ts
- apps/game-client/src/map-history-local.d.ts
- apps/game-client/src/styles/MapRoomModal.module.scss
- docs/shattered-maps/locating.md
- docs/shattered-maps/log-audit.md
- docs/shattered-maps/room-popup.md
- docs/standards/edge-cases/api-response-caching.md
- docs/standards/edge-cases/overlay-layout.md
- services/shattered-maps-core/scripts/add-area.mjs
- services/shattered-maps-core/scripts/add-area.test.mjs
- services/shattered-maps-core/scripts/apply-audit.mjs
- services/shattered-maps-core/scripts/apply-audit.test.mjs
- services/shattered-maps-core/scripts/apply-doors.mjs
- services/shattered-maps-core/scripts/replay-locator.mjs
- services/shattered-maps-core/scripts/replay-locator.test.mjs
- services/shattered-maps-core/src/locate/locator.test.ts
- services/shattered-maps-core/src/locate/locator.ts
- services/shattered-maps-core/src/locate/replay.test.ts
- services/shattered-maps-core/src/locate/replay.ts
- services/shattered-maps-core/src/locate/roomText.test.ts
- services/shattered-maps-core/src/locate/roomText.ts
- services/shattered-maps-core/src/publish/addArea.test.ts
- services/shattered-maps-core/src/publish/addArea.ts
- services/shattered-maps-core/src/publish/applyAudit.ts
- services/shattered-maps-core/src/publish/applyDoors.ts
- services/shattered-maps-core/src/render.options.test.ts
- services/shattered-maps-core/src/verify/roomAudit.test.ts
- services/shattered-maps-core/src/verify/roomAudit.ts

DSL:

- Server/Server.Dsl.Tests/.annotated
- Server/Server.Dsl.Tests/ClassSiteDataCacheTests.cs
- Server/Server.Dsl.Tests/MapVisitSyncTests.cs
- Server/Server.Dsl.Tests/RendererBundleTests.cs
- Server/Server.Dsl.Tests/Server.Dsl.Tests.csproj
- Server/Server.Dsl/AgentApi/.annotated
- Server/Server.Dsl/AgentApi/WorldMapApi.cs
- Server/Server.Dsl/Maps/.annotated
- Server/Server.Dsl/Maps/MapVisitSync.cs
- Server/Server.Web.Public/.annotated
- Server/Server.Web.Public/Controllers/WorldMapController.cs
- Server/Server.Web.Public/Controllers/WorldMapControllerBase.cs
- Server/Server.Web.Public/Program.cs
- Server/Server.Web.Public/Server.Web.Public.csproj
- Server/Server.Web.Public/Views/Directions/_RenderArea.cshtml
- Server/Server.Web.Public/Views/Maps/WorldMapV2.cshtml
- Server/Server.Web.Public/wwwroot/css/worldmap2.css
- Server/Server.Web.Public/wwwroot/js/maps/.annotated
- Server/Server.Web.Public/wwwroot/js/maps/worldmap2-page.js
- Server/Server.Web.Public/wwwroot/js/maps/worldmap2.js
- Server/Server.Web.Public/wwwroot/js/maps/worldmap2.js.sha256
- Server/docker-compose.yml
- Server/scripts/verify-prod-output.mjs
- Server/scripts/verify-prod-output.test.mjs
- docs/agent/world-map-api.md
- Server/Server.Dsl.Tests/AreaWorldMapLinksTests.cs
- Server/Server.Dsl.Tests/PipelineOrderGuardTests.cs
- Server/Server.Dsl.Tests/WorldMapBeyondAndLookTests.cs
- Server/Server.Dsl.Tests/WorldMapHistoryTests.cs
- Server/Server.Dsl/AgentApi/AreaWorldMapLinks.cs
- Server/Server.Web.Public/Controllers/Copilot/WorldMapHistory.cs
- Server/Server.Web.Public/Controllers/Copilot/WorldMapHistoryController.cs
- Server/Server.Web.Public/wwwroot/js/maps/local/worldmap2-history.js
- Server/Server.Web.Public/wwwroot/js/maps/worldmap2-picker.js
- Server/Server.Web.Public/wwwroot/js/maps/worldmap2-popup.js
- Server/Server.Web.Public/wwwroot/js/maps/worldmap2-tutorial.js
- Server/scripts/worldmap2-page-parts.test.mjs

shatteredarchive-mobile:

- docs/features/world-map.md
- dsl-client/app/(tabs)/directions.tsx
- dsl-client/components/__tests__/.ai-context
- dsl-client/components/__tests__/WorldMapScreen-test.tsx
- dsl-client/components/walkable-areas/.ai-context
- dsl-client/components/walkable-areas/WalkableAreaCard.tsx
- dsl-client/components/world-map/WorldMapScreen.tsx
- dsl-client/features/walkable-areas/.ai-context
- dsl-client/features/world-map/.ai-context
- dsl-client/features/world-map/__tests__/api-test.ts
- dsl-client/features/world-map/__tests__/html-test.ts
- dsl-client/features/world-map/__tests__/storage-test.ts
- dsl-client/features/world-map/api.ts
- dsl-client/features/world-map/html.ts
- dsl-client/features/world-map/storage.ts
- dsl-client/components/__tests__/DirectionsTab-test.tsx
- dsl-client/features/world-map/__tests__/areaGroups-test.ts
- dsl-client/features/world-map/__tests__/areaLinks-test.ts
- dsl-client/features/world-map/areaGroups.ts
- dsl-client/features/world-map/areaLinks.ts
- dsl-client/features/world-map/useAreaMapLinks.ts

## Phase 15 — Renderer bundle can apply fog (2026-11-28)

Commands: core build · `node --test scripts/publish-map-renderer.test.mjs` · `publish-map-renderer.mjs` then `--check` · `deploy-local.ps1 -NoVerify` · `dotnet test Server.Dsl.Tests -c Release` · `node --test Server/scripts/*.test.mjs` · `pnpm test:guards` · core `test` · `check-doc-impact.mjs`.
Results: bundler tests 11/11 · site 1078/1078 · site scripts 41/41 · guards 144/144 · core 714/714 · bundle up to date (68,862 characters; the phone's limit is 600 KB) · doc impact 0 unresolved.
Tests added/updated: `publish-map-renderer.test.mjs` (fog.js in the order; the header names what is exposed; the bundled applyFog hides rooms, doors and titles and leaves its input alone), `RendererBundleTests.cs` (new export list).
API (local site, with the client's Origin): `search?q=road&limit=100` offset 0 and 100 -> 200, total 474, different rooms, `nextOffset` 100 and 200, cached repeats equal their own first answer; `q=temple` differs; `q=r` -> 400; offset 999999 -> 200, 0 shown, `nextOffset` null. CORS header on every answer. `/js/maps/worldmap2.js` serves the new bundle (E70).
Edge cases covered: E70 (API check above). E78 is unchanged: the bundle holds no route or world name.
Classifiers: none.
Docs: `world-map-api.md` (following search pages), `surfaces.md` (bundle modules, exports, applyFog). No end-user effect: nothing draws with it yet.
Skipped verification: none.

## Phase 16 — Website: room search, list and map switch, Back to start (2026-11-28)

Commands: `node --test Server/scripts/*.test.mjs` (with `--experimental-test-coverage`) · `dotnet test Server.Dsl.Tests -c Release` · `verify-prod-output.mjs` · `deploy-local.ps1 -NoVerify` · `playwright/phase-16-search.mjs` · `check-doc-impact.mjs`.
Results: site scripts 59/59 · site 1078/1078 · verify-prod-output OK (391 areas) · coverage `worldmap2-search.js` lines 99.7%, `worldmap2-picker.js` 99.5% (only the browser-global export line of each) · `worldmap2-page.js` is DOM wiring, covered by the browser check's assertions · doc impact 0 unresolved.
Tests added: query limits, paging, the 500 cut and the exactly-500 case, a page that does not move on, grouping, numbering, summary, floor choice, back memory, debounce, stale answer dropped and aborted, offline and server error, Escape, List / Map default not stored, picture box picks, blocked storage. `RendererBundleTests` now expects `-search.js` before the page script and no innerHTML in it.
Browser (local site, map e9d6abd9cdd3d073): "road" -> 474 rooms in 66 areas over five requests of 100; the last row of the list is reachable; an area opens with every match ringed; Esc clears; one room is selected; Back to start restores continent, area, floor, zoom and scroll exactly; the default view is not stored, Map is after pressing it; page title and description unchanged; at 390px the map's parts stay on screen; offline says so; no page errors.
Edge cases covered: E71 (title and description assertion, site guard tests), E73 (long list shot and assertion), E75 (shots: dark inputs, switch, scrollbars), E80 (unit tests and the offline check).
Classifiers: none.
Screenshots: phase-16_search-results, search-results-end, matches-marked, one-room, back-to-start, switch-list, switch-map, phone-switch-map, phone-search (all opened).
Docs: new `finding-and-browsing.md`; `user-guide.md`, `surfaces.md`, `docs/shattered-maps/.ai-context`, DSL `wwwroot/js/maps/.annotated`; the page's own help panel.
Skipped verification: none. The 500-result cut is proven by unit test (no query on the local map was needed above it for the browser check).

## Phase 17 — Web client: room search (2026-11-28)

Commands: `pnpm --filter @shatteredarchive/game-client test` · coverage of `search.ts`, `MapRoomSearch.tsx` · `pnpm typecheck` · `pnpm lint` · client `build` · `check-local-only.mjs` · `check-private-names.mjs` · `pnpm test:guards` · game-client image rebuilt and recreated · `playwright/phase-17-search.mjs` · `check-doc-impact.mjs`.
Results: client 4309/4309 (256 suites) · typecheck OK · lint 0 errors, 296 warnings · build OK · guards 144/144 · coverage of the new files: lines 100%, statements 99.4%, branches 98%.
Tests added: `search.test.ts` (query limits, paging, the 500 cut, the only visible match on page 8, the page limit, a stuck offset, grouping, floors, the note), `MapRoomSearch.test.tsx` (debounce, stale answer, fog, failures, picks), `WorldMapWindow.search.test.tsx` (open an area on the right floor, rings, one room selected, Escape, Reset view, one panel at a time, fog), `api.test.ts` (offsets, nextOffset), `layeredApi.test.ts` (own rooms on the first page only).
Browser (local client and site): "road" -> 474 rooms in 66 areas over five requests; an area opens with 29 rings and the count in the status line; one room is selected; Escape clears the rings and keeps the window; nothing asked of shatteredarchive.com; no page errors.
Edge cases covered: E56 and E80 (unit tests), E84 (the placing search's tests unchanged and green; the first page's URL is unchanged), E73 and E75 (shots).
Classifiers: none.
Screenshots: phase-17_results, matches, results-end, one-room (opened).
Docs: `finding-and-browsing.md`, `user-guide.md`, `components/.annotated`, `features/worldmap/.ai-context`, `mine/.ai-context`.
Doc impact: CONTRIBUTING.md and DISCLAIMER.md: checked, still accurate: they are matched only because "search.ts" shares the stem of the word "Research"; neither mentions the file.
Skipped verification: fog on was not photographed in the browser (covered by the window test).

## Phase 18 — Web client: continent picture, List and Map switch, peek (2026-11-28)

Commands: `pnpm --filter @shatteredarchive/game-client test` · coverage of the changed files · `pnpm typecheck` · `pnpm lint` · client `build` · `check-local-only.mjs` · `check-private-names.mjs` · `pnpm test:guards` · game-client image rebuilt and recreated · `playwright/phase-18-browse.mjs` · `check-doc-impact.mjs`.
Results: client 4328/4328 (258 suites) · typecheck OK · lint 0 errors, 296 warnings · build OK · guards 144/144 · coverage: `continent.ts`, `settings.ts`, `api.ts`, `MapAreaPicker.tsx`, `MapContinentView.tsx` lines 100%; `WorldMapWindow.tsx` lines 99.8% (the one line, the search panel's close, covered after the run).
Tests added: `MapContinentView.test.tsx` (slice, unplaced and empty continents, click after drag and after a plain press, other button, wheel and buttons, List / Map switch), `WorldMapWindow.peek.test.tsx` (offered only with fog, dimmed rooms and note, nothing recorded, no "I am here" on a peeked room, ended by Reset view, fog change and closing, Reset view with no position, remembered view), `settings.test.ts` (default not stored, kept over reload), `api.test.ts` (placements and area links), one case in the search window test.
Browser (local client and site): the default view is not stored and Map is; the wheel zooms; a drag from a box pans and opens nothing; the next press opens the box's area; under fog it is blank until peeked; peeked rooms are marked, with the note and Description but no "I am here"; a search under fog lists nothing unvisited; Reset view with no position says so and ends peek and search; a 300x240 window keeps the switch and scrolls; no page errors.
Edge cases covered: E57, E68, E69, E72 (unit and browser), E73-E75 (shots), E81, E85. E82: peek writes nothing (test); arrivals are recorded by the position service, which this phase does not touch.
Classifiers: none.
Screenshots: phase-18_list, continent, continent-zoomed, fogged, peeking, peeked-room, smallest-continent, smallest-list (opened).
Docs: `MapHelp.tsx`, `user-guide.md`, `finding-and-browsing.md`, `components/.annotated`.
Doc impact: docs/shattered-maps/placement-tool-how-to.md and docs/shattered-maps/placement-tool.md: checked, still accurate: matched only by the word "continent"; neither names the new `continent.ts`.
Skipped verification: peek with a live position (no game connection in the browser check; covered by the window tests).

## Phase 19 — Phone: position tracking and Reset view (2026-11-28)

Commands: `check-locator-parity.mjs` (and `--write`) · `pnpm test:guards` · core, game client and phone tests · phone `tsc --noEmit` and `lint` · phone coverage of `features/world-map`, the screen and the tracker · `session.mjs up --planned-phase` (emulator-5554) · `fake-game-server.mjs` · `check-doc-impact.mjs`.
Results: phone 2980/2980 (180 suites), tsc OK, lint 0 errors 258 warnings (one more than before: an `import/first` like its neighbours in `app/_layout.tsx`) · core 718/718 · client 4329/4329 · guards 148/148 · coverage: lines 100% of `position/`, the screen, the page and api; the copied `locator.ts`/`roomText.ts` are covered by the core's own tests (here only the shared walks run).
Tests added: `position-test.ts` (the app's own events through the script engine to a placed room, description, command clears text, reconnect, "I am here", queue overflow, session answers, learned links, client caching, app-lifetime service), `movement-arrival-test.ts`, `locate-cases-test.ts`, `html-test.ts` (dots from the shared cases, 200 cap, follow, moved, I am here), `WorldMapScreen-test.tsx` (follow, Reset view, unknown position, browsing, drop), `api-test.ts` (search paging), core `cases.test.ts`, client `viewport.test.ts`, `check-locator-parity.test.mjs`.
Emulator (every origin printed and local; no sign-in; game connection to 10.0.2.2:4999 only): walked before the map was ever opened; opening it showed Althainia floor Up 1, "You are here", the dot on the walked-to room; a further walk moved the dot (below the stair arrow); dragging stopped following and showed Reset view; Reset view returned to the room; "I am here" on a differently named room was refused with its reason.
Edge cases covered: E58 (shared dot cases), E59 (parity check), E60 (test and emulator), E63, E64 (tracker bound twice), E77 (preflight), E78 (no sandbox route requested), E81.
Classifiers: none proposed.
Screenshots: phase-19_following, walked, moved, reset, room, i-am-here-refused (opened).
Docs: mobile `docs/features/world-map.md`, `features/world-map/.ai-context`, `features/movement/.ai-context`, `docs/shattered-maps/locating.md`.
Skipped verification: a position with several candidates and a reconnect were not photographed (unit tests); not run against live DSL play or a physical phone.

## Phase 20 — Phone: fog of war, visit recording and backup (2026-11-28)

Commands: phone `test` (with coverage), `tsc --noEmit`, `lint` · `session.mjs` (already up) · app sign-in with the registered test account · `fake-game-server.mjs` · `other-device.mjs` (scratch: the account's map backup, counts only) · `check-doc-impact.mjs` · `check-private-names.mjs`.
Results: phone 3010/3010 (181 suites), tsc OK, lint 0 errors 262 warnings (new ones are the repo's mock-before-import pattern in the two new test files) · coverage: lines 100% of `features/world-map` (fog, position, page, api) and the screen and panel · doc impact 0 unresolved.
Tests added: `fog-test.ts` (store, restart, two quick writes, unread storage writes nothing, 20,000 rooms in rows under 40 KB, identity and character change, recorder, settings defaults not stored, backup against a unioning fake: no added sent, empty phone, older site, failures), `html-test.ts` (fogged drawing, nothing visited, own room, old renderer refuses, hidden focus), `WorldMapScreen-test.tsx` (off by default, fog handed over and updated, panel, unreadable visits draw nothing, backup and erase only on press).
API (local site, the one test account, through the app and a second-device script): app sync -> 3 explored rooms; second press -> the same; second device `POST map-visits/sync` -> 200; app sync -> "4 explored rooms (1 new here)", the other device's added id kept; a second real room added the same way was drawn at once; app Erase -> `GET map-visits` has no world (E65, E67).
Edge cases covered: E61, E62, E65-E68, E79, E83.
Screenshots: phase-20_panel, fog-on, backup, backup-again, union, union-drawn, erase-confirm, erased (opened).
Docs: `map-backup.md`, `user-guide.md` (new phone section), mobile `docs/features/world-map.md`, `features/world-map/.ai-context`.
Skipped verification: "This character" fog and a character change were not run on the emulator (the stand-in server sends no login data; unit tests cover them); the old-renderer refusal is a unit test.

## Phase 21 — Phone: search, List and Map switch, peek (2026-11-28)

Commands: phone `test` (with coverage), `tsc --noEmit`, `lint` · game-client `test` · game-client image rebuilt, `phase-17-search.mjs` and `phase-18-browse.mjs` again · emulator-5554 with `fake-game-server.mjs` · `session.mjs preflight`, `reset`, `down` · `check-doc-impact.mjs`.
Results: phone 3035/3035 (182 suites), tsc OK, lint 0 errors 268 warnings (new ones: mock-before-import and require in tests) · coverage of `search.ts`, `html.ts` 100%, panel and screen lines 100% · client 4330/4330 · both browser checks passed again · doc impact 0 unresolved.
Tests added: `search-test.ts` (E56: pages, 500 cut, only visible match on page 8, page limit), `html-test.ts` (marks and busiest floor, peek, no "I am here" while peeking, view stays put), `WorldMapScreen-test.tsx` (search, newest answer wins E80, failures, fog filter, switch remembered, peek ended by Reset view, fog change, leaving and Back; nothing recorded E57), `WorldMapWindow.peek.test.tsx` (view stays put).
Emulator (every origin local): search with the keyboard up listed only visited rooms under fog; the area opened with both matches ringed; Peek kept the player in view with unvisited rooms faded and outlined; Map view with chips, and the next launch opened on it; landscape: controls inside the side inset, search box, count and results visible with the keyboard. Afterwards the app data was cleared, the test account's cloud records emptied, Metro and the stand-in server stopped.
Edge cases covered: E56, E57, E76, E77, E80.
Screenshots: phase-21_list, search-fogged, marks, peek, map-view, landscape-map, landscape-keyboard (opened).
Docs: `finding-and-browsing.md` (phone, view under fog), `user-guide.md`, mobile `docs/features/world-map.md`, `features/world-map/.ai-context`, `components/.annotated`.
Skipped verification: none for what was built.

## Final state, all items (2026-11-28, after Phase 21; replaces the Phase 14 block for what is built now)

| Package | Build / type check | Lint | Tests |
|---|---|---|---|
| shattered-maps-core | OK | root | 718/718 |
| copilot-server | OK | root | 1084/1084 |
| game-client | OK | root | 4330/4330 (258 suites) |
| Mapper (shattered-maps-client) | | root | 265/265 |
| root | typecheck OK | 0 errors, 296 warnings (limit 300) | guards 148/148 |
| DSL site | OK | | 1078/1078; script tests 59/59 |
| mobile | tsc OK | 0 errors, 268 warnings | 3035/3035 (182 suites) |

Guards: local-only OK, private names OK, renderer bundle up to date, locator parity OK, `verify-prod-output` OK (391 areas published today), doc impact 0
unresolved (119 recorded). Coverage of the files added or changed in Phases 15-21 is in each phase's block above (new modules at or near 100% of lines).

Workflow diagrams (After) are in the developer docs: W6 and W7 in `docs/shattered-maps/finding-and-browsing.md`, W8 in `locating.md`.

### Incremental screenshots (progress, git-ignored)

- phase-03_01-temple.png
- phase-03_02-followed-upstairs.png
- phase-03_03-picked-another-floor.png
- phase-03_04-followed-after-pick.png
- phase-03_05-walked-to-main-street.png
- phase-03_06-further-along.png
- phase-03_07-probably.png
- phase-03_08-several.png
- phase-03_09-selected.png
- phase-03_10-i-am-here.png
- phase-04_dark.png
- phase-04_light.png
- phase-05_fog.png
- phase-07_01-areas.png
- phase-07_02-areas-no-match.png
- phase-07_03-areas-filtered-hover.png
- phase-07_04-maze-with-tip.png
- phase-07_05-selected-and-traced.png
- phase-07_06-legend.png
- phase-07_07-legend-bottom-focus.png
- phase-07_08-settings-menu.png
- phase-07_09-settings-menu-bottom.png
- phase-08_01-fit-with-beyond.png
- phase-08_02-beyond-close.png
- phase-08_03-popup-coloured.png
- phase-08_04-popup-selection-hover.png
- phase-08_05-popup-plain.png
- phase-08_06-popup-small-top.png
- phase-08_07-popup-small-bottom.png
- phase-09_01-opening.png
- phase-09_02-beyond.png
- phase-09_03-help.png
- phase-09_04-picker.png
- phase-09_05-picker-filtered.png
- phase-09_06-maze-tip.png
- phase-09_07-selected.png
- phase-09_08-popup-coloured.png
- phase-09_09-popup-plain.png
- phase-09_10-room-panel.png
- phase-09_11-narrow.png
- phase-09_12-narrow-picker.png
- phase-09_13-continent-dark.png
- phase-10_01-linked-row.png
- phase-10_02-unlinked-row.png
- phase-10_03-map-from-link.png
- phase-11_01-directions-map-button.png
- phase-11_02-map-from-directions.png
- phase-11_03-fit.png
- phase-11_04-room-selected.png
- phase-11_05-second-tap.png
- phase-11_06-help.png
- phase-11_07-tips-back.png
- phase-11_08-list.png
- phase-11_09-search-keyboard.png
- phase-11_10-search-landscape.png
- phase-11_11-list-landscape.png
- phase-11_12-map-landscape.png
- phase-11_13-list-landscape-insets.png
- phase-11_14-map-landscape.png
- phase-11_15-directions-landscape.png
- phase-11_16-continent.png
- phase-12_althainia-doors.png
- phase-12_continent-close.png
- phase-12_continent.png
- phase-12_locked-doors.png
- phase-12_storm-keep-common-room.png
- phase-12_umbrus-floor-01.png
- phase-12_umbrus-floor-02.png
- phase-12_umbrus-floor-03.png
- phase-12_umbrus-floor-04.png
- phase-12_umbrus-floor-05.png
- phase-12_umbrus-floor-06.png
- phase-13_client-history.png
- phase-13_site-history.png
- phase-16_back-to-start.png
- phase-16_matches-marked.png
- phase-16_one-room.png
- phase-16_phone-search.png
- phase-16_phone-switch-map.png
- phase-16_search-results-end.png
- phase-16_search-results.png
- phase-16_switch-list.png
- phase-16_switch-map.png
- phase-17_matches.png
- phase-17_one-room.png
- phase-17_results-end.png
- phase-17_results.png
- phase-18_continent-zoomed.png
- phase-18_continent.png
- phase-18_fogged.png
- phase-18_list.png
- phase-18_peeked-room.png
- phase-18_peeking.png
- phase-18_smallest-continent.png
- phase-18_smallest-list.png
- phase-19_following.png
- phase-19_i-am-here-refused.png
- phase-19_moved.png
- phase-19_reset.png
- phase-19_room.png
- phase-19_walked.png
- phase-20_backup-again.png
- phase-20_backup.png
- phase-20_erase-confirm.png
- phase-20_erased.png
- phase-20_fog-on.png
- phase-20_panel.png
- phase-20_union-drawn.png
- phase-20_union.png
- phase-21_landscape-keyboard.png
- phase-21_landscape-map.png
- phase-21_list.png
- phase-21_map-view.png
- phase-21_marks.png
- phase-21_peek.png
- phase-21_search-fogged.png

### Final showcase screenshots (shipped with the PR)

- showcase_01_area-list.png
- showcase_02_first-time-tip.png
- showcase_03_legend.png
- showcase_04_past-the-edge.png
- showcase_05_room-description.png
- showcase_06_website-map.png
- showcase_07_website-area-search.png
- showcase_08_website-description.png
- showcase_09_directions-map-link.png
- showcase_10_website-phone-width.png
- showcase_11_phone-area-list.png
- showcase_12_phone-map.png
- showcase_13_phone-room-selected.png
- showcase_14_phone-area-search.png
- showcase_15_website-room-search.png
- showcase_16_website-matches.png
- showcase_17_website-map-view.png
- showcase_18_client-room-search.png
- showcase_19_client-found-room.png
- showcase_20_client-continent-picture.png
- showcase_21_client-peek.png
- showcase_22_phone-position.png
- showcase_23_phone-fog.png
- showcase_24_phone-peek.png
- showcase_25_phone-room-search.png
- showcase_26_phone-map-view.png

### Files changed by this work

Other people's changes in the same trees are left out (see `review-and-publish.md`, section 5).

ShatteredArchive:

- apps/copilot-server/package.json
- apps/copilot-server/src/bootstrap.test.ts
- apps/copilot-server/src/bootstrap.toggle.test.ts
- apps/copilot-server/src/world/.annotated
- apps/copilot-server/src/world/parseRoom.ts
- apps/game-client/src/components/.annotated
- apps/game-client/src/components/AddRoomPanel.test.tsx
- apps/game-client/src/components/MapBackupSection.test.tsx
- apps/game-client/src/components/MapHelp.test.tsx
- apps/game-client/src/components/MapHelp.tsx
- apps/game-client/src/components/WorldMapWindow.test.tsx
- apps/game-client/src/components/WorldMapWindow.tsx
- apps/game-client/src/features/movement/.annotated
- apps/game-client/src/features/movement/movementTracker.roomCache.test.ts
- apps/game-client/src/features/movement/movementTracker.ts
- apps/game-client/src/features/worldmap/.ai-context
- apps/game-client/src/features/worldmap/api.test.ts
- apps/game-client/src/features/worldmap/api.ts
- apps/game-client/src/features/worldmap/fog/.ai-context
- apps/game-client/src/features/worldmap/fog/useVisited.test.tsx
- apps/game-client/src/features/worldmap/fog/useVisited.ts
- apps/game-client/src/features/worldmap/fog/visitRecorder.test.ts
- apps/game-client/src/features/worldmap/fog/visitRecorder.ts
- apps/game-client/src/features/worldmap/fog/visits.test.ts
- apps/game-client/src/features/worldmap/fog/visits.ts
- apps/game-client/src/features/worldmap/mine/.ai-context
- apps/game-client/src/features/worldmap/mine/draft.test.ts
- apps/game-client/src/features/worldmap/mine/layeredApi.test.ts
- apps/game-client/src/features/worldmap/mine/layeredApi.ts
- apps/game-client/src/features/worldmap/session.test.ts
- apps/game-client/src/features/worldmap/session.ts
- apps/game-client/src/features/worldmap/settings.test.ts
- apps/game-client/src/features/worldmap/settings.ts
- apps/game-client/src/features/worldmap/sync/backup.test.ts
- apps/game-client/src/features/worldmap/sync/backup.ts
- apps/game-client/src/features/worldmap/useWorldMap.test.tsx
- apps/game-client/src/features/worldmap/useWorldMap.ts
- apps/game-client/src/features/worldmap/viewport.test.ts
- apps/game-client/src/features/worldmap/viewport.ts
- apps/game-client/src/features/worldmap/world.ts
- apps/game-client/src/pages/.annotated
- apps/game-client/src/pages/MainContainer.map.test.tsx
- apps/game-client/src/pages/MainContainer.tsx
- apps/game-client/src/styles/.annotated
- apps/game-client/src/styles/WorldMapWindow.module.scss
- apps/game-client/vite.config.ts
- deploy/docker-compose.shattered-archive-experimental.yml
- deploy/game-client.Dockerfile
- docs/copilot/world-memory.md
- docs/shattered-maps/.ai-context
- docs/shattered-maps/import-azah.md
- docs/shattered-maps/map-backup.md
- docs/shattered-maps/schema.md
- docs/shattered-maps/surfaces.md
- docs/shattered-maps/user-guide.md
- docs/shattered-maps/verification.md
- docs/shattered-maps/world-map-api.md
- docs/standards/edge-cases/README.md
- docs/standards/edge-cases/cloud-synced-user-content.md
- docs/standards/edge-cases/shared-event-bus.md
- docs/standards/edge-cases/web-to-app-port.md
- docs/standards/edge-cases/world-map-identity.md
- docs/standards/javascript.md
- docs/standards/typescript.md
- jest.config.cjs
- package.json
- scripts/check-local-only.mjs
- scripts/check-local-only.test.mjs
- scripts/publish-map-renderer.mjs
- scripts/publish-map-renderer.test.mjs
- services/shattered-maps-core/src/.ai-context
- services/shattered-maps-core/src/fog.ts
- services/shattered-maps-core/src/import/.annotated
- services/shattered-maps-core/src/import/azah.test.ts
- services/shattered-maps-core/src/import/azah.ts
- services/shattered-maps-core/src/index.ts
- services/shattered-maps-core/src/publish/.annotated
- services/shattered-maps-core/src/render.ts
- services/shattered-maps-core/src/schema.ts
- services/shattered-maps-core/src/validate.ts
- services/shattered-maps-core/src/verify/.annotated
- apps/copilot-server/src/world/auditCli.test.ts
- apps/copilot-server/src/world/auditCli.ts
- apps/copilot-server/src/world/auditMain.ts
- apps/game-client/src/components/MapAreaPicker.tsx
- apps/game-client/src/components/MapContinentView.test.tsx
- apps/game-client/src/components/MapContinentView.tsx
- apps/game-client/src/components/MapLegend.tsx
- apps/game-client/src/components/MapPanels.test.tsx
- apps/game-client/src/components/MapRoomModal.test.tsx
- apps/game-client/src/components/MapRoomModal.tsx
- apps/game-client/src/components/MapRoomSearch.test.tsx
- apps/game-client/src/components/MapRoomSearch.tsx
- apps/game-client/src/components/MapTutorialCard.tsx
- apps/game-client/src/components/WorldMapWindow.peek.test.tsx
- apps/game-client/src/components/WorldMapWindow.search.test.tsx
- apps/game-client/src/features/mapHistory/.ai-context
- apps/game-client/src/features/mapHistory/MapHistory.test.tsx
- apps/game-client/src/features/mapHistory/MapHistory.tsx
- apps/game-client/src/features/mapHistory/index.ts
- apps/game-client/src/features/mapHistory/marker.ts
- apps/game-client/src/features/worldmap/areaGroups.ts
- apps/game-client/src/features/worldmap/continent.ts
- apps/game-client/src/features/worldmap/position/learnedLinks.test.ts
- apps/game-client/src/features/worldmap/position/learnedLinks.ts
- apps/game-client/src/features/worldmap/position/positionService.test.ts
- apps/game-client/src/features/worldmap/position/positionService.ts
- apps/game-client/src/features/worldmap/position/roomTextBuffer.test.ts
- apps/game-client/src/features/worldmap/position/roomTextBuffer.ts
- apps/game-client/src/features/worldmap/roomText.test.ts
- apps/game-client/src/features/worldmap/roomText.ts
- apps/game-client/src/features/worldmap/search.test.ts
- apps/game-client/src/features/worldmap/search.ts
- apps/game-client/src/map-history-local.d.ts
- apps/game-client/src/styles/MapRoomModal.module.scss
- docs/shattered-maps/finding-and-browsing.md
- docs/shattered-maps/locating.md
- docs/shattered-maps/log-audit.md
- docs/shattered-maps/room-popup.md
- docs/standards/edge-cases/api-response-caching.md
- docs/standards/edge-cases/overlay-layout.md
- scripts/check-locator-parity.mjs
- scripts/check-locator-parity.test.mjs
- services/shattered-maps-core/scripts/add-area.mjs
- services/shattered-maps-core/scripts/add-area.test.mjs
- services/shattered-maps-core/scripts/apply-audit.mjs
- services/shattered-maps-core/scripts/apply-audit.test.mjs
- services/shattered-maps-core/scripts/apply-doors.mjs
- services/shattered-maps-core/scripts/replay-locator.mjs
- services/shattered-maps-core/scripts/replay-locator.test.mjs
- services/shattered-maps-core/src/locate/cases.json
- services/shattered-maps-core/src/locate/cases.test.ts
- services/shattered-maps-core/src/locate/locator.test.ts
- services/shattered-maps-core/src/locate/locator.ts
- services/shattered-maps-core/src/locate/replay.test.ts
- services/shattered-maps-core/src/locate/replay.ts
- services/shattered-maps-core/src/locate/roomText.test.ts
- services/shattered-maps-core/src/locate/roomText.ts
- services/shattered-maps-core/src/publish/addArea.test.ts
- services/shattered-maps-core/src/publish/addArea.ts
- services/shattered-maps-core/src/publish/applyAudit.ts
- services/shattered-maps-core/src/publish/applyDoors.ts
- services/shattered-maps-core/src/render.options.test.ts
- services/shattered-maps-core/src/verify/roomAudit.test.ts
- services/shattered-maps-core/src/verify/roomAudit.ts

DSL:

- Server/Server.Dsl.Tests/.annotated
- Server/Server.Dsl.Tests/ClassSiteDataCacheTests.cs
- Server/Server.Dsl.Tests/MapVisitSyncTests.cs
- Server/Server.Dsl.Tests/RendererBundleTests.cs
- Server/Server.Dsl.Tests/Server.Dsl.Tests.csproj
- Server/Server.Dsl/AgentApi/.annotated
- Server/Server.Dsl/AgentApi/WorldMapApi.cs
- Server/Server.Dsl/Maps/.annotated
- Server/Server.Dsl/Maps/MapVisitSync.cs
- Server/Server.Web.Public/.annotated
- Server/Server.Web.Public/Controllers/WorldMapController.cs
- Server/Server.Web.Public/Controllers/WorldMapControllerBase.cs
- Server/Server.Web.Public/Program.cs
- Server/Server.Web.Public/Server.Web.Public.csproj
- Server/Server.Web.Public/Views/Directions/_RenderArea.cshtml
- Server/Server.Web.Public/Views/Maps/WorldMapV2.cshtml
- Server/Server.Web.Public/wwwroot/css/worldmap2.css
- Server/Server.Web.Public/wwwroot/js/maps/.annotated
- Server/Server.Web.Public/wwwroot/js/maps/worldmap2-page.js
- Server/Server.Web.Public/wwwroot/js/maps/worldmap2.js
- Server/Server.Web.Public/wwwroot/js/maps/worldmap2.js.sha256
- Server/docker-compose.yml
- Server/scripts/verify-prod-output.mjs
- Server/scripts/verify-prod-output.test.mjs
- docs/agent/world-map-api.md
- Server/Server.Dsl.Tests/AreaWorldMapLinksTests.cs
- Server/Server.Dsl.Tests/PipelineOrderGuardTests.cs
- Server/Server.Dsl.Tests/WorldMapBeyondAndLookTests.cs
- Server/Server.Dsl.Tests/WorldMapHistoryTests.cs
- Server/Server.Dsl/AgentApi/AreaWorldMapLinks.cs
- Server/Server.Web.Public/Controllers/Copilot/WorldMapHistory.cs
- Server/Server.Web.Public/Controllers/Copilot/WorldMapHistoryController.cs
- Server/Server.Web.Public/wwwroot/js/maps/local/worldmap2-history.js
- Server/Server.Web.Public/wwwroot/js/maps/worldmap2-picker.js
- Server/Server.Web.Public/wwwroot/js/maps/worldmap2-popup.js
- Server/Server.Web.Public/wwwroot/js/maps/worldmap2-search.js
- Server/Server.Web.Public/wwwroot/js/maps/worldmap2-tutorial.js
- Server/scripts/worldmap2-page-parts.test.mjs

shatteredarchive-mobile:

- docs/features/world-map.md
- dsl-client/app/(tabs)/directions.tsx
- dsl-client/app/_layout.tsx
- dsl-client/components/__tests__/.ai-context
- dsl-client/components/__tests__/WorldMapScreen-test.tsx
- dsl-client/components/walkable-areas/.ai-context
- dsl-client/components/walkable-areas/WalkableAreaCard.tsx
- dsl-client/components/world-map/WorldMapScreen.tsx
- dsl-client/features/auth/cloud-sync.ts
- dsl-client/features/movement/.ai-context
- dsl-client/features/movement/movement-tracker.ts
- dsl-client/features/walkable-areas/.ai-context
- dsl-client/features/world-map/.ai-context
- dsl-client/features/world-map/__tests__/api-test.ts
- dsl-client/features/world-map/__tests__/html-test.ts
- dsl-client/features/world-map/__tests__/storage-test.ts
- dsl-client/features/world-map/api.ts
- dsl-client/features/world-map/html.ts
- dsl-client/features/world-map/storage.ts
- dsl-client/components/__tests__/DirectionsTab-test.tsx
- dsl-client/components/world-map/FogPanel.tsx
- dsl-client/components/world-map/RoomSearch.tsx
- dsl-client/features/movement/__tests__/movement-arrival-test.ts
- dsl-client/features/world-map/__tests__/areaGroups-test.ts
- dsl-client/features/world-map/__tests__/areaLinks-test.ts
- dsl-client/features/world-map/__tests__/fog-test.ts
- dsl-client/features/world-map/__tests__/locate-cases-test.ts
- dsl-client/features/world-map/__tests__/position-test.ts
- dsl-client/features/world-map/__tests__/search-test.ts
- dsl-client/features/world-map/areaGroups.ts
- dsl-client/features/world-map/areaLinks.ts
- dsl-client/features/world-map/fog/backup.ts
- dsl-client/features/world-map/fog/identity.ts
- dsl-client/features/world-map/fog/recorder.ts
- dsl-client/features/world-map/fog/settings.ts
- dsl-client/features/world-map/fog/useVisited.ts
- dsl-client/features/world-map/fog/visits.ts
- dsl-client/features/world-map/locate/cases.json
- dsl-client/features/world-map/locate/locator.ts
- dsl-client/features/world-map/locate/roomText.ts
- dsl-client/features/world-map/locate/schema.ts
- dsl-client/features/world-map/position/learnedLinks.ts
- dsl-client/features/world-map/position/positionApi.ts
- dsl-client/features/world-map/position/positionService.ts
- dsl-client/features/world-map/position/roomTextBuffer.ts
- dsl-client/features/world-map/position/runtime.ts
- dsl-client/features/world-map/position/session.ts
- dsl-client/features/world-map/search.ts
- dsl-client/features/world-map/useAreaMapLinks.ts

## Edge-case catalog (2026-11-29, doc-only)

Classifiers proposed / approved and added / declined: POINTER-04, INSET-03 / POINTER-04, INSET-03 / none.
Skipped verification: doc-only (no code changed).

- types/types-client/src/plugins/ - unrelated change: 2026-11-27_automation-emergency-stop

## Coverage gaps closed (2026-11-29, tests only)

MapRoomSearch.test.tsx and MapContinentView.test.tsx: +4 cases (slower earlier area load, stale area list, real box size, picture with no size, no pointer capture;
a second drag move added to one case). With WorldMapWindow.search.test.tsx: 34/34. MapRoomSearch.tsx 100% of branches; MapContinentView.tsx all lines, one defensive
branch left (the stage element is always there when its layout effect runs). No production code changed; the full client suite was not repeated.

## Sign-off documentation check (2026-12-10)

- docs/standards/edge-cases/push-notifications.md - unrelated change: services/shattered-maps-core/src/locate/replay.ts is the map locator replay, not a push replay; checked, still accurate: the classifier names no file of this item.
