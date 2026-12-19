---
type: proposal
title: The router says when a selection blocks a route, and learns neighbouring-zone and gate logic from the game logs
slug: 2026-12-17_router-explains-blocked-routes-and-neighbouring-zone-gates
created: 2026-12-17
state: active
data-classification: personal
---

# The router says when a selection blocks a route, and learns neighbouring-zone and gate logic from the game logs

## Problem or opportunity

Two gaps in the route tool, as the owner described them (2026-12-17):

1. **A selection can be the only thing blocking a route, and the player is not told.** Example: "avoid oceans" is on, and the only way to the
   destination is across an ocean. The owner wants the router to say that the route is excluded only because of that selection.
2. **The router stops at the edge of the player's continent.** With the ocean avoided it answers "no route", although the destination could be
   reached from another starting point: "I can't get you there from this continent if you go around the ocean, but if you start at
   {some port}, or make it to {some area in an adjacent zone}, I can route you there." Gate shortcuts do not fill this gap on their own, because
   by default some mobs cannot be gated to, some are too high a level, and some have rules about when and where you may gate to them. Shokono,
   Dojia and Zaven Island were named as having challenging gate rules (for example, you have to start from the ocean near them).

## Proposed work

As the owner stated it:

- When a route is excluded only because of a selection (avoid ocean and similar), **say so**.
- Make the router **smarter about neighbouring zones**: when the destination cannot be reached from where the player is under the chosen options,
  evaluate whether it can be reached from a port or from an area in an adjacent zone, and offer that as the way in.
- **Use the owner's game logs to establish the neighbouring-zone logic** (and the gate rules per area, such as having to start from the ocean
  near Shokono, Dojia or Zaven Island), rather than writing the rules from memory.

## Who benefits

Players using the route guide (web, and the phone's world-map tab as it gains the options), and anything that routes through the same pathfinder
(the Quest tool, Autopilot, Copilot goals).

## Constraints and known unknowns

- **Part of item 1 appears to exist already on the web.** `routeService.ts` (around line 355) re-runs a failed search with each avoid option lifted
  in turn and reports the first that helps as `blockedBy` (`oceans`, `water`, `air`, `mazes`, `kingdoms`, `locked`; tested in
  `routeService.test.ts`), and `docs/shattered-maps/route-guide.md` says "the first that helps is named". Unknown: why the owner did not see it
  in the case they have in mind (wording or placement in the window, several options combined so no single one unblocks it, the mobile app which
  has no route options yet, or an ocean blocking in a way the search does not classify).
- Gate shortcuts today come from per-character, per-browser gate records (`gateDetect.ts`, `gateRecords.ts`, `shortcuts.ts`): a Gate cannot reach
  a creature more than three levels above the character and cannot cross an ocean to another continent; Portal and Nexus say neither. Area gate
  targets come from the site's agent API (`areaMeta.ts`).
- Unknown: which areas, mobs and zones can and cannot be gated to, and the rules (level, time, where the caster must stand). The logs are the
  intended source; how much of it they settle is not known.
- Unknown: whether the adjacent-zone knowledge is a data file built from the logs (like the existing generated map data), a rule set, or both,
  and where it lives so web, mobile and the server share it.
- Unknown: how "start from a port" is presented when the player is not at that port (a two-leg route, or a suggestion only).
- Web first, then the mobile copy.
- Game log search needs quotes, ANSI and JSON escapes stripped before matching, or it gives false negatives.

## Related

- `.ai-plans/proposed/2026-12-17_quest-tool-new-quest-types-and-difficulties-with-the-router` (the Quest tool needs the same reachability answers)
- `.ai-plans-completed/2026-12-05_goal-route-navigation-on-the-map` (the route guide and gate shortcuts)
- `.ai-plans/active/2026-12-17_mobile-goal-route-navigation-on-the-map`
- `docs/shattered-maps/route-guide.md`, `docs/shattered-maps/locating.md`
- `apps/game-client/src/features/worldmap/route/` (`routeService.ts`, `shortcuts.ts`, `gateRecords.ts`, `areaMeta.ts`)
