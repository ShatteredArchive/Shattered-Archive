# Scope: Recast a buff at a chosen remaining duration, and chain several conditions on an ability

Item: item.md · Type: proposal · Date: 2026-11-27
Scoped against: ShatteredArchive `release/dev` @ `a2d812d`; shatteredarchive-mobile `main` @ `206e63f`
Data classification of this work: personal (rules: `docs/standards/data-classification.md`, **DRAFT**)

Paths starting `web:` are under `ShatteredArchive/apps/game-client/src/`; `mobile:` under `shatteredarchive-mobile/dsl-client/`.

## What the work is

Two additions to Autopilot's combat setup: recast a buff when its remaining duration reaches a chosen number of ticks (for example 0)
instead of only after it drops, and an "add condition" control that chains several conditions on one ability.

## How it works today

- A buff row recasts when the affect is missing, every N ticks, or every round (`web:features/autoleveling/autoleveling-wizard-config.ts:105-126`).
- Autopilot keeps only affect **names** (`web:features/autoleveling/autoleveling-engine.ts:1166-1207`), though the game's affect data has a
  duration `d` (`types/types-global/src/gmcp-types/affect-data.ts`).
- The web affects panel already counts `d` down on each game tick, and notes an affect stays listed at `d = 0` until the server removes it
  (`web:hooks/useAffectsBlock.ts:50-51,145-148`).
- Buffs are checked at the top of each lap and after a fight (`engine.ts:2667-2684`), not when a tick passes.
- Mid-fight, a dropped buff is replaced only by an item action; a spell waits for the fight to end (`engine.ts:2340-2378`).
- A row holds at most one HP/MP/MV condition (`autoleveling-user-data.ts:120,139`), plus a separate enemy-condition threshold, a combat
  state and once-per-round or fight.

## Game rule

Staff change note #530 (2006-08-16): buff spells can be recast before they expire. Change note #1109 (2026-07-29) made four more
abilities recastable "like most other" buffs. So most buffs can be refreshed early; some may refuse. Source: the Archive's change notes.

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| web: Autopilot types and engine | Track durations, a duration gate, check on tick, evaluate a list of conditions | change | `autoleveling-types.ts:27-32,233-250`, `autoleveling-engine.ts:732,1212,2388-2391,2667-2693` |
| web: retry and re-arm queue | Treats "affect present" as nothing to do, which would drop an early recast | change | `engine.ts:2376`, `:2686-2692` |
| web: saved rows and run config | New row fields, kept and cleaned on load | change | `autoleveling-user-data.ts:90-146,250-255`, `autoleveling-wizard-config.ts:105-153` |
| web: Combat step, review, help | Duration control, "add condition", summaries | change | `components/wizard/CombatStep.tsx:885-1005,1119`, `ReviewStep.tsx`, `autoleveling-row-text.ts:22-26`, `components/wizard/CombatHelp.tsx` |
| web: class defaults, buff catalog | Seed a single condition today | change | `autoleveling-class-defaults.ts:87` |
| mobile: engine, types, saved rows, actions | The same logic in the port | change | `mobile:features/autoleveling/autoleveling-engine.ts:1161`, `autoleveling-types.ts`, `autoleveling-user-data.ts`, `autoleveling-actions.ts` |
| mobile: Combat section | Edits command, recast mode, affect name and ticks. **It has no condition editor**; it only names the options a row carries | new | `mobile:components/autoleveling/CombatSection.tsx:47-55,175-200` |
| Account save and load | Rows travel between devices | change | `web:hooks/useAccountModal.ts:167` |
| Docs | Developer and player docs, in-app help | change | `docs/game/autopilot.md`, `mobile:docs/features/autopilot.md` |

No server change was found: nothing under `services/` references these rows.

## Stakeholders

| Who | Why |
|---|---|
| Players running Autopilot | New controls; existing setups must keep behaving the same |
| Players using both web and mobile | A setup saved on one is loaded on the other |
| Owner | Behaviour decisions, live testing, production deploy and app release |

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| Autopilot buff and fight rows (account-linked) | Personal | Read, Write, Store, Send (account save) | New fields on rows already stored and synced |
| Active affects and durations | Personal (gameplay data) | Read, held in memory | Durations now kept for the run; not stored or logged |

## Inputs for sizing

Not sized: that is for a human.

- Repositories: 2. No server, database or migration change found.
- Web production files referencing the single condition (`vitalsGate`): 6 (types, engine, wizard config, user data, class defaults,
  Combat step), found by searching `vitalsGate` under `apps/game-client/src`, tests excluded.
- Mobile production files referencing it: 8.
- New editors: duration control on both clients; "add condition" on web (replacing one control) and on mobile (none exists).
- Existing tests in the area: web engine, gates, re-arm, row-options, wizard-config and Combat step test files; mobile engine, gates,
  re-arm, row-options and combat-section test files.
- Unknowns listed below: 5.

## Dependencies and order

- `2026-11-27_automation-emergency-stop` (planned) also edits both Autopilot engines and the mobile controller. This work follows it.
- `2026-11-18_autopilot-live-test-findings` is active, with its Phase 16 (timeouts) not ticked, in the same engine.

## Risks and unknowns

Risks:

- **A check only at lap start and after fights would miss the window.** `d = 0` lasts one tick (about 41 seconds).
- **An older client ignores new condition fields.** A mobile app not yet updated could load a setup and cast with fewer conditions than
  the player set, for example healing at any HP.
- **Retrying an early recast.** Success is detected by the affect appearing, which is already true while the buff is up.
- A buff that refuses an early recast would be tried again on each check unless the refusal is recognised.

Unknowns:

1. Whether the game sends a new affect message when an active buff is recast (needed to confirm the cast and reset the duration).
2. Which buffs refuse an early recast, and their exact refusal lines.
3. How closely the client's per-tick countdown matches the server; combat affects can count down inside a tick and drop mid-round.
4. What duration value permanent or equipment-granted affects carry.
5. Whether any saved setup uses the raw step text for conditions that a list would need to express.

## Out of scope

- Nested condition groups (one "all" or "any" choice per ability).
- New condition kinds beyond those a row has today (HP, MP, movement, enemy condition, combat state).
- Duration-based recasting for user scripts or plugins such as respell.
- Changing the rest or weight rules.

## Decisions for the human

Answered by the owner on 2026-11-27:

| # | Question | Decision |
|---|---|---|
| 1 | A buff reaches its duration during a fight | In the owner's words: "follow the buff rules, any time, combat only, out of combat only". The row's own combat setting decides. |
| 2 | Platforms | **Web, then mobile.** Mobile gains a condition editor. |
| 3 | Combining conditions | **All or any, chosen per ability.** This brings "any of" groups into scope. |
| 4 | Rows that get "add condition" | **Buff rows and fight rows.** |

How decision 1 is read (to confirm when reviewing):

- A duration recast on a row set to *any time* casts at once, in a fight or not. *In combat only* casts only in a fight. *Out of combat
  only* waits for the fight to end.
- A row's existing in-combat item action is still what is used in a fight, when it has one.
- The existing "affect drops", "every N ticks" and "every round" modes keep their current behaviour, so saved setups do not change.

"Any of" groups are no longer out of scope.
