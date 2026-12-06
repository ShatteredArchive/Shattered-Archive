# Tech plan: Auto assist mode for the web and mobile autopilot (ride-along companion in someone else's leveling party)

Item: item.md · Scope: scope.md · Planned against: feature/2026-11-29_Autopilot-work @ f1ccd33 (ShatteredArchive) and @ 012c4e4 (shatteredarchive-mobile) · Date: 2026-12-02
Standards: docs/standards/typescript.md (formatting and lint, naming and layout, types, errors, async and state, testing; mobile section)  ·  Data classification: internal (docs/standards/data-classification.md, DRAFT)
Edge-case catalog: automation-run-loops.md (RUNLOOP), persisted-settings-and-defaults.md (SETTINGS), web-to-app-port.md (PORT), connection-lifecycle.md (CONNLIFE), command-templates.md (CMDTPL), game-data-privacy.md (PRIVNAME), shared-event-bus.md (EVENTBUS), cloud-synced-user-content.md (CLOUDSYNC)  ·  Classifiers added (user-approved 2026-12-02): RUNLOOP-12, RUNLOOP-13

## Goal

A player can choose **Auto assist** as the autopilot's run mode on the web wizard and on the mobile Autopilot page. While it runs and the player's character is grouped behind a leader, the character casts the buffs the player defined and keeps them up (affect, tick and recast-duration rows), runs the player's attack rows while GMCP says it is fighting, engages a selected target when its room line is seen, applies the weight rule while out of combat, and otherwise sends nothing. It never walks a route and never applies the Rest rules. Web ships first, then mobile.

Decisions already made by the requester (scope.md): no leader is identified (GMCP only); the mode moves nothing (the game's own group follow carries the character); the same buff and fight rows as Auto Level; web first, then mobile. Decisions made for this plan (2026-12-02, from the requester's answers): "just assist" relies on the game's own autoassist (the mode sends nothing to join a fight); the out-of-combat rules are buffs and the weight rule, not the Rest rules.

Decisions taken by this plan, to be confirmed at sign-off (each is recorded again in the phase that builds it):
- D-A. **An area is still chosen** (it supplies the target list and the class feed), so Start keeps its existing "an area is chosen" gate on both clients, the saved configuration still carries the route, and the engine does not walk it. A player who wants buffs and fights only picks any area and unticks its targets.
- D-B. **A buff row with no recast rule** (a bare send) is cast once when the run starts, as at the top of round 1; it is not repeated, because Auto assist has no rounds. Rows with an affect, ticks, or a recast duration keep up.
- D-C. A flee (the existing `event:flee:*` pause) pauses Auto assist the same way it pauses a level-up run.
- D-D. The mode's value is `auto_assist`; its label is "Auto assist"; its run-state step while idle is `assist:idle`.

## Out of scope

- Any leader name, leader detection or "who is fighting" logic: GMCP only (scope decision 1).
- Movement, following, grouping and the game's autoassist toggle: the player's own, outside the autopilot.
- Rest rules (start/end of round, during round) and the lap wait in Auto assist.
- New buff or fight row types, new conditions, new recast logic (the plan reuses the defined rules).
- The dead `AutoLevelingModal.tsx` (superseded; see `apps/game-client/src/components/.annotated`): its mode list is left as it is.
- The Copilot link: it reads only the run status, which this plan does not change (`autopilot-signals.ts:16-28` observes `status`, not `step`).
- Production deployment (the owner's).

## Workflows (before and after)

### W1 — The autopilot run loop      changed by: Phases 3, 7
Before  (`autoleveling-engine.ts:1466-1732` `start()`; mobile `autoleveling-engine.ts:1467-1725`)
```mermaid
flowchart TD
  A["start() :1466"] --> B{"mode disabled, or no trainingPath? :1484-1499"}
  B -->|yes| X["error, run not started"]
  B -->|no| C["rest.startOfRound :1555 then steps.start buffs :1561"]
  C --> D["walk each route step :1563-1684, flushInjected after each step"]
  D --> E["steps.reset.endRound and rest.endOfRound :1688-1692"]
  E --> F{"loopRounds? :1696"}
  F -->|no| H["stop"]
  F -->|yes| G["lap wait :1704-1715 then next round"]
  G --> C
```
After  (NEW and CHANGED marked)
```mermaid
flowchart TD
  A["start()"] --> B{"mode disabled? CHANGED: a route is no longer required in auto_assist"}
  B -->|yes| X["error, run not started"]
  B -->|no| M{"mode is auto_assist? NEW"}
  M -->|no| C["rest.startOfRound then steps.start buffs, then the route loop as before"]
  M -->|yes| S["NEW: steps.start buffs once, no rest.startOfRound"]
  S --> L["NEW: assist loop, 500 ms slices, runs until Stop"]
  L --> P{"paused or stopped?"}
  P -->|stopped| H["stop"]
  P -->|paused| L
  L --> Q{"fight on and none being run? NEW"}
  Q -->|yes| FS["NEW: runFightSequence for a fight the engine did not start"]
  FS --> L
  L --> Wt["NEW: weight gate when out of combat"]
  L --> Bf["NEW: on each GMCP tick, recheck the gated buffs, held 3 ticks after a failed cast"]
  Wt --> L
  Bf --> L
```

### W2 — How a fight is entered      changed by: Phases 1, 4, 7
Before  (`tryDetectEncounter` `:3041-3090` → `injectEncounter` `:3092` → `flushInjected` `:3107-3237` → `engageTarget` `:2973`)
```mermaid
flowchart TD
  T["terminal text matches a target's lookName :3054"] --> I["injectEncounter locks encounters and queues __engage_target :3092"]
  I --> F["flushInjected runs after the next step :3107"]
  F --> E["engageTarget sends the initiation command per keyword :2973"]
  E --> G{"GMCP isFighting became true?"}
  G -->|no| U["unlock, carry on"]
  G -->|yes| R["fight.pre, fight.exec loop, fight.post, recheckBuffs, postFight, identify re-scan :3140-3235"]
```
After
```mermaid
flowchart TD
  T["terminal text matches a target's lookName"] --> D{"NEW: auto_assist and already fighting?"}
  D -->|yes| N["NEW: record the match only, no engage"]
  D -->|no| I["injectEncounter locks and queues __engage_target"]
  I --> F["flushInjected"]
  F --> E{"CHANGED: auto_assist and fighting by now?"}
  E -->|yes| R["runFightSequence NEW shared method, same steps as before"]
  E -->|no| EN["engageTarget as before"] --> G{"fighting?"}
  G -->|no| U["unlock"]
  G -->|yes| R
  A["NEW: assist loop sees isFighting true with nothing running"] --> L["NEW: lock encounters, keep a target match seen within 15 s, else clear it"]
  L --> R
```

## Standards applied

TypeScript, `docs/standards/typescript.md` (all categories this plan needs are decided there):
- **Formatting and lint**: `pnpm lint` (ESLint, `--max-warnings=300`) and prettier on changed files only; mobile: its own `lint` script (`expo lint`).
- **Naming and layout**: web modules are camelCase or the folder's existing `autoleveling-*.ts` names; no new module is planned (the engine, types, wizard-config and the existing steps are extended). Mobile modules are kebab-case in `dsl-client/features/autoleveling/`.
- **Types and nullability**: no new `any` in production code (tests may use `any`, as `autoleveling-engine.riding.test.ts` does for the private methods); new union member is added to the one `AutoLevelMode` type.
- **Errors**: storage fails safe (no new storage); a swallowed failure logs one fixed `console.warn` with no values; game text is never logged (PRIVNAME).
- **Async and state**: every wait in the assist loop is sliced and stoppable; a test proves nothing is sent after Stop, disconnect or an emergency stop. Mobile: run state and timers stay in the app-lifetime controller and engine (typescript.md, mobile async rule); the test proves the run continues after the screen unmounts.
- **Testing**: co-located `*.test.ts(x)` (web), `__tests__/*-test.ts(x)` (mobile); tests assert concrete sent commands and run states and cover every added branch.

## Edit map

Web line numbers are as of ShatteredArchive f1ccd33, mobile as of shatteredarchive-mobile 012c4e4; each has an anchor.

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| apps/game-client/src/features/autoleveling/autoleveling-engine.ts | 3125-3237 | `if (a.kind === '__engage_target') {` … `continue;` | Move the fight steps after a successful engage (fight.pre, fight.exec loop or wait, fight.post, recheckBuffs, postFight, queue clear, settle, unlock, identify re-scan) into one private `runFightSequence(round, label)`; `flushInjected` calls it. No behaviour change | 1 |
| apps/game-client/src/features/autoleveling/autoleveling-types.ts | 252 | `export type AutoLevelMode =` | Add `'auto_assist'` | 2 |
| apps/game-client/src/features/autoleveling/autoleveling-normalize.ts | 11 | `const VALID_MODES` | Add `'auto_assist'`. Found while planning: `_normalizeAutoLevelConfig` (`:102`, the only user of this list) is private and has no caller, so today's save and load path (`autoleveling-storage.ts:67-107` `coerceConfig`, which copies `mode` as stored) keeps any value; the list is kept in step so a later caller does not reset the mode (RUNLOOP-12) | 2 |
| apps/game-client/src/features/autoleveling/autoleveling-storage.ts | 67-107, 139-148 | `function coerceConfig` and `saveAutoLevelConfig` | No change: proved by a round-trip test (SETTINGS-04) | 2 |
| apps/game-client/src/features/autoleveling/autoleveling-wizard-config.ts | 54, 198 | `mode: 'auto_level' \| 'dry_run' \| 'sightsee';` and `const mode = draft.mode ?? 'auto_level';` | Add `'auto_assist'` to the draft's mode type; `draftToConfig` already passes `mode` through; keep the route in `init.trainingPath` (D-A) | 2 |
| apps/game-client/src/components/wizard/useWizardDraft.ts | 13 | `export type WizardMode` | Add `'auto_assist'` | 2 |
| apps/game-client/src/features/autoleveling/autoleveling-engine.ts | 188-250 | `const FIGHT_END_BACKSTOP_MS` … `const MAX_HEAL_REPEATS` | Add `ASSIST_POLL_MS = 500`, `ASSIST_MATCH_FRESH_MS = 15_000`, `ASSIST_BUFF_HOLD_TICKS = 3` | 3, 4 |
| apps/game-client/src/features/autoleveling/autoleveling-engine.ts | 560 | `private lapWaiting = false;` | Add `private assistWaiting = false;` and `private assistHold = new Map<string, number>();` | 3 |
| apps/game-client/src/features/autoleveling/autoleveling-engine.ts | 1484-1499 | `if (this.cfg.mode === 'disabled')` … `Training path step length is 0` | Skip the training-path checks and the `trainingPathSteps` build when the mode is `auto_assist` | 3 |
| apps/game-client/src/features/autoleveling/autoleveling-engine.ts | 1501-1534 | `// reset runtime flags/state` … `this.criticalBuffReactionAt.clear();` | Reset `assistWaiting` and `assistHold` here (CONNLIFE-02) | 3 |
| apps/game-client/src/features/autoleveling/autoleveling-engine.ts | 1553-1561 | `this.runActions(this.cfg.rest?.startOfRound` and `await this.runTriplet(this.cfg.steps.start, 'start', round);` | `auto_assist`: skip `rest.startOfRound`; after the start triplet, `await this.runAssist(round); break;` (the loop ends when stopped) | 3 |
| apps/game-client/src/features/autoleveling/autoleveling-engine.ts | after 1732 | `/* ----------------------------- core execution` | New `runAssist(round)`, `assistTick(round)` and `runAssistFight(round)` methods | 3, 4 |
| apps/game-client/src/features/autoleveling/autoleveling-engine.ts | 2547 | `if (!this.canCheckDue() \|\| !(this.isFighting \|\| this.lapWaiting \|\| this.sightseeWait !== null)) return;` | Add `\|\| this.assistWaiting` so tick and drop checks of recast-duration rows run while idle | 3 |
| apps/game-client/src/features/autoleveling/autoleveling-engine.ts | 2844-2861 | `private async recheckBuffs(round: number, label: string)` | Optional `hold` behaviour for `auto_assist`: skip an `if_affect_missing` row whose affect is held, and hold it for 3 ticks when it is still missing after the pass | 3 |
| apps/game-client/src/features/autoleveling/autoleveling-engine.ts | 3043-3088 | `if (cfg.mode === 'disabled') return;` … `this.injectEncounter(t.target);` | `auto_assist` and already fighting: record `lastEncounterMatch`, do not inject | 4 |
| apps/game-client/src/features/autoleveling/autoleveling-engine.ts | 3129 | `const ok = await this.engageTarget(eng.target, round);` | `auto_assist` and `isFighting`: no engage command (the fight is on), go straight to `runFightSequence` | 4 |
| apps/game-client/src/features/autoleveling/autoleveling-engine.ts | 1-50 | the header comment | Describe the assist branch under "Step order" | 3 |
| apps/game-client/src/components/AutoLevelingWizard.tsx | 140-145 | `if (step.startsWith('sightsee:waiting'))` | `assist:idle` reads "Assisting — ready"; a fight step still reads "Fighting" | 5 |
| apps/game-client/src/components/AutoLevelingWizard.tsx | 775-780 | `['auto_level', 'Auto-level', …]` list | Add `['auto_assist', 'Auto assist', 'Ride along with a group: keep your buffs up and fight when GMCP says fighting.']` and, under the bar, a one-line explanation shown only while it is selected | 5 |
| apps/game-client/src/components/wizard/ReviewStep.tsx | 29-33, 385 | `const MODE_LABEL` and `loopRounds ? ' · loops until stopped'` | Label `auto_assist: 'Auto assist — buffs and fighting, no walking'`; the "loops" text says "runs until stopped" for it | 5 |
| apps/game-client/src/components/CommandInput.tsx | 73-78 | `if (step === 'sightsee:waiting')` | `assist:idle` reads "Assisting — ready" | 5 |
| apps/game-client/src/components/ScriptingHelpModal.tsx | 2879-2882 | `<strong>Empty targets = sightseeing.</strong>` | New tip "Auto assist" under Tips (what it does, what it skips, that the game's autoassist must be on) | 5 |
| apps/game-client/src/features/autoleveling/.annotated, apps/game-client/src/components/.annotated, apps/game-client/src/components/wizard/.annotated | — | the entries for the changed files | Add only what the code cannot say (the assist branch, why the route stays in the config, why rest is skipped) | 6 |
| docs/game/autopilot.md | 330 and 442 | `## Pause and stop`, `## Workflows` | New section "Auto assist" and workflow W1/W2 After diagrams | 6 |
| docs/game-client.md, docs/game/emergency-stop.md | — | names `autoleveling-engine.ts` | checked, one line each if the run description changes | 6 |
| ../shatteredarchive-mobile/dsl-client/features/autoleveling/autoleveling-engine.ts | 1467-1500, 1553-1565, 2532, 2735, 2851, 2919, 2985 | `async start()`, the round loop, `private checkDueNow`, `private async recheckBuffs`, `engageTarget`, `tryDetectEncounter`, `flushInjected` | The same changes as the web engine rows above (the copy follows the web: docs/features/autopilot.md "Engine") | 7 |
| ../shatteredarchive-mobile/dsl-client/features/autoleveling/autoleveling-types.ts | 252 | `export type AutoLevelMode` | Add `'auto_assist'` | 8 |
| ../shatteredarchive-mobile/dsl-client/features/autoleveling/autoleveling-draft.ts | 44 | `export type DraftMode` | Add `'auto_assist'` | 8 |
| ../shatteredarchive-mobile/dsl-client/features/autoleveling/autoleveling-wizard-config.ts | 54, 198 | `mode: 'auto_level' \| 'dry_run' \| 'sightsee';` | Add `'auto_assist'` | 8 |
| ../shatteredarchive-mobile/dsl-client/features/autoleveling/autoleveling-status.ts | 18, 48 | `if (step.startsWith('sightsee:waiting'))` | `assist:idle` reads "Assisting — ready" (long) and "Assist" (short) | 8 |
| ../shatteredarchive-mobile/dsl-client/app/autopilot.tsx | 27-31, 152-157 | `const MODES = [` and the `Run` section | Add `{ id: 'auto_assist', label: 'Auto assist' }` and a note under the chips while it is selected | 8 |
| ../shatteredarchive-mobile/dsl-client/components/autoleveling/AutopilotHelp.tsx | 50-121 | `CombatHelp` | A short "Auto assist" help paragraph (end-user text, plan decision D7 of the port) | 8 |
| ../shatteredarchive-mobile/dsl-client/features/autoleveling/.ai-context, .annotated, components/autoleveling/.ai-context, .annotated | — | entries | Update | 9 |
| ../shatteredarchive-mobile/docs/features/autopilot.md | 116-135, 193 | `## Engine` and the `Run` row of the Screens table | Document the assist branch and the new chip | 9 |

Documentation impact (from `node scripts/check-doc-impact.mjs --files <the web files above>`, run at planning): docs naming a changed file: `docs/game-client.md`, `docs/game/autopilot.md`, `docs/game/emergency-stop.md`, `docs/standards/edge-cases/automation-run-loops.md` (already updated by this plan), `docs/standards/scss.md` (names the wizard file; no stylesheet change planned: checked, no change), `docs/superpowers/plans/2026-09-14-custom-hud-layout.md` and `docs/superpowers/specs/2026-09-14-custom-hud-layout-design.md` (historical plan and spec: checked, still accurate, unrelated); folders whose index must be touched: `apps/game-client/src/components/`, `apps/game-client/src/components/wizard/`, `apps/game-client/src/features/autoleveling/`. Re-run at Phase 6 and Phase 9 (the mobile repo has its own docs and indexes).

Developer docs and end-user docs of the feature: developer `docs/game/autopilot.md` (exists, 595 lines; the mode list there is part of "Pause and stop" and the Workflows; to update) and `shatteredarchive-mobile/docs/features/autopilot.md` (exists; to update). End-user: web, the wizard's own hints and the tip list in `ScriptingHelpModal.tsx` (exists; to update); mobile, `components/autoleveling/AutopilotHelp.tsx` (exists; to update). No new document is needed and no location had to be chosen.

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| RUNLOOP-01 | RUNLOOP-01 | The assist loop adds no outer fatal timer; the fight-end backstop (`FIGHT_END_BACKSTOP_MS`) stays inside the moved code | Backstop unchanged: expiry pauses with a visible reason | Phase 1: pin test of the fight sequence incl. the backstop pause |
| RUNLOOP-02 | RUNLOOP-02 | The idle loop waits | Every wait is `ASSIST_POLL_MS` (500 ms) or less; Stop ends the run within one slice; a pause freezes it | Phase 3: fake-timer test, stop within 1 s, pause then resume |
| RUNLOOP-03 | RUNLOOP-03 | The buff recheck runs on every GMCP tick | One cast at a time; a row still missing after a pass is held 3 ticks; no retry of a "no mana" or "no item" failure beyond the existing rules | Phase 3: buff that never lands sends at most 3 casts in tick 1 and 0 in ticks 2 and 3; 13 simultaneous drops send serially |
| RUNLOOP-04 | RUNLOOP-04 | The mobile run sits idle on JavaScript timers and the app can be backgrounded | The existing hold (pause when the app leaves the foreground with background mode off, controller) covers Auto assist; a test shows an assist run is held and resumes with its remaining time | Phase 8: controller test with an assist config |
| RUNLOOP-05 | RUNLOOP-05 | The idle loop and the buff hold are timers | A closed connection stops the run (existing `onDisconnected`) and nothing is sent after it, even after a reconnect | Phase 3: close, advance 10 s, assert no send, fire a tick and a fight flag after reconnect |
| RUNLOOP-06 | RUNLOOP-06 | Auto assist sends game commands without typing | It runs inside the engine, so the emergency stop (`emergencyStop()`, `running` true) ends it; declared as "stops on the control" | Phase 3: engage the control during idle and during a fight, assert no further send |
| RUNLOOP-07 | RUNLOOP-07 | Stop while idle, while a buff is in flight, or inside a fight | Stopping clears the waits; a later GMCP fighting flag, tick, affect line or room line sends nothing | Phase 3 and 4: stop, then deliver each and advance past the hold; assert nothing sent |
| RUNLOOP-08 | RUNLOOP-08 | No typed-input control is added | Not applicable: the mode adds no typed command or control text | — |
| RUNLOOP-09 | RUNLOOP-09 | A recast duration row is recast while idle | The removal that is part of the recast triggers nothing else (existing `rearmPending`) | Phase 3: remove and add the affect during idle, assert one send |
| RUNLOOP-10 | RUNLOOP-10 | No new condition list | Not applicable: the mode adds no conditions; existing rows keep their own | — |
| RUNLOOP-11 | RUNLOOP-11 | A seen target and the GMCP fighting flag arrive in either order | The same decision in both orders: no initiation command while already fighting | Phase 4: both orders asserted |
| RUNLOOP-12 | RUNLOOP-12 | A new value in `AutoLevelMode` | Every place that names a mode value handles it (see table "RUNLOOP-12 places" below) | Phases 2, 3, 5, 8 |
| RUNLOOP-13 | RUNLOOP-13 | A fight starts with no engage | Own path sets the lock, keeps a fresh target match, clears a stale one, `{name}` dropped, no `kill` sent | Phase 4 |
| SETTINGS-04 | SETTINGS-04 | The mode is written by the wizard and the Page and read back through the web `coerceConfig` (`autoleveling-storage.ts:67`) and the mobile `coerceConfig` (`autoleveling-config-storage.ts:17`); the web `VALID_MODES` list has no caller today | Both keep `auto_assist`; the list is kept in step so a future caller does not reset it | Phase 2 (web round-trip test), Phase 8 (mobile) |
| SETTINGS-01/02/03/05/06/07/08/09 | SETTINGS-01..03, 05..09 | No new stored settings object, list or migration; the draft is rebuilt each time the wizard opens | Not applicable: the only new stored value is the existing config field `mode` | — |
| PORT-01 | PORT-01 | The mobile engine listens to the same events | No new event or imported module is added; the list in `docs/features/autopilot.md` is rechecked | Phase 7: list compared |
| PORT-04 / PORT-05 | PORT-04, PORT-05 | The mobile engine is a copy of the web engine | After the port, every line the web change added is found in the mobile engine or has a stated reason; a shared scenario set runs against both engines | Phase 7: diff-comparison step and the shared assist scenarios |
| PORT-02 / PORT-03 | PORT-02, PORT-03 | No storage read or character identity is added | Not applicable | — |
| CONNLIFE-02 | CONNLIFE-02 | `assistHold` and `assistWaiting` are learned during a session | Reset at `start()` and at the drop | Phase 3: hold set, close, start again, assert it is empty |
| CONNLIFE-01 / CONNLIFE-03 | CONNLIFE-01, 03 | The mode owns no socket and reads no per-connection store of its own beyond the engine's existing config | Not applicable: the engine's existing `game:remote-server:close` listener (`autoleveling-engine.ts:1266`) is the only connection hook and is unchanged | — |
| CMDTPL-01 | CMDTPL-01 | Attack rows hold `{name}` and a fight starts with no engaged keyword | The placeholder is dropped with its space, nothing with `{...}` is sent | Phase 4 (same test as RUNLOOP-13) |
| PRIVNAME-01 | PRIVNAME-01 | The assist loop reads room text and sees other players' names | No new logging of game text: `dbg` calls in new code log only booleans, counts and target clean names | Phase 3: review step, plus a test that the new code writes nothing through `console.*` with a name in the text |
| EVENTBUS-01/02 | EVENTBUS-01, 02 | No new `ListenEvent` is added | Not applicable | — |
| CLOUDSYNC-01..04 | CLOUDSYNC-01..04 | `mode` is part of the per-device configuration, not a synced record | Not applicable: no record kind, no document field changes | — |
| E1 | - | A fight ends and another starts within one poll (a leader pulling a chain) | The loop starts the next sequence without a gap and without the previous target's state | Phase 4: two fights back to back |
| E2 | - | No target is selected, or the area has none | Buffs, weight and fight rows still run; nothing is engaged | Phase 4 |
| E3 | - | A flee event arrives | The run pauses as in Auto Level (D-C) and resumes with a resync | Phase 3 |
| E4 | - | The player edits targets or buffs while paused | `refreshRunSnapshot` applies them on resume (existing) | Phase 3: pause, change, resume |
| E5 | - | A stored configuration written by a build with Auto assist is read by an older build | The older build's validator resets the mode to its default; no crash. Recorded in the docs, not tested here (no older build in this repo) | Phase 6 doc note |
| E6 | - | The mode is chosen while the run is active | The "run as" buttons are disabled while running (existing) | Phase 5 UI check |

RUNLOOP-12 places (every place that names a mode value or assumes a route or a round count, found by `grep -rln "sightsee\|dry_run\|auto_level"`; counts in scope.md):

| Place | Handles Auto assist how |
|---|---|
| Web `autoleveling-types.ts:252`, `autoleveling-normalize.ts:11` (unused list, kept in step), `autoleveling-storage.ts:67` (copies the stored value) | value added / no change (Phase 2) |
| Web `autoleveling-wizard-config.ts:54,198`, `useWizardDraft.ts:13` | value added (Phase 2) |
| Web `autoleveling-engine.ts` start checks `:1484-1499` | route not required (Phase 3) |
| Web `autoleveling-engine.ts` `tryDetectEncounter` `:3043-3088` | handled (Phase 4) |
| Web `AutoLevelingWizard.tsx:142,777`, `ReviewStep.tsx:31,385`, `CommandInput.tsx:74` | wording and button (Phase 5) |
| Web `AutoLevelingModal.tsx` (dead code), `autoleveling-user-paths.ts:17,140` (the user-built path's own two-value mode) | not applicable: dead code; a different "mode" (custom path build mode) |
| Web `CommandInput.tsx:170` (`autoLevelMode === 'sightsee'` controls) | not applicable: sightsee-only buttons |
| Mobile engine, types, draft, wizard-config, status, `app/autopilot.tsx`, `autoleveling-user-paths.ts:12` | same rows, Phases 7 and 8; user-paths: not applicable |

## Verification toolbox

Web (ShatteredArchive), run from the repo root with absolute paths or `bash -c 'cd C:/Projects/ShatteredArchive && …'`:
- Type-check: `pnpm typecheck` (`tsc -p apps/game-client/tsconfig.json --noEmit`).
- Lint: `pnpm lint` (the touched files must add no warnings).
- Format (writes files; review with `git diff`): `pnpm --filter game-client run format` is NOT run over the package; format only the changed files with `pnpm exec prettier --check <files>`.
- Tests: `pnpm --filter game-client test` (all, `--runInBand`); focused: `pnpm --filter game-client test -- --testPathPatterns autoleveling-engine.assist` (the script already carries `--runInBand`; never a bare jest). Filter output: `… 2>&1 | grep -E "Tests:|Test Suites:|FAIL|✕"`.
- Coverage: `pnpm --filter game-client test -- --coverage --collectCoverageFrom="src/features/autoleveling/autoleveling-engine.ts" --testPathPatterns autoleveling` and read the new lines; every added branch must be executed.
- Build: `pnpm --filter game-client build` (vite build).
- Doc impact: `node scripts/check-doc-impact.mjs .ai-plans/active/2026-12-02_autopilot-auto-assist-mode` (the folder after `/implement-plan` moves it).
- API calls: none (no endpoint changes).
- UI: Playwright through `C:/Projects/Shattered-AI/tools/browser-test` against the already running game-client at `http://localhost:30080/` (never start or stop it); progress shots to `screenshots/incremental/phase-NN_<name>.png`, final shots with `saveShowcase` then copied to `screenshots/showcase/`. A scripted run in the Simulacrum needs the owner's stack and a connected test character; the plan's live party check is the owner's (see Phase 6).

Mobile (shatteredarchive-mobile, `dsl-client`):
- Tests: `pnpm --filter <package> test` is not available there; run `jest` from `C:/Projects/shatteredarchive-mobile/dsl-client` through its `test` script with `--runInBand` and a path pattern (the same hook that guards the web applies): `bash -c 'cd C:/Projects/shatteredarchive-mobile/dsl-client && pnpm test -- --runInBand features/autoleveling'` (confirm the package manager and script at Phase 7; the mobile repo is pnpm-owned).
- Lint: `bash -c 'cd C:/Projects/shatteredarchive-mobile/dsl-client && pnpm lint'`. Type-check: `npx tsc --noEmit` in the same folder if the package has a `tsconfig.json` (confirm at Phase 7).
- Emulator: `docs/claude/emulator-testing.md` first; only `emulator-5554`, dev stack only, one reusable test account, `node C:/Projects/Shattered-AI/tools/mobile-test/session.mjs up --planned-phase` then `signin`, then `down --reset`; no credential or token printed.

## Phases

### [x] Phase 1 — Pull the fight steps out of `flushInjected` (web, no behaviour change)
Goal:        the steps that run after a successful engage live in one method, so a fight the engine did not start can run the same steps later
Depends on:  nothing
Workflow:    W2

Work
- [x] 1.1 `apps/game-client/src/features/autoleveling/autoleveling-engine.ts:3137-3235` (`const cfg = this.deps.getConfig();` … the identify re-scan): move into `private async runFightSequence(round: number, label: string)`; `flushInjected` keeps `engageTarget` and the failure branch and calls it with `eng.target.cleanName`. The `dbg` strings that named `eng.target.cleanName` take `label`.
- [x] 1.2 Tests: new `autoleveling-engine.fightSequence.test.ts`, pinning the current order for an engaged target with the window event bus (as `autoleveling-engine.riding.test.ts`): run states seen are `fight.pre`, `fight.exec`, `fight.post`, `postFight.buffs`, `postFight`, `identify`, in that order; `encounterLocked` is false at the end; a fight that does not end within the backstop pauses with the timeout reason (RUNLOOP-01). All existing engine suites stay green.
- [x] 1.3 Docs and indexes: none: internal restructure with no behaviour change (end-user: no user-visible effect, reason recorded).

Sign-off
- [x] 1.S Exit gate verified and recorded in test-results.md (2026-12-02): typecheck · lint · all game-client tests (the 33 autoleveling suites included) · coverage of the moved lines unchanged · doc-impact: nothing new · W2 Before still matches

State on exit: behaviour identical; one new private method; Auto assist does not exist yet.

### [x] Phase 2 — The `auto_assist` value through types, normalizer and config builder (web)
Goal:        a configuration with `mode: 'auto_assist'` can be built from a wizard draft, saved and read back without losing the value
Depends on:  Phase 1
Workflow:    none

Work
- [x] 2.1 `autoleveling-types.ts:252` `export type AutoLevelMode`: add `'auto_assist'` (with a short comment on what it is).
- [x] 2.2 `autoleveling-normalize.ts:11` `const VALID_MODES`: add `'auto_assist'` (the list is unused today, see the Edit map; kept in step).
- [x] 2.3 `autoleveling-wizard-config.ts:54` and `useWizardDraft.ts:13`: add `'auto_assist'` to the draft's mode type (`draftToConfig` already passes `mode`; its `roundLoopTimeMs` line `:205` stays: unused by the assist loop).
- [x] 2.4 Tests: `autoleveling-wizard-config.test.ts` (existing): a draft with `mode: 'auto_assist'` gives `config.mode === 'auto_assist'`, keeps `init.trainingPath` from the area (D-A), keeps buffs in `steps.start.pre` and rows in `steps.fight.exec`; new `autoleveling-storage.test.ts` (none exists; jsdom `localStorage`): `saveAutoLevelConfig` then `loadAutoLevelConfig` for a connection keeps `mode: 'auto_assist'` and the rest of the config, a v2 blob still migrates, and a non-object stored value gives the fallback (SETTINGS-04, RUNLOOP-12). `VALID_MODES` has no caller, so it gets no test of its own; the plan's search step lists it as "kept in step".
- [x] 2.5 Docs and indexes: none yet (the mode is unreachable from the UI until Phase 5; documented in Phase 6).

Sign-off
- [x] 2.S Exit gate verified and recorded in test-results.md (2026-12-02): typecheck (no switch on `AutoLevelMode` left non-exhaustive: `AutoLevelingModal.tsx` is checked by the compiler) · lint · all game-client tests · new lines covered · doc-impact: deferred to Phase 6 (stated)

State on exit: the value exists and survives storage; the engine would treat it as Auto Level if it were run, and nothing offers it.

### [x] Phase 3 — The assist loop: buffs, weight, stop, pause, disconnect (web engine)
Goal:        an Auto assist run keeps the defined buffs up and applies the weight rule while out of combat, sends nothing otherwise, and ends cleanly on Stop, a drop and the emergency stop
Depends on:  Phase 2
Workflow:    W1

Work
- [x] 3.1 `autoleveling-engine.ts:188-250` constants: `ASSIST_POLL_MS = 500`, `ASSIST_MATCH_FRESH_MS = 15_000`, `ASSIST_BUFF_HOLD_TICKS = 3`; fields at `:560` (`assistWaiting`, `assistHold`).
- [x] 3.2 `autoleveling-engine.ts:1484-1499`: when `mode === 'auto_assist'` skip the training-path checks and the step list build (D-A: the route stays in the config but is not required by the engine).
- [x] 3.3 `autoleveling-engine.ts:1501-1534`: reset `assistWaiting` and `assistHold` with the other run state (CONNLIFE-02).
- [x] 3.4 `autoleveling-engine.ts:1553-1561`: in `auto_assist`, skip `rest.startOfRound`, run `steps.start` once (buffs, D-B), then `await this.runAssist(round); break;`. The `while (!this.stopping)` loop then falls to the existing end of `start()` (`running = false`, idle state, "stopped" line).
- [x] 3.5 New `private async runAssist(round)`: set `assistWaiting`; run state `{ status: 'running', round, step: 'assist:idle', actionIndex: 0 }` written only when the step changes; loop `while (!this.stopping)` { `waitWhilePausedOrStopped` (caught like `:1567-1572`); `await this.flushInjected(round)`; if `this.isFighting && !this.encounterLocked` → `runAssistFight` (Phase 4); else `checkWeightGate`; on a new `tickCount` → `recheckBuffs` with the hold; `delayMs(ASSIST_POLL_MS)` }; `finally { assistWaiting = false }`.
- [x] 3.6 `autoleveling-engine.ts:2844-2861` `recheckBuffs`: in `auto_assist`, skip an `if_affect_missing` row whose affect key is held (`assistHold.get(key) > tickCount`); after the pass, hold any such row whose affect is still missing for `ASSIST_BUFF_HOLD_TICKS` ticks (RUNLOOP-03).
- [x] 3.7 `autoleveling-engine.ts:2547` `checkDueNow`: add `|| this.assistWaiting` so tick and drop checks of recast-duration rows run while idle.
- [x] 3.8 Header comment `autoleveling-engine.ts:3-50`: describe the branch.
- [x] 3.9 Tests: new `autoleveling-engine.assist.test.ts` (window event bus, fake timers where the loop waits): (a) start with no route and `mode: 'auto_assist'` runs and sends the start buffs once, no movement command, no `rest.startOfRound` command; (b) a missing affect row is cast again after a drop and sent once for an in-flight recast (RUNLOOP-09); (c) a buff that never lands: at most 3 casts in tick 1, none in ticks 2 and 3, cast again in tick 4 (RUNLOOP-03, E-hold); (d) the weight rule fires once when carry weight crosses the threshold out of combat and not during a fight; (e) Stop within 1 s of fake time during idle (RUNLOOP-02), pause freezes it and resume continues, edits to targets apply on resume (E4); (f) the connection closes: nothing is sent afterwards, even after a tick and a fighting flag (RUNLOOP-05, RUNLOOP-07), and `assistHold` is empty on the next start (CONNLIFE-02); (g) the emergency stop during idle ends the run and nothing sends after it (RUNLOOP-06); (h) a flee event pauses the run (E3); (i) no `console.*` call carries game text (PRIVNAME-01).
- [x] 3.10 Docs and indexes: `.annotated` for the engine folder (deferred to Phase 6, stated: nothing owed in this phase); no end-user change yet (unreachable).

Sign-off
- [x] 3.S Exit gate verified and recorded in test-results.md (2026-12-02): typecheck · lint · all game-client tests · coverage: every new branch of `runAssist`, `recheckBuffs` and the start changes is executed · doc-impact: deferred to Phase 6 · W1 After matches the built behaviour

State on exit: the engine can run Auto assist for buffs and weight; a fight is not yet handled specially (a fight that GMCP reports is ignored by the loop except through the existing buff and fight-row gates); not reachable from the UI.

### [x] Phase 4 — Fights: engage a seen target, join a fight the game starts (web engine)
Goal:        while Auto assist runs, a fight GMCP reports runs the player's fight rows and the usual after-fight steps, and a seen target is engaged once, never while already fighting
Depends on:  Phase 3
Workflow:    W2

Work
- [x] 4.1 `autoleveling-engine.ts:3043-3088` `tryDetectEncounter`: in `auto_assist`, when `this.isFighting`, set `lastEncounterMatch` and return without injecting (RUNLOOP-13).
- [x] 4.2 `autoleveling-engine.ts:3129` `flushInjected`: in `auto_assist`, when `this.isFighting`, skip `engageTarget` (no initiation command) and call `runFightSequence` directly; otherwise unchanged (RUNLOOP-11).
- [x] 4.3 New `private async runAssistFight(round)`: `encounterLocked = true`; if `lastEncounterMatch` is older than `ASSIST_MATCH_FRESH_MS` set it to null and `engagedKeyword` to null; run state `fight.*` as the sequence already writes; `await this.runFightSequence(round, 'assist')` (which releases the lock and re-scans the room).
- [x] 4.4 Tests (same file family, `autoleveling-engine.assist.fight.test.ts`): (a) GMCP `is_fighting: true` with no target seen runs `fight.pre`, the exec rows and `fight.post`, sends no `kill`, and `{name}` is dropped from a row that has it (RUNLOOP-13, CMDTPL-01); (b) a target's room line seen while not fighting sends the initiation command once and runs the rows when GMCP says fighting; (c) the room line and the fighting flag in both orders send no `kill` while fighting (RUNLOOP-11); (d) the death line of a stale target (older than 15 s) does not end a new fight, while a fresh match's death line does; (e) two fights back to back run two sequences, the second without the first's target (E1); (f) no targets selected still runs the rows (E2); (g) Stop during a fight, then the awaited reply, a tick and a fighting flag: nothing is sent (RUNLOOP-07); (h) a row gated "only out of combat" is not sent in a fight and a "only in combat" row is (existing gates unchanged).
- [x] 4.5 Docs and indexes: deferred to Phase 6 (stated).

Sign-off
- [x] 4.S Exit gate verified and recorded in test-results.md (2026-12-02): typecheck · lint · all game-client tests · coverage of `runAssistFight`, both new guards · doc-impact: deferred to Phase 6 · W2 After matches the built behaviour

State on exit: the web engine does everything Auto assist needs; still not reachable from the UI.

### [x] Phase 5 — The choice and its words in the web UI
Goal:        a player can pick Auto assist in the wizard's Start step, sees it described in the Review step, the status line and the help, and Start works with it
Depends on:  Phase 4
Workflow:    none

Work
- [x] 5.1 `AutoLevelingWizard.tsx:775-780`: add `['auto_assist', 'Auto assist', '<hint>']` to the "run as" list; below the bar, while selected, a one-line explanation (what it does, that Rest rules and the route are not used, that the game's autoassist must be on, that a buff without a recast rule is cast once).
- [x] 5.2 `AutoLevelingWizard.tsx:140-145` `toRunStateText`, `CommandInput.tsx:73-78` `statusText`: `assist:idle` → "Assisting — ready".
- [x] 5.3 `wizard/ReviewStep.tsx:29-33,385`: label and the "runs until stopped" wording.
- [x] 5.4 `ScriptingHelpModal.tsx:2879-2882`: a new tip "Auto assist" (end-user help).
- [x] 5.5 Tests: `AutoLevelingWizard.status.test.ts` (existing): `assist:idle` text; new `AutoLevelingWizard.assist.test.tsx` modelled on `AutoLevelingWizard.remembered.test.tsx`: the Start step lists the button, selecting it patches the draft so the saved config has `mode: 'auto_assist'`, the explanation shows only while selected, the buttons are disabled while a run is active (E6), Start stays gated on an area (D-A); `wizard/ReviewStep.test.tsx` (existing): the label and the wording; `CommandInput` status text for `assist:idle`.
- [x] 5.6 UI check: Start step with Auto assist selected, and the Review step; viewport 1280×800; shots `phase-05_start-auto-assist.png`, `phase-05_review-auto-assist.png`, taken against `http://localhost:30080/` with the wizard opened through the browser-test script style of `autoleveling.mjs`. **deferred: the dev stack (game-client.shatteredarchive.dev, localhost:30080) was not reachable from this session (HTTP 000); the shots are taken once the owner has it running, together with the Phase 6 showcase (A4).**
      closed 2026-12-04: the dev image already contained this work (A8); shots taken and looked at, `playwright/auto-assist-wizard.mjs`.
- [x] 5.7 Docs and indexes: the wizard-folder and components `.annotated` (deferred to Phase 6, stated).

Sign-off
- [x] 5.S Exit gate verified and recorded in test-results.md (2026-12-04) — open until 5.6 is done (A4): typecheck · lint · all game-client tests · coverage of the new branches · UI shots seen and described · doc-impact: deferred to Phase 6
      closed 2026-12-04: see 5.6 and A8.

State on exit: the whole web feature works end to end on the dev stack against a stubbed or live game; documentation not finished.

### [x] Phase 6 — Web documentation, indexes, final checks and showcase
Goal:        the web feature is documented, indexed and fully verified, and the plan's owner-only live check is recorded
Depends on:  Phases 1-5
Workflow:    W1, W2

Work
- [x] 6.1 `docs/game/autopilot.md`: a section "Auto assist" (what runs, what is skipped, D-A..D-D, the buff-hold rule, how it ends) and the After diagrams of W1 and W2 in "Workflows"; note E5 (an older build resets an unknown mode).
- [x] 6.2 `.annotated` entries (only what the code cannot say) in `apps/game-client/src/features/autoleveling/`, `apps/game-client/src/components/` and `components/wizard/`; `docs/game-client.md` and `docs/game/emergency-stop.md` updated or recorded "checked, still accurate".
- [x] 6.3 `node scripts/check-doc-impact.mjs .ai-plans/active/2026-12-02_autopilot-auto-assist-mode` reports 0 unresolved.
- [x] 6.4 Full checks: typecheck, lint, `pnpm --filter game-client test` (all), build, coverage of every changed file, all recorded.
- [x] 6.5 UI showcase: `saveShowcase` shots `showcase_01_start-auto-assist.png`, `showcase_02_review-auto-assist.png` (and the status line while running if the stack allows), copied to `screenshots/showcase/`. **deferred: needs the web dev stack running (see A4); the owner starts it, then the shots are taken with `saveShowcase`.**
      closed 2026-12-04: `showcase_01_start-auto-assist.png`, `showcase_02_review-auto-assist.png` taken against the already rebuilt dev image (A8).
- [x] 6.6 Owner's live check in a real group (deferred: needs two clients and the owner's character in a party; the owner runs it): with the game's autoassist on, the leader fights, the ride-along joins and its rows run; the ride-along's buffs hold; Stop ends it. Recorded as `deferred:` until the owner reports.
      closed 2026-12-04: the owner reported the live party check done on the web client and it worked (their own testing; no capture).

Sign-off
- [x] 6.S Exit gate verified and recorded in test-results.md (2026-12-04): build · typecheck · lint · all tests · coverage · UI shots · doc-impact 0 unresolved · After diagrams match
      closed 2026-12-04: web gate re-run (A8).

State on exit: the web client is complete. Mobile not started.

### [x] Phase 7 — Port the engine changes to the mobile engine
Goal:        the mobile engine behaves like the web engine for Auto assist, proved by the same scenarios
Depends on:  Phase 6
Workflow:    W1, W2

Work
- [x] 7.1 Apply the web engine changes of Phases 1, 3 and 4 to `dsl-client/features/autoleveling/autoleveling-engine.ts` at its own lines (`start()` `:1467-1500`, the loop `:1553-1565`, `lapWaiting` `:569`, `checkDueNow` `:2532`, `recheckBuffs` `:2735`, `tryDetectEncounter` `:2919`, `flushInjected` `:2985`). Mobile differences kept: `bindRunListeners` and `unbindRunListeners` at start and end, `deps.send`, `deps.notify`.
- [x] 7.2 PORT-05 comparison: list every line the web change added in `autoleveling-engine.ts` and find it in the mobile file or write the reason it is not there; record the list in `test-results.md`. PORT-01: re-list the events the engine listens to (no new one expected) against `docs/features/autopilot.md`.
- [x] 7.3 Tests: port `autoleveling-engine.fightSequence`, `.assist` and `.assist.fight` scenarios to `__tests__/autoleveling-engine-fight-sequence-test.ts`, `-assist-test.ts`, `-assist-fight-test.ts` (the mobile naming, as `autoleveling-engine-riding-test.ts`), asserting the same sent commands; the mobile-only part: the run stops when `deps.subscribeDisconnect` fires and `unbindRunListeners` ran (RUNLOOP-05).
- [x] 7.4 Docs and indexes: deferred to Phase 9 (stated).

Sign-off
- [x] 7.S Exit gate verified and recorded in test-results.md (2026-12-02): type-check · lint · all mobile tests · new lines covered · the PORT-05 list complete

State on exit: the mobile engine can run Auto assist; the mode is not offered on the page yet.

### [x] Phase 8 — Mobile types, configuration, page and words
Goal:        a player can pick Auto assist on the Autopilot page, start it from the page and from the play-screen control, and read what it does
Depends on:  Phase 7
Workflow:    none

Work
- [x] 8.1 `autoleveling-types.ts:252`, `autoleveling-draft.ts:44`, `autoleveling-wizard-config.ts:54` (and its `:198`): add `'auto_assist'`.
- [x] 8.2 `autoleveling-status.ts:18,48`: `assist:idle` → "Assisting — ready" and "Assist".
- [x] 8.3 `app/autopilot.tsx:27-31,152-157`: the chip `{ id: 'auto_assist', label: 'Auto assist' }` and a `Note` under the chips while selected (what it does and skips).
- [x] 8.4 `components/autoleveling/AutopilotHelp.tsx`: an "Auto assist" help paragraph.
- [x] 8.5 Tests: `__tests__/autoleveling-wizard-config-test.ts`: the mode passes through, the route stays; `autoleveling-config-storage.ts` `saveAutoLevelConfig` then `loadAutoLevelConfig` keeps the value (SETTINGS-04: a new case in `autoleveling-small-modules-test.ts`, with AsyncStorage mocked as the repo's other tests do); `autoleveling-small-modules-test.ts`: both status strings; `components/__tests__/AutopilotScreen-test.tsx`: the `mode-auto_assist` chip selects, the note shows only then, Start stays gated on an area (D-A); `components/autoleveling/__tests__/play-control-test.tsx`: the control shows "Assisting" for the idle step; `autoleveling-controller-test.ts`: an assist run is held when the app leaves the foreground with background mode off and resumes with its remaining time (RUNLOOP-04), and keeps running after the screen unmounts (typescript.md, mobile async).
- [x] 8.6 Docs and indexes: deferred to Phase 9 (stated).

Sign-off
- [x] 8.S Exit gate verified and recorded in test-results.md (2026-12-02): type-check · lint · all mobile tests · new lines covered · doc-impact deferred to Phase 9

State on exit: the whole mobile feature works in tests; documentation and the emulator check remain.

### [x] Phase 9 — Mobile documentation, indexes, final checks and emulator check
Goal:        the mobile feature is documented and verified on the emulator against the dev stack
Depends on:  Phase 8
Workflow:    W1, W2

Work
- [x] 9.1 `shatteredarchive-mobile/docs/features/autopilot.md`: the `Run` row of the Screens table (`:193`) and the Engine section (`:116-135`) describe the mode; the After diagrams of W1 and W2 are linked or copied; the web commit the engine follows is updated.
- [x] 9.2 `.ai-context` and `.annotated` of `dsl-client/features/autoleveling/` and `dsl-client/components/autoleveling/` updated with only what the code cannot say.
- [x] 9.3 The mobile repo's own doc-impact check, if it has one (`scripts/` in that repo; confirm at Phase 9), reports 0 unresolved; if it has none, the touched docs and indexes are listed in `test-results.md` by path.
- [x] 9.4 Full checks: type-check, lint, all mobile tests, coverage of every changed file.
- [x] 9.5 Emulator check per `docs/claude/emulator-testing.md`: dev stack only (printed before sign-in), the one reusable test account, the real sign-in; the Autopilot page shows the chip and the note, selecting it and pressing Start reaches "Assisting — ready" with a character connected to the Simulacrum; shot `phase-09_autopilot-auto-assist.png` and final `showcase_NN_autopilot-auto-assist.png` through the tool, no credential or token in any image or output. **deferred: the emulator did not finish booting this session; see test-results.md Phase 9.**
      closed 2026-12-04: run on `emulator-5554` (A8): chip and note seen, Start reached "Assisting — ready", no line sent to the game.
- [x] 9.6 `deferred:` the owner's live party check on the phone (as 6.6, on a device), recorded until reported.
      closed 2026-12-04: the owner reported the live party check done on the phone and it worked (their own testing; no capture).

Sign-off
- [x] 9.S Exit gate verified and recorded in test-results.md (2026-12-04): type-check · lint · all tests · coverage · emulator shots seen · doc checks · After diagrams match
      closed 2026-12-04: see test-results.md "Closing the open steps" (mobile type-check, lint, 228 suites / 3853 tests, emulator shots seen, doc-impact 0).

State on exit: web and mobile complete; the owner's two live checks remain.

## Risks and rollback

- **The game's autoassist is the joining mechanism.** The plan assumes it exists in the DSL as in the original ROM source (`merc-mud/2.4/src/fight.c:117`); the DSL's own toggle could not be confirmed with `archive_ask`. If the DSL has none, a character that is not auto-joined only fights when GMCP says fighting; the mode does not send an assist command (the requester chose that). Say so in the help text only after the owner confirms the toggle's name.
- **Weight rule while grouped.** A drop command in a group can drop items the group shares; the player chooses the rule, and it is empty by default.
- **Buff hold of 3 ticks** is a guess at what keeps a failing cast from repeating every tick; the number is a constant and can change without a design change.
- **Mobile engine is a copy.** A later web engine change must be ported too (PORT-04); the shared scenarios make drift visible.
- **Rollback:** every phase is behind the mode value. Phases 3 to 5 can be reverted by removing `'auto_assist'` from `VALID_MODES` and the button; stored configurations with the value then fall back to the default mode through the normalizer.

## Plan amendments

**A1 (2026-12-02, Phase 2, minor, plus one user decision).**
- Original plan: Phase 2 changes the types, the normalizer list, wizard-config and the draft type; Phase 5 adds the Review label; step 2.4 tests the save and load in a new `autoleveling-storage.test.ts` (and a v2 migration case).
- What changed: (a) `wizard/ReviewStep.tsx` `MODE_LABEL` (a `Record<WizardMode, string>`) got its `auto_assist` entry in Phase 2, because the type-check fails without it; Phase 5 keeps the "runs until stopped" wording and the rest. (b) `autoleveling-storage.ts` could not be loaded by Jest (its own inline copy of the debug switch reads `import.meta`, TS1343), so it now imports `isAutoLevelingDebugEnabled` from `autoleveling-debug.ts` (the identical function the folder already keeps for this reason) and the test mocks that module as the hook's tests do. **Approved by the user 2026-12-02** (AskUserQuestion, "Reuse the debug helper"). (c) The "a v2 blob still migrates" case of 2.4 is dropped: the migration has its own tests in `autoleveling-wizard-config.test.ts` and is untouched.
- Wider impact: `autoleveling-storage.ts` is a file that was not in the Edit map (it is now, as a changed file); behaviour is identical, and other tests that mock the storage module are unaffected (full suite green).

**A2 (2026-12-02, Phase 3, minor).**
- Original plan: step 3.6 holds a row "for `ASSIST_BUFF_HOLD_TICKS` ticks"; step 3.9 (c) expects none in ticks 2 and 3 and a cast again in tick 4; step 3.9 (i) tests that no `console.*` call carries game text.
- What changed: (a) the hold is `tickCount + ASSIST_BUFF_HOLD_TICKS + 1`, so a row is held for three whole ticks after the pass (ticks 2, 3 and 4) and cast again in tick 5; the test (c) asserts that. (b) `recheckBuffs` reads the mode from `deps.getConfig()`, not from `this.cfg`, because existing tests call it without `start()`. (c) 3.9 (i) is not a test: debug logging is off under Jest, so such a test could not fail; the new code logs only the step label, round and a count (checked by reading), recorded as a trivial skip.
- Wider impact: none; the existing engine suites pass unchanged.

**A3 (2026-12-02, Phase 4, minor).**
- Original plan: 4.3 `runAssistFight` is called from `runAssist`; 4.4 lists cases (a) to (h).
- What changed: `runAssist` wraps `flushInjected` and `runAssistFight` in a try/catch that returns quietly when the run is stopping and rethrows otherwise, because a Stop that ends a wait inside a fight throws `stopped` (as the round loop's own catch would report as an error). Two cases were added to 4.4 for it (Stop while a fight is paused ends without an error; another error is reported). Case (d) is split into a stale and a fresh match in one test.
- Wider impact: none; `ASSIST_MATCH_FRESH_MS` is now used (the Phase 3 lint warning is gone).

**A4 (2026-12-02, Phase 5, minor).**
- Original plan: 5.6 takes the Start-step and Review-step shots in this phase, against the running dev stack.
- What changed: the dev stack was not reachable from this session (game-client.shatteredarchive.dev and localhost:30080 both gave no answer), and the rules forbid starting it from here. 5.6 and the Phase 5 sign-off stay open with a deferred note; the code, the tests (4652/4652) and the documentation phases continue. The shots are taken, looked at and recorded as soon as the owner has the web dev stack running (the same run captures the Phase 6 showcase shots).
- Wider impact: Phase 5 is not signed off until then; nothing later depends on the shots. The web feature is complete in code.

**A5 (2026-12-02, Phase 7, minor).**
- Original plan: 7.1 ports the web engine changes; Phase 8 step 8.1 adds `'auto_assist'` to the mobile types, draft and wizard-config.
- What changed: (a) 8.1 is done in Phase 7, because the mobile type-check fails on the engine's `auto_assist` comparisons without it (the same reason as A1 on the web). Phase 8 keeps the status text, page, help, tests and docs. (b) The mobile engine is an older copy than the web one: it has no `isRedundantBuffRecast`, so the buff hold is applied to its `gated` list, not to a `due` list. That difference is not part of this item and is left as it is (PORT-04 drift already existed). (c) The end-of-round `this.cfg.init.trainingPath.split` became `String(...).split` on both sides (a narrowing fix that the changed validation needs on the web, mirrored here).
- Wider impact: none; all 202 mobile suites pass.

**A6 (2026-12-02, Phase 8, minor).**
- Original plan: 8.5 tests in `autoleveling-controller-test.ts` that an assist run is "held when the app leaves the foreground with background mode off and resumes with its remaining time" and keeps running after the screen unmounts (RUNLOOP-04).
- What changed: the phone's autopilot has no foreground hold of its own. What it does for RUNLOOP-04 is tell the player at Start that the run pauses if the app is left (`pausesWhenAway`, controller `start`), and the controller is an app-lifetime object that no screen creates or disposes (existing test "binds the engine once, when the controller is created and not by anything a screen does"). So the new case asserts that the notice is given for an Auto assist run too; no hold is added (that would be a new feature outside this item).
- Wider impact: none.

**A7 (2026-12-02, Phases 5 and 6, correction of A4).**
- Original plan: A4 said the web dev stack was not reachable from this session.
- What changed: that was wrong in its cause. The check was made with `curl` without `-k` against the dev edge's own certificate, and `localhost:30080` is not where the stack listens. The stack IS up (`auth.shatteredarchive.dev` answers 200; the containers run), but `shatteredarchive-game-client-1` serves an image built on 2026-11-29 with nothing mounted, so it does not contain this work. Showing the web UI therefore needs the game-client image rebuilt and recreated, which is the owner's call (not authorised for this item; the standing yes in memory covers the Copilot plan only). 5.6 and 6.5 stay open with that as the one thing that needs to run.
- Wider impact: none on the code; Phase 5 and Phase 6 sign-offs stay open until the owner rebuilds game-client and the shots are taken.


**A8 (2026-12-04, Phases 5, 6 and 9, minor).**
- Original plan: 5.6 and 6.5 wait for the owner to rebuild the game-client image (A7); 9.5 signs in with the registered account and connects a Simulacrum character.
- What changed: (a) the running `shatteredarchive-game-client-1` image was rebuilt on 2026-12-04 07:13 (after this work); the served bundle contains `auto_assist` and "Auto assist", so no rebuild was needed and the web shots were taken at once. (b) 9.5 used no sign-in (the feature needs none, as in the emergency-stop device check) and a throwaway fake game server on this machine (`10.0.2.2:47123`, records every line) in place of a Simulacrum character; the connect dialog's pre-filled production host was replaced and read back before connecting. The one thing the fake cannot show is a real group fight; that is 6.6 and 9.6.
- Wider impact: none on the code. Web showcase shots 01 and 02, mobile shots 03 and 04.

## Progress log

- 2026-12-02: plan written against f1ccd33 (web) and 012c4e4 (mobile); RUNLOOP-12 and RUNLOOP-13 added to the catalog with the user's approval.
- 2026-12-02: /implement-plan started: item moved to .ai-plans/active/, baseline recorded (typecheck OK, game-client 4615/4615).
- 2026-12-02: Phase 1 done: runFightSequence extracted; 4617/4617 tests; the test needed the `~` queue clear in its expected sends (existing behaviour, pinned).
- 2026-12-02: Phase 2 done: auto_assist in types, normalizer list, draft types, Review label (A1); storage reuses the debug helper (user-approved) so its round trip is tested; 4624/4624 tests.
- 2026-12-02: Phase 3 done: runAssist loop, buff hold, checkDueNow while idle; A2 (hold length, mode read from getConfig, PRIVNAME-01 not a test); 4635/4635 tests.
- 2026-12-02: Phase 4 done: runAssistFight and the two guards (tryDetectEncounter, flushInjected); A3 (quiet Stop inside a fight); 4644/4644 tests.
- 2026-12-02: Phase 5 code and tests done (wizard button and note, status text, Review wording, help tip; 4652/4652 tests); the UI check 5.6 and the sign-off are deferred because the dev stack was not reachable (A4).
- 2026-12-02: Phase 6 docs, indexes and final web checks done (autopilot.md section and diagrams, two index entries, doc-impact resolved, build, typecheck, lint, 4652/4652 tests); 6.5 showcase shots and 6.6 the owner's live check stay open.
- 2026-12-02: Phase 7 done: the mobile engine ported (A5: types pulled forward, hold on the mobile gated list); 3 new test files, 3299/3299 mobile tests; PORT-05 list in test-results.md.
- 2026-12-02: Phase 8 done: mobile status text, the Auto assist chip and note, help section, tests (3308/3308); A6 (RUNLOOP-04 is the start notice, no foreground hold exists to test).
- 2026-12-02: Phase 9 docs, indexes and mobile checks done; the emulator check (9.5) did not run because the emulator never finished booting; web UI shots (5.6, 6.5) wait for the owner to rebuild the game-client image (A7); live party checks (6.6, 9.6) are the owner's.
- 2026-12-04: owner reported the implemented items tested. Closed the open checks that did not need the owner: web shots 5.6 and showcase 6.5 (the dev image already had the work), the emulator check 9.5, and both exit gates (A8). Phases 5 ticked. Still open: the owner's live party checks 6.6 and 9.6.
- 2026-12-04: Signed off by the user on 2026-12-04. doc-impact 0 unresolved (ShatteredArchive and shatteredarchive-mobile).


## Plan sign-off
- [x] Every phase above is ticked (work, sign-off and heading boxes)
- [x] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved
- [x] The After diagrams are in the developer doc(s) (docs/game/autopilot.md, shatteredarchive-mobile/docs/features/autopilot.md) and match the built behaviour
- [x] Owner sign-off recorded: Signed off by the user on 2026-12-04
