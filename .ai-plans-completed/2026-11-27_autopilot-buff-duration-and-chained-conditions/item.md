---
type: proposal
title: Recast a buff at a chosen remaining duration, and chain several conditions on an ability
slug: 2026-11-27_autopilot-buff-duration-and-chained-conditions
created: 2026-11-27
state: completed
data-classification: personal
---

# Recast a buff at a chosen remaining duration, and chain several conditions on an ability

Queued: to be scoped and planned after `2026-11-27_automation-emergency-stop`.

## Problem or opportunity

A buff on Autopilot's combat setup is recast when it drops, every N ticks, or every round. There is no way to recast it while it is
still up but about to run out, so a critical buff has a gap between expiring and being recast. An ability also takes only one
HP/MP/movement condition, so a pair such as "HP below some percent and mana above some percent" cannot be stated.

## Proposed work

In the owner's words: "I would like to be able to change at what duration I cast an ability as defined on the combat buff side, e.g.
instead of casting when the buff expires, I want to cast when the duration changes to 0 -- this will allow me to keep critical buffs up
at all times. I would also like to define dual ranges 'hp below %, mp above %...' just allow chaining multiple conditions as 'add
condition'"

- A buff can be set to recast at a chosen remaining duration (for example 0), not only after it expires.
- An "add condition" control chains any number of conditions.

## Who benefits

Players who run Autopilot and need critical buffs up at all times or abilities gated on more than one condition.

## Constraints and known unknowns

- Critical buffs should stay up at all times: that is the point of the duration setting.
- Not stated whether this is for the web client, the mobile app or both.
- Not stated whether chained conditions apply to buff rows only or to every combat-setup row that has a condition today.
- Not stated whether chained conditions are all required, or whether "any of" is wanted too.
- The game's affect data carries a duration, but Autopilot keeps only affect names. Whether the game sends an update when the duration
  changes is not verified.
- Existing saved and synced Autopilot setups have one condition per ability and must keep working.

## Related

- `.ai-plans/active/2026-11-18_autopilot-live-test-findings/` (item 9: HP and mana thresholds on abilities)
- `.ai-plans/active/2026-09-12_autoleveling-mobile-port/`
- Code seen while capturing: `apps/game-client/src/features/autoleveling/autoleveling-types.ts` (`AutoLevelVitalsGate`,
  `AutoLevelCriticalBuff`), `apps/game-client/src/components/wizard/CombatStep.tsx` ("recast when"),
  `types/types-global/src/gmcp-types/affect-data.ts`
