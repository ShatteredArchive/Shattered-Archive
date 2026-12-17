---
type: proposal
title: Auto assist mode for the web and mobile autopilot (ride-along companion in someone else's leveling party)
slug: 2026-12-02_autopilot-auto-assist-mode
created: 2026-12-02
state: completed
data-classification: internal
---

# Auto assist mode for the web and mobile autopilot (ride-along companion in someone else's leveling party)

## Problem or opportunity

The autopilot tool in the web game client and its counterpart in the mobile app drive a character that levels on its own. There is no
mode for the case where the player is a companion in a leveling party that somebody else leads: the character should follow along and
support the leader instead of choosing where to go and what to hunt.

## Proposed work

Update the web game client autopilot tool, and the mobile tool, to support an **auto assist** mode.

While the mode is active, the character is the ride-along companion to somebody else who is leading a leveling party:

- It keeps its defined buffs up while the service is running.
- It engages on the selected targets when they are seen. If nothing is seen, it just assists.
- When GMCP indicates fighting, combat abilities are performed based on the same defined rules (the rules the autopilot already uses).
- It then stops while out of combat.

(Wording kept from the request. "while he service is running" is read as "while the service is running", and "and the stop while out of
combat" as "and then stop while out of combat". Please correct if either is wrong.)

Example from the requester: they are leveling right now with another player, and that other player is the ride-along (so the ride-along's
client is the one that would run auto assist, and the requester leads). This is an illustration of the intended use, not a second
character of the same player. (The in-game character name is left out of this item on purpose, per the data classification rules.)

## Who benefits

Players who run a character as a support or follower in another player's leveling party, on the web client and on mobile.

## Constraints and known unknowns

- Both clients are in scope: the web game client autopilot and the mobile autopilot.
- Known unknowns, not decided here:
  - How the party leader is identified (named, the group leader, or whoever the character follows). In the requester's example the requester
    is the leader and the ride-along is a different player's character.
  - What "assist" means in game terms for this character (the MUD's assist command, or attacking the leader's target), and what happens when
    the leader has no target.
  - How "the selected targets" relate to the autopilot's existing target list, and what "seen" is based on.
  - Which GMCP signal marks "fighting" and "out of combat", and which existing combat rules, ability conditions and buff-recast rules
    apply unchanged.
  - Whether the character follows the leader, or only stays put and assists.
  - How the mode is chosen and shown in the UI on each client, and how it behaves with the automation emergency stop.
  - Whether the web feature is finished before the mobile port starts (the usual order for features that exist on both).

## Related

- Code: `apps/game-client/src/features/autoleveling/` (autopilot signals), `apps/game-client/src/hooks/useAutopilotSignals.ts`;
  mobile: `shatteredarchive-mobile/dsl-client/features/autoleveling/`, `components/autoleveling/`, `docs/features/autopilot.md`.
- Items touching the same autopilot area:
  - `.ai-plans/active/2026-11-27_autopilot-buff-duration-and-chained-conditions`
  - `.ai-plans/active/2026-11-13_editable-autopilot-targets-synced`
  - `.ai-plans/active/2026-11-18_autopilot-live-test-findings`
  - `.ai-plans/active/2026-11-27_automation-emergency-stop`
  - `.ai-plans/active/2026-09-12_autoleveling-mobile-port`
  - `.ai-plans/proposed/2026-11-26_class-buff-plugin-with-buff-commands`
