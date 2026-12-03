---
type: proposal
title: Copilot uses item keywords
slug: 2026-12-01_copilot-use-item-keywords
created: 2026-12-01
state: proposed
data-classification: internal
---

# Copilot uses item keywords

## Problem or opportunity
The item list now carries each item's keywords: the words a player types to target it (for example with `identify` or
`lore`). The name shown in game is only what is displayed. Copilot does not use the keywords: it reads item names to
label what it sees, and has no way to know which word to type for an item.

## Proposed work
Plan how Copilot uses item keywords, for example choosing the word for `identify` and `lore`. The owner expects this to
need its own scoping.

## Who benefits
Players using Copilot, and the owner.

## Constraints and known unknowns
- Which Copilot features should use keywords (identify, lore, getting or wearing items, training data)? Not decided.
- Several items share keywords; how Copilot picks among them (for example `2.ring`) is open.
- Level 0 items mostly have no keywords: the website's search does not serve level 0.
- Keywords reach consumers through `/data/items.json` (field `keywords`, absent when unknown).

## Related
- `.ai-plans-completed/2026-11-30_dsl-item-search-new-fields-and-keywords/` (where the keywords come from)
- `apps/copilot-server/src/world/lookup.ts` (the name labeler)
