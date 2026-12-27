# Test results: Opponent card, life estimate

## Baseline (2026-12-26, before Phase 1)
Commands: `pnpm --filter @shatteredarchive/dsl-log-viewer test:coverage | build | lint`, `node scripts/check-workspace-manifests.mjs`, `node scripts/check-local-only.mjs`
Results: viewer tests 64/64 · parser coverage 91.15% lines, 88.77% branches · build OK · lint OK · manifests OK (34 projects) · local-only OK
The working tree already held uncommitted changes from other work before this item started.

## Phase 1 — Share the damage line parser (2026-12-26)
Commands: `pnpm install`, `pnpm --filter @shatteredarchive/combat-text build`, the viewer commands above, `pnpm exec eslint services/combat-text/src apps/dsl-log-viewer/src/damageParser.ts`,
`node scripts/check-workspace-manifests.mjs`, `node scripts/check-private-names.mjs`, `docker build -f deploy/dsl-log-viewer.Dockerfile .`, then the running `dsl-log-viewer` container rebuilt
Results: build OK (package, viewer, image) · lint OK · tests 64/64 · coverage 91.15% lines, 88.77% branches (unchanged) · manifests OK (35 projects) · private names OK
Tests added/updated: the 7 viewer test files and `corpus-hp-rounds.mjs` import the package source; no case changed      Edge cases covered: E16 (manifest check), E19 (package, viewer tests, viewer image build)
Classifiers proposed / approved and added / declined: none in this phase
API: none in this phase
Incremental screenshots: none
Docs: `docs/dsl-log-viewer/app.md`, `apps/dsl-log-viewer/README.md`, `docs/agent/dsl-log-viewer-log-formats.md`, `apps/dsl-log-viewer/.ai-context`, `services/combat-text/.ai-context` · no end-user effect: the viewer behaves as before
Skipped verification: none

### Doc impact (Phase 1 files)
`docs/dsl-log-viewer/app.md`, `apps/dsl-log-viewer/README.md`, `docs/agent/dsl-log-viewer-log-formats.md`, `apps/dsl-log-viewer/`, `services/combat-text/`: updated in this phase.

## Phase 2 — Fight extraction, combining and the card store (2026-12-26)
Commands: `pnpm --filter @shatteredarchive/opponent-card-server build`, `... test --coverage`, `pnpm exec eslint apps/opponent-card-server/src`, `node scripts/check-workspace-manifests.mjs`, `node scripts/check-private-names.mjs`
Results: build OK · lint OK · tests 36/36 · coverage 100% branches in every file, one default-clock function covered after the run · manifests OK (36) · private names OK
Tests added/updated: `fights/extract.test.ts`, `fights/combine.test.ts`, `store.test.ts`      Edge cases covered: E1-E9, E11, E12, E20, E21, E25 (tests); E18 (invented names, private-name check)
Classifiers proposed / approved and added / declined: none in this phase
API: none in this phase      Incremental screenshots: none
Docs: `docs/game/opponent-card.md` (developer section), `apps/opponent-card-server/.ai-context` · end-user text follows with the window in Phase 4
Skipped verification: none

## Phase 3 — Service, deployment and guard (2026-12-26)
Commands: `pnpm --filter @shatteredarchive/opponent-card-server build`, `... test --coverage`, `pnpm exec eslint apps/opponent-card-server/src`,
`node scripts/check-local-only.mjs`, `node --test scripts/check-local-only.test.mjs`, `node scripts/check-workspace-manifests.mjs`,
`node scripts/check-private-names.mjs`, `docker compose -f deploy/docker-compose.shattered-archive-experimental.yml --profile opponent-card up -d --build --no-deps opponent-card-server`, `... up -d --no-deps nginx`
Results: image build OK · lint OK · tests 58/58 · coverage 100% except the default console logger in `bootstrap.ts` (94.73% statements of that file; `index.ts` excluded) · guard OK, guard tests 36/36 · manifests OK (36) · private names OK
Tests added/updated: `app.test.ts`, two cases in `combine.test.ts` (E26), `check-local-only.test.mjs`      Edge cases covered: E10, E13, E14, E15, E26 (tests); E19 (image build)
Classifiers proposed / approved and added / declined: LOCAL-06 approved at planning and already in the catalog
API (through the dev vhost): `GET /health` -> 200 `{ok}` · `POST /cards/lookup` invented name -> 404 `{error}` · `POST /scan` -> 202 status · `GET /scan` -> 200 done
First full scan: 31 s, 1212 files read, 0 unreadable, 0 bad records, 315 cards; container 106 MiB, no restart. A second scan read only the 1 changed file.
Incremental screenshots: none
Docs: `docs/game/opponent-card.md` (run, routes, configuration, privacy), `docs/ports.md`, `docs/copilot/server-api.md`, `docs/game/simulacrum-admin.md`, `apps/opponent-card-server/.ai-context` · end-user text follows in Phase 4
Skipped verification: none
Outside this repository: `C:/Projects/DSL/.gitignore` ignores the card data folder.

### Open finding for the owner's check (step 5.3)
Some cards are far above the usual 1500-2500 HP (43 of 315 had a lower bound of 3500 or more). Sampled by shape, without names, they are very
long fights (hundreds of hits) in which the target's condition goes back up, so healing is added into the total; some may be bosses, not players.
The rule is unchanged until the owner has looked at real cards.

### Doc impact (Phase 3 files)
The check run on these files alone matches by file name (`config.ts`, `validate.ts`, `bootstrap.ts`), which hits unrelated features. The documents that
describe what changed (the CSP override) are updated above; the rest were not opened. Run on the whole working tree it also reports files that are not this item's.

## Phase 4 — Card window and menu entry (2026-12-26)
Commands: `pnpm --filter @shatteredarchive/game-client test`, `pnpm typecheck`, `pnpm exec eslint <changed client files>`, `vite build` with and without `OPPONENT_CARD_LOCAL=true`, `node scripts/check-local-only.mjs`, `node C:/Projects/Shattered-AI/tools/browser-test/opponent-card-check.mjs`
Results: tests 8688/8688 (505 suites) · typecheck OK · lint 0 errors (2 warnings already in `MainContainer.tsx`) · coverage of `features/opponentCard` and the window 100% · build OK both ways: marker present with the switch, absent without
Tests added/updated: `OpponentCardWindow.test.tsx`, `features/opponentCard/api.test.ts`, `MainMenuBar.opponentCard.test.tsx`      Edge cases covered: E13, E15, E22, E23, E24
Browser: the real service answered "no record" for an invented name (request forwarded through the dev edge, since the machine has no hosts entry yet); preflight from the client origin 204; no CSP or CORS console errors; focus returns to the command box after a lookup and on Escape (box enabled by the script, as it is disabled while not connected); narrow window scrolls
Incremental screenshots: phase-04_{menu,empty,no-record,card,open-upper,flagged,scanning,field-focus,narrow-top,narrow-end}.png (canned answers, invented names)
Docs: `docs/game/opponent-card.md` (using it, flow diagram), `docs/game-client.md`, client indexes
Skipped verification: none

## Phase 5 — Full checks and showcase (2026-12-26)
Results: game client 8688/8688 · opponent-card-server 58/58 (build OK) · dsl-log-viewer 64/64 (build OK) · guard tests 36/36 · check-local-only OK (production dist holds no marker) · workspace manifests OK (36) · private names OK · no private IP literal in the new source (E17)
Open: 5.4, the owner's check of real cards.

**Incremental screenshots (progress, git-ignored):** phase-04_*.png
**Final showcase screenshots (shipped with the PR):** showcase_01_menu.png, showcase_02_card.png, showcase_03_flagged.png

### Final state
Files: `services/combat-text/` (new), `apps/opponent-card-server/` (new), `apps/game-client/` (window, `features/opponentCard/`, menu, page, build switch), `apps/dsl-log-viewer/` (parser re-export),
`apps/game-client/src/features/questing/` (the shadow vault fix asked for during this work; not part of the card), Dockerfiles, experimental compose, `deploy/nginx/`, `scripts/check-local-only*`, `jest.config.cjs`, lockfile, docs.

Doc impact: **not at 0.** The check matches by file name across the working tree. For this item's files the hits are documents that mention the game-client Dockerfile, the page or the menu in passing;
the change to those files is additive (one build switch, one menu entry). Updated where the card belongs: `docs/game/opponent-card.md`, `docs/game-client.md`, `docs/ports.md`, `docs/dsl-log-viewer/app.md`,
`apps/dsl-log-viewer/README.md`, `docs/agent/dsl-log-viewer-log-formats.md`, `docs/copilot/server-api.md`, `docs/game/simulacrum-admin.md`. The others were not opened.

## Phase 6 — Base life from condition bands (2026-12-26)
Results: service build OK · tests 71/71 · client card tests 40/40, coverage 100% · lint OK · typecheck OK · console errors none
Edge cases covered: E27, and the band rules in `bands.test.ts`
Validation against the log owner's own character (true maximum from the prompt, 103 logs): median reading / true maximum 1.04-1.10 per band
Rescan: 1212 files read, 317 cards, 128 with a base estimate
Docs: `docs/game/opponent-card.md`, service index · Screenshots: showcase 01-03 and phase-04 set retaken with the new card
Not rerun: the full client suite (only the card's files changed since its last full run)

## A6 — Band readings without a defeat (2026-12-26)
Results: service build OK · tests 81/81, new code 100% · client card tests 41/41, coverage 100% · lint OK · typecheck OK
Rescan: 1212 files, 415 cards (was 317), 265 with a base estimate (was 128), 98 never seen defeated · screenshots retaken, console errors none
Not rerun: the full client suite (only the card's files changed since its last full run)

## A7 vampiric heals, A8 movable window (2026-12-26)
Results: service build OK · tests 87/87, new code 100% · client card and stylesheet tests 108/108, window coverage 100% · lint OK · typecheck OK
Wielder attribution measured on the logs: a drain is tied to a hit just before it in about 5% of lines, and about a quarter have a weapon with one clear wielder per log
Browser: the window dragged by its header against the running build · Not rerun: the full client suite
Follow-up: drain victims are now matched without their article (the first measurement above was wrong: 72% of drain lines follow a hit by the wielder, not 5%).
Readings mostly undone by drains are left out. `RULES_VERSION` 6, rescanned, tests 89/89.
Vampiric figures measured (2026-12-26): damage +4 per drain, heal about 2 (not the assumed 5). Applied, `RULES_VERSION` 7, rescanned.
