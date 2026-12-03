# Test results: Recast a buff at a chosen remaining duration, and chain several conditions on an ability

## Baseline (2026-11-29, before this item's code)

Starting tree: `release/dev` @ `a2d812d` plus the uncommitted work of other items.

- `pnpm typecheck`: OK.
- `pnpm lint`: **red**, 4 errors (`no-redeclare`), all in two Playwright scripts under
  `.ai-plans/active/2026-11-27_automation-emergency-stop/playwright/`. Fixed with the owner's go (2026-11-29) by trimming their
  `/* global */` comment lines. After the fix: 0 errors, 296 warnings (cap 300).
- `pnpm --filter game-client test`: the first run overlapped Phase 1 edits and reported suites that "failed to run" while files were
  half written; it is not a result. Rerun on a settled tree (Phase 1 code included): 275 suites, 4464 tests passed.
- `pnpm --filter game-client build`: OK.

## Phase 1 — Web: row fields, validation and config carry (2026-11-29)

Commands: `pnpm typecheck` · `pnpm --filter game-client build` · `pnpm lint` · `pnpm exec eslint <6 changed files>` ·
`pnpm --filter game-client test` · jest coverage over the user-data, wizard-config and class-defaults modules ·
`node scripts/check-doc-impact.mjs <item folder> --files <this phase's files>`
Results: build OK · typecheck OK · lint 0 errors (5 `any` warnings in `autoleveling-user-data.ts`, all in older code) · tests
4464/4464 (275 suites) · coverage: user-data 91% lines, wizard-config 98%, class-defaults 100%; the uncovered lines are all older code.
Tests added/updated: `autoleveling-condition-fields.test.ts` (new: save/load/import round trip, unreadable values, cap of 8, match
mode, duration range, recast-mode switch, config carry); `autoleveling-row-options.test.ts` (full-field row extended).
Edge cases covered: C9 (untouched row gains no key; config adds no key), C11 (editor setters, cloud import through `importRecords`,
which is the only outside writer), C12 / SETTINGS-07 (mode switch), C13 (fields survive save and export), E10 (invalid values).
Classifiers proposed / approved and added / declined: none.
API: none in this phase.
Incremental screenshots: none.
Docs: `docs/game/autopilot.md` (stored fields table) · no end-user effect: nothing reads or edits the fields yet.
Doc impact, other findings:
- `docs/game/user-account.md`: checked, still accurate: it names the user-data module only for the whole-collection sync, unchanged.
- `docs/superpowers/plans/2026-09-14-custom-hud-layout.md`: checked, still accurate: a historical plan quoting an import line.
Skipped verification: none.

## Phase 2 — Web: condition lists with all and any (2026-11-29)

Commands: `pnpm typecheck` · `pnpm --filter game-client build` · `pnpm lint` · eslint on the changed files ·
`pnpm --filter game-client test` · jest coverage over the conditions and engine tests · doc-impact on this phase's files
Results: build OK · typecheck OK · lint 0 errors · tests 4493/4493 (276 suites) · coverage: `autoleveling-conditions.ts`
100% statements/branches/lines; every added or changed engine line executed (uncovered engine lines are older code).
Tests added/updated: `autoleveling-conditions.test.ts` (new: list order, each operator, true/false/unknown table in both modes);
`autoleveling-engine.gates.test.ts` (chain through `execAction` in both modes, combat state on top of "any of", post-fight recheck
of a row whose only condition is in `moreConditions`).
Edge cases covered: C7 / RUNLOOP-10 (table test), E9 (the older gate and re-arm tests pass unchanged).
Classifiers proposed / approved and added / declined: none.
W1 After diagram: matches the built flow.
API: none in this phase.
Incremental screenshots: none.
Docs: `docs/game/autopilot.md` (condition chain, recheck) · end-user docs land with the editor in Phase 4 (plan 2.4).
Doc impact, other findings:
- `docs/game-client.md`: checked, still accurate: names the engine only as the emitter of a movement event, unchanged.
- `docs/game/emergency-stop.md`: checked, still accurate: names the engine's emergency-stop test; gate evaluation does not touch the stop.
- `docs/standards/edge-cases/automation-run-loops.md`: checked, still accurate: it describes the movement backstop, unchanged.
- `docs/superpowers/specs/2026-09-14-custom-hud-layout-design.md`: checked, still accurate: a historical design note.
Skipped verification: none.

## Phase 3 — Web: durations and early recast (2026-11-29)

Commands: `pnpm typecheck` · `pnpm --filter game-client build` · `pnpm lint` · eslint on the changed files ·
`pnpm --filter game-client test` · jest coverage over every `features/autoleveling` test, then a script listing unexecuted added
lines · doc-impact on this phase's files
Results: build OK · typecheck OK · lint 0 errors · tests 4564/4564 (278 suites) · coverage: `autoleveling-affect-ticks.ts` and
`autoleveling-cast-outcome.ts` 100%; engine: every added line executed. Four branch arms stay untaken, all `|| 0` / `?? []` /
empty-name fallbacks on lines that were only re-indented or mirror an existing defensive read.
Tests added/updated: `autoleveling-affect-ticks.test.ts` (new); `autoleveling-engine.duration.test.ts` (new);
`autoleveling-cast-outcome.test.ts` (the four refusal lines).
Edge cases covered (all in the duration test unless named): C1 (step waits for the cast, lag recorded), C2 (three tries then held;
many due go one at a time), C4 and C5 (after Stop and the emergency stop nothing is sent; Stop in a retry gap), C6 (remove then add:
one send, no item re-arm), C8 (placeholder refused), C10 (live edit), C14 (disconnect clears), E1 (permanent; also the ticks test),
E2 (one per tick, with 0 and with a number above the duration), E3 (ticks test), E4 (each refusal line), E5, E6 (table of nine),
E7 (rest rule, and a lap wait after rest commands), E8, E9 (a row without a duration ignores ticks; all older engine tests
unchanged and green), E11, E13.
Classifiers proposed / approved and added / declined: none.
W2 After diagram: matches as corrected by A3.
API: none in this phase.
Incremental screenshots: none.
Docs: `docs/game/autopilot.md` (new section, refusal lines) · end-user docs land with the editor in Phase 4 (plan 3.7).
Doc impact, other findings:
- `docs/game-client.md`: checked, still accurate (recorded in Phase 2).
Skipped verification: none. Not checked against a live game: no run was made on the Simulacrum or DSL.

## Phase 4 — Web: editor, review, help and docs (2026-11-29)

Commands: `pnpm typecheck` · `pnpm --filter game-client build` · `pnpm lint` · `pnpm --filter game-client test` ·
`node playwright/combat-conditions.mjs <folder>` · doc-impact on this phase's files
Results: build OK · typecheck OK · lint 0 errors · tests 4585/4585 (279 suites) · coverage is checked with the final run (Phase 7).
Tests added/updated: `ConditionList.test.tsx` (new); `CombatStep.editors.test.tsx` and `CombatStep.options.test.tsx` (the two old
controls replaced by the list; "recast at" writes, clamps, keeps 0, clears, and goes with the recast mode); `CombatHelp.test.tsx`;
`autoleveling-row-text.test.ts`; `autoleveling-conditions.test.ts` (`splitConditions`).
Bugs the tests and screenshots caught before they shipped: "all of" could not switch an "any of" row back (a default parameter);
two equal conditions were both lost when the chain was split (compared by identity); a row jumped when its subject changed (A5).
Edge cases covered: E12 (next of a kind takes the slot, unit and component); C16 / TH-01..05 (screenshots below: themed controls,
focus and hover, empty box with placeholder, high contrast); C17 / OVERLAY-01 (last control reachable at the 480x360 minimum window
and a 390x640 viewport); C18 / TESTENV-01 (the script failed on any request to a production host: 0).
Not verified on screen: an open native select popup (TH-02) and a visible scrollbar (TH-01), neither of which headless Chromium
draws. No new scroll container or select style was added.
Classifiers proposed / approved and added / declined: none.
API: none in this phase.
Stack: the local `game-client` image was rebuilt twice and only that container recreated (owner approved 2026-11-29). It also holds
the other uncommitted web work. Previous image: `shatteredarchive-game-client:pre-buff-duration`. No sign-in, no game connection.
Incremental screenshots: phase-04_conditions.png, phase-04_duration.png, phase-04_duration-empty.png,
phase-04_states-focus-hover.png, phase-04_review.png, phase-04_smallest-size.png, phase-04_narrow-viewport.png,
phase-04_high-contrast.png. All looked at.
Docs: developer `docs/game/autopilot.md` (controls) · end-user `components/wizard/CombatHelp.tsx` · index `components/wizard/.annotated`.
Seen, not caused by this work and left alone: in the "Pre-round buffs" header the "+ add buff" link is partly covered by the
"Add a buff…" box at 1280 wide.
Doc impact, other findings:
- `docs/standards/scss.md`: checked, still accurate: it names the stylesheet as the palette to copy; no palette change.
- `apps/game-client/src/styles/`: checked, still accurate: one layout-only class (`.conditionList`), nothing to record.
- `docs/game-client.md`, `docs/game/user-account.md`: checked, still accurate: neither describes row options or the Combat step controls.
Skipped verification: none beyond the two screen items above.

## Phase 5 — Mobile: model and engine (2026-11-29)

Mobile baseline before this item's code (`shatteredarchive-mobile` `main` @ `206e63f` plus other items' uncommitted work):
`tsc --noEmit` OK · lint 0 errors, 275 warnings · tests 3125/3125 (192 suites).

Commands (in `dsl-client`): `pnpm exec tsc --noEmit` · `pnpm lint` · `pnpm test` · `pnpm exec jest features/autoleveling
components/autoleveling --runInBand --coverage` plus the added-line script · doc-impact on this phase's files
Results: types OK · lint 0 errors, 275 warnings (unchanged) · tests 3243/3243 (197 suites) · coverage: every added line executed in
conditions, affect-ticks, cast-outcome, user-data, wizard-config, class-defaults and row-text; engine: all added lines, with the
same four fallback branch arms untaken as on the web.
Tests added/updated: new `autoleveling-conditions-test.ts`, `-affect-ticks-test.ts`, `-condition-fields-test.ts`,
`-engine-duration-test.ts` (ports), `features/scripts/__tests__/script-engine-affect-events-test.ts` (the app emits the tick and
affect events from GMCP packets); updated gates, cast-outcome, row-text, row-options and combat-section tests.
Port check: every line this item added to the web engine is in the mobile engine (the differences are the phone's event types, and
two things it does not have: the emergency-stop line that is already there, and the web's "still up after a fight" skip).
Edge cases covered: C3 (a paused run, which is what leaving the app does, sends nothing and checks on Resume), C4, C5, C6, C7, C8,
C9, C11, C12, C14 (the disconnect dependency), C15 (events from real packets; the device run is Phase 6), E1, E4, E6, E10 and the
rest of the web list through the ported suites. The disconnect test caught that the clearing had been lost in porting; fixed.
Classifiers proposed / approved and added / declined: none.
W1 and W2 (as corrected by A3) After diagrams: same code as the web, match.
API: none in this phase.
Incremental screenshots: none.
Docs: `shatteredarchive-mobile/docs/features/autopilot.md` (modules, conditions and early recast) · player-facing text in Phase 6 ·
indexes `features/autoleveling/.annotated`, `features/scripts/__tests__/.annotated`.
Doc impact, other findings:
- `docs/features/emergency-stop.md`: checked, still accurate: it names the engine's emergency-stop test, untouched.
- `docs/reference/mobile.md`: checked, still accurate: it points to the feature doc for the engine and names no changed field.
- `dsl-client/components/autoleveling/`: checked, still accurate: only the row-options sentence lost "a vitals gate"; the editor is Phase 6.
Skipped verification: none; no device run in this phase (Phase 6).

## Phase 6 — Mobile: editor and docs (2026-11-29)

Commands (in `dsl-client`): `pnpm exec tsc --noEmit` · `pnpm lint` · `pnpm test` · component coverage with the added-line script ·
doc-impact on this phase's files
Results: types OK · lint 0 errors, 275 warnings (unchanged) · tests 3256/3256 (198 suites) · coverage: every added line of
`CombatSection.tsx` and `ConditionList.tsx` executed.
Tests added/updated: `condition-list-test.tsx` (new); `combat-section-test.tsx` ("recast at" writes, keeps 0, caps, clears, only on
affect buffs; add on a buff and an attack row; the options line without the edited options; help sections).
Edge cases covered: E12 (component), C18 / TESTENV-01 (below), C15 / PORT-01 (device run below).

### Device run, `emulator-5554` only (a physical phone was attached and not touched)
Session: `session.mjs up --planned-phase` (preflight: every origin loopback or emulator alias; dev site and hub answered), no
sign-in, `down --reset` afterwards. `down --reset` empties the local test account's records on the dev site (the account stays).
Game: a throwaway fake server on this machine (`playwright/fake-mud-for-device-check.mjs`, telnet + GMCP, `10.0.2.2:47123`). The
connect dialog's pre-filled real game host was replaced and read back before connecting (TESTENV-03).
Observed, with a sanctuary row set to recast at 1, "any of" three conditions, Autopilot in Sightsee, sanctuary 3 ticks from gone:
- the app showed the server's HP / MP / stamina; nothing was sent at Start;
- first tick (2 left): nothing sent;
- second tick (1 left): `cast 'sanctuary'` sent 11 ms after the tick (C15);
- the game's recast answer (`remove_affect`, then `add_affect` with 24): nothing more in the next 9 s (C6, RUNLOOP-09).
Incremental screenshots: phase-06_duration.png (keyboard open), phase-06_conditions.png, phase-06_conditions_keyboard.png (percent
box retyped from 50 to 30 with the keyboard open). All looked at.
Note for later: this emulator does show the on-screen keyboard (`show_ime_with_hard_keyboard` was already 1).
Classifiers proposed / approved and added / declined: none.
API: none in this phase.
Docs: player-facing `components/autoleveling/AutopilotHelp.tsx` · developer `shatteredarchive-mobile/docs/features/autopilot.md` ·
index `components/autoleveling/.annotated`.
Skipped verification: none.

## Phase 7 — Full verification and showcase (2026-11-29)

Web commands: `pnpm build:types:client` · `pnpm typecheck` · `pnpm lint` · `pnpm check:local-only` ·
`pnpm --filter game-client build` · `pnpm test:coverage` (see below) · `node playwright/combat-conditions.mjs <folder> --showcase`
Web results: all OK. Lint 0 errors, 296 warnings (cap 300). `pnpm test:coverage` ran out of its 8 GB heap (the same failure
`2026-11-27_automation-emergency-stop` recorded). The same command with a 16 GB heap, one worker
(`NODE_OPTIONS=--max-old-space-size=16384 pnpm exec jest --config jest.config.cjs --runInBand --passWithNoTests --coverage`)
passed: 563/563 suites, 8570/8570 tests; statements 79.86%, branches 74.82%, functions 78.8%, lines 80.66% (A7).
Mobile commands: `pnpm exec tsc --noEmit` · `pnpm lint` · `pnpm exec jest --runInBand --coverage`
Mobile results: all OK. Lint 0 errors, 275 warnings (as at baseline). 198/198 suites, 3256/3256 tests; statements 84.73%,
branches 78.86%, functions 86.42%, lines 87.9%.
Added-line coverage (web, measured over the autoleveling and wizard tests): every added line executed in all 11 changed source
files. Untaken branch arms: four `|| 0` / `?? []` / empty-name fallbacks in the engine (the same four on mobile), and the
non-numeric arm of the percentage box in `ConditionList.tsx`, which a number input cannot reach.
Docs and indexes after the final runs (no code changed): both After diagrams are in `docs/game/autopilot.md` and mobile
`docs/features/autopilot.md`; one sentence about mid-fight casting corrected; index mentions of the removed controls and
methods updated.
Doc impact: over this item's changed files, 0 unresolved in both repositories. Over the whole working trees it also lists
documents and folders touched by other items' uncommitted work; none names a file this item changed.

## Final state

Web files changed (`apps/game-client/src`): `features/autoleveling/` — `autoleveling-types.ts`, `-user-data.ts`,
`-wizard-config.ts`, `-class-defaults.ts`, `-cast-outcome.ts`, `-row-text.ts`, `-engine.ts`, new `-conditions.ts` and
`-affect-ticks.ts`, their tests, `.annotated`; `components/wizard/` — new `ConditionList.tsx`, `CombatStep.tsx`,
`CombatHelp.tsx`, their tests, `.annotated`; `styles/AutoLevelingWizard.module.scss`. Docs: `docs/game/autopilot.md`.
Also: the `/* global */` lines of two scripts under `.ai-plans/active/2026-11-27_automation-emergency-stop/playwright/`.
Mobile files changed (`shatteredarchive-mobile`): the same autoleveling modules under `dsl-client/features/autoleveling/`
with their tests and indexes; `components/autoleveling/` — new `ConditionList.tsx`, `CombatSection.tsx`,
`AutopilotHelp.tsx`, tests, `.annotated`; `features/scripts/__tests__/script-engine-affect-events-test.ts` and `.annotated`;
`docs/features/autopilot.md`.
Documentation sweep: one feature changed (Autopilot), documented for developers and for players on both clients.

**Incremental screenshots (progress, git-ignored):** phase-04_conditions.png, phase-04_duration.png,
phase-04_duration-empty.png, phase-04_states-focus-hover.png, phase-04_review.png, phase-04_smallest-size.png,
phase-04_narrow-viewport.png, phase-04_high-contrast.png, phase-06_duration.png, phase-06_conditions.png,
phase-06_conditions_keyboard.png.
**Final showcase screenshots (shipped with the PR):** showcase_01_web-conditions.png, showcase_02_web-duration.png,
showcase_03_mobile-conditions.png.

Not checked: no run against DSL or the Simulacrum (the early recast was seen end to end only against a fake server on the
emulator); how DSL itself words other refusals; an open native select popup and a visible scrollbar on the web.

## Edge-case catalog (2026-11-29, after Phase 7)

Proposed and approved by the owner, added: PORT-05 (a ported patch loses changes beside another item's lines; proven here by the
mobile disconnect test, which failed until the line was added) and SETTINGS-08 (an editor showing storage order moves the row being
edited; proven by the order tests of both `ConditionList` components). Declined: none.

## Phase 8 — Web: riding setting on attack rows (2026-11-29)

Asked by the owner after Phase 7 (A8). Commands: `pnpm typecheck` · `pnpm exec eslint <changed files>` · `pnpm lint` ·
`pnpm --filter game-client test` · `pnpm --filter game-client build` · `pnpm check:local-only` · coverage with the root jest config
(`--runInBand`, autoleveling and wizard folders) · doc-impact on this phase's files
Results: build OK · typecheck OK · lint 0 errors, 296 warnings · tests 4600/4600 (280 suites) · check:local-only OK · coverage: every
added line and branch executed.
Tests added: `autoleveling-engine.riding.test.ts` (new: gate both ways, mount lost mid-fight, unknown and disconnect, cooldown and
once-per-fight kept, with conditions and combat state, save, cloud values good and bad, config carry, wording); `CombatStep.options`
(control writes and clears, not on buffs); `CombatHelp`.
Edge cases covered: E14, E15, E16 (engine tests), E10 (bad cloud value).
Evidence for the game's flag (November logs, 53 files, counts only): `is_riding` false at 93 of 96 "You can only charge when riding a
mount." refusals; it changes within 1 ms of the mount, dismount or thrown line.
UI check: local `game-client` image rebuilt and only that container recreated (owner approved). `playwright/combat-riding.mjs`: both
choices pressed, no choice on buffs, Review words them, 0 production requests. `phase-08_web-riding.png`, looked at.
API: none. Docs: `docs/game/autopilot.md`, `CombatHelp.tsx`, both `.annotated`; doc-impact 0 unresolved.
Skipped verification: no run against the game itself.

## Phase 9 — Mobile: riding setting on attack rows (2026-11-29)

Commands (in `dsl-client`): `pnpm exec tsc --noEmit` · `pnpm lint` · `pnpm test --coverage` · doc-impact on this phase's files
Results: types OK · lint 0 errors, 275 warnings (unchanged) · tests 3272/3272 (199 suites) · lines 87.91% · every added line and branch
executed.
Tests added: `autoleveling-engine-riding-test.ts` (ported); `combat-section-test.tsx` (control, not on buffs, help; typing keeps the
row); `script-engine-affect-events-test.ts` (`char_data` is emitted as `game:char-data` with its data: PORT-01).
Device check, `emulator-5554` only: `session.mjs up --planned-phase` (every origin loopback or emulator alias), no sign-in, no game
connection, `down --reset` afterwards. Both choices set; the first row's choice still shown after leaving the page and coming back;
`charge` and `kick` typed after the A10 fix. `phase-09_mobile-riding.png`, looked at. The engine's decision was not exercised on the
device (that needs a fight); it rests on the ported engine tests and the delivery test.
Classifiers proposed / approved and added: SETTINGS-09 (a row keyed by the value being edited).
API: none. Docs: `AutopilotHelp.tsx`, mobile `docs/features/autopilot.md`, both `.annotated`; doc-impact 0 unresolved.

**Screenshots added by Phases 8 and 9.** Incremental: phase-08_web-riding.png, phase-09_mobile-riding.png.
Final showcase: showcase_04_web-riding.png, showcase_05_mobile-riding.png.

**Final state after Phase 9** (replaces the counts above): web 4600 game-client tests, lint 0 errors, build OK; mobile 3272 tests, lint 0
errors, types OK. The whole-repository coverage run of Phase 7 (A7) was not repeated.
