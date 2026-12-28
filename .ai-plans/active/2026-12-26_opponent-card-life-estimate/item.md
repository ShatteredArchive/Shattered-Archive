---
type: proposal
title: Opponent card: a local-only estimate of an opponent's life range from the game logs
slug: 2026-12-26_opponent-card-life-estimate
created: 2026-12-26
state: active
data-classification: personal
---

# Opponent card: a local-only estimate of an opponent's life range from the game logs

## Problem or opportunity

There is no way to get an idea, in game, of how much life a particular opponent has. The game logs hold past fights in which an opponent
was defeated, and the damage seen in those fights could give a best-effort life range.

## Proposed work

A local-only job and tool for opponent research, presented as an "opponent card".

- Input: an opponent's name.
- Search all game logs for a hit where that opponent is defeated.
- Backfill from the defeat to where the fight started.
- Establish an HP range from the damage seen applied to the opponent.
- Store the result as a single accessible lookup value per opponent that can be pulled up in game.
- A UI entry under the Game menu, shown only in local-only mode (in the same way Copilot is local-only), that can trigger the job in real
  time and produce consumable output.
- Aggregate the damage into a life total with the existing helpers: those under the DSL log viewer or the web game client's damage helpers.

The result is a best-effort guess, not an exact value.

### Complications to handle

- Some classes and races can withstand death, which returns them to life with varying amounts of HP.
- Some classes (an illusionist, for example) can create copies of themselves with different HP. The copies die very quickly and look
  similar to the real opponent.
- Some can create shadows, which could lead to damage being attributed to the wrong target.

## Who benefits

A player on a local setup who wants an idea of an opponent's strength before or during a fight.

## Constraints and known unknowns

Constraints:

- Local only: the tool, its job and its menu entry are not offered outside local-only mode.
- The logs and the results identify players, so they are Personal data: results stay in local, git-ignored storage, and documents, tests
  and screenshots use made-up names.

Known unknowns:

- Which logs count as "all game logs" (which folders, formats and date range).
- How precise the existing damage helpers are per hit, and therefore how wide the resulting range is.
- How to recognise the start of a fight, and what to do when a log begins part way through one.
- How to treat damage that is not visible in a log (other attackers, healing, regeneration, time out of the room).
- How to tell a copy or a shadow from the real opponent, and whether a fight that cannot be told apart is discarded or marked low confidence.
- How several fights against the same opponent combine into one value, and how an opponent's change over time (level, gear) is handled.
- What "pulled up in game" looks like (card in the menu, a command, or both).

## Related

- `apps/dsl-log-viewer/src/damageParser.ts`
- `apps/game-client/src/features/combat/damage/`
- `apps/game-client/src/components/MainMenuBar.tsx` and `apps/game-client/src/copilot-local.d.ts` (the local-only Copilot entry)
- `.ai-plans/proposed/2026-12-26_opponent-card-mana-estimate/` (follow-on work)
