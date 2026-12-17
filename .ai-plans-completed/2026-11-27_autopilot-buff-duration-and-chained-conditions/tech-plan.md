# Tech plan: Recast a buff at a chosen remaining duration, and chain several conditions on an ability

Item: item.md · Scope: scope.md · Date: 2026-11-27
Planned against: ShatteredArchive `release/dev` @ `a2d812d`; shatteredarchive-mobile `main` @ `206e63f`
Standards: `docs/standards/typescript.md`, `docs/standards/scss.md`  ·  Data classification: personal
Edge-case catalog: automation-run-loops, command-templates, persisted-settings-and-defaults, cloud-synced-user-content,
connection-lifecycle, shared-event-bus, web-to-app-port, theming-dark-mode, overlay-layout, mobile-screen-insets, test-environments
·  Classifiers added (user-approved): RUNLOOP-09, RUNLOOP-10

Paths starting `web:` are under `ShatteredArchive/apps/game-client/src/`; `mobile:` under `shatteredarchive-mobile/dsl-client/`.
**Build order:** after `2026-11-27_automation-emergency-stop`, which edits the same engines. Line numbers here will have moved by then:
find each site by its anchor and record the drift under *Plan amendments*.

## Goal

An affect-gated buff row can be set to recast when its remaining duration is at or below a chosen number of ticks, so it is refreshed
before it drops. Buff and fight rows can carry any number of conditions, combined as "all of" or "any of". Both work in the web client
and the mobile app, and saved setups behave as before until changed.

## What the logs showed

Aggregated from the local game-server protocol logs (404 files, counts only):

| Finding | Evidence |
|---|---|
| A recast of an active buff arrives as `remove_affect` then `add_affect` within a second | 7,842 pairs (sanctuary 773, armor 503, shield 499) |
| Some affects send repeated `add_affect` with the same duration (one per modifier) | frenzy, bless, dark essence |
| A duration counted down to 0 stays about one tick before `remove_affect` | median 40.2 s, 10th percentile 6 s, n = 12,002 |
| Negative and zero durations occur | 162 negative, 140 zero on `add_affect` |
| Refusals of an early recast | "You are already protected." / "...shifted out of phase." / "...airborne." / "...flying." |
| `tick` messages arrive over GMCP, so durations can be counted down locally | the web affects panel already does (`web:hooks/useAffectsBlock.ts:145-148`) |

## Out of scope

Nested condition groups; new condition kinds; durations on fight rows, user scripts or plugins; changing the "affect drops", "every N
ticks" and "every round" modes; changing the rest and weight rules; any server change.

## Behaviour this plan builds

**Duration recast** (an affect-gated buff row with "recast at N ticks left"):

- *Due* means the affect is absent, or its duration is 0 to N. A negative duration is permanent and never due.
- The row's combat setting decides (owner decision): *any time* casts in or out of a fight, *in combat only* only during one, *out of
  combat only* waits for it to end. In a fight, the row's in-combat item action is used when it has one.
- Checked before each movement step, on each tick while fighting, waiting between laps or waiting in sightsee mode, and at the existing
  lap-start and post-fight checks. Never while resting or paused.
- A cast that fails is not tried again until the next tick. After a refusal as "already" active, or after the retries are used up, it is
  not tried again until that affect has been removed. One line says why.

**Conditions** (buff and fight rows):

- The list is `vitalsGate`, then `enemyGate`, then `moreConditions`. Combat setting and once-per-round or fight stay separate and always
  apply.
- "All of" (default): the action is blocked if any condition is false. "Any of": it is allowed if one is true.
- An enemy condition with no condition seen yet is *unknown*: ignored under "all of" (as today), neutral under "any of"; if every
  condition is unknown, the action is allowed.
- HP, MP and movement conditions evaluate as today.

## Workflows (before and after)

### W1 — Is a row's condition met        changed by: Phases 2, 5

Before (`web:features/autoleveling/autoleveling-engine.ts:1757-1770`, `:2388`):

```mermaid
flowchart TD
  A["Row about to send"] --> V{"vitalsGate holds"}
  V -->|"no"| S["Skip"]
  V -->|"yes"| C{"Combat setting allows"}
  C -->|"no"| S
  C -->|"yes"| E{"enemyGate holds or unknown"}
  E -->|"no"| S
  E -->|"yes"| G["Send"]
```

After:

```mermaid
flowchart TD
  A["Row about to send"] --> C{"Combat setting allows"}
  C -->|"no"| S["Skip"]
  C -->|"yes"| L["NEW build list from vitals, enemy and more conditions"]
  L --> M{"NEW match mode"}
  M -->|"all of"| F{"NEW any condition false"}
  F -->|"yes"| S
  F -->|"no"| G["Send"]
  M -->|"any of"| T{"NEW one true, or all unknown"}
  T -->|"yes"| G
  T -->|"no"| S
```

### W2 — When an affect-gated buff is recast        changed by: Phases 3, 5

Before (`engine.ts:1894`, `:2340-2378`, `:2667`):

```mermaid
flowchart TD
  L["Lap start or fight ended"] --> M{"Affect missing"}
  M -->|"yes"| C["Cast and confirm"]
  M -->|"no"| N["Nothing"]
  D["Affect removed mid fight"] --> I{"Has an item action"}
  I -->|"yes"| U["Use item"]
  I -->|"no"| W["Wait for the fight to end"]
```

After (rows with a duration setting; others follow the Before):

```mermaid
flowchart TD
  K["NEW before a step, on a tick when fighting or waiting, lap start, fight ended, affect removed"] --> R{"NEW resting or paused"}
  R -->|"yes"| N["Nothing"]
  R -->|"no"| D{"NEW affect absent or ticks left at or below N"}
  D -->|"no"| N
  D -->|"yes"| X{"NEW already tried this tick or suppressed"}
  X -->|"yes"| N
  X -->|"no"| G{"Combat setting and conditions hold"}
  G -->|"no"| N
  G -->|"yes"| F{"NEW fighting and has item action"}
  F -->|"yes"| U["Use item"]
  F -->|"no"| C["Cast and confirm"]
```

## Standards applied

- TypeScript (`docs/standards/typescript.md`): pure evaluation in new camelCase modules (web) and kebab-case modules (mobile); stored data
  narrowed from `unknown`, no new `any` in production code; no user text in logs; co-located tests with concrete assertions.
- SCSS (`docs/standards/scss.md`): the condition list reuses `AutoLevelingWizard.module.scss`; palette variables only.

## Design

```ts
type AutoLevelCondition =
  | { kind: 'vitals'; stat: 'hp' | 'mp' | 'mv'; op: 'above' | 'below'; pct: number }
  | { kind: 'enemy'; op: 'above' | 'below'; band: AutoLevelEnemyBand };

// added to BuffRow, FightRow and the send actions; all optional
moreConditions?: AutoLevelCondition[];   // at most 8
conditionMatch?: 'any';                  // only ever stored as 'any' (absent = all)
// BuffRow (affect-gated) -> recastAtTicks?: number   (0..999)
// if_affect_missing action -> atTicks?: number
```

`vitalsGate` and `enemyGate` keep their place as the first condition of their kind. "Add condition" fills an empty slot first and then
`moreConditions`; removing the first of a kind moves the next one of that kind into the slot. An app that does not know the new fields
still enforces the first condition of each kind, and preserves the others when it saves.

New pure modules: `autoleveling-conditions.ts` (list and evaluation) and `autoleveling-affect-ticks.ts` (name to duration map: trueup
keeps the highest per name, add keeps the highest, remove deletes, tick lowers positive values, close clears). The map replaces the
engine's `activeAffects` set; existing "is it active" checks use `has`.

## Edit map

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| web:features/autoleveling/autoleveling-types.ts | 27-32, 68-72, 75, 116-123 | `AutoLevelVitalsGate`, `AutoLevelExtraGates`, `if_affect_missing` | condition types, new fields | 1 |
| web:features/autoleveling/autoleveling-user-data.ts | 90-146, 248-265 | `BuffRow`, `FightRow`, `normalizeRowOptions` | fields and validation | 1 |
| web:features/autoleveling/autoleveling-wizard-config.ts | 105-153 | `buffToStartAction`, `extraGates`, `fightRowToAction` | carry the fields | 1 |
| web:features/autoleveling/autoleveling-class-defaults.ts | 60-71 | `buffRowForGate` | `recastAtTicks` is an affect-mode field | 1 |
| web:features/autoleveling/autoleveling-conditions.ts | new | | list and evaluation | 2 |
| web:features/autoleveling/autoleveling-engine.ts | 732-744, 898-901, 1757-1770, 2388-2391, 2671-2676 | `vitalsGateSatisfied`, `enemyGateSatisfied`, `execAction`, `gatesHold`, `recheckBuffs` | one evaluation path | 2 |
| web:features/autoleveling/autoleveling-affect-ticks.ts | new | | duration map | 3 |
| web:features/autoleveling/autoleveling-engine.ts | 1166-1218, 1236, 1514-1525, 1894-1922, 2340-2378, 2686-2693, 2977-3015 | `activeAffects`, `game:tick`, `checkDuringRoundRest`, `case 'if_affect_missing'`, `onCriticalBuffDropped`, `isRedundantBuffRecast`, `fight loop` | track durations, due check, checkpoints, suppression, clear on close | 3 |
| web:features/autoleveling/autoleveling-cast-outcome.ts | 25-34 | `FAILURES` | `already-up` refusal lines | 3 |
| web:components/wizard/ConditionList.tsx | new | | "add condition", all/any | 4 |
| web:components/wizard/CombatStep.tsx | 250-378, 885-945, 998-1005, 1113-1120 | `EnemyGateControl`, `VitalsGateControl`, `recast when` | use the list; duration setting | 4 |
| web:features/autoleveling/autoleveling-row-text.ts, components/wizard/ReviewStep.tsx | 22-26 | `describeRowOptions` | summaries | 4 |
| web:components/wizard/CombatHelp.tsx | | | player help | 4 |
| docs/game/autopilot.md | | | developer and player sections | 4 |
| docs/game-client.md, docs/game/user-account.md | | | doc-impact hits: update or record "checked, still accurate" | 4 |
| mobile:features/autoleveling/autoleveling-types.ts, autoleveling-user-data.ts, autoleveling-wizard-config.ts, autoleveling-class-defaults.ts | types 68-75; user-data 118-143, 241; wizard-config 105-145; class-defaults 60 | same anchors as web | same changes | 5 |
| mobile:features/autoleveling/autoleveling-conditions.ts, autoleveling-affect-ticks.ts | new | | same modules | 5 |
| mobile:features/autoleveling/autoleveling-engine.ts | 544, 738, 904, 1128-1161, 1748-1758, 1889-1907, 2364, 2377, 2568 | `activeAffects`, `game:tick`, `gatesHold` | same engine changes | 5 |
| mobile:features/autoleveling/autoleveling-cast-outcome.ts | 25 | `FAILURES` | same lines | 5 |
| mobile:components/autoleveling/ConditionList.tsx | new | | condition editor (none exists today) | 6 |
| mobile:components/autoleveling/CombatSection.tsx | 48-55, 175-200, 213 | `rowOptionsLine`, `GATE_LABEL` chips | condition editor, duration field, summaries | 6 |
| mobile:components/autoleveling/AutopilotHelp.tsx, docs/features/autopilot.md | | | help and docs | 6 |

Indexes (`.ai-context` / `.annotated`) are updated in the phase that touches each folder.

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by (phase, test) |
|---|---|---|---|---|
| C1 | RUNLOOP-01 | A cast queued just before a move | Movement backstop allows for the lag, no timeout pause | P3 engine lag test |
| C2 | RUNLOOP-03 | Cast never takes effect, or many buffs due at once | One in flight, capped, then suppressed | P3 test |
| C3 | RUNLOOP-04 | Mobile run paused by leaving the app while ticks arrive | Nothing sent until resumed | P5 test |
| C4 | RUNLOOP-06 | The new send path | It is part of Autopilot, stopped by the emergency stop | P3, P5 test |
| C5 | RUNLOOP-07 | Tick or affect message after Stop or emergency stop | Nothing sent | P3, P5 test |
| C6 | RUNLOOP-09 | Own recast arrives as remove then add | One send, no item re-arm | P3, P5 test |
| C7 | RUNLOOP-10 | Unknown enemy condition under "any of" | Neutral | P2, P5 table test |
| C8 | CMDTPL-01 | Duration recast of a command with a placeholder | Expanded or refused, never sent raw | P3, P5 test |
| C9 | SETTINGS-01 | Untouched row saved | No `conditionMatch`, `moreConditions` or `recastAtTicks` stored | P1, P5 test |
| C10 | SETTINGS-03 | Setting edited during a run | Takes effect at the same point other row edits do | P3 test |
| C11 | SETTINGS-04 | Editor, cloud load, file import | All pass `normalizeRowOptions` | P1, P5 test per route |
| C12 | SETTINGS-07 | Recast mode switched | Conditions survive; only `recastAtTicks` is dropped outside affect mode | P1, P5 test |
| C13 | CLOUDSYNC-04 | A reader that does not know the new fields | Keeps them on save; enforces the first condition of each kind | P1 round-trip test; deploy order in Risks |
| C14 | CONNLIFE-02 | Disconnect with durations and suppressions held | Both cleared | P3, P5 test |
| C15 | PORT-01 | Mobile tick and affect events | The app emits them from real messages | P5 test, P6 device run |
| C16 | TH-01, TH-02, TH-03, TH-04, TH-05 | Condition list in the web wizard | Themed controls, states and scrollbar, follows high contrast | P4 screenshots |
| C17 | OVERLAY-01 | Rows grow the wizard step | Last control reachable at the smallest size | P4 screenshot |
| C18 | TESTENV-01 | Browser and emulator checks | Dev origins only | P4, P6 |
| E1 | - | Permanent affect (negative duration) | Never due | P3, P5 test |
| E2 | - | Added with duration 0, or N above the full duration | At most one attempt per tick, no loop | P3 test |
| E3 | - | Several entries for one affect name | Highest duration used | P3 test |
| E4 | - | "Already protected / shifted / airborne / flying" | No retry, suppressed until removed, one line | P3, P5 test |
| E5 | - | "You can't concentrate enough" mid-fight | Not retried within the tick | P3 test |
| E6 | - | Each combat setting, with and without an item action | As in "Behaviour" | P3, P5 table test |
| E7 | - | Due while resting | Cast after waking, not while asleep | P3 test |
| E8 | - | Due while paused | Nothing; checked on resume | P3 test |
| E9 | - | Existing rows with no new fields | Same sends as before | P2, P3 existing tests unchanged and green |
| E10 | - | Invalid stored values: NaN, negative, over 999, unknown kind, more than 8 | Dropped, row kept | P1, P5 test |
| E11 | - | Held near level-up | Duration recast respects it | P3 test |
| E12 | - | Removing the first condition of a kind in the editor | The next one takes its slot | P4, P6 test |
| E13 | - | Affect dropped mid-fight on a duration row set to *any time* | Cast without waiting for the fight to end | P3 test |
| E14 | - | Row set to only riding while on foot, or only walking while mounted | Not sent; its cooldown and once-per-X are not used up | P8, P9 test |
| E15 | - | No riding flag seen yet, or the connection dropped | Unknown: never blocks, and the old value is forgotten | P8, P9 test |
| E16 | - | The mount is lost mid-fight | The next pass of the fight loop uses the new flag | P8, P9 test |

Classifiers not applicable:

| Id | Reason |
|---|---|
| RUNLOOP-02, RUNLOOP-05 | No new wait or timer: checks hang off existing events and loop points |
| RUNLOOP-08 | No typed-input control |
| SETTINGS-02, SETTINGS-05, SETTINGS-06 | No default comparison, migration or seeded list is added |
| CLOUDSYNC-01, CLOUDSYNC-02, CLOUDSYNC-03 | No new record kind, sync flow or server-owned id (`buff` and `fight` rows are not field-validated by the server) |
| CONNLIFE-01, CONNLIFE-03 | No socket or per-connection store change |
| EVENTBUS-01, EVENTBUS-02 | The engine's existing keyed subscriptions are used |
| PORT-02, PORT-03 | No storage or identity behaviour changes |
| OVERLAY-02, INSET-01, INSET-02 | No portal, screen-edge control or rail |
| TESTENV-02 | No certificate or capture fixtures |

## Verification toolbox

Web (`C:/Projects/ShatteredArchive`): `pnpm typecheck` · `pnpm lint` · `pnpm --filter game-client test` · `pnpm --filter game-client build`
· `pnpm test:coverage` (final) · `node scripts/check-doc-impact.mjs <item folder>`. Screenshots with `Shattered-AI/tools/browser-test`
against the local dev stack; do not background vite; a container rebuild needs the owner's OK.

Mobile (`C:/Projects/shatteredarchive-mobile/dsl-client`): `pnpm --dir <path> test` · `lint` · `exec tsc --noEmit`. Device checks follow
`docs/claude/emulator-testing.md` (`emulator-5554`, `tools/mobile-test/session.mjs`).

No server endpoint changes, so no API checks.

## Phases

### [x] Phase 1 — Web: row fields, validation and config carry (no behaviour)
Goal:        rows can hold the new fields, which survive save, load, import and a mode switch, and reach the run config.
Depends on:  the emergency stop plan being complete
Workflow:    none

Work
- [x] 1.1 `autoleveling-types.ts`: condition types and fields.
- [x] 1.2 `autoleveling-user-data.ts`: row fields; `normalizeRowOptions` validates `moreConditions`, `conditionMatch`, `recastAtTicks`.
- [x] 1.3 `autoleveling-wizard-config.ts`: carry them; absent stays absent.
- [x] 1.4 `autoleveling-class-defaults.ts:60`: `recastAtTicks` removed outside affect mode.
- [x] 1.5 Tests: row-options, wizard-config and class-defaults test files (C9, C11, C12, C13, E10).
- [x] 1.6 Docs and indexes: `features/autoleveling` entries. No user-visible effect.

Sign-off
- [x] 1.S Exit gate verified and recorded in test-results.md (2026-11-29): build · typecheck · lint · all game-client tests · coverage ·
      doc-impact 0 unresolved

State on exit: fields stored and carried; the engine ignores them.

### [x] Phase 2 — Web: condition lists with all and any
Goal:        the engine evaluates the whole condition list in the chosen mode.
Depends on:  Phase 1
Workflow:    W1

Work
- [x] 2.1 `autoleveling-conditions.ts` (new).
- [x] 2.2 Engine: `execAction` and `gatesHold` use it; `recheckBuffs` includes rows with any condition.
- [x] 2.3 Tests: `autoleveling-conditions.test.ts` (table over true, false, unknown for both modes, C7); gates tests for `moreConditions`;
      existing gate tests unchanged (E9).
- [x] 2.4 Docs and indexes: entries. Player docs land with the editor in Phase 4.

Sign-off
- [x] 2.S Exit gate verified and recorded in test-results.md (2026-11-29): build · typecheck · lint · all game-client tests · coverage ·
      doc-impact 0 unresolved · W1 After matches

State on exit: lists work from stored data; no editor yet.

### [x] Phase 3 — Web: durations and early recast
Goal:        an affect-gated row with `atTicks` is recast as described in "Behaviour".
Depends on:  Phase 2
Workflow:    W2

Work
- [x] 3.1 `autoleveling-affect-ticks.ts` (new) replaces the `activeAffects` set; cleared on connection close.
- [x] 3.2 Due check in `case 'if_affect_missing'`, with `wanted` using it; per-tick attempt record and suppression set.
- [x] 3.3 Checkpoints: before a movement step, and on `game:tick` while fighting, between laps or waiting in sightsee; none while resting
      or paused.
- [x] 3.4 `onCriticalBuffDropped` and the drop path: a duration row whose combat setting allows it is cast mid-fight.
- [x] 3.5 `autoleveling-cast-outcome.ts`: `already-up` for the four refusal lines.
- [x] 3.6 Tests: `autoleveling-affect-ticks.test.ts` (E1, E3, C14); `autoleveling-engine.duration.test.ts` (C1, C2, C4, C5, C6, C8, C10,
      E2, E4, E5, E6, E7, E8, E11, E13); existing re-arm and engine tests unchanged (E9).
- [x] 3.7 Docs and indexes: entries. Player docs in Phase 4.

Sign-off
- [x] 3.S Exit gate verified and recorded in test-results.md (2026-11-29): build · typecheck · lint · all game-client tests · coverage ·
      doc-impact 0 unresolved · W2 After matches

State on exit: works from stored data; no editor yet.

### [x] Phase 4 — Web: editor, review, help and docs
Goal:        a player can set the duration and chain conditions in the wizard.
Depends on:  Phase 3
Workflow:    none

Work
- [x] 4.1 `components/wizard/ConditionList.tsx` (new): rows of conditions, "add condition", remove, "all of / any of" when there are two
      or more.
- [x] 4.2 `CombatStep.tsx`: replace the two single controls on buff and fight rows; under "affect drops" add "recast at [ ] ticks left"
      (empty = when it drops).
- [x] 4.3 `autoleveling-row-text.ts`, `ReviewStep.tsx`: summaries.
- [x] 4.4 Tests: `ConditionList.test.tsx` (E12), CombatStep tests (add, remove, mode, duration, switch of recast mode), review test.
- [x] 4.5 UI check: `phase-04_conditions.png`, `phase-04_duration.png`, `phase-04_smallest-size.png`, `phase-04_high-contrast.png`
      (C16, C17, C18).
- [x] 4.6 Docs and indexes: `docs/game/autopilot.md`, `CombatHelp.tsx`, doc-impact rows, indexes.

Sign-off
- [x] 4.S Exit gate verified and recorded in test-results.md (2026-11-29): build · typecheck · lint · all game-client tests · coverage · UI
      checks · doc-impact 0 unresolved

State on exit: the web feature is complete.

### [x] Phase 5 — Mobile: model and engine
Goal:        the mobile engine behaves as the web engine does for the new fields.
Depends on:  Phase 4
Workflow:    W1, W2

Work
- [x] 5.1 Types, user data, wizard config, class defaults: the Phase 1 changes.
- [x] 5.2 Conditions and affect-ticks modules; engine and cast-outcome: the Phase 2 and 3 changes.
- [x] 5.3 Tests: ports of the web cases into `__tests__/` (C3 to C9, C11, C12, C14, C15, E1, E4, E6, E10), including that
      `script-engine` emits `game:tick` and the affect events from sample messages.
- [x] 5.4 Docs and indexes: entries. Player docs in Phase 6.

Sign-off
- [x] 5.S Exit gate verified and recorded in test-results.md (2026-11-29): typecheck · lint · all mobile tests · coverage · doc-impact 0
      unresolved · W1 and W2 After match

State on exit: synced setups behave the same; the app has no editor for the new fields yet.

### [x] Phase 6 — Mobile: editor and docs
Goal:        a player can set the duration and chain conditions in the app.
Depends on:  Phase 5
Workflow:    none

Work
- [x] 6.1 `components/autoleveling/ConditionList.tsx` (new).
- [x] 6.2 `CombatSection.tsx`: the list on buff and fight rows, the duration field, `rowOptionsLine` without "a vitals gate".
- [x] 6.3 Tests: `combat-section-test.tsx` and a condition-list test (E12).
- [x] 6.4 UI check on `emulator-5554`: `phase-06_conditions.png`, `phase-06_duration.png`, with the keyboard open (C15, C18).
- [x] 6.5 Docs and indexes: `docs/features/autopilot.md`, `AutopilotHelp.tsx`, indexes.

Sign-off
- [x] 6.S Exit gate verified and recorded in test-results.md (2026-11-29): typecheck · lint · all mobile tests · coverage · device checks ·
      doc-impact 0 unresolved

State on exit: complete on both clients.

### [x] Phase 7 — Full verification and showcase
Goal:        both clients pass their full checks with coverage, and the final screenshots exist.
Depends on:  Phase 6
Workflow:    none

Work
- [x] 7.1 Web: typecheck, lint, build, `pnpm test:coverage`.
- [x] 7.2 Mobile: typecheck, lint, all tests with coverage.
- [x] 7.3 Tests: none new, this phase runs the suites.
- [x] 7.4 UI check: `showcase_01_web-conditions.png`, `showcase_02_web-duration.png`, `showcase_03_mobile-conditions.png`.
- [x] 7.5 Docs and indexes: diagrams moved into the developer docs.

Sign-off
- [x] 7.S Exit gate verified and recorded in test-results.md (2026-11-29): build · typecheck · lint · all tests · coverage · UI checks ·
      doc-impact 0 unresolved

State on exit: ready for the owner's own testing.

### [x] Phase 8 — Web: riding setting on attack rows
Goal:        an attack row can be All, Only riding or Only walking, decided from the game's riding flag when it is about to be sent.
Depends on:  Phase 7
Workflow:    none (one more gate beside the combat setting)

Work
- [x] 8.1 `autoleveling-types.ts`, `-user-data.ts`, `-wizard-config.ts`: `ridingState?: 'riding' | 'walking'` (absent = all), validated and carried.
- [x] 8.2 Engine: keep `is_riding` from `game:char-data`, gate `execAction` and `gatesHold` on it, forget it on disconnect.
- [x] 8.3 `CombatStep.tsx`: the three-way control on attack rows; `autoleveling-row-text.ts` words it for Review; `CombatHelp.tsx`.
- [x] 8.4 Tests: field round trip and bad values (E10), engine gate (E14, E15, E16), editor, row text, help.
- [x] 8.5 UI check: `phase-08_web-riding.png` on the local container.
- [x] 8.6 Docs and indexes: `docs/game/autopilot.md`, folder notes.

Sign-off
- [x] 8.S Exit gate verified and recorded in test-results.md (2026-11-29): build · typecheck · lint · all game-client tests · coverage · doc-impact 0 unresolved

State on exit: the web client has the setting.

### [x] Phase 9 — Mobile: riding setting on attack rows
Goal:        the same setting and behaviour in the app.
Depends on:  Phase 8
Workflow:    none

Work
- [x] 9.1 Model, config, engine and row text as in Phase 8; confirm the app delivers `is_riding` to the engine (PORT-01).
- [x] 9.2 `CombatSection.tsx`: the control on attack rows; `AutopilotHelp.tsx`.
- [x] 9.3 Tests: as Phase 8, ported.
- [x] 9.4 Docs and indexes: mobile `docs/features/autopilot.md`.
- [x] 9.5 UI check on `emulator-5554`: `phase-09_mobile-riding.png` (amended: see A9).
- [x] 9.6 Attack-row typing bug fixed (amended: see A10).

Sign-off
- [x] 9.S Exit gate verified and recorded in test-results.md (2026-11-29): typecheck · lint · all mobile tests · coverage · doc-impact 0 unresolved

State on exit: complete on both clients; waiting on the owner's testing.

## Risks and rollback

- **Older mobile apps.** A synced setup with extra conditions or a duration is run by an app without this work as if it had only the
  first condition of each kind and no duration: it can cast more often than set, and under "any of" less often. Ship the mobile release
  before relying on the new settings on a phone.
- **Refusal lines are only the four seen in the logs.** Another buff that refuses an early recast is retried up to the cap once, then
  suppressed until it drops, with one line.
- **The 10th percentile window at 0 is 6 s.** A buff that drops early is still recast, but after it fell. Setting 1 gives a full tick of
  margin; the help says so.
- **Whether a spell can be cast mid-fight** differs by spell. A refused one waits for the next tick.
- **A recast you type by hand** on a buff with an in-combat item action can still trigger that item, because the removal arrives first.
  This predates the work and is unchanged.
- Spell mana and lag now spent earlier and more often when a duration is set.
- Rollback: revert the commits; the new row fields are ignored by older code. No server change or data migration.

## Plan amendments

- **A1** (2026-11-29, Phase 1, minor). *Depends on: the emergency stop plan being complete.* That item's code is written and in the
  working tree (uncommitted); what is open on it is a keyboard-open emulator capture, a whole-repository coverage run and the owner's
  sign-off. None of those changes the engines this plan edits, so work starts. The only drift in the files read for Phase 1 and the
  web engine since `a2d812d` is that item's `starting` / `emergencyStop()` (23 lines in the engine). Consequence: both items' changes
  sit together in `autoleveling-engine.ts`, its `.annotated` and `docs/game/autopilot.md` until committed.
- **A2** (2026-11-29, Phase 1, minor). The condition-chain and duration tests of step 1.5 are in a new
  `autoleveling-condition-fields.test.ts` instead of being spread over the wizard-config and class-defaults test files;
  `autoleveling-row-options.test.ts` only has its full-field row extended.
- **A3** (2026-11-29, Phase 3, significant, approved by user 2026-11-29). Original ("Behaviour"): after retries are used up, a buff "is
  not tried again until that affect has been removed". That reads as never again for a buff that is not up (three fizzles in a row).
  New, the owner's choice: for a **missing** buff, giving up stops only the tick, step, removal and resume checks; the lap-start and
  after-fight checks still cast it, as for a row without a duration (they also ignore "tried this tick" for a missing buff). For a buff
  that is **up**, the original rule stands for every check. Corrected W2 After diagram:

```mermaid
flowchart TD
  K["NEW before a step, on a tick or removal or resume when fighting or waiting, lap start, fight ended"] --> R{"NEW resting or paused"}
  R -->|"yes"| N["Nothing"]
  R -->|"no"| D{"NEW affect absent or ticks left at or below N"}
  D -->|"no"| N
  D -->|"yes"| X{"NEW tried this tick or suppressed, except a missing buff at lap start or fight end"}
  X -->|"yes"| N
  X -->|"no"| G{"Combat setting and conditions hold"}
  G -->|"no"| N
  G -->|"yes"| F{"NEW fighting and has item action"}
  F -->|"yes"| U["Use item"]
  F -->|"no"| C["Cast and confirm"]
```

- **A4** (2026-11-29, Phase 3, minor). Details the plan did not settle: (a) an "already ..." refusal ends **any** cast without a retry,
  rows without a duration included, since a retry can only be refused again; (b) a duration row reads the game's answer even with retry
  switched off, so a refusal is seen; (c) an item that gets silence is used once and then held, with one line; (d) a full affect list that
  no longer shows a held affect lifts the hold (a removal that was never reported); (e) a negative duration outranks any positive one for
  the same name, so a permanent source keeps an affect from being "due"; (f) a Resume is also a check (E8, "checked on resume").
  The four refusal lines were re-read in the game-server logs and are exact.
- **A5** (2026-11-29, Phase 4, minor). Plan: removing or adding follows the slot rules. Added: while the step is open the editor shows
  the rows in the order the player built them, because storage order made a row jump when its subject changed. Storage is unchanged.
  The editor builds at most 9 conditions (one slot plus 8), so a change of subject can never push one out of storage.
- **A6** (2026-11-29, Phase 5, minor). Step 6.2's "`rowOptionsLine` without a vitals gate" was done in Phase 5: the shared row text now
  words HP and MP conditions itself, and the phase could not end green with both. The shared modules were copied from the web
  rather than re-typed; the engine was ported by applying the web changes as a patch.
- **A7** (2026-11-29, Phase 7, minor). Step 7.1: `pnpm test:coverage` runs out of its 8 GB heap, so the same command ran with 16 GB
  and passed (the script is unchanged). Doc impact is judged over this item's changed files, because the whole tree also holds other
  items' uncommitted work.
- **A8** (2026-11-29, after Phase 7, significant, requested by user 2026-11-29). New behaviour added to this item (owner: "add to that
  item"): "On combat skills, allow a toggle for 'only riding', 'only walking', 'all' and use the games check for riding before selecting
  the combat action". It is on attack rows only: buff rows and the opening command are unchanged. It applies on top of the condition
  chain, like the combat setting. Evidence for the flag (November logs, 53 files): `is_riding` was false at 93 of 96 "You can only
  charge when riding a mount." refusals and changes within 1 ms of the mount, dismount or thrown line. Phases 8 and 9.
- **A9** (2026-11-29, Phase 9, minor). Phase 9 listed no UI check; a changed screen needs one, so step 9.5 was added.
- **A10** (2026-11-29, Phase 9, significant, approved by user 2026-11-29). Found during 9.5: on the phone, an attack's command box lost focus
  after every letter, because the row was keyed by its command (`CombatSection.tsx`, already so in the committed code). Setting up
  `charge` and `kick` by typing was not possible. The row is now keyed by position, as on the web. Test in `combat-section-test.tsx`
  (failed before the fix); typed on the emulator afterwards.

## Progress log

- 2026-11-27: plan written.
- 2026-11-29: work started; item moved to `active/`. Baseline: lint red from another item's scripts, fixed with the owner's go.
- 2026-11-29: Phase 1 done: row fields, validation, config carry. 4464 tests. Deviations: A1, A2.
- 2026-11-29: Phase 2 done: condition chains in all-of and any-of modes. 4493 tests. W1 After matches.
- 2026-11-29: Phase 3 done: durations and early recast. 4564 tests. Deviations: A3 (owner), A4. W2 After matches as corrected.
- 2026-11-29: Phase 4 done: web editor, review, help, docs. 4585 tests, UI checked on the rebuilt local container. Deviation: A5.
- 2026-11-29: Phase 5 done: mobile model and engine. 3243 mobile tests. Deviation: A6.
- 2026-11-29: Phase 6 done: mobile editor, help, docs; early recast seen on the emulator against a fake server. 3256 mobile tests.
- 2026-11-29: Phase 7 done: full verification (web 8570 tests whole repo, mobile 3256), showcase shots, diagrams in docs. Deviation: A7. Waiting on the owner's testing and sign-off.
- 2026-11-29: classifiers PORT-05 and SETTINGS-08 approved and added. Owner: "not testing yet"; the item stays in active/.
- 2026-11-29: owner asked for a riding setting on combat skills; Phases 8 and 9 added (A8).
- 2026-11-29: Phase 8 done: riding setting on web attack rows. 4600 game-client tests; screenshot on the rebuilt local container.
- 2026-11-29: Phase 9 done: the same in the app, plus the typing fix (A10). 3272 app tests; seen on the emulator. Classifier SETTINGS-09
  approved and added. Waiting on the owner's testing and sign-off.
- 2026-11-29: note: the web engine file of this item gained one more change under `2026-11-29_simulacrum-mounts-and-riding-skills` (A8: the
  queued fight is run again after the pause that follows a move). The riding setting was run live there on phone and web.

- 2026-12-04: Signed off by the user on 2026-12-04 (testing complete for everything deployed). doc-impact 0 unresolved (ShatteredArchive and shatteredarchive-mobile).

## Plan sign-off
- [x] Every phase above is ticked (work, sign-off and heading boxes)
- [x] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved
- [x] The After diagrams are in the developer doc(s) (docs/game/autopilot.md, mobile docs/features/autopilot.md) and match the built behaviour
- [x] Owner sign-off recorded: Signed off by the user on 2026-12-04
