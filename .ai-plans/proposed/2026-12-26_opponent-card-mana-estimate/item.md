---
type: proposal
title: Opponent card: estimate an opponent's mana
slug: 2026-12-26_opponent-card-mana-estimate
created: 2026-12-26
state: proposed
data-classification: internal
---

# Opponent card: estimate an opponent's mana

## Problem or opportunity

The opponent card proposal estimates life only. An idea of an opponent's mana would add to it.

## Proposed work

Expand the opponent card to estimate mana. This needs a larger arc of work:

1. Map scrambled spells (as seen in the logs) to real spells.
2. Map those spells to the mana they cost to cast.

## Who benefits

The same players as the opponent card.

## Constraints and known unknowns

Constraints:

- Depends on the opponent card work.
- Local only, with the same handling of Personal data as the opponent card.

Known unknowns:

- Whether every scrambled spell maps to exactly one real spell.
- Where mana costs come from, and whether they vary by class, level or anything else.
- What a log shows that marks the point where an opponent ran out of mana, if anything.
- How to treat mana regained during a fight and mana spent on things that do not appear in the log.

## Related

- `.ai-plans/active/2026-12-26_opponent-card-life-estimate/`
