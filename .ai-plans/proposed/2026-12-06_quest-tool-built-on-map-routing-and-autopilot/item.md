---
type: proposal
title: A Quest tool (promoted from the questbot plugin) built on map routing and the Autopilot engine, collecting the item only when it is seen
slug: 2026-12-06_quest-tool-built-on-map-routing-and-autopilot
created: 2026-12-06
state: proposed
data-classification: internal
---

# A Quest tool (promoted from the questbot plugin) built on map routing and the Autopilot engine, collecting the item only when it is seen

## Problem or opportunity

The task master quest bot (`questbot.plugin.ts`) walks and combs blind. For each quest it sends the whole walk as one instant burst,
with a `get all.<item>` at every stop, and never looks at a room. A closed door or a wrong step silently derails everything after it. This
happened with the Shadow clan hall quest-master route and with Gahboom Hill, where hand-written step arrays missed doors or were wrong.
The routes are hand-written lists per home and per area, kept in step by hand with a mobile copy.

The owner sees an opportunity to make questing smarter and faster by using the new map work and Autopilot as the base.

## Proposed work

As the owner stated it (2026-12-06):

1. Make questbot **smarter: only try to collect the item when we actually see it**.
2. **Use the new mapping** to get better routing.
3. **Promote questbot from a plugin to a full-featured tool**: "Not autopilot, not copilot, but some new questing system".
4. The questing system could **leverage the new mapping work plus Autopilot as a base system**, to come up with a smarter, faster service.

Decisions made with the owner on 2026-12-06:

- **Sequence:** wait for the tool. The plugin is not patched first. The tool is built after the goal-route plan's Phase 4 (guidance in the
  map window) and Phase 5 (the step-by-step walker).
- **Shape:** its own window plus an engine. The plugin becomes a thin start/stop alias.

Ideas raised while discussing (for scoping, not decisions):

- The item shows in the room as `(Glowing) <item> is here.` (examples: `(Glowing) The King's sceptre is here.`,
  `(Glowing) A Blue diamond shard sits here gleaming.`). That line is the trigger to collect.
- Other players sometimes pick the item up first (`<name> gets the King's sceptre.`), so a taken item could be detected and a new quest requested.
- Route by the map pathfinder instead of the hand-written arrays; keep the editable route overrides (`pq route`, the config editor) as fallbacks.
- Faster turns: skip rooms already seen without the item, comb nearest-first.
- Reuse parts of the Autopilot engine (`apps/game-client/src/features/autoleveling/`): stepwise execution with per-step waits, lag handling, emergency stop,
  rest and buff cycles, the maps client, route overrides, kill-time statistics.

## Who benefits

Players using the game client who run task master quests: fewer derailed runs, faster quests, and a quest tool they can see and steer. The owner
gains one maintained routing system instead of per-home step lists.

## Constraints and known unknowns

- Depends on the goal-route plan: Phase 4 (map window guidance) and Phase 5 (the walker, which confirms each arrival and handles doors). Neither is built yet.
- Web first, then the mobile copy (`shatteredarchive-mobile`, which holds the same questbot route arrays).
- Evidence from the Docker game logs (December 2026): 23 quests, 16 ended in a successful `You get ...`; the glowing marker appeared 11 to 40 times per
  item. Whether the marker is shown for every quest item, every character and every area, and whether it appears in dark or hidden rooms, is not known.
- Unknown: whether the map covers every quest area and room name in the quest list well enough to route and comb over (rooms share names; see `docs/shattered-maps/locating.md`).
- Unknown: how much of the Autopilot engine can be shared as it is and how much is tied to fighting, and whether the quest tool should share its step runner or
  only its conventions.
- Unknown: what happens to existing plugin settings, route overrides and saved quest statistics when the plugin becomes an alias.
- Unknown: how the quest tool relates to the route guide's `route-guide` plugin when both want to walk (one walker at a time, emergency stop, automation gate).
- Gates stay as they are today: the automation start gate, emergency stop, combat stop with a 30 second resume, and three failed attempts stop the bot.

## Related

- `.ai-plans/active/2026-12-05_goal-route-navigation-on-the-map` (destination source `quest` already exists; Phase 5 walker)
- `apps/game-client/src/features/plugins/core-plugins/questbot.plugin.ts` and its `.annotated`
- `apps/game-client/src/features/autoleveling/`
- Mobile copy: `shatteredarchive-mobile` `dsl-client/.../questbot.plugin.ts`

## Observations carried in (2026-12-09)

From the owner's use of the route guide and QuestBot together. The plugin is still not patched (decision above); the route-side parts were done in the route feature.

- Done in the route feature (not the plugin): a quest destination is cleared when the item is picked up, handed in, or the quest master congratulates (`route/questGuide.ts`); the route walker no longer stops at a mapped door and answers a "The <thing> is closed." refusal with `open <direction>` and one retry.
- For the Quest tool: after the pickup, route to the quest master (the route guide does not know the quest master room; QuestBot's per-home `quest_master` paths do), and open shut gates the map does not list when walking to the area. The plugin's hand-written lists still walk into a shut gate (the gate south of the recall trail's end is the logged example).
- A wrong-way walk was reported with no log; it is probably the position locator (goal-route plan Phase 13) rather than the pathfinder, and is unconfirmed.
