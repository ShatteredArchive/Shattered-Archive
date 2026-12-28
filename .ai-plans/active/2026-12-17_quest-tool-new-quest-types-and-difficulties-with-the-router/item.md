---
type: proposal
title: Start the Quest tool (questbot direct) alongside the improved router, solving the game owner's new quest types and difficulties
slug: 2026-12-17_quest-tool-new-quest-types-and-difficulties-with-the-router
created: 2026-12-17
state: active
data-classification: personal
---

# Start the Quest tool (questbot direct) alongside the improved router, solving the game owner's new quest types and difficulties

## Problem or opportunity

1. **The game's quest changed.** The game owner updated the quest system to include new quest types and difficulties, with new steps. The owner of
   this project has done a few of them (the "pq request find elite" kind) and has not tried all the modes yet. The current questbot plugin was
   written for the older quest and does not know the new types, difficulties or steps.
2. **After the quest item is picked up, the route does not go back to the task master.** The route guide ends the quest destination when the item
   is picked up (`route/questGuide.ts`, around lines 85 to 91), and it does not know the quest master's room, so nothing takes its place. The
   player is left without a route home.
3. The 2026-12-06 proposal for a Quest tool built on map routing and Autopilot is still waiting. The owner now sees this as the time to start it,
   in tandem with the router improvements.

## Proposed work

As the owner stated it (2026-12-17):

- Start **solving for the new quest types and difficulties** and their new steps, beginning from what the logs of the quests already done show,
  and working through the modes not yet tried.
- **Start the questbot direct feature** (the Quest tool) **in tandem with the improved router**, so the tool and the router grow together.
- When the quest item is picked up, **the route reverts to the task master**.

The earlier decisions on the 2026-12-06 proposal are the starting point and are not restated here: its own window plus an engine, the plugin
becoming a thin start/stop alias, collect only when the item is seen, and routing by the map pathfinder with the editable route overrides kept
as fallbacks.

## Who benefits

Players of the game client who run task master quests, on the new quest types and difficulties; the owner, who gets one maintained quest system.

## Constraints and known unknowns

- Unknown: the full list of new quest types and difficulties, what each asks the player to do, and the new steps. Only a few "request find elite"
  quests have been run; the other modes are untried, so the logs cannot cover them yet.
- Unknown: whether the quest text lines the plugin and `questLine.ts` parse (the quest master's "Look in the general vicinity of ..." and "Vile
  thieves have stolen ..." lines, the pickup and hand-in lines) are the same in the new types.
- Unknown: where the task master's room is for each home so the route can go back (the plugin keeps per-home `quest_master` paths; the route
  guide has none), and whether the map can name those rooms.
- Unknown: how the quest destinations in new difficulties reach areas that need the router's neighbouring-zone and gate logic (see the router item).
- The 2026-12-06 proposal said the tool waits for the goal-route plan's Phase 4 and Phase 5 (guidance and the walker); that plan is now in
  `.ai-plans-completed/`. Whether the dependency is met is for scoping to confirm.
- The gates stay as they are today: the automation start gate, emergency stop, combat stop with a 30 second resume, and three failed attempts
  stop the bot.
- Web first, then the mobile copy, which holds the same questbot route arrays.

## Related

- `.ai-plans/proposed/2026-12-06_quest-tool-built-on-map-routing-and-autopilot` (the original Quest tool proposal; this item is its start)
- `.ai-plans/proposed/2026-12-17_router-explains-blocked-routes-and-neighbouring-zone-gates` (the router work done in tandem)
- `.ai-plans-completed/2026-12-05_goal-route-navigation-on-the-map`
- `apps/game-client/src/features/plugins/core-plugins/questbot.plugin.ts` and its `.annotated`
- `apps/game-client/src/features/worldmap/route/questGuide.ts`, `questLine.ts`
- `docs/game/questbot.md`
