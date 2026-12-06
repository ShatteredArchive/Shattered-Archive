---
type: proposal
title: Simulacrum mounts and riding skills, to test riding-only autopilot rows for real
slug: 2026-11-29_simulacrum-mounts-and-riding-skills
created: 2026-11-29
state: completed
data-classification: internal
---

# Simulacrum mounts and riding skills, to test riding-only autopilot rows for real

## Problem or opportunity

Autopilot attack rows can now be limited to riding or walking, but nothing can exercise it except tests and the production game. The
Simulacrum's game server (`merc-mud`) has no mounts: it is stock Merc 2.4 with `kick` but no riding or charge, and reports
`is_riding: false` as a constant.

## Proposed work

In the owner's words: "can we update simulacrum with mounts, riding only skills (e.g. charge), and testing this for real?"

Owner's choices (2026-11-29):

- **Depth: closer to DSL.** `ride` and `dismount`, a mount that moves with the rider and can be lost, a riding and a charge skill, charge
  refused on foot with DSL's wording, charge needing a polearm and able to start a fight or hit from the next room, some skills refused
  while mounted, and the real riding flag over GMCP.
- **Mounts: a new small stable**, a new area file with a few rideable horses next to a training area. Existing area files stay unchanged
  apart from one exit if needed.
- **Process:** plan first, then build and test: server self-tests, a rebuild (asked first), a live autopilot run.

## Who benefits

The owner and developers: riding behaviour of the clients can be proven against a game server we control.

## Constraints and known unknowns

- `merc-mud` is a separate repository; its `.ai-rules.md` applies. `2.4/player`, `2.4/area` and `2.4/character-sync` hold live data.
- Rebuilding the game container drops anyone connected to the Simulacrum.
- `merc-mud` is not a stand-in for DSL: it copies only the behaviour needed to exercise the clients.
- Not yet verified: DSL's exact messages for each case, which skills DSL refuses while mounted, how the web client reaches the
  Simulacrum for an automated run (the relay needs an access code from a trusted account).

## Related

- `.ai-plans/active/2026-11-27_autopilot-buff-duration-and-chained-conditions/` (the riding setting, Phases 8 and 9)
- `merc-mud/2.4/src/gmcp_compose.c` (`is_riding`), `merc-mud/scripts/simulacrum-test-characters.mjs` (throwaway characters)
