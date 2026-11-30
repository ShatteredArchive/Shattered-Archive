# Quest Bot "Rest at quest master" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An optional checkbox that lets Quest Bot rest with the quest master, without the second `recall`.

**Architecture:** One boolean config field; `questbot.plugin.ts` derives the rest-at-quest-master commands from the existing `HOME_PATHS`. No new path arrays.

**Tech Stack:** TypeScript, Jest.

**Spec:** `docs/superpowers/specs/2026-11-28-questbot-rest-at-quest-master-design.md`

## Global Constraints
- Config key `restAtQuestMaster`, type `boolean`, label `Rest at quest master`, default `false`; all home locations.
- The checkbox must appear in the Quest Bot config UI. The modal shows only the label for booleans, so no UI code changes.
- Do not fix combat resume while navigating.
- Commit only when the user asks (repo rule); there are no commit steps.

## Review Focus
1. Gem merchant visited with the box on (Shadow): must `recall` and walk to the quest master before resting.
2. Furniture rest commands become `rest`; `stand` (Darkonin), `land`, `wear helm` are unchanged.
3. Auto-restart with movement mixed into `to_quest_master` (Shadow `enter orb`, `d`, `nw`): none of it is sent.
4. Three failed quests with the box on: `recall` + quest master path, never the resting-room path.
5. Bees: with `beeContainer` set, `put bees` after resting still happens.

### Task 1: The setting and its behavior

**Files:**
- Modify: `apps/game-client/src/features/plugins/core-plugins/questbot.plugin.ts` (`HOME_PATHS.verm`, `returnToRest`, give-up branch of `requestQuest`, `completeQuestAndRest`, `configSchema`)
- Test: `apps/game-client/src/features/plugins/core-plugins/questbot.plugin.test.ts`
- Modify: `docs/features/questbot.md` (configuration table), `core-plugins/.annotated`

**Interfaces:** inside the plugin factory:
- `restRoute(api, paths): string[]`: `paths.quest_master` when on, else `paths.to_resting_room`.
- `restCommands(api, paths): string[]`: when on, each command starting `'rest '` becomes `'rest'`.
- Auto-restart when on: from `to_quest_master` keep only `'stand'` and commands starting `'c '`; `pq request find` is still sent once.

- [ ] **Step 1: Write failing tests.** `setup(config = {})` merges over `{ homeLocation: 'verm', autoRestart: true }`.
  - Verm, off: after turn-in sends `recall`, refresh x2, `s, w, w, n, e, n, n, w, w, w, n, n, n, n, n, w, w`, `land`, `wear helm`, `rest cot`.
  - Verm, off: auto-restart sends `stand, c fly, c pass, c sanc`, `e, e, s, s, s, s, s, e, e, e, s, s, w, s, e, e, n, n, nw`, `pq request find`.
  - Verm, on: after turn-in is exactly `['land', 'wear helm', 'rest']`.
  - Shadow, on: auto-restart is exactly `['stand', 'c fly', 'c pass', 'pq request find']`.
  - Shadow, on, gold >= 600 via `game:char-data`: order is gem path, `put blue 'gem pouch'`, `recall`, refresh x2, Shadow `quest_master`, `wear helm`, `land`, `rest`.
  - Darkonin, on: after turn-in is exactly `['stand']`.
  - Verm, on, three unknown-area quests (jest fake timers, 45s between): ends `recall`, refresh x2, `n, nw`, `land`, `wear helm`, `rest`.
  - Verm, on, `beeContainer: 'shelf'`: after turn-in ends `put bees shelf`.
  - Schema: `configSchema.defaults.restAtQuestMaster === false` and a `boolean` field labelled `Rest at quest master`.
- [ ] **Step 2:** `pnpm exec jest --config jest.config.cjs questbot`. Expected: new tests FAIL.
- [ ] **Step 3: Implement.** Restore `HOME_PATHS.verm`: `to_resting_room` and `to_quest_master` movement as in the "off" tests (keeping the buffs and `pq request find`), `rest_command` `['land', 'wear helm', 'rest cot']`, and drop the "Rests in the quest master room" comment. Use the helpers in `returnToRest`, the give-up branch and `completeQuestAndRest`. In `completeQuestAndRest` with the box on, send `recall`, refresh and `restRoute` only when the gem step was taken.
- [ ] **Step 4:** Update the docs table, and replace the `.annotated` sentence about Verm resting with the checkbox behavior.
- [ ] **Step 5:** Same jest command, `pnpm typecheck`, and `pnpm exec jest --config jest.config.cjs apps/game-client`. Expected: all pass.
- [ ] **Step 6:** Reload http://localhost:30080/ and confirm the checkbox appears and stays set after saving (user check if no browser is connected).
