# Test results: Emergency stop

## Baseline (2026-11-29)

Before any change of this item. ShatteredArchive `release/dev` @ `a2d812d` with uncommitted work from
`2026-11-18_world-map-extensions-round-2` in the tree.

Web commands: `pnpm build:types:client` · `pnpm typecheck` · `pnpm lint` · `pnpm --filter @shatteredarchive/game-client test`
Results: types build OK · typecheck OK · lint 0 errors, 296 warnings (cap 300) · tests 4330/4330, 258/258 suites

Mobile: shatteredarchive-mobile `main` @ `206e63f` with uncommitted world-map work in the tree.
Commands (in `dsl-client`): `pnpm exec tsc --noEmit` · `pnpm lint` · `pnpm test`
Results: typecheck OK · lint 0 errors, 268 warnings · tests 3035/3035, 182/182 suites

## Phase 1 — Web: stop registry, binding match and setting (2026-11-29)

Commands: `pnpm --filter @shatteredarchive/game-client build` · `pnpm typecheck` · `pnpm exec eslint features/emergencyStop features/accessibility` ·
`pnpm --filter @shatteredarchive/game-client test` · `pnpm exec jest --config jest.config.cjs --runInBand --coverage` over the two folders
Results: build OK · typecheck OK · lint OK · tests 4359/4359 (261 suites) · coverage: `emergencyStop.ts` 100/100/100,
`matchEmergencyStop.ts` 100/100/100, `accessibility-settings-store.ts` all new lines and branches (uncovered lines are the existing `clamp`)
Tests added: `emergencyStop.test.ts`, `matchEmergencyStop.test.ts`, `accessibility-settings-store.test.ts`
Edge cases covered: E1, E2, E3, E4 (match half; the settings warning is Phase 3) in `matchEmergencyStop.test.ts`; E7 (registry half) in
`emergencyStop.test.ts`; E5, C6, C7, C9 in `accessibility-settings-store.test.ts`
Classifiers proposed / approved and added / declined: none
API: none in this phase
Incremental screenshots: none
Docs: indexes `features/emergencyStop/.ai-context` (new), `features/accessibility/.ai-context` · developer and end-user docs: Phase 3
(no user-visible effect: nothing calls the new modules and the setting has no UI yet)
Skipped verification: none
Doc impact: `node scripts/check-doc-impact.mjs <item folder> . --files <this item's changed files>`. The `--files` form is used because the
tree also holds the uncommitted `2026-11-18_world-map-extensions-round-2` work, whose findings are not this item's.
- `docs/context.md`: checked, still accurate: it only names the accessibility settings store as "a11y settings".

## Phase 2 — Web: every sender honours the stop (2026-11-29)

Commands: `pnpm build:types:client` · `pnpm typecheck` · `pnpm exec eslint <changed files>` · `pnpm --filter @shatteredarchive/game-client build` ·
`pnpm check:local-only` · `pnpm --filter @shatteredarchive/types-client test` · `pnpm exec jest --config jest.config.cjs --runInBand apps/game-client --coverage`
Results: build OK · typecheck OK · lint 0 errors (24 existing warnings in the touched folders) · tests 4415/4415 (269 suites) · types-client has no tests ·
check:local-only OK on the production build · coverage: no added statement or branch left unexecuted in the 13 changed source files
(after removing an unreachable fallback in `PluginHost.emergencyStop`; its tests, typecheck and lint were re-run, 36/36)
Tests added/updated: `autoleveling-engine.emergencyStop.test.ts`, `useAutoLeveling.emergencyStop.test.tsx`, `pluginHost.emergencyStop.test.ts`,
`questbot.plugin.emergencyStop.test.ts`, `crafting-helper.emergencyStop.test.ts`, `enchant.plugin.test.ts` (new), `gourd.plugin.test.ts` (new),
`senderClasses.test.ts`, `roller.plugin.test.ts`, `level-progress.plugin.test.ts`, `userScriptRuntime.doAfter.test.ts`, `autoApprove.test.ts`,
`review.test.ts`
Edge cases covered: C1, E10, E12 (engine) · C3/RUNLOOP-06 (`senderClasses.test.ts`) · C4/RUNLOOP-07 (engine, questbot, crafting, enchant, gourd) ·
E8 (stoppers send nothing) · E9, E14 (`doAfter`, plugin start refusal) · E16, E17 (Copilot) · E19 (questbot triggers) · E20 (`check:local-only`) ·
E21 (standup, user timers, sends after the stop; the other reactions have no stop hook, asserted by `senderClasses.test.ts`)
Classifiers proposed / approved and added / declined: none
API: none in this phase
Incremental screenshots: none
Docs: indexes `features/autoleveling`, `copilot`, `plugins`, `plugins/core-plugins`, `userScripts`, `hooks` · developer and end-user docs: Phase 3.7
(nothing in the UI can engage the stop yet)
Skipped verification: none
Doc impact (this phase's files):
- `apps/game-client/src/components/`: checked, still accurate: the CopilotReview entry still holds; the new `held` option is described in `features/copilot/.annotated`.
- `types/types-client/src/plugins/`: checked, still accurate: the new hook's contract is its doc comment.
- Historical records, checked, still accurate (they describe past work): `.ai-code-review/20261002-0900-crafting-helper-v1.0.0-review.md`,
  `.ai-code-review/20261017-1350-pr160-crafting-helper/bugfix-proposal.md`, `.ai-code-review/20261017-1350-pr160-crafting-helper/findings.md`,
  `.ai-code-review/20261017-1350-pr160-crafting-helper/fix-log.md`, `.ai-code-review/20261017-1350-pr160-crafting-helper/review.md`,
  `docs/superpowers/plans/2026-09-14-custom-hud-layout.md`, `docs/superpowers/plans/2026-09-17-crafting-orders.md`,
  `docs/superpowers/plans/2026-10-02-crafting-helper-v1.0.0-review-fixes.md`, `docs/superpowers/specs/2026-09-14-custom-hud-layout-design.md`,
  `docs/superpowers/specs/2026-09-17-crafting-orders-design.md`
- Standards, checked, still accurate: `docs/standards/typescript.md`, `docs/standards/edge-cases/automation-run-loops.md`
- Still accurate while nothing can engage the stop; revisited in Phase 3.7: `ai-template/plugin-authoring.md`, `docs/copilot/client.md`,
  `docs/copilot/trust-and-approval.md`, `docs/game-client.md`, `docs/game/autopilot.md`, `docs/game/chat-panes.md`, `docs/game/plugin-config.md`,
  `docs/themes/creating-a-theme.md`, `docs/themes/gotchas.md`

## Phase 3 — Web: the typed binding, the stopped bar and the setting (2026-11-29)

Commands: `pnpm typecheck` · `pnpm exec eslint <changed files>` · `pnpm --filter @shatteredarchive/game-client build` · `pnpm check:local-only` ·
`pnpm exec jest --config jest.config.cjs --runInBand apps/game-client --coverage`
Results: build OK · typecheck OK · lint 0 errors (9 existing warnings) · check:local-only OK · tests 4442/4442 (273 suites) · coverage: no added
statement or branch left unexecuted in `useGameCommand.ts`, `EmergencyStopBar.tsx`, `CommandInput.tsx`, `AccessibilitySettingsModal.tsx`,
`ScriptingHelpModal.tsx`
Tests added: `useGameCommand.emergencyStop.test.tsx`, `typedInputOnly.test.ts`, `EmergencyStopBar.test.tsx`,
`AccessibilitySettingsModal.emergencyStop.test.tsx`
Edge cases covered: C5/RUNLOOP-08 (`typedInputOnly.test.ts`) · C8, C10, E6, E9 (cancel called before the sends), E11, E15, E18 (hook) ·
E10, E13 (hook and bar) · E4 (settings warning)
Classifiers proposed / approved and added / declined: none
API: none in this phase
Docs: developer `docs/game/emergency-stop.md` (new), `docs/game/autopilot.md`, `docs/copilot/client.md`, `docs/copilot/trust-and-approval.md`,
`docs/scripting/plugins.md`, `ai-template/plugin-authoring.md` · end-user `docs/command-shortcuts.md`, `ScriptingHelpModal.tsx` · indexes
`features/emergencyStop`, `hooks`, `components`, `docs/game`
Skipped verification: none
Doc impact (this phase's files):
- `docs/dictation.md`: checked, still accurate: dictated text is still appended to the same input; the bar is a separate row above it.
- `apps/game-client/src/styles/`: checked, still accurate: the new module and the wrap rule need no context beyond their own comments.
UI checks: NOT RUN. Deferred by the owner (A5) to Phase 7; no screenshot of the web feature exists yet.

## A6 — hold only when something was running (2026-11-29, web)

Commands: `pnpm typecheck` · `pnpm exec eslint <changed files>` · `pnpm --filter @shatteredarchive/game-client build` · `pnpm check:local-only` ·
`pnpm exec jest --config jest.config.cjs --runInBand apps/game-client --coverage`
Results: build OK · typecheck OK · lint 0 errors · check:local-only OK · tests 4450/4450 (273 suites), plus one added assertion in
`pluginHost.emergencyStop.test.ts` run on its own for the only branch the full run missed (6/6)
Tests changed: `emergencyStop.test.ts` (no hold when idle, hold on a failing stopper, a held stop stays), `useGameCommand.emergencyStop.test.tsx`
(idle: clear only, queued lines dropped), `EmergencyStopBar.test.tsx`, `CopilotReview.test.tsx` (counts as running only when it could act),
`pluginHost.emergencyStop.test.ts`, `crafting-helper.emergencyStop.test.ts` (errored run)
Docs: `docs/command-shortcuts.md`, `ScriptingHelpModal.tsx`, settings example, `docs/game/emergency-stop.md` (workflows), `docs/scripting/plugins.md`
Also (A7): web `crafting-helper.plugin.ts` stopper now cancels the timed put-back left running after a normal stop; test added, crafting suites
359/359 (full web suite re-run in the final phase).

## Phase 4 — Mobile: stop registry, setting and every sender (2026-11-29)

Commands (in `dsl-client`): `pnpm exec tsc --noEmit` · `pnpm lint` · `pnpm test` · `pnpm test --coverage` over the 15 changed source files
Results: typecheck OK · lint 0 errors, 268 warnings (same count as the baseline) · tests 3101/3101 (189 suites) · coverage: no added statement
or branch left unexecuted. One run under coverage had a 5 s timeout in `ConnectModal-test.tsx` (untouched); it passed alone 9/9 and in the
plain full run.
Tests added/updated: `emergency-stop-test.ts`, `match-emergency-stop-test.ts`, `command-settings-storage-test.ts`, `session-gate-test.ts`,
`script-runtime-session-test.ts`, `script-engine-emergency-stop-test.ts`, `plugins-emergency-stop-test.ts`, `sender-classes-test.ts`,
`autoleveling-controller-test.ts`, `autoleveling-engine-emergency-stop-test.ts`, `use-autoleveling-test.tsx`; helper `fake-controller.ts`
Edge cases covered: C1, C2, C3/RUNLOOP-06, C4/RUNLOOP-07, C6, C7, C9, E5, E8, E9, E10, E12, E21 (stand-up while held; user timers keep running
past `cancelDoAfterTimers`). E19: not applicable on the phone (its questbot disables no triggers).
Classifiers proposed / approved and added / declined: none
API: none in this phase
Incremental screenshots: none
Docs: indexes `features/emergency-stop` (new), `connection`, `scripts`, `scripts/plugins`, `autoleveling` · developer and player doc: Phase 5.7
(nothing in the app can engage the stop yet)
Skipped verification: none
Doc impact (mobile repo, this phase's files):
- `dsl-client/components/autoleveling/`: checked, still accurate: only a test helper gained the new controller method.
- Still accurate while nothing can engage the stop; revisited in Phase 5.7: `docs/features/autopilot.md`, `docs/features/crafting-helper.md`,
  `docs/features/scripts-plugins.md`, `docs/reference/game-client.md`, `docs/reference/mobile.md`

## Phase 5 — Mobile: the typed binding, the stopped bar and the setting (2026-11-29)

Commands (in `dsl-client`): `pnpm exec tsc --noEmit` · `pnpm lint` · `pnpm test` · `pnpm test <phase files> --coverage`
Results: typecheck OK · lint 0 errors, 275 warnings (7 more than the baseline: `jest.mock` above imports and `require` in mock factories in the
new test files, the repo's usual test pattern) · tests 3125/3125 (192 suites) · coverage: no added statement or branch left unexecuted in
`connection-manager.ts`, `AnsiViewer.tsx`, `PlayContainer.tsx`, `EmergencyStopBar.tsx`, `EmergencyStopKeyRow.tsx` (`app/(tabs)/settings.tsx`
only places the row and has no tests)
Tests added/updated: `connection-manager-emergency-stop-test.ts` (new file rather than `connection-manager-send-test.ts`, so the real settings
store can be used), `EmergencyStopBar-test.tsx`, `EmergencyStopKeyRow-test.tsx`, `PlayContainer-test.tsx`
Edge cases covered: C5/RUNLOOP-08 (compass, `sendUserInput`, `sendProgrammatic`) · C8, C10, C12, E6, E10, E11, E15, E18 (connection) ·
E13 (bar) · E4 (settings row)
Classifiers proposed / approved and added / declined: none
API: none in this phase
Docs: developer and player `docs/features/emergency-stop.md` (new); `play-connection.md`, `autopilot.md`, `scripts-plugins.md`,
`crafting-helper.md`, `play-layout.md`, `reference/mobile.md`, `reference/game-client.md` · indexes `components`, `components/hud`,
`features/connection`
Doc impact (mobile repo, this phase's files):
- `dsl-client/app/(tabs)/`: checked, still accurate: the settings screen only places the new row, whose context is in `components/.annotated`.
- Checked, still accurate (they name a touched file for something this work does not change): `.ai-rules.md`, `CLAUDE.md`,
  `docs/features/background-connection.md`, `docs/features/world-map.md`, `docs/mac-build-server.md`, `docs/native-customizations.md`,
  `docs/screenshots/README.md`, `dsl-client/.expo/README.md`

### Device check (step 5.6), `emulator-5554`

Session: `session.mjs up --planned-phase` (preflight: every origin loopback or emulator alias; dev site and hub answered) and
`down --reset` afterwards. No sign-in: the feature needs none. The game was a throwaway fake server on this machine that records every line
(`10.0.2.2:47123`); the connect dialog's pre-filled production host was replaced and read back before connecting.
Observed:
- Idle: `~~recall` -> the server received `~`, `recall`; no bar, no notice.
- Autopilot running (it was sending moves): `~~flee` -> last move at 13:52:55.17, then `~` at 13:52:56.018 and `flee` at 13:52:56.020,
  nothing more in the next 20 s. Autopilot `Not running`, the notice named it, the bar sat right above the input (TESTENV-01, C11).
- Resume: the bar went; no line sent in the next 15 s (E13).
- Settings: the row shows `~~`; changing it to `~` showed the clear-stack key warning (E4); restored to `~~`.
- Landscape: the bar and Resume are inside the safe area and tappable (C16, landscape half).
Seen on the way, not caused by this work: stopping a run that is waiting prints `[auto-level] error: stopped` before `stopped` (the
engine's round loop treats the rejected wait as an error).
NOT RUN: the capture with the on-screen keyboard open. This emulator has a hardware keyboard (`hw.keyboard=yes`) and the app then keeps the
on-screen keyboard hidden by design. Moved to Phase 7.
Incremental screenshots (progress, git-ignored): `phase-05_settings-row.png`, `phase-05_settings-warning.png`, `phase-05_stopped-bar.png`,
`phase-05_stopped-bar_landscape.png`

## Phase 6 — Full verification (2026-11-29)

Web: `pnpm build:types:client` · `pnpm typecheck` · `pnpm lint` · `pnpm --filter @shatteredarchive/game-client build` ·
`pnpm check:local-only`: all OK. `pnpm --filter @shatteredarchive/game-client test`: 4451/4451 (273 suites). Coverage over the 20
changed source files: no added statement or branch left unexecuted. After that run the completion gate asked for two more behaviour
tests (the Copilot window under the hold, the command bar showing and clearing the stopped bar): `CopilotReview.test.tsx`,
`CommandInput.emergencyStop.test.tsx` (new); the affected suites passed 397/397, typecheck and lint clean.
Whole-repository `pnpm test:coverage`: **did not finish**: Node ran out of its 8 GB heap before reporting any result. Not established
whether this predates the work. No web result above depends on it.

Mobile: `pnpm exec tsc --noEmit` OK · `pnpm lint` 0 errors, 275 warnings · `pnpm test` 3125/3125 (192 suites) · coverage over the 20
changed source files: no added statement or branch left unexecuted. The run **with** coverage exited 1: two tests
(`FloatingPanel-test.tsx`, `ScreenLayoutSettings-test.tsx`, neither changed) hit the 5 s timeout under instrumentation; both suites pass
alone (20/20) and in the plain run.

Files changed: web `apps/game-client/src` (`features/emergencyStop/` new, the senders and input path named in the Edit map and A6, A7),
`types/types-client/src/plugins/plugin-base.ts`, docs; mobile `dsl-client/features/emergency-stop/` (new), the senders, input path,
settings (Edit map, A9) and `docs/`.

Showcase screenshots (shipped with the PR): `showcase_03_mobile-stopped.png`, `showcase_04_mobile-settings.png`. The web ones
(`showcase_01`, `showcase_02`) are NOT taken (A5, Phase 7).

After diagrams: both developer docs carry them, as corrected by A6; every backticked file and identifier in the two new docs was
checked against the code.

Documentation impact, whole trees. Everything naming a file this item changed was recorded per phase above. What is left comes from other
uncommitted work in the same trees:
- Web, unrelated change: 2026-11-18_world-map-extensions-round-2: `.claude/skills/copilot-teach/SKILL.md`, `.claude/skills/copilot-train/SKILL.md`, `.claude/skills/implement-plan/SKILL.md`, `.claude/skills/pr-package/SKILL.md`, `.claude/skills/pr-review/SKILL.md`, `.claude/skills/propose-work/SKILL.md`, `.claude/skills/qwen/SKILL.md`, `.claude/skills/report-bug/SKILL.md`, `.claude/skills/scope-work/SKILL.md`, `.claude/skills/shattered-plugin/SKILL.md`, `.claude/skills/tech-debt/SKILL.md`, `.claude/skills/tech-plan/SKILL.md`, `.github/copilot-instructions.md`, `apps/auth-server/README.md`, `apps/dsl-color-preview/README.md`, `apps/dsl-log-preview/README.md`, `CONTRIBUTING.md`, `deploy/docker`, `deploy/well-known/shattered-archive-hub.md`, `DISCLAIMER.md`, `docs/agent/auth-service.md`, `docs/agent/services-map.md`, `docs/architecture/Emitted`, `docs/auth-client.md`, `docs/auth-server.md`, `docs/claude/ai-indexes-and-completion-gate.md`, `docs/claude/dependencies-and-pnpm.md`, `docs/claude/emulator-testing.md`, `docs/claude/qwen-delegation.md`, `docs/claude/tool-lookup.md`, `docs/claude/work-item-workflow.md`, `docs/claude/working-posture.md`, `docs/copilot/characters.md`, `docs/copilot/claude-training.md`, `docs/copilot/hints.md`, `docs/copilot/log-pipeline.md`, `docs/copilot/models.md`, `docs/copilot/persona-feedback.md`, `docs/copilot/README.md`, `docs/copilot/server-api.md`, `docs/copilot/teacher-loop.md`, `docs/definitions.md`, `docs/deploy.md`, `docs/docker.md`, `docs/game-server.md`, `docs/game/contribute.md`, `docs/game/gmcp-parity.md`, `docs/game/library-sync.md`, `docs/game/organizations.md`, `docs/game/questbot.md`, `docs/game/scripting-and-sharing.md`, `docs/game/simulacrum-admin.md`, `docs/game/user-account.md`, `docs/game/user-equipment.md`, `docs/game/user-library.md`, `docs/github/dependabot-alerts-token.md`, `docs/github/github-actions.md`, `docs/mud-builder/commands.md`, `docs/mud-builder/README.md`, `docs/ports.md`, `docs/scrum-poker-user-guide.md`, `docs/scrum-poker.md`, `docs/shattered-maps/app.md`, `docs/shattered-maps/builder-export.md`, `docs/shattered-maps/continent-layout.md`, `docs/shattered-maps/placement-tool-how-to.md`, `docs/shattered-maps/placement-tool.md`, `docs/shattered-maps/terrain.md`, `docs/shattered-maps/worlds.md`, `docs/standards/data-classification.md`, `docs/standards/edge-cases/auto-approval-policy.md`, `docs/standards/edge-cases/connection-lifecycle.md`, `docs/standards/edge-cases/expo-native-upgrade.md`, `docs/standards/edge-cases/live-stream-views.md`, `docs/standards/edge-cases/local-only-features.md`, `docs/standards/edge-cases/mobile-screen-insets.md`, `docs/standards/edge-cases/persisted-settings-and-defaults.md`, `docs/standards/edge-cases/pointer-interaction.md`, `docs/standards/edge-cases/public-page-seo.md`, `docs/standards/edge-cases/test-environments.md`, `docs/standards/edge-cases/theming-dark-mode.md`, `docs/standards/edge-cases/unread-indicators.md`, `docs/standards/edge-cases/web-archive-crawl.md`, `docs/standards/edge-cases/work-item-folders.md`, `docs/standards/scss.md`, `docs/themes/README.md`, `docs/web-server.md`, `PRIVACY.md`, `SECURITY.md`
- Web index folders, unrelated change: 2026-11-18_world-map-extensions-round-2: `./`, `deploy/`, `services/shattered-maps-core/scripts/`
- Mobile, unrelated change: the uncommitted world-map work: `docs/development.md`, `docs/features/book-editor.md`, `docs/features/homepage-cards.md`, `docs/playstore/remediations.md`, `docs/reference/index.md`, `docs/reference/server-api.md`, `docs/run-ios.md`, `docs/store-submission.md`, `dsl-client/features/auth/`
- Mobile test folders, checked, still accurate: they hold only new or extended tests, whose purpose is in their header comments and in the
  parent folders' indexes: `dsl-client/features/connection/__tests__/`, `dsl-client/features/scripts/__tests__/`
- Also unrelated change: 2026-11-18_world-map-extensions-round-2 (paths with spaces, and the repository root folder):
  `deploy/docker notes.md`, `docs/architecture/Emitted Events.md`, and index folder ./ (its changed files are not this item's).
- repo root: unrelated change: 2026-11-18_world-map-extensions-round-2 (its root files: .gitignore, package.json, jest.config.cjs).
Classifiers proposed after the device check: TESTENV-03, TESTENV-04 — both approved by the owner and added (2026-11-29).

## Web UI checks against the Simulacrum (Phase 7, steps 7.1 to 7.3; covers 3.6) (2026-11-29)

The owner asked for it. The local `game-client` image was rebuilt from `deploy/docker-compose.shattered-archive-experimental.yml` and only that
container recreated (it also holds the uncommitted world-map work; the previous image is tagged
`shatteredarchive-game-client:pre-emergency-stop`). It serves 200 through the edge with its local-only features.
Script: `playwright/emergency-stop-simulacrum.mjs`, visible browser, `*.shatteredarchive.dev` only, the Simulacrum only: sign in with the local
test account, one-time access code, existing throwaway character. Every `data` frame the client sent after login was recorded; nothing before.
Result: 29/29 checks passed.
- Idle `~~look` -> `~`, `look`; no bar, no notice. A pending `doAfter` was cancelled by an idle `~~`.
- Autopilot running -> `~~exits` -> `~`, `exits`, and nothing in the next 15 s; notice names Autopilot; bar above the input.
- While held: a `doAfter` start of the gourd scan refused with one line; the typed start ran; `~~` then ended it (`~` only; notice names it).
- Resume: bar gone, nothing sent in 10 s, focus stays in the command input. Plain `~look` as before.
- Bar: rest, hover, focus and active differ (C14); at 900 and 500 px wide Resume is on screen; Slate & Amber theme; high contrast switched with
  the bar shown changes it with no reload (C15).
- Setting: field matches the others (C13); the overlap warning (E4); a binding saved as `!!` applied to the next line (C8).
- Dev origins only (C17, TESTENV-01, TESTENV-03).
Runs before the passing one failed on the script's own faults (Autopilot config seeded under the wrong connection id; a long reply scrolled the
notice away; theme event without an id; a menu selector).
Not shown by this: what DSL does with `~`. merc-mud has no such command and answers `Huh?`.
Seen on the way, not caused by this work: (1) high contrast enlarges the terminal font without refitting it, clipping long lines, the notice
among them; (2) `useAutoLeveling` reads its saved config once, under the id in use at page load, so on a host with its own connection id the
saved Autopilot settings are not the ones loaded.
Incremental screenshots (progress, git-ignored): `phase-03_stopped-bar.png`, `_500`, `_900`, `_slate-amber`, `phase-03_settings-field.png`,
`phase-03_settings-warning.png`, `phase-03_resume-states.png`, `phase-03_high-contrast.png`
Final showcase screenshots (shipped with the PR): `showcase_01_web-stopped.png`, `showcase_02_web-settings.png` (with 03 and 04 from mobile)

## `~` added to the Simulacrum (owner request, 2026-11-29, repository merc-mud)

Not part of the plan's Edit map; asked for after the web check. `2.4/src/input_queue.c` drops the commands waiting in a connection's input
buffer when a line starting with `~` arrives, before the lag check, leaving `wait` and `daze` alone; the rest of that line runs next.
The earlier note that the Simulacrum has no `~` is superseded.
What DSL does with the text after `~`, from the local game-server logs: after `~get ...` the game answered "You get ..." or "I see no ...", and
after `~wield ...` "You do not ...", so DSL runs it. (A few replies only; not a full study.)
Checks: `scripts/command-stack-check/run.mjs` 17/17; `live.mjs` 11/11 on a throwaway server and again on the redeployed Simulacrum (queued
commands dropped; the next command still ran 3.3 s after the cast, as without `~`); `playwright/emergency-stop-clears-game-stack.mjs` 4/4
through the web client and relay: `~~` drops the command queued in the game.
Previous MUD image: `merc-mud-mercmud24:pre-tilde`.

## Closing the open steps (2026-12-04)

Asked by the owner after their own testing: "Is there any open work beyond testing here?". Nothing was left to build; three verification
steps were open (5.6/7.4 keyboard capture, 6.1 whole-repo coverage). Amendments A13, A14.

**7.4 / 5.6, mobile stopped bar with the on-screen keyboard open (C16, keyboard half).** `emulator-5554` only (booted by me; no other device
touched). `session.mjs up --planned-phase`: preflight passed, every origin loopback or emulator alias, dev site and hub answered 200.
No sign-in (the feature needs none). The game was a throwaway fake server on this machine (`10.0.2.2:47123`, records every line); the connect
dialog's pre-filled production host (`dsl-mud.org`) was replaced and read back as `10.0.2.2` / `47123` before connecting (TESTENV-03).
`show_ime_with_hard_keyboard` set to 1 for the capture and back to 0 afterwards (A13).
Observed: Autopilot running on New Mudschool (the server received `nw`, `n`, `w` moves); typed `~~flee` -> the server received `~` then `flee`
2 ms apart and no move after; the terminal showed the Emergency stop notice naming Autopilot; the stopped bar appeared. With the keyboard
open the bar and "Resume automation" sit directly above the input, nothing covered; tapping Resume with the keyboard open removed the bar
and the server received no line in the next 4 s (E13). `session.mjs down --reset`: cloud emptied, app data cleared, Metro stopped, port and
browser mappings removed, account registry unchanged.
Incremental screenshot (looked at, no credential or token on screen): `phase-05_stopped-bar_keyboard.png`. The first capture, taken right
after Enter, showed the app's direction pad instead of the keyboard (Enter closed it) and was not kept.
Left in place: the fake server process, which exits by itself 20 minutes after it started.

**6.1, web, whole package with coverage (A14).** `pnpm --filter @shatteredarchive/game-client test --coverage
--collectCoverageFrom=<emergencyStop folder, EmergencyStopBar.tsx, useGameCommand.ts, CommandInput.tsx>`: Test Suites 289 passed/289, Tests
4679 passed/4679, exit 0. Coverage: `emergencyStop.ts` and `matchEmergencyStop.ts` 100/100/100/100, `EmergencyStopBar.tsx` 100/100/100/100.
`useGameCommand.ts` 60.4% statements and `CommandInput.tsx` 66.2% are whole-file figures; their uncovered lines (52-55, 79, 106-114, 155-187
and 48-49, 77-80, 88-89, 119, 136-225) do not include the emergency-stop lines (imports and notice 9-17, match and stop 91-100, notice call
127; the bar at line 94). A first run with a wrong coverage path pattern covered no file and was discarded; the same suite counts as above.
Skipped verification: none. Docs: no change in this step.
