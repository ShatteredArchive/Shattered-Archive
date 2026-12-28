# Autopilot (auto-leveling): data, engine behavior and cloud sync

Developer notes for the autopilot wizard and engine in `apps/game-client/src/features/autoleveling/`. The first half covers what a player
can change and where it is stored (targets, overrides, cloud sync). From "Commands sent to the game" on, it covers how the engine sends,
gates, re-arms, pauses and waits, and where the class feed's timing comes from. The per-file context is also in the folder index
(`.annotated`). The page grows with the work items `2026-11-13_editable-autopilot-targets-synced` and
`2026-11-18_autopilot-live-test-findings`; sections for phases not yet built are marked.

## Where the data comes from

| Data | Source | Cached in |
|---|---|---|
| Areas (route, level range, `recommendedTargets`) | `GET /api/web/maps/autoleveling/areas[/slug]` (web-server proxy of the C# service) | IndexedDB `shatteredarchive-maps`, keys `autolevelingAreaIndex.v2`, `autolevelingArea.v2:<slug>`, 7-day soft TTL |
| Classes and their abilities (all 50 playable classes) | `GET /api/web/maps/autoleveling/classes` | IndexedDB key `autolevelingClasses.v2` |
| The player's own additions and edits | the browser only, plus the account cloud when saved | IndexedDB `shatteredarchive-autoleveling` / `userData` |

The web-server answers from the C# service and falls back to a bundled snapshot only when that call fails. The
fallback is never cached by browsers (`Cache-Control: no-store`), is announced once per process in the log, and is
visible in the `X-Maps-Source` header (`upstream` is the healthy value). Details: `docs/web-server.md`.

## Records the player owns

One `UserRecord` per item (`autoleveling-user-data.ts`): `id`, `kind`, optional `areaSlug` / `className`, `data`,
`updatedAt` (last writer wins). Eight kinds, listed in `SYNCED_RECORD_KINDS`:

| Kind | Holds |
|---|---|
| `target` | a custom kill target the player added for an area (`lookName`, `engageName`) |
| `targetOverride` | the player's personal edit of a PRE-LOADED area target (below) |
| `buff`, `fight` | the buff checklist per area, the fight commands per area and class |
| `path`, `pref`, `abilityTiming` | custom paths, remembered values (class, alignment, Rest, Weight, lap wait, unticked targets), learned per-ability cooldowns |
| `routeOverride` | the player's own route for an area, replacing its `dirs`: `{ dirs: [step, ...] }`; every step is validated like override text because it is sent to the game (the route editor; documented here only as far as the sync contract needs) |

`SYNCED_RECORD_KINDS` is a contract with the server's validator (`Server.Dsl/AgentApi/AutolevelUserRecords.cs`,
DSL repo): a kind the server does not list makes the whole Save to cloud fail with a 400. Add a kind in both.

## Overriding a pre-loaded target

The server's list is never modified. A player's correction is a `targetOverride` record:

- id `targetOverride:<areaSlug>:<key>`, so two devices editing the same target write the same record;
- `data` = `{ key, lookName?, engageName?, hidden? }` holding ONLY what differs from the server value;
- `key` is the normalized ORIGINAL room line (lowercase, whitespace collapsed): the match survives a re-ordered list but
  not a renamed room line.

Rules (all in the pure module `autoleveling-target-overrides.ts`, tested in its `.test.ts`):

- An edit that equals the server value is not stored; editing every field back to the default deletes the record
  (`setTargetOverride`). A server fix therefore still reaches every field the player left alone.
- An override whose key is no longer in the area's served list is kept, not applied, and reported as `unmatched`
  by `applyTargetOverrides`; it re-attaches if the key returns. Only the player deletes it
  (`deleteTargetOverride`).
- Reset to default (`resetTargetOverride`) removes the whole record: edit and hidden flag.
- Room line and keyword must be 1-200 characters with no `;`, line break or control character, because they end up in
  `kill {name}` and in the encounter match. `normalizeRecord` enforces this for records arriving from the cloud, the
  server enforces it for `targetOverride`, and the setters enforce it for the editor.

Custom targets: `updateCustomTarget` edits in place (same id); `removeCustomTarget` deletes the record. Before
2026-11-13 the wizard only dropped a removed custom target from its draft, so it reappeared the next time the area was
opened.

### The Targets step (editor)

`components/wizard/TargetsStep.tsx`, driven by `AutoLevelingWizard.tsx` and the draft in `useWizardDraft.ts`.

- On area selection the wizard fetches the served targets, the player's custom targets and the player's overrides, and
  seeds the draft with `applyTargetOverrides` (edited values, `overridden`, `hidden`, the server values kept as
  `defaultLookName` / `defaultEngageName`, `unmatchedOverrides`).
- A row is identified by `targetRowId`: `a:<key>` for a pre-loaded target, `c:<record id>` for the player's own. The room
  line is not an identity because an edit changes it.
- **Edit** (pre-loaded or own): inline room line and kill keyword. The step refuses empty text, over 200 characters,
  `;` or line breaks, and a room line another row (or a hidden row's original line) already uses, before asking the wizard
  to save. The wizard stores an override (`setTargetOverride`) or updates the custom record (`updateCustomTarget`) and
  returns a message if that fails; the editor stays open with it.
- **Hide / Restore** (pre-loaded only): persisted (`hidden: true` in the override). A hidden row is listed under "Hidden by
  you", is never enabled for the engine, and keeps any edit it had.
- **Reset to default**: `resetTargetOverride`, then the row is rebuilt from the server values (not merged).
- The checkbox is the per-run on/off and is not stored. `draftToConfig` hands the engine only enabled rows, with their
  current (possibly edited) room line and keyword (`autoleveling-wizard-config.ts`).
- **Edits that no longer match this area** lists `unmatchedOverrides`; the player deletes them (`deleteTargetOverride`).
- The blue (i) opens `TargetsHelp.tsx`, the end-user text for all of the above.

Tests: `TargetsStep.test.tsx` (the step alone), `useWizardDraft.test.ts`, `AutoLevelingWizard.targets.test.tsx` (the real
wizard on in-memory storage: edit/hide/reset/unmatched/re-attach/own targets/storage failure, closing and reopening), and
the override rules in `autoleveling-target-overrides.test.ts`.

## The Combat step: class list and pre-fill

`components/wizard/CombatStep.tsx`.

- The class picker lists every class in the served catalog (50 playable classes: 5 base, 45 reclasses, base first). If the
  catalog cannot be loaded the step says so and offers only the five-name `DSL_CLASSES_FALLBACK`; it never shows five
  classes silently.
- **Pre-fill** (`autoleveling-class-defaults.ts`): choosing a class fills the buffs and fight commands from the DSL data
  when the player has no saved set. Buffs are the `DEFAULT_BUFF_LABELS` entries (protection and damage: Sanctuary, Armor,
  Shield, Stone Skin, Bless, Frenzy, Haste, Giant Strength, Berserk) that the class has at the character's level, built from
  the log-verified `BUFF_CATALOG` so the command and the GMCP affect are exact. Fight commands are up to three offensive
  abilities at or below the level: the strongest spells and songs first (two, so a hybrid keeps room), then known combat
  skills in `COMBAT_SKILL_NAMES` order; a cooldown the engine already learned for that command is used, else 0. No known level
  means no cap.
- **A saved set always wins.** Buffs are saved per area, fight commands per area and class. The `*OrNull` readers
  (`getBuffOverlayOrNull`, `getFightOverlayOrNull`) tell "never saved" (`null`) from "saved empty" (`[]`); only `null` is
  pre-filled, so a list the player emptied stays empty. Rows already in the draft are never replaced. Pre-filled rows live
  in the draft and are written only when the player first edits one.
- One decision per area and class (`seededFor` ref): on mount for the remembered class, and in `onChangeClass` for a new
  pick (the newest pick wins; buffs follow the new class while none are saved). Unmounting or a newer pick discards a seed
  that is still loading.
- The ability picker's grouping and level tags (Skills, Spells, Songs, A to Z, `[L<n>]`) are built by `groupedAbilityOptions` in `features/autoleveling/abilityOptions.ts`; the Quest tool's travel-spell list (`components/quest/AbilityChecklist.tsx`) uses the same function, so the two always offer the same abilities.
- Known limit: about a quarter of the catalog's abilities carry no semantic group, so fighter skill picks lean on the
  known-skill list. The pre-fill is a starting point the player edits.
- **Buffs the class only gets later** are listed too, PAUSED (`BuffRow.disabled`) and with a warning in the buff card: the
  player can apply them another way (a potion, wand or staff) by changing the command and resuming. A buff the class never
  gets is not listed. The warning (`buffAbilityNote` in `CombatStep.tsx`) is computed at render from the catalog and the
  character's level, and only while the row's command is still the verified `cast` command; an unknown level or a command the
  player changed shows none. Paused buffs reach neither `steps.start.pre` nor `criticalBuffs` (`draftToConfig`).
- **Pause a fight command** (`FightRow.disabled`): the row stays in the list and in storage with its cooldown, gates and
  order, but `draftToConfig` leaves it out of `steps.fight.exec`, so the engine never sends it. Resume deletes the key, so a
  resumed row is stored exactly like one never paused. The flag lives in the `fight` record, so it syncs with Save to cloud
  (the server does not look inside a fight record's data). The Review step shows it as paused. Buffs have no pause yet.
- The blue (i) opens `CombatHelp.tsx`, the end-user text.

Tests: `autoleveling-class-defaults.test.ts` (rules), `CombatStep.prefill.test.tsx` (seeding, saved-wins, class pick and
race, list, notice, help), `autoleveling-user-data.test.ts` (the `OrNull` readers).

## Cloud sync

Manual, through the account modal's Save to cloud / Load from cloud (`useAccountModal.ts`, `cloudSync.ts`,
`/api/user-content/autoleveling`, whole-collection PUT, 1000 records at most). See `docs/game/user-account.md`.

- **Save** first reads the cloud copy and merges it into this device with `importRecords` (newest `updatedAt` per
  record wins), then uploads the union (`exportAll`). The server replaces the whole collection, so without that merge a
  device that never loaded (the phone, say) would wipe what another device saved (CLOUDSYNC-02). The merge adds and
  updates records; it never deletes: removing a record on one device does not remove it from the cloud.
- A failed or unauthenticated look-ahead stops the save, uploading nothing.
- If the union is over `AUTOLEVEL_MAX_RECORDS` (1000, the server's cap; learned cooldowns, buff and fight lists, custom
  targets and target edits all count) the save stops before any upload, saying so.
- **Load** merges the cloud records into this device the same way and reports how many were target edits.
- `importRecords` skips malformed records (`normalizeRecord`), so one bad record never blocks a load.
- Two devices editing the same target write the same record id; the newer edit wins as a whole record (not field by field).

## Commands sent to the game

Added 2026-11-18 for the live-test findings (`2026-11-18_autopilot-live-test-findings`, Phase 12).

Every command the engine sends goes through `outgoingText` in `autoleveling-engine.ts`, which calls `expandCommand` and `findUnresolvedPlaceholder`
(`autoleveling-command-text.ts`). Before this, only the initiation command was expanded, so a fight row such as `cast 'fog' {name}` reached the game
literally (30 times on 2026-11-14), and the seeded `quaff <potion>` reached it 23 times.

- `{name}`, `{target}` and `{keyword}` are filled with the keyword of the creature being engaged or fought (`engagedKeyword`, set when an engage
  attempt starts and cleared when the fight ends). With no target the placeholder and the space before it are removed (`cast 'dark heal' {name}` is
  sent as `cast 'dark heal'`). The keyword is inserted verbatim.
- A command that still holds `{word}` or `<words>` after that is **not sent**. The terminal shows one line per command per run
  (`not sent: "quaff <potion>" still has <potion> to fill in`) and the run continues. A DSL colour code such as `{R` has no closing brace and is
  never mistaken for a placeholder.
- The buff catalog no longer seeds `quaff <potion>` as the in-combat command; the box shows a hint and stays empty until the player types a real item.
- Never pre-filled for any class: `fog` and `dispel fog`. The buff pre-fill and the fight pre-fill each enforce their own list
  (`NEVER_DEFAULT_BUFFS`, `NEVER_DEFAULT_FIGHTS` in `autoleveling-class-defaults.ts`); the manual ability picker still offers them.

Tests: `autoleveling-command-text.test.ts`, the `commands reach the game as real commands` block in `autoleveling-engine.test.ts`,
`autoleveling-class-defaults.test.ts`.

## Row options: combat state, enemy condition, retry

Added 2026-11-18 (Phase 13 of the live-test findings; the engine and the controls follow in Phases 14-18). A buff row or a fight row can carry:

| Field | Values | Meaning |
|---|---|---|
| `combatState` | `in`, `out`, absent | send only while fighting, only while not fighting, or either (the engine decides from GMCP `is_fighting`, whatever the game would answer) |
| `ridingState` (fight rows) | `riding`, `walking`, absent | send only while mounted, only on foot, or either (from GMCP `is_riding`) |
| `enemyGate` | `{ op: 'above' | 'below', band }`, band one of 0, 15, 30, 50, 75, 90, 100 | the enemy's condition phrase compared by the floor of its band; never blocks while no condition line has been seen |
| `retryUntilSet` (buffs) | `false` or absent | only `false` is stored; absent means "retry until the affect shows" for an affect-gated row |
| `moreConditions` | up to 8 of `{ kind: 'vitals', stat, op, pct }` or `{ kind: 'enemy', op, band }`, or absent | conditions beyond the row's `vitalsGate` and `enemyGate`, which stay the first of their kind |
| `conditionMatch` | `any` or absent | `any` = one true condition is enough; absent = all must hold |
| `recastAtTicks` (affect buffs) | whole number 0..999, or absent | recast while the affect is up once this many ticks or fewer remain; absent = only once it drops |
| `lagSec` (every buff row) | number 0..60 (0 is real), or absent | the row's **delay**: seconds the game stays busy after this cast. Replaces the catalog's starting delay and anything measured; absent = the larger of those and what the engine learned (see "How long a cast waits for its answer") |

They are stored inside the existing `buff` and `fight` records, so no server change and no new record kind. A value that is not one of the known
ones is dropped from the row on import (`normalizeRowOptions`); the row and its other fields stay. Switching a buff's recast mode keeps all of
them (`buffRowForGate`) except `recastAtTicks`, which belongs to the affect mode. A build that predates `moreConditions`, `conditionMatch` and
`recastAtTicks` keeps them when it saves, enforces `vitalsGate` and `enemyGate` only, and recasts only once the affect drops. Tests:
`autoleveling-row-options.test.ts`, `autoleveling-condition-fields.test.ts`, `CombatStep.gates.test.tsx`.

## Gates: combat state and enemy condition

Added 2026-11-18 (Phase 14). The controls follow in Phase 18; until then only the catalog's Dark Heal carries them.

- **Combat state** (`combatState`): `out` sends only while GMCP `is_fighting` is false, `in` only while it is true. It is decided at the moment the
  command is about to be sent (`execAction`), not when it was queued, so a fight that starts while a buff waits out its settle drops an out-of-combat
  command. The engine enforces it whatever the game would answer (owner decision D3): the 2026-11-14 and 2026-11-18 logs hold no refusal line for a
  heal in combat. `send_every_ticks` still never fires in combat.
- **Riding state** (`ridingState`, added 2026-11-29, attack rows only): `riding` sends only while GMCP `char_data.is_riding` is true,
  `walking` only while it is false, decided at the moment of sending like the combat state, and on top of it and the condition chain. A skipped
  row does not use up its cooldown or its once-per-round or once-per-fight turn. Before the game has reported the flag, and after a dropped
  connection, nothing is blocked. The flag is dependable: in the November logs it was false at 93 of 96 "You can only charge when riding a
  mount." refusals and changed within a millisecond of the mount, dismount or thrown line. Buff rows and the opening command do not have the
  setting. Tests: `autoleveling-engine.riding.test.ts`.
- **Enemy condition** (`enemyGate`): GMCP carries no enemy health, so the engine reads the condition phrase the game prints each round
  (`autoleveling-enemy-condition.ts`: "has quite a few wounds", "looks pretty hurt", ...). The band of the last line is kept for the creature being
  fought only (its name must start the room line the encounter matched, so a pet's line is ignored), cleared when the fight ends and when the next
  starts. `below band` holds while the enemy's band floor is lower than the chosen one, `above` while it is higher. **No condition seen yet this
  fight never blocks**, as for the own-vitals gate.
- The seven bands are the stock base's (100, 90, 75, 50, 30, 15, 0 percent; "bleeding to death" shares the lowest). **DSL's own edges are not
  verified**, so the UI will say "about N%".
- **Condition chain** (`autoleveling-conditions.ts`, added 2026-11-29): the list is `vitalsGate`, then `enemyGate`, then `moreConditions`.
  *All of* (the default): any false condition blocks. *Any of* (`conditionMatch: 'any'`): one true condition is enough. An enemy condition with no
  condition line seen yet is unknown and neutral in both; a chain with nothing known allows the action. Combat state and once per round / fight are
  not part of the chain and always apply. `execAction` and the re-arm checks (`gatesHold`) go through the same two tests: combat state, then
  chain. Tests: `autoleveling-conditions.test.ts` (the true / false / unknown table).
- **Between fights**: the post-fight recheck (`recheckBuffs`) also runs plain `send` rows that carry a combat state or any condition, so a heal
  below some HP is asked again after every fight. An ungated every-round buff still waits for the next lap.

Is a row allowed to send:

```mermaid
flowchart TD
  A["Row about to send"] --> C{"Combat state allows"}
  C -->|"no"| S["Skip"]
  C -->|"yes"| L["List: vitals gate, enemy gate, more conditions"]
  L --> M{"Match mode"}
  M -->|"all of"| F{"Any condition false"}
  F -->|"yes"| S
  F -->|"no"| G["Send"]
  M -->|"any of"| T{"One true, or all unknown"}
  T -->|"yes"| G
  T -->|"no"| S
```
- **Catalog**: Dark Heal (`cast 'dark heal'`, out of combat, hp below 70% to start with, success line "a dark healing fills your body") is in
  `BUFF_CATALOG` but not in `DEFAULT_BUFF_LABELS`: the player adds it from the catalog.

Tests: `autoleveling-engine.gates.test.ts`, `autoleveling-enemy-condition.test.ts`, `autoleveling-class-defaults.test.ts`.

## Re-arming buffs and heals

Added 2026-11-18 (Phase 15). Live findings of 2026-11-14: a buff that failed was only tried again after the next kill, many affects dropping in one
tick (3 or more in 81 distinct seconds that day, 102 on 2026-11-18, up to 13 and 18 at once) sent their commands together behind the game's lag, and an
item buff (a potion) was only used when a row had a separate in-combat command.

- **One cast in flight** (`withCastLock` in `autoleveling-engine.ts`). The start-of-round and post-fight `if_affect_missing` actions, the reaction to a
  dropped affect (`onCriticalBuffDropped` to `enqueueRearm`) and a gated heal all go through `castUntilSet`. Drops wait in `rearmQueue`, different
  commands at least `SEND_GAP_MS` (1.5 s) apart; the same affect is queued once, and the recheck skips an affect whose re-arm is already pending.
- **How the engine learns the result** (`autoleveling-cast-outcome.ts`, only lines seen in the logs): the GMCP `add_affect` for the row's affect, or the
  ability's own success line (catalog `successLine`, Dark Heal: "A dark healing fills your body."), or a failure line: "You lost your concentration."
  (retry), "You can't concentrate enough." (no mana: not retried, one notice), "You aren't fighting anyone." (not retried), "You do not have that potion."
  (the item is gone: not retried, noted once, not used again this run), and the four "You are already ..." refusals of a recast (not retried). A
  failure line only counts inside the 3 s window after the engine's own send.
- **Retry** (`retryUntilSet` on the row, absent = on for an affect row; `retry: false` on the action = send once and go on, no waiting): up to
  `MAX_CAST_ATTEMPTS` = 3, `RETRY_GAP_MS` = 3 s apart (longer when the ability's learned cooldown is longer), silence counts as a failure only for a spell
  that has an affect or a success line to wait for, then one line "gave up on X after 3 tries". Before every attempt the cast is checked again: affect
  already back (a true-up), a gate no longer holding or the wrong combat state ends it quietly.
- **How long a cast waits for its answer** (2026-12-04): `CAST_WINDOW_MS` = 3 s **plus the lag the engine has already queued ahead of it**
  (`lagAllowanceMs` over `recentSends`, the same model the movement wait uses). The cast's own lag is not in the window: on an idle queue every buff is
  answered in about 0.2 s (416 logs, 21,685 casts); a lag only delays the command behind it. A flat 3 s counted a queued cast as missed and the
  retry went out as the first one landed, so the buff was cast twice (that day: 79 of 170 casts answered after 3 s, up to 9.5 s; 17 sent twice about 6 s
  apart). A command's lag (`commandLagMs`) is, in order: the buff row's **delay** (`lagSec`, wins outright, 0 included); else the largest of the buff
  catalog's starting delay (`BuffCatalogEntry.lagSec`), the learned cooldown and the server-measured lag; else unknown (the model assumes 1 s). It also
  sets the retry gap. Starting delays, measured from queued casts (answer(B) - answer(A) for casts sent together, minus 0.2 s): 3.1 s for most buffs
  (sanctuary, armor, bless, haste, pass door, detects, giant strength, self projection, dark essence, umbral ward, dark immunity, invisibility), 4.6 s for shield
  and stone skin, 6.1 s for frenzy and imbue. Tests: `autoleveling-engine.castwindow.test.ts`.
- **Item buffs** (`quaff`, `brandish`, `zap`, `recite`, `eat`, `drink`) are re-armed whenever the affect drops: in a fight with the row's in-combat command
  or the buff's own item command, out of a fight (only while a run is going) with the item command. A spell is not recast mid-fight and waits for the
  post-fight recheck as before (a row with a recast duration is the exception: its combat state decides, see "Recasting a buff before it runs out"). Silence is not a failure for an item (potions do not fizzle).
- **Heals** with a known success line (`BUFF_CATALOG`: Dark Heal) are confirmed and retried the same way, and cast again (at most `MAX_HEAL_REPEATS` = 5)
  while their HP gate still says the character is hurt.
- **Pause and stop**: a pause freezes the queue and the gaps (`sleepSliced`: paused time never counts); on resume each entry is checked again before it is
  sent. Stop clears the queue and ends any wait within a slice.
- The numbers (3 s window, 3 s gap, 1.5 s between commands, 3 tries, 5 heal casts) are constants at the top of the engine file, chosen from the logs:
  casts to a failure line are 68 of the casts on 2026-11-14 and 32 on 2026-11-18, the game's fight loop is 2.5 s.

Tests: `autoleveling-engine.rearm.test.ts` (fake timers), `autoleveling-cast-outcome.test.ts`.

## Recasting a buff before it runs out

Added 2026-11-29. An affect-gated buff row with `recastAtTicks` becomes an `if_affect_missing` action with `atTicks`, and is cast again while
the affect is still up.

- **Durations** (`autoleveling-affect-ticks.ts`): the engine keeps each active affect's ticks left. A full list (`game:affects-trueup`) replaces
  everything and keeps the longest of several entries per name; `add` keeps the longest; `remove` deletes; `game:tick` lowers positive values; a
  dropped connection clears. A negative or unreadable duration is permanent. *Due* = the affect is absent, or has 0 to `atTicks` left.
- **When it is checked**: at lap start and after a fight (as every affect row), before each movement step (confirmed before the character walks
  on), and on a tick, an affect removal or a resume while fighting, waiting between laps or waiting in sightsee mode. Never while paused, and never
  while resting: during a rest rule, or in a lap wait that follows rest commands.
- **What is sent**: the row's combat state decides (any time, only in combat, only out of combat), so a spell is cast mid-fight when it allows. In
  a fight the row's in-combat item action is used when it has one. The condition chain, once per round / fight and the near-level hold apply.
- **Confirming**: the game reports a recast of a live affect as removed and then added. The addition confirms the cast; while the cast is in
  flight the removal sets off nothing else.
- **Failures**: at most one attempt per tick (the 3 spaced tries count as one). A refusal ("You are already protected.", "... shifted out of
  phase.", "... airborne.", "... flying.") or running out of retries leaves the affect alone until the game removes it, with one terminal line; an
  item that gets no answer is used once. A buff that is **missing** is still cast at lap start and after fights, as for a row without a duration,
  but not again per tick or step. No mana is tried again on the next tick. With retry off, silence means one send per tick.
- "Already" refusals end any cast without a retry, for rows without a duration too.
- The rows are read from the live config at each check, as the after-fight recheck reads them.

```mermaid
flowchart TD
  K["Before a step, on a tick or removal or resume while fighting or waiting, lap start, fight ended"] --> R{"Resting or paused"}
  R -->|"yes"| N["Nothing"]
  R -->|"no"| D{"Affect absent or ticks left at or below N"}
  D -->|"no"| N
  D -->|"yes"| X{"Tried this tick or suppressed, except a missing buff at lap start or fight end"}
  X -->|"yes"| N
  X -->|"no"| G{"Combat state and conditions hold"}
  G -->|"no"| N
  G -->|"yes"| F{"Fighting and has an item action"}
  F -->|"yes"| U["Use item and confirm"]
  F -->|"no"| C["Cast and confirm"]
```

Tests: `autoleveling-affect-ticks.test.ts`, `autoleveling-engine.duration.test.ts`, `autoleveling-cast-outcome.test.ts`.

## A move can be reported before the room is read

The engine queues a fight when a creature's line arrives and runs the queue once the move is reported, then again after the pause that follows
a move (`flushInjected`, twice). The second run is needed because `room_data`, which marks the move as done, can arrive just before the room's
text: the Simulacrum sent it first until 2026-11-29, and DSL does so in about 6% of moves (131 of 2040 in the November logs). Without it the
character walked on and sent `kill` from the next room. Test: `autoleveling-engine.steps.test.ts`. The phone engine does not have the second
run; its own movement tracker reports later and the live run engaged correctly there.

## Slow route steps, the player's own commands, and a buff that is already up

Added 2026-11-25 after a review of the game-server logs of 2026-11-19..25.

- **Slow route steps** (`autoleveling-step-waits.ts`). A non-move step used to wait a fixed `lookSettleMs` (0.5 s). `heel` is answered 0.1-10.9 s
  later ("An unholy steed comes running in." / "gallops in.") and `ride st` 0.05-12.4 s later ("You mount an unholy steed."), so 16 of 99 mounts had a move
  sent first and the character walked on without its steed (a route that does `pull flinger`, `heel`, `ride st` after the flinger throws the rider off).
  Those two steps now wait for their own answer, up to 20 s. A `ride` that fails ("They're not here.", "You can't ride that.", "You can not ride anything
  while flying.") or is never answered **pauses the run** (Resume continues; the player fixes the mount first). A `heel` that fails ("No way! You are
  still fighting!") or is never answered is noted in the terminal and the route goes on; the `ride` after it has its own check. "Your already riding a
  mount!" and "You are already riding your pet..." count as done. Any other step keeps the fixed settle.
- **The player's own commands.** Every command that reaches the wire raises `shatteredarchive:command-sent`; the engine remembers what it sent itself and
  treats the rest as the player typing. A cast typed by hand (`c ...`, `cast ...`) holds the engine's next route step and its next buff check for about
  4 s (what casts cost in the logs), a typed `heel` or `ride` until the game answers; at most 20 s, one terminal line "waiting for your spell to finish"
  per 30 s. Looks, `who`, chat, kills never hold it. Fights are not held: the player may cast mid-fight. The wait runs before the buff's affect check, so a
  buff the player just cast by hand is seen as up and not cast again.
- **A buff that is already up.** After a fight the engine asks again about rows that carry a condition. A plain `cast 'shield'` row (no affect gate) with a
  condition was cast after every fight while the shield had 54 ticks left (61 times on 2026-11-24/25; every other buff 0 times, the logs show the cast
  was not waited for, so the row had no affect to check). The post-fight check now skips a plain send of a catalog buff while its GMCP affect shows, and
  says so once per run. A row gated on ticks is left alone (refreshing before the affect runs out is its purpose), and so is a heal.

Tests: `autoleveling-step-waits.test.ts`, `autoleveling-engine.steps.test.ts`.

## Pause and stop

Added 2026-11-18 (Phase 16). Before this, a movement that got no reply within the backstop, a fight that did not end, or a wait action that timed out set
the run state to `error` and ended the run ("timeouts during levelling are annoying", especially after several buffs in a row).

- **The movement backstop** was `idleTimeoutMs`, 1000 ms in the default config the wizard runs with, which is SHORTER than the movement tracker's own
  head-of-queue timeout (`HEAD_TIMEOUT_MS` = 1200 ms, `movement/movementTracker.ts`). A reply held up by the casts queued just before it ended the run.
  It is now `max(idleTimeoutMs, 4 x HEAD_TIMEOUT_MS)` plus `lagAllowanceMs` (`autoleveling-lag.ts`): the engine remembers every non-move, non-look command
  it sent (`recentSends`, with the learned cooldown or a 1 s default as its lag) and models them queued one behind the other, capped at 20 s. The tracker still
  reports an ordinary slow hop as a non-fatal failure at 1.2 s; this timer only fires when the tracker never answered at all. `idleTimeoutMs` itself is
  unchanged (it also sets the engage-attempt wait).
- **What pauses instead of stopping** (`pauseForTimeout`): that backstop, the fight-end backstop (10 minutes; after Resume the engine waits again while the
  fight is still on), and a `wait_text` / `wait_regex` / `wait_fighting` action that timed out (the action is skipped on Resume). The state is
  `paused` with `reason: 'timeout'` and a `message`; the terminal prints `paused: <what>. Press Resume when you are ready; Stop ends the run.`; the wizard
  header shows "Paused: <what>. Press Resume to continue." (`toRunStateText` in `AutoLevelingWizard.tsx`; the Combat help has a section "When autopilot
  pauses itself" for the player). Resume re-scans the room and carries on; a failed hop is treated as non-fatal.
- **Still ends the run**: Stop, a disabled mode, a missing route, a dropped connection, and any other error. A player who is already paused (or a flee pause) gets no second pause or line.
- **A dropped connection stops the run** (`onDisconnected`, on `game:remote-server:close`), running or paused: the terminal prints `connection lost: the run was stopped. Start it again once you are back in the game.` It is never resumed by itself, because a reconnect is a fresh login. The mobile engine behaves the same. Test: `autoleveling-engine.disconnect.test.ts`.
- **Copilot** receives `shatteredarchive:autopilot-need-help` `{ reason: 'timeout', message }` once per timeout pause (`autopilot-signals.ts`), as it does for
  `error`; a user pause or a flee pause is not a call for help. It still cannot send commands while the run is `running`.
- **The player's emergency stop** (typed `~~`, see `emergency-stop.md`) ends the run through `emergencyStop()`: unlike `stop()` it says
  nothing when there is no run, and a start still seeding its cooldowns returns without ever running. Autopilot is not started again by
  Resume automation.
- `pause(reason)` is `'user'` (the button) or `'flee'`; the paused state no longer claims a round, step or action index it did not have.

The quest bot does not use this handling: it waits for the game's answer to a sentinel and adds the queued lag to its reply waits (`autoleveling-queue.ts`, described in `quest-tool.md`). The Autopilot keeps the model above.

Tests: `autoleveling-engine.pause.test.ts`, `autoleveling-lag.test.ts`, `autopilot-signals.test.ts`, `autopilotLink.test.ts`, `AutoLevelingWizard.status.test.ts`, `components/wizard/CombatHelp.test.tsx`.

## Remembered values and the wait between laps

Added 2026-11-18 (Phase 17). Live findings of 2026-11-14: the Rest step, the Weight step and which targets were ticked were forgotten every time the
wizard was closed, and the wait between laps was a fixed 3 SECONDS in the wizard, so the next lap started before the
creatures had returned.

- **Rest, Weight, lap wait: one set for the character** (owner decision). They live in the existing global `pref:global` record next to the remembered class
  and alignment (`AutoLevelPrefs`: `rest { startOfRound, endOfRound, duringRound }`, `weight { atOrAbovePct, commands }`, `lapWaitMin`), so they follow the
  player through Save to cloud / Load from cloud with no server change (kind `pref` is accepted with any data). Only what differs from the default is stored
  (`autoleveling-step-prefs.ts`): defaults are an empty rest, 90 percent and no weight commands, 3 minutes. A draft that is all defaults stores nothing, and a
  value put back to its default is removed from the record.
- **Checked on the way in** (`normalizeStepPrefs`, used by `getPrefs` and `normalizeRecord`): a text over 500 characters, a non-string, a percent outside 1-100,
  a lap wait that is not a whole number of minutes from 1 to 60 and more than 20 rest rules are dropped to the default; the rest of the record stays.
- **When it is read and written**: `AutoLevelingWizard` loads the values when it opens (unless a run is on) and writes them 400 ms after the last change, and at
  once when the wizard closes or unmounts. Nothing is written for values that are as they were loaded. Unreadable storage gives the defaults and one fixed console warning.
- **Targets are remembered per area as the ones that were UNTICKED** (record `pref:targets:<areaSlug>`, kind `pref`, `data.deselected` = `targetRowId`s).
  Everything else is ticked, so a target the server adds later starts ticked; ticking the last one again deletes the record. An id that matches no row (the server renamed
  or removed the target) is kept in the record, not applied, and written back with the others (CLOUDSYNC-03). Hidden targets stay in their override record.
- **The wait between laps** is set in the Rest step in whole minutes (1-60, default 3) and becomes `roundLoopTimeMs` in every mode but sightsee (`lapWaitMs` in
  `autoleveling-wizard-config.ts`). The engine waits in one-second slices (`waitBetweenLaps` / `sleepSliced`): **Stop ends it within a second**, a pause freezes what is
  left and Resume carries on, and the terminal says "waiting 3:00 before the next lap, so the creatures can return". Configured `reset.wait` actions still replace it.
- Two devices that change `pref:global` independently (the class on one, the rest commands on the other): the newer `updatedAt` wins as a WHOLE record, as for
  every record kind; Save to cloud merges first, so the loser's edit is not merged field by field.

### The class and alignment per character (quest-tool item, Phase 4B)

- **Layers.** `pref:global` stays the user's default and is never rewritten by a character write or removed by the move. Over it, `pref:char:<characterKey>` (kind `pref`,
  key `<connectionId>::<lowercased name>`) holds only what that character chose that differs from the default (strict equality; deleted when nothing differs). Only
  `playerClass` and `playerAlignment` can be overridden; the Rest, Weight and lap-wait values stay the user's. `getPrefs(characterKey?)` reads the layers merged,
  `getCharacterPrefs(key)` the overlay alone, `setPrefs(patch, layer)` writes `{ kind: 'user' }` (default) or `{ kind: 'character', characterKey }`.
  `normalizeRecord` keeps only those two texts of a `pref:char:` record from the cloud or a file, and drops one with neither. The record is a `pref`, so Save to cloud
  needs no server change; it does carry the character name in its id.
- **What the wizard preselects** (`autolevelingClass.ts` `readWizardClass`, using `resolveClass` of `features/character/characterProfile.ts`): the character's own choice;
  else the class the game showed this session ("seen at login"); else the last known class (the profile, or the class the preferences held before they were per
  character); else the default class (Warrior), labelled "default, none known yet". `characterKeyOn(connectionId)` gives only a character of this connection.
- **The Combat step** shows "Class from: <source>." next to the select. When the character chose a class and the game shows another, one line says so and nothing changes.
  A pick (and an alignment) is saved for the character; with nobody in the game it is the user's default. "Use for all my characters" writes the default and drops
  the character's own value.
- **The defaults seam.** `defaultsFor(race, { abilities, offense, charLevel })` in `autoleveling-class-defaults.ts` is the one call the wizard makes for a class's default buffs
  and fight rows. The race (from the character profile) is accepted and unused today, so a race and class table can answer there later (a separate item).

Tests: `autoleveling-user-data.test.ts` (the layers), `autolevelingClass.test.ts`, `CombatStep.classSource.test.tsx`, `AutoLevelingWizard.classSource.test.tsx`.

Tests: `autoleveling-step-prefs.test.ts`, `AutoLevelingWizard.remembered.test.tsx`, `autoleveling-engine.lapwait.test.ts`, `autoleveling-wizard-config.test.ts`.

## The controls for the row options (Combat step)

Added 2026-11-18 (Phase 18); the condition list and the early recast 2026-11-29. On every buff card and every fight row, next to the fire limit
(`components/wizard/CombatStep.tsx`):

- **send**: *any time* / *only in combat* / *only out of combat* (`CombatStateControl`, field `combatState`; "any time" removes the field).
- **mount** (fight rows only): *all* / *only riding* / *only walking* (`RidingStateControl`, field `ridingState`; "all" removes the field).
- **+ add condition** (`ConditionList.tsx`): each row is a subject (HP, MP, Stamina, the enemy), below / above, and a percent or one of the seven
  condition phrases of `CONDITION_BANDS`, each shown with its percent as "about N%" (`bandLabel`). A new condition starts as HP below 50%.
  With two or more, **all of / any of** (`conditionMatch`; "all of" removes it, and so does dropping below two). The editor stores the first
  condition of each kind in `vitalsGate` / `enemyGate` and the rest in `moreConditions` (`splitConditions`), so removing the first of a kind
  moves the next one into its slot. It builds at most 9. While the step is open the rows stay in the order they were built; after a reload,
  and in the Review step, they read in storage order (the order does not change what is sent).
- **recast at [ ] ticks left** (affect-gated buffs only; `recastAtTicks`): empty = only once it drops, 0 is a real value, clamped to 0..999.
- **delay [ ] s** (every buff row; `lagSec`): seconds the game stays busy after the cast, 0..60 in tenths, 0 is a real value, emptied = absent. The empty box shows
  what the engine uses (the larger of the catalog's starting delay and the game-measured lag), or "auto" when nobody has measured it.
- **retry until the affect shows** (affect-gated buffs only; `retryUntilSet`): on by default, stored only as `false`. This is the "retry for affect" prompt the owner asked
  for; its wording is the owner's to review.
- A command that still has a `<placeholder>` or `{word}` to fill in (other than `{name}`) is flagged under its row ("autopilot will not send it until you replace
  that part"); the engine refuses to send it (see "Commands sent to the game").
- `updateBuff` / `updateFight` drop keys whose value is undefined, so a cleared option is absent from the stored row.
- The Review step lists the options in words (`describeRowOptions` in `autoleveling-row-text.ts`): "only out of combat", "only when HP is below 50%
  or MP is above 30%", "recast at 1 tick left", "no retry".
- End-user text: `CombatHelp.tsx` ("Only in or out of combat", "Only riding or only walking", "Conditions", "Recasting a buff before it drops", "If a cast fails").

Tests: `ConditionList.test.tsx`, `CombatStep.editors.test.tsx`, `CombatStep.options.test.tsx`, `autoleveling-row-text.test.ts`,
`CombatStep.gates.test.tsx`.

## Duration and lag in the class feed

Added 2026-11-19 (Phase 20). `GET /maps/autoleveling/classes` (C#: `AutoPilotAbility`, `AutoPilotClassCache`) now carries two optional numbers on every ability:

| Field | Meaning | Source |
|---|---|---|
| `durationTicks` | how long the affect lasts, in ticks (about 41 s each; 0 = under a tick) | `IAbility.DurationTicks`, the highest value ever seen in play (mined by `tools/archive-mcp/scripts/affect-durations.mjs`); 1,284 of 5,036 abilities |
| `lagMs` | how long the ability keeps the game busy with the next command (0 = no lag worth measuring) | `AbilityLagCache`, from the `--ability-lag` job (DSL repo, `docs/autopilot/ability-lag.md`); 468 of 5,036 on 2026-11-19 |

Both are **omitted when unknown** (C# `int?` with `NullValueHandling.Ignore`): the client never turns a missing field into 0 (`normalizeAbility`, `autoleveling-content-types.ts`). An older client
ignores them; a newer client against an older server sees none and keeps today's defaults. The class catalog cache key is now `autolevelingClasses.v3`, so a list cached before the fields existed is not
served. The web-server's bundled fallback (`apps/web-server/src/offline/autoleveling/classes.json`) is regenerated from the running C# service with
`AUTOLEVELING_CLASSES_URL=http://localhost:5000/maps/autoleveling/classes pnpm --filter game-client extract:autoleveling-classes` and carries the same fields (`mapsResponsePolicy.test.ts` fails if it does not).
Known limit: the web-server answers the upstream list with a 30-day `Cache-Control`, so a browser that already holds the list keeps it until that expires or the player reloads hard.

Tests: `autoleveling-ability-timing.test.ts`, `autoleveling-classes.test.ts` (the v3 key), `mapsResponsePolicy.test.ts` (snapshot); DSL `AutoPilotClassCacheTests` (fields present, omitted, 0 kept).

## Timing defaults from the class feed

Added 2026-11-19 (Phase 21). The two numbers of the class feed (see "Duration and lag in the class feed") feed the autopilot's timing:

- **A fight row starts with the ability's measured lag as its reuse time** (`cooldownSecFromLag`, seconds to a tenth; `defaultFightRows` and "add ability" in the Combat step). A cooldown the engine already learned for that command still wins
  over it (as before); an ability with no measurement starts at 0.
- **A tick-gated buff starts recasting one tick before its duration ends** (`refreshTicksFromDuration`: duration minus 1, never less than every tick; 0 = under a tick = every tick), when the class feed knows the duration; else
  today's `DEFAULT_REFRESH_TICKS` (6). Affect-gated buffs have no tick count and are unaffected.
- **Rows that are already saved are never rewritten** by any of this (it only applies to rows created from now on, and the pre-fill still only runs where nothing was ever saved).
- **In the engine the server lag is a floor** (`effectiveLagMs`: the largest of the configured, the learned and the server value): the reuse time of a `send_cooldown` command, the gap before a failed cast is tried again
  (at least 3 s, or the lag when that is longer) and the lag a send is remembered with, which makes the movement backstop wait behind it (see "Pause and stop"). The engine gets the value through `deps.getServerLagMs`;
  `useAbilityTimingIndex` reads the class catalog cached on this device (so it is unknown until the catalog is loaded, and when it cannot be read).
- Lag is looked up **by ability name** (`abilityNameFromCommand`: `cast 'frenzy' elf`, `c frenzy`, a bare `kick`); an abbreviation the player typed is simply unknown.

Tests: `autoleveling-lag.test.ts`, `autoleveling-timing-defaults.test.ts`, `autoleveling-engine.lag.test.ts`, `useAbilityTimingIndex.test.tsx`.

## Auto assist (the ride-along mode)

Added 2026-12-02 (work item `2026-12-02_autopilot-auto-assist-mode`). Run mode `auto_assist` (label "Auto assist", the "run as" buttons on the Start step) is for a
character riding along in somebody else's group: the leader walks and picks the fights, the game's group follow carries the character, and the engine only keeps
the buffs up and runs the fight rows. The same Buffs, Combat, Weight and target rows as Auto-level are used; nothing new is configured.

- **What runs** (`runAssist` in `autoleveling-engine.ts`): `steps.start` once (the start buffs, D-B: a bare buff with no recast rule is cast once, at run start),
  then one loop until Stop, in `ASSIST_POLL_MS` (500 ms) slices. Out of combat each pass runs the weight rule (`checkWeightGate`), and once per GMCP tick the buff
  recheck (`recheckBuffs`, label `assist.buffs`: the `if_affect_missing`, `send_every_ticks` and condition-gated rows). The run state step is `assist:idle`
  (written only when it changes; wizard and command bar say "Assisting — ready"). `assistWaiting` lets `checkDueNow` run the recast-duration checks while idle.
- **What is skipped**: the route (D-A: an area is still chosen and the route stays in the saved configuration, but the engine does not walk it and
  `start()` does not require a `trainingPath` in this mode), `rest.startOfRound`, the rest rules, `reset.endRound`, `rest.endOfRound` and the lap wait. Any other mode
  still refuses to start without a route.
- **Fights**: the engine never sends anything to join a fight; the game's own autoassist does that, and GMCP `is_fighting` is the only signal. When it is
  true and no engage of ours is running, `runAssistFight` locks encounters and runs `runFightSequence` (fight.pre, the exec loop, fight.post, the buff recheck,
  postFight, the room re-scan), the same code a fight we engaged runs. `{name}` in a row is dropped when there is no target keyword. A selected target seen
  while idle is engaged once, as in Auto-level; seen while already fighting (or the flag flipping before the engage is sent) it is only tracked, never given
  an initiation command (`tryDetectEncounter` and `flushInjected` guards, RUNLOOP-11 and RUNLOOP-13). A target match older than `ASSIST_MATCH_FRESH_MS`
  (15 s) is dropped at the start of an assist fight so an earlier fight's death line cannot end the new one.
- **A buff that does not land**: in Auto assist a row whose affect is still missing after a pass is held for `ASSIST_BUFF_HOLD_TICKS` (3) whole ticks
  (`assistHold`, affect key -> the tick it is tried again), so a buff that cannot be cast (no mana, not allowed here) is not sent again every tick (RUNLOOP-03).
  The hold is emptied at start and when the connection closes. A row with a recast duration (`atTicks`) is not held; it has its own rules.
- **How it ends**: Stop and the emergency stop end it and nothing is sent afterwards; a flee pauses it (D-C); a dropped connection stops it (`onDisconnected`);
  a pause freezes the loop and Resume re-scans and carries on, picking up edits made while paused. A Stop that ends a wait inside a fight is not reported as an error.
- **The stored mode** is `'auto_assist'` (D-D); a build that does not know it resets the saved mode to the default (SETTINGS-04, RUNLOOP-12).

Tests: `autoleveling-engine.assist.test.ts`, `autoleveling-engine.assist.fight.test.ts`, `autoleveling-engine.fightSequence.test.ts`, `autoleveling-storage.test.ts`,
`AutoLevelingWizard.assist.test.tsx`, `CommandInput.assist.test.tsx`, `AutoLevelingWizard.status.test.ts`, `components/wizard/ReviewStep.test.tsx`.

## Workflows

How each workflow behaves now (the "After" of the work items `2026-11-13_editable-autopilot-targets-synced` and `2026-11-18_autopilot-live-test-findings`; their plans keep the matching "Before"). A new or changed step in a later change starts from these diagrams. Labels marked NEW or CHANGED show what those two items introduced.

### Pre-loaded targets in the Targets step

```mermaid
flowchart TD
  A["Player picks an area"] --> B["Seed rows from the server target list"]
  B --> C["CHANGED: applyTargetOverrides merges the player's targetOverride records by normalized room line"]
  C --> D{"Row has an override?"}
  D -->|"edited"| E["NEW: row shows the edited room line and keyword with a badge for the server default"]
  D -->|"hidden"| F["NEW: row moves to the list Hidden by you, with Restore"]
  D -->|"no"| G["Row as served"]
  C --> H["NEW: overrides whose key no longer exists are listed as Edits no longer matching this area, kept, with Delete"]
  E --> I["NEW: Edit, Hide and Reset to default write or delete one targetOverride record"]
  F --> I
  G --> J["draftToConfig: hidden rows are left out, edited values are used"]
  E --> J
  J --> K["Engine attacks the ticked, visible targets"]
```

### Choosing a class and pre-filling its abilities

```mermaid
flowchart TD
  A["Wizard asks for the class list"] --> B{"C# reachable?"}
  B -->|"yes"| C["Served list of 50 classes"]
  B -->|"no"| D["CHANGED: snapshot of 50 classes, no-store, one warning, X-Maps-Source says offline"]
  C --> E["Player picks any class"]
  D --> E
  E --> F{"Saved set for this area and class?"}
  F -->|"yes"| G["The saved set always wins, even when the player emptied it"]
  F -->|"no"| H["NEW: seed buffs from the class abilities that match the buff catalog, and the three strongest fight abilities"]
  H --> I["NEW: seeded rows live in the draft and are saved only on the player's first edit"]
```

### Save to cloud and Load from cloud

```mermaid
sequenceDiagram
  participant D as Device
  participant S as Server /api/user-content/autoleveling
  D->>S: NEW - GET the cloud collection first
  S-->>D: records
  D->>D: NEW - merge, newest updatedAt wins per record, malformed records dropped
  D->>D: NEW - count against the 1000-record cap, stop with the server message if over
  D->>S: PUT the union
  S-->>D: 200, CHANGED - all 8 kinds accepted, an unknown kind answers 400 with the list
  D->>S: Load, GET again
  S-->>D: records
  D->>D: CHANGED - merge, message names the records and the target edits, then reload
```

### A timeout during a run

```mermaid
stateDiagram-v2
  [*] --> running
  running --> paused_timeout : CHANGED - backstop is the larger of idle and 4 x 1200 ms, plus queued-lag allowance
  paused_timeout --> running : NEW - Resume re-scans the room and carries on
  paused_timeout --> stopped : NEW - Stop
  running --> stopped : connection lost
  paused --> stopped : connection lost
  running --> paused : player pause or flee
  paused --> running : Resume
  running --> error : other errors only
  paused_timeout : paused with reason timeout and a message
  stopped : run ends
  note right of paused_timeout
    NEW - the status line says Paused plus what it waited for plus Press Resume to continue
    NEW - Copilot is told once per pause
  end note
```

### Casting a buff or heal and re-arming it

```mermaid
flowchart TD
  A["Affect drops or the round starts"] --> B["NEW: enqueue in the serial re-arm queue"]
  B --> C["NEW: one command expander: {name} filled or removed, a command with an unfilled placeholder is refused with one terminal line"]
  C --> D{"NEW: row gates"}
  D -->|"combat state or enemy condition not met"| X["Wait, nothing sent"]
  D -->|"met"| E["Send, then watch for the affect, a success line or a failure line"]
  E -->|"failed or no affect"| F["NEW: retry up to 3 times, spaced by the learned lag"]
  F --> E
  F -->|"still failing"| G["One terminal line says it gave up"]
  E -->|"affect shows"| H["Done"]
  C --> I["NEW: item buffs such as quaff, brandish and zap re-arm on any drop, in or out of a fight"]
```

### The lap loop and what the wizard remembers

```mermaid
flowchart TD
  A["Lap ends"] --> B["CHANGED: wait lapWaitMin, default 3 minutes, in 1 second slices so Stop and Pause answer at once"]
  B --> C["Next lap starts"]
  D["Player changes Rest, Weight, lap wait or unticks a target"] --> E["NEW: saved 400 ms later to pref:global and pref:targets per area"]
  F["Wizard opens"] --> G["NEW: values and unticked targets are loaded and applied"]
  E --> H["NEW: they travel with Save to cloud and Load from cloud"]
```

### Where ability timing comes from

```mermaid
flowchart LR
  A["NEW: ad hoc job --ability-lag reads the game-server logs"] --> B["NEW: ability-lag.json with the measured lag per ability"]
  B --> C["NEW: AbilityLagCache"]
  D["Class pages and the ability sync"] --> E["DurationTicks per ability"]
  C --> F["CHANGED: class feed adds lagMs and durationTicks, omitted when unknown"]
  E --> F
  F --> G["web-server snapshot and client types carry both fields"]
  G --> H["CHANGED: new fight rows start at the measured lag, tick buffs recast at duration minus one tick"]
  G --> I["NEW: the server lag is a floor for the engine's cooldown, retry gap and movement allowance"]
```

### The run loop, with Auto assist (2026-12-02)

```mermaid
flowchart TD
  A["start()"] --> B{"mode disabled, or no route outside auto_assist?"}
  B -->|yes| X["error, run not started"]
  B -->|no| M{"mode is auto_assist?"}
  M -->|no| C["rest.startOfRound then steps.start buffs, then the route loop"]
  M -->|yes| S["steps.start buffs once, no rest.startOfRound"]
  S --> L["assist loop, 500 ms slices, runs until Stop"]
  L --> P{"paused or stopped?"}
  P -->|stopped| H["stop"]
  P -->|paused| L
  L --> Q{"fight on and none being run?"}
  Q -->|yes| FS["runAssistFight then runFightSequence"]
  FS --> L
  L --> Wt["weight gate when out of combat"]
  L --> Bf["on each GMCP tick, recheck the gated buffs, held 3 ticks after a failed cast"]
  Wt --> L
  Bf --> L
```

### How a fight is entered, with Auto assist (2026-12-02)

```mermaid
flowchart TD
  T["terminal text matches a target's lookName"] --> D{"auto_assist and already fighting?"}
  D -->|yes| N["record the match only, no engage"]
  D -->|no| I["injectEncounter locks and queues __engage_target"]
  I --> F["flushInjected"]
  F --> E{"auto_assist and fighting by now?"}
  E -->|yes| R["runFightSequence, the steps shared by every fight"]
  E -->|no| EN["engageTarget"] --> G{"fighting?"}
  G -->|no| U["unlock"]
  G -->|yes| R
  A["assist loop sees isFighting true with nothing running"] --> L["lock encounters, keep a target match seen within 15 s, else clear it"]
  L --> R
```

## Worlds: the DSL and the Simulacrum

The catalog (areas, one area's route and targets, classes) exists for two worlds, and a client is pointed at one of them when it is built, never at run time.

- **The DSL world** is what this page described above: `GET /maps/autoleveling/areas`, `/areas/{slug}` and `/classes`, projected from the DSL's own area data. It is unchanged.
- **The Simulacrum** (the owner's own experimental MUD, merc-mud) has a catalog of its own under `/maps/autoleveling/sandbox/areas`, `.../areas/{slug}` and `.../classes`, with the same shapes. It is **local only**: the controller is `Server.Web.Public/Controllers/Copilot/SandboxAutopilotController.cs`, which the csproj leaves out of every build except `CopilotLocal=true` (the local deploy), and the production verifier fails a build or compose that holds its name, its folder variable `SANDBOX_AUTOPILOT_DIR` or its route. With the variable unset or the folder missing, the three answers are an empty list and 404, never an error.

```mermaid
flowchart LR
  AREA["merc-mud/2.4/area/*.are (area.lst)"] --> GEN["Server.Jobs --simulacrum-autopilot"]
  SKILLS["merc-mud/2.4/src/const.c skill_table, magic.c"] --> GEN
  GEN --> DATA["Server/Data/simulacrum-autopilot: areas.json, areas/slug.json, classes.json"]
  DATA --> SERVE["SimulacrumCatalogFolder (Server.Dsl)"]
  SERVE --> CTRL["SandboxAutopilotController (CopilotLocal build only)"]
  CTRL --> APP["Phone: /maps/autoleveling/sandbox/*"]
```

**The generated catalog.** `dotnet run --project Server/Server.Jobs -- --simulacrum-autopilot` (`--dry-run` prints, `--check` exits 1 when the committed folder differs from a fresh run) reads the game's real area files and writes, per area that qualifies: a slug, the level range of its credits line, the start room, a closed route (every room that holds a target is visited and the walk comes back, closed doors opened once, locked doors never used, one-way regions handled by walking the region with the most targets), and the targets (the room line a `look` shows, the shortest kill keyword no other target in that room shares, the level). An area it cannot make a deterministic route or an unambiguous keyword list for is left out and the run says which mobile and room. Today 28 areas qualify, covering levels 1 to 51. A room an ordinary character cannot walk into (water that needs a boat, air, another class's guild, a private or reserved room) is never part of a route, and the walk was proved against the live game (see "Test characters on the Simulacrum"). The four classes (mage, cleric, thief, warrior) carry what the game's own skill table teaches at each level; an attack spell is one whose function really calls `damage(`, a buff is a spell that helps the caster or an ally, and an ability's lag is the game's beats at four pulses to the second.

**Classes differ per world** (4 here, 48 on the DSL), so a client's class picker follows the catalog it was given and assumes no list. The phone reads the world and the server it is bundled for from `EXPO_PUBLIC_AUTOPILOT_WORLD` and `EXPO_PUBLIC_AUTOPILOT_API` (see `docs/features/autopilot.md` in the mobile repo).

## Test characters on the Simulacrum

A real run of the phone's autopilot against the Simulacrum needs characters of the four classes at more than one level. `merc-mud/scripts/simulacrum-test-characters.mjs` makes eight throwaway ones (two per class, one near level 8 and one near 35; placeholder names beginning `Zzap`), each standing in the start room of a generated training area:

| Class | Level 8 | Level 35 |
|-------|---------|----------|
| mage | haon-dor | nirvana |
| cleric | haon-dor | nirvana |
| thief | smurfville | mega-city-one |
| warrior | fire-field | mega-city-one |

The warriors also get `riding`, `charge`, `spear` and `polearm`. Horses, a spear and a lance are in the stable west of Fire Field's Smoldering
Field (`merc-mud` `2.4/area/stable.are`), which is where the level 8 warrior wakes up.

Each is created through the game's own prompts on the loopback connection, then raised by editing its own player file while it is logged out (level, hit points, mana, movement, armour, the skills and spells its class has at that level from the generated catalog, and the room it wakes up in). The script never uses an immortal's password, writes only the player directory and the git-ignored `scripts/private` file that holds the random passwords, and never touches a player file it holds no password for. Running it again does not duplicate; `--verify-only` logs each character in and checks its level, class, vitals, abilities and room; `--remove --yes` deletes them and their passwords (only with the owner's word).

`merc-mud/scripts/simulacrum-walk-routes.mjs` is the check that the generated routes agree with the live game: it walks each area's route with one of those characters and reports, per area, whether every step moved (a room message and no refusal), whether the walk ended where it began and how many of the area's targets were met on the way.
