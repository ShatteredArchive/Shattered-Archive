---
type: proposal
title: Live tracker in the game client for class resources, timed states and marks on foes
slug: 2026-11-27_class-mechanics-live-tracker
created: 2026-11-27
state: proposed
data-classification: personal
---

# Live tracker in the game client for class resources, timed states and marks on foes

## Problem or opportunity

"Many of the new reclasses have new mechanics, beyond just mana. We need a way to track these new mechanics."

The client tracks hit points, mana and movement. Nothing shows a character's Entropy, Reckoning, Applause, Grace and the
like, how long a state still runs, or what has been put on the current foe.

## Proposed work

Show these during play in the game client, web first.

Decisions already taken (2026-11-27):

- Both halves are wanted: one definition of each mechanic and the site showing it (built, in the DSL repository), and
  live tracking in the game client (this item).
- The first version covers numbered resources, timed states and marks on enemies.
- **Stubs only for now** (the owner, 2026-11-27: "I do not have any information about these mechanics beyond their
  existence, stub them only for now"). Every mechanic gets a place in the client; nothing parses game output for it, and
  no value, format or message is assumed. Collecting samples is not part of this item.
- **Show and hide** (the owner, 2026-11-27: "The client should allow showing/hiding these items so the stubs aren't
  just dead weight"). The player chooses which items appear.

| Kind | Mechanics (class or form) |
|---|---|
| Numbered resources | Entropy (Chaos Weaver), Reckoning (Avenger), Applause (Jongleur), Grace (Angel), Malice (Demon), Threads and temporal debt (Balanx) |
| Timed states | Hellbox grafts and Stolen Heartbeat (Gravebinder), Bloodmarks (Barbarian), Last Spark (Battlerager), Dark Fury (Shadowknight), prepared counter (Pugilist) |
| Marks on foes | Reality Scars (Chaos Weaver), Brand of Reckoning (Avenger), Iron Rot (Gravebinder), Judgement (Angel) |

## Who benefits

Players of those classes and forms.

## Constraints and known unknowns

- The definitions (range, how each is earned, spent and lost, prompt code, commands that show it, what is unpublished)
  already exist. The tracker reads them, it does not restate them.
- One prompt code means different things: `%A` is Reckoning or Applause, `%F` is Grace, Malice or Threads. The tracker
  must know the character's class or form first.
- **Almost no real output exists to parse.** The game logs since October 2026 show the affects `reality scar` and
  `dark fury` over GMCP, and no resource value, prompt-code rendering or mechanic message for the others. Real captures
  are needed for each mechanic: the prompt codes, `affects`, `score`, `divine`, `hellbox`, `pitcounter`, and the gain,
  spend and fade messages.
- The GMCP `char_data` fields recorded from live traffic (up to 2026-11-07) include none of these resources.
- `reality scar` arrived with modifier 1 on a scarred character. Whether the modifier is the number of scars, and
  whether other mechanics report their count the same way, is not known.
- Not known: what a class can see about a mark it put on a foe.
- Not known: where in the HUD this goes, and whether warnings are wanted (for example Entropy near 100).
- The mobile client follows after the web feature is finished.

## Related

- DSL repository: `Server/Server.Dsl/Mechanics/ClassMechanics.cs`, `GET /api/agent/mechanics`, plan
  `.ai-plans/20261127-1500-class-mechanics-tracking.md` (phases 4 and 5 are this item).
- `apps/game-client/src/hooks/useCharData.ts`, `apps/game-client/src/components/hud/CompactVitalsRow.tsx`: how vitals
  are tracked and shown today.
- `apps/game-client/src/features/simulacrumAdmin/dslGmcpSchema.ts`: the GMCP fields DSL sends.
- `.ai-plans/proposed/2026-11-26_class-buff-plugin-with-buff-commands`: also depends on knowing which affects are active.
