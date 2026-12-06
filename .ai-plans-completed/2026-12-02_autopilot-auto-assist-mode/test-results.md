# Test results: Auto assist mode for the web and mobile autopilot

## Baseline (2026-12-02, before Phase 1, ShatteredArchive f1ccd33 plus the working-tree changes the user already had)
Commands: `pnpm typecheck` · `pnpm --filter game-client test`
Results: typecheck OK · game-client tests 4615/4615 passed, 281/281 suites. Lint is run per phase on the changed files (`pnpm exec eslint <files>`); the repo-wide run is not part of the baseline.
Mobile baseline (shatteredarchive-mobile `dsl-client`): taken at the start of Phase 7.

## Phase 1 — Pull the fight steps out of `flushInjected` (2026-12-02)
Commands: `pnpm typecheck` · `pnpm --filter game-client test` (full, `--runInBand`) · `pnpm exec eslint <engine.ts, fightSequence.test.ts>` · `node scripts/check-doc-impact.mjs <item folder>`
Results: typecheck OK · lint OK (no output) · tests 4617/4617 passed, 282/282 suites (4615 baseline + 2 new) · coverage: the moved code adds no branch (a straight move into `runFightSequence`); the full coverage run of the engine is taken in Phase 4, when the new branches exist
Tests added/updated: `autoleveling-engine.fightSequence.test.ts` (2 cases): the order of sends and run-state steps for an engaged fight (PRE, HIT, POST, LOOT, the `~` queue clear, SCAN) with the lock released at the end; with no exec rows, a fight that never ends pauses with reason `timeout` and message "the fight did not end" and sends only PRE
Edge cases covered: RUNLOOP-01 (the second case, backstop after 10 minutes of fake time)
Classifiers proposed / approved and added / declined: none new in this phase
API: none in this phase
Incremental screenshots: none (no UI in this phase)
Docs: none in this phase (internal move, no behaviour change; no end-user effect). Doc-impact findings are resolved in Phase 6, per the plan: `docs/game-client.md`, `docs/game/autopilot.md`, `docs/game/emergency-stop.md`, `docs/superpowers/specs/2026-09-14-custom-hud-layout-design.md` (engine named; no behaviour change yet) and the folder index of `features/autoleveling/`. Two more findings come from the user's own uncommitted plugin edits and are unrelated to this item: `ai-template/plugin-authoring.md <- weapon-flag-squelch.plugin.ts` and `docs/superpowers/plans/2026-10-02-crafting-helper-v1.0.0-review-fixes.md <- combat-compression.plugin.ts` (unrelated change: the user's autopilot-work branch edits)
Skipped verification: none

## Phase 2 — The `auto_assist` value through types, normalizer and config builder (2026-12-02)
Commands: `pnpm --filter game-client test` (full) · `pnpm typecheck` · `pnpm exec eslint <changed files>`
Results: typecheck OK · lint: 0 errors, 4 warnings, all `any` on lines of `autoleveling-storage.ts` that were already there and are left alone (typescript.md) · tests 4624/4624, 283/283 suites (+1 draft-to-config case, +5 storage cases) · coverage: the changed lines are type members and one imported function; the storage module's load, save and reset paths are executed by the new test
Tests added/updated: `autoleveling-wizard-config.test.ts` (an auto assist draft keeps its mode, the route, the three start buffs and the two attack rows); new `autoleveling-storage.test.ts` (each of four modes survives a save and a load with the rest of the configuration; nothing stored and a non-object stored value give the default; a reset overwrites a saved Auto assist configuration)
Edge cases covered: SETTINGS-04 and RUNLOOP-12 for the web storage and config builder (the round trip proves the stored value is kept; the unused `VALID_MODES` list is kept in step and has no test, as the plan says)
Classifiers proposed / approved and added / declined: none new
API: none · Incremental screenshots: none (the mode is not reachable from the UI yet)
Docs: none in this phase; findings are resolved in Phase 6 (see Phase 1 block)
Skipped verification: none. Amendment A1 records the Review label moved into this phase and the storage test seam (user-approved).

## Phase 3 — The assist loop: buffs, weight, stop, pause, disconnect (2026-12-02)
Commands: `pnpm --filter game-client test` (full) · `pnpm --filter game-client test --coverage --collectCoverageFrom=apps/game-client/src/features/autoleveling/autoleveling-engine.ts` · `pnpm typecheck` · `pnpm exec eslint <changed files>`
Results: typecheck OK · lint: 0 errors, 1 warning (`ASSIST_MATCH_FRESH_MS` unused until Phase 4 uses it) · tests 4635/4635, 284/284 suites (+11 cases in `autoleveling-engine.assist.test.ts`) · coverage: `autoleveling-engine.ts` 83.4% stmts / 73.2% branch / 86.1% lines overall; no uncovered line lies in `runAssist`, `assistHeld`, the `recheckBuffs` hold or the start changes
Tests added/updated: new `autoleveling-engine.assist.test.ts`: (a) no route, start buffs once, no walking, no rest or lap rows; other modes still refuse to start without a route; (b) a missing affect is cast again after a drop, once, and left alone while up; (c) a buff that never lands: 3 casts at start, 3 in the first tick, none in the next three ticks, 3 again after; weight rule once, edge-triggered, not in a fight; Stop within a second and nothing after; pause freezes and a rule edited while paused applies on resume; emergency stop; flee pauses and nothing is cast; a closed connection stops the run and empties the hold; a second run starts with no hold
Edge cases covered: RUNLOOP-02, 03, 05, 06, 07, 09, 12, CONNLIFE-02, E3, E4 (each by the case named above)
Classifiers proposed / approved and added / declined: none new
API: none · Incremental screenshots: none (not reachable from the UI yet)
Docs: deferred to Phase 6 as the plan says (engine header comment updated in the code)
Skipped verification: PRIVNAME-01 as a test (see A2: debug logging is off under Jest; the new code logs no game text)

## Phase 4 — Fights: engage a seen target, join a fight the game starts (2026-12-02)
Commands: `pnpm --filter game-client test` (full) · `pnpm --filter game-client test --coverage --collectCoverageFrom=apps/game-client/src/features/autoleveling/autoleveling-engine.ts` · `pnpm typecheck` · `pnpm exec eslint <changed files>`
Results: typecheck OK · lint OK (0 errors, 0 warnings on the changed engine and test files) · tests 4644/4644, 285/285 suites (+9 cases in `autoleveling-engine.assist.fight.test.ts`) · coverage: `autoleveling-engine.ts` 85.1% stmts / 75.1% branch / 87.7% lines overall; no uncovered line in `runAssist`, `runAssistFight`, the two guards or the recheck hold
Tests added/updated: new `autoleveling-engine.assist.fight.test.ts`: a fight the game started runs PRE, the rows and POST with no `kill`, `{name}` dropped, no targets selected (RUNLOOP-13, CMDTPL-01, E2); combat-state gates unchanged; two fights back to back, the second without the first target (E1); a target seen while idle sends `kill goblin` once and the rows run on the fighting flag; the room line and the flag in both orders send no `kill` (RUNLOOP-11); a stale match does not end a new fight and a fresh one does; Stop in a fight and nothing sent after it (RUNLOOP-07); Stop while a fight is paused ends without an error; a non-Stop error is reported
Edge cases covered: RUNLOOP-07, 11, 13, CMDTPL-01, E1, E2 (each by the case named above)
Classifiers proposed / approved and added / declined: none new
API: none · Incremental screenshots: none (not reachable from the UI yet)
Docs: deferred to Phase 6 as the plan says
Skipped verification: none. Amendment A3 records the try/catch in `runAssist` and its two tests.

## Phase 5 — The choice and its words in the web UI (2026-12-02) — code and tests done, UI check deferred (A4)
Commands: `pnpm --filter game-client test` (full) · `pnpm typecheck` · `pnpm exec eslint <changed files>`
Results: typecheck OK · lint: 0 errors; the warnings are the `any` and hook-rule ones already on lines of `CommandInput.tsx` and the test files' neighbours, none on a line this phase added · tests 4652/4652, 287/287 suites (+8 cases)
Tests added/updated: new `AutoLevelingWizard.assist.test.tsx` (the button is offered and not chosen at first, no explanation until chosen; choosing it shows the explanation and hands `setConfig` a configuration with `mode: 'auto_assist'` and the route kept (D-A); Start stays enabled with an area; with a run active all four run-as buttons are disabled (E6) and the status reads "Assisting — ready"); `AutoLevelingWizard.status.test.ts` (`assist:idle` text, a fight step reads Fighting); `wizard/ReviewStep.test.tsx` (Auto assist label and "runs until stopped" for either loop setting); new `CommandInput.assist.test.tsx` (the panel says "Assisting — ready", no sightsee controls, a fight reads Fighting)
Edge cases covered: E6 (run-as locked while running), D-A, RUNLOOP-12 for the UI text
Classifiers proposed / approved and added / declined: none new
API: none · Incremental screenshots: NOT TAKEN: the dev stack was not reachable from this session (A4). Open boxes: 5.6 and 5.S.
Docs: deferred to Phase 6 (stated in the plan). End-user help: the new tip in `ScriptingHelpModal.tsx` and the explanation under the run-as buttons ship in this phase.
Skipped verification: the UI check only, with the reason above

## Phase 6 — Web documentation, indexes, final checks (2026-12-02) — showcase and the owner's live check deferred
Commands: `pnpm typecheck` · `pnpm exec eslint <changed files>` · `pnpm --filter game-client test` (full) · `pnpm --filter game-client build` · `pnpm --filter game-client test --coverage --collectCoverageFrom=<changed files>` · `node scripts/check-doc-impact.mjs .ai-plans/active/2026-12-02_autopilot-auto-assist-mode`
Results: build OK (vite, 6.4 s) · typecheck OK · lint 0 errors · tests 4652/4652, 287/287 suites · coverage of changed lines: `autoleveling-engine.ts` no uncovered line in any new method; `ReviewStep.tsx` 98.6% stmts (the uncovered lines are old); `CommandInput.tsx` the two new status lines covered (its uncovered lines 77-80 and 136-225 were there before); `autoleveling-storage.ts` and `autoleveling-wizard-config.ts` lines touched in Phase 2 covered
Docs: developer: `docs/game/autopilot.md` new section "Auto assist (the ride-along mode)" and the two After diagrams (run loop, how a fight is entered) under "Workflows"; indexes: `features/autoleveling/.annotated` (new Auto assist entry for the engine) and `components/.annotated` (the wizard's run-as note); end-user: the explanation under the run-as buttons and the help tip in `ScriptingHelpModal.tsx` (Phase 5)
Doc-impact resolutions (checked, still accurate / unrelated):
- checked, still accurate: `docs/game-client.md` (names the engine only as the emitter of a movement event), `docs/game/emergency-stop.md` (the engine's emergency stop is unchanged; the new loop ends through the same `emergencyStop()`, covered by `autoleveling-engine.assist.test.ts`)
- checked, still accurate: `docs/dictation.md` (names `CommandInput.tsx` for the microphone, not the autopilot panel), `docs/standards/scss.md` (names the wizard stylesheet as an example of a rule that did not change), `docs/superpowers/plans/2026-09-14-custom-hud-layout.md` (a historical plan of the layout; `autoLevelMode` is still passed the same way)
- checked, still accurate: `.ai-code-review/20261017-1350-pr160-crafting-helper/bugfix-proposal.md`, `findings.md`, `fix-log.md`, `review.md` (records of a finished review of another item; they name `ScriptingHelpModal.tsx` only as it was then)
- checked, nothing to say: `apps/game-client/src/components/wizard/` (the only change is the Review row wording and the label added in Phase 2: nothing the code cannot tell) and `apps/game-client/src/styles/` (one new `.modeNote` rule beside the existing wizard styles)
- unrelated change: the two findings from the user's own plugin edits listed under Phase 1
Skipped verification: 6.5 (showcase shots) and 6.6 (the owner's live check in a real group) are deferred, see A4 and the plan; Phase 5 5.6 shares the same missing stack
- checked, still accurate (full paths): `.ai-code-review/20261017-1350-pr160-crafting-helper/findings.md`, `.ai-code-review/20261017-1350-pr160-crafting-helper/fix-log.md`, `.ai-code-review/20261017-1350-pr160-crafting-helper/review.md`: records of a finished review of another item

## Phase 7 — Port the engine changes to the mobile engine (2026-12-02)
Commands: `pnpm exec tsc --noEmit -p tsconfig.json` (dsl-client; it has no `typecheck` script) · `pnpm exec eslint <changed files>` · `pnpm test --runInBand` (full, dsl-client) · `pnpm test --runInBand --coverage --collectCoverageFrom=features/autoleveling/autoleveling-engine.ts`
Results: typecheck OK · lint 0 errors, 4 warnings (`Array<T>` on lines 396-501 of the engine, there before) · tests 3299/3299, 202/202 suites (+22) · coverage `autoleveling-engine.ts` 84.2% stmts / 73.7% branch / 87.1% lines overall; no uncovered line in `runAssist`, `runAssistFight`, `runFightSequence`, `assistHeld`, the `recheckBuffs` hold or the two guards
Tests added: `__tests__/autoleveling-engine-fight-sequence-test.ts` (2), `autoleveling-engine-assist-test.ts` (11) and `autoleveling-engine-assist-fight-test.ts` (9): the same scenarios as the web suites asserting the same sent commands; mobile-only parts: the run listeners (`shatteredarchive:raw-data`) are gone after Stop and after the host's disconnect subscription fires (RUNLOOP-05)
Edge cases covered: as Phases 1, 3 and 4 (RUNLOOP-01, 02, 03, 05, 06, 07, 09, 11, 13, CONNLIFE-02, CMDTPL-01, E1-E4)
PORT-05 comparison (every line the web change added in `autoleveling-engine.ts` against the mobile file): the three constants (same), the two fields (same), `assistHold.clear()` in `onDisconnected` (same), the start validation with `assist` (same), the run-state reset of `assistWaiting` and `assistHold` (same), the rest-skip and `runAssist` break in the round loop (same), the `String(...).split` at the end of a round (same, A5), `runAssist` (same), `runAssistFight` (same), `runFightSequence` extracted from `flushInjected` (the mobile body was diffed against the web body: identical but for the label), `checkDueNow` `|| assistWaiting` (same), the `recheckBuffs` hold (ported onto the mobile `gated` list, A5), `assistHeld` (same), the `tryDetectEncounter` guard (same), the `flushInjected` guard (same), the header comment (same). Not ported, with the reason: the storage module's import of the debug helper (web-only seam; the phone's storage has its own tests). PORT-01: no event was added, so the events the mobile engine listens to are unchanged (`docs/features/autopilot.md` is updated in Phase 9 anyway).
Classifiers proposed / approved and added / declined: none new
API: none · Incremental screenshots: none (the mode is not on the page yet)
Docs: deferred to Phase 9 as the plan says
Skipped verification: none

## Phase 8 — Mobile types, configuration, page and words (2026-12-02)
Commands: `pnpm exec tsc --noEmit -p tsconfig.json` · `pnpm exec eslint <changed files>` · `pnpm test --runInBand` (full, dsl-client) · `pnpm test --runInBand --coverage --collectCoverageFrom=<changed files>`
Results: typecheck OK · lint 0 errors (the warnings are `import/first` and `Array<T>` ones already in those files) · tests 3308/3308, 202/202 suites (+9 over Phase 7) · coverage: `app/autopilot.tsx` 100%, `AutopilotHelp.tsx` 100%, `autoleveling-status.ts` 95.2% stmts (the two uncovered lines are the old default branches)
Tests added/updated: `autoleveling-wizard-config-test.ts` (an Auto assist draft keeps its mode and route); `autoleveling-small-modules-test.ts` (the status strings "Assisting — ready" and "Assist r1"; every mode survives a save and a load, SETTINGS-04); `components/__tests__/AutopilotScreen-test.tsx` (the `mode-auto_assist` chip selects, the note shows only while chosen, the configuration keeps mode and route, Start stays on); `components/autoleveling/__tests__/play-control-test.tsx` (the control says "Assist r1"); `autoleveling-controller-test.ts` (the pause-on-leaving notice is given for Auto assist, A6)
Edge cases covered: SETTINGS-04, RUNLOOP-12 (mobile words and storage), RUNLOOP-04 (the notice, A6), D-A
Classifiers proposed / approved and added / declined: none new
API: none · Incremental screenshots: none (the emulator check is Phase 9)
Docs: the in-app help (`AutopilotHelp.tsx`, section "Auto assist") and the Run-section note are the end-user text; developer docs and indexes in Phase 9
Skipped verification: none. 8.1 was done in Phase 7 (A5).

## Phase 9 — Mobile documentation, indexes, final checks (2026-12-02) — emulator check and the owner's live checks open
Commands: as Phases 7 and 8 (the mobile repo has no doc-impact script)
Results: typecheck OK · lint 0 errors · tests 3308/3308 · coverage as recorded in Phases 7 and 8
Docs (listed by path because there is no mobile doc-impact script): `shatteredarchive-mobile/docs/features/autopilot.md` (the Run row, an "Auto assist" paragraph in the Engine section, diagram W5 under Workflows); indexes `dsl-client/features/autoleveling/.annotated` (new Auto assist entry); `dsl-client/components/autoleveling/.annotated` checked, nothing to add (the help text is end-user prose, the page note is in the code); end-user: `AutopilotHelp.tsx` section "Auto assist" and the Run-section note
Emulator check (9.5): NOT DONE. `emulator-5554` was booted but did not finish booting (`sys.boot_completed` unanswered after ten minutes, the process stuck after loading its snapshot), so `session.mjs up` could not run. Open until the emulator is healthy (the rules allow me to boot it; a cold boot with `-no-snapshot`, or `-gpu swiftshader_indirect` as the doc says, is the next try).
Skipped verification: 9.5 and 9.6 (the owner's live check on a device)

Doc-impact re-run (Phase 9, 2026-12-02): the check listed 16 further docs that matched only on the words "stopped" / "paused" (the run-state names the engine already used), not on a behaviour this item changed. Each is checked, still accurate: no Auto assist behaviour is described or contradicted there.
- checked, still accurate: .ai-code-review/20261002-0900-crafting-helper-v1.0.0-review.md
- checked, still accurate: .ai-code-review/20261017-1350-pr160-crafting-helper/poc/results-before-fix.md
- checked, still accurate: .claude/skills/qplan/SKILL.md
- checked, still accurate: .claude/skills/qwen/SKILL.md
- checked, still accurate: docs/claude/qwen-delegation.md
- checked, still accurate: docs/command-shortcuts.md
- checked, still accurate: docs/copilot/client.md
- checked, still accurate: docs/copilot/log-pipeline.md
- checked, still accurate: docs/copilot/world-memory.md
- checked, still accurate: docs/game/simulacrum-admin.md
- checked, still accurate: docs/scripting/plugins.md
- checked, still accurate: docs/shattered-maps/user-guide.md
- checked, still accurate: docs/shattered-maps/verification.md
- checked, still accurate: docs/standards/edge-cases/live-stream-views.md
- checked, still accurate: docs/superpowers/plans/2026-09-17-crafting-orders.md
- checked, still accurate: docs/superpowers/specs/2026-09-17-crafting-orders-design.md
- unrelated change: the repo-root index flag (./) comes from the user's other uncommitted edits (skills, standards); this item's folders carry their own .annotated entries
- unrelated change: ./ (repo root files changed by the user's other work; none belong to this item)

## Closing the open steps (2026-12-04)

Asked by the owner after their own testing ("Is there any open work beyond testing here?"). Nothing was left to build. Open were the web
UI shots (5.6, 6.5), the emulator check (9.5), their exit gates, and the owner's two live party checks (6.6, 9.6). Amendment A8.

**Web UI check (5.6) and showcase (6.5).** The dev image `shatteredarchive-game-client-1` was rebuilt 2026-12-04 07:13 and its served bundle
contains `auto_assist` / "Auto assist" (3 matches), so no rebuild was needed. `playwright/auto-assist-wizard.mjs` (1280x800, no sign-in, no
game connection): Start step lists Auto assist; the explanation is absent until it is chosen and present after; Review shows "Auto assist —
keep buffs up and fight with the group, no walking · runs until stopped"; production requests 0 (TESTENV-01). All six checks PASS. Shots
looked at (the first Review capture cut off the MODE row; the script now scrolls it into view): incremental `phase-05_start-auto-assist.png`,
`phase-05_review-auto-assist.png`; showcase `showcase_01_start-auto-assist.png`, `showcase_02_review-auto-assist.png`.

**Emulator check (9.5).** `emulator-5554` only; `session.mjs up --planned-phase`: every origin loopback or emulator alias, dev site and hub
200. No sign-in (not needed) and a throwaway fake game on `10.0.2.2:47123` (A8); the connect dialog's pre-filled production host was replaced
and read back as `10.0.2.2` / `47123`. Autopilot page: the Run section lists Level up, Dry run, Sightsee, Auto assist; the explanation was
absent before choosing it and present after; with New Mudschool chosen, Start gave the status "Assisting — ready" and the card "New
Mudschool: 39 targets on, 0 attack commands"; the fake game received no line in the 10 s after (nothing walks). `session.mjs down --reset`
afterwards (cloud emptied, app data cleared, Metro stopped, mappings removed, account registry unchanged). Shots looked at:
`phase-09_autopilot-auto-assist.png`, `phase-09_autopilot-assisting-ready.png`; showcase `showcase_03_autopilot-auto-assist-mobile.png`,
`showcase_04_autopilot-assisting-ready-mobile.png`. Left running: the fake game, which exits by itself 20 minutes after it started.

**Exit gates, 2026-12-04.** Web: `pnpm typecheck` OK · `pnpm exec eslint` on the changed game-client files clean · `pnpm --filter
@shatteredarchive/game-client test --coverage ...` 289 suites, 4679/4679 (run for the emergency-stop item the same day, includes this item's
tests). Mobile (`dsl-client`): `pnpm exec tsc --noEmit` OK · `pnpm lint` 0 errors, 375 warnings · `pnpm test --runInBand` 228 suites,
3853/3853. Doc-impact (ShatteredArchive and mobile): 0 unresolved.

**Noticed, not changed:** on the phone the Run section still shows the "Repeat rounds until stopped" switch while Auto assist is chosen,
although an assist run has no rounds (`app/autopilot.tsx:166`).

**6.6 and 9.6 closed on the owner's word (2026-12-04):** they ran the live check in a real group on the web client and on the phone and both worked. Recorded as their own testing; I did not run it and there is no capture.
Skipped verification: 6.6, 9.6 were not run by me (the owner ran them; see above).
