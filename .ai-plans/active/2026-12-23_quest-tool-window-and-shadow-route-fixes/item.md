---
type: proposal
title: A Quest tool beside Autopilot with a categorized management UI, an up-to-date Shadow route, a configurable gem store stop, and the Eclipse tower map fix
slug: 2026-12-23_quest-tool-window-and-shadow-route-fixes
created: 2026-12-23
state: active
data-classification: personal
---

# A Quest tool beside Autopilot with a categorized management UI, an up-to-date Shadow route, a configurable gem store stop, and the Eclipse tower map fix

## Problem or opportunity

1. **Questing has no home of its own.** Questbot is still a core plugin with a settings form in the plugin menu. Autopilot has a Game menu
   item ("Autopilot…"), its own window and its own engine. The Quest tool proposed on 2026-12-06 and started on 2026-12-17 has so far
   produced the route-side groundwork and an Elite Find mode inside the plugin, but no menu entry, window or engine of its own.
2. **The Shadow route is not trusted.** The owner occasionally goes the wrong direction on it and wants it reviewed and fully up to date.
3. **Gold is not spent along the way.** The owner sometimes needs to stop at the gem store to buy blues to drop gold. Today the figure is
   550 gold = buy a blue, and it is not configurable.
4. **The mapper breaks at the Eclipse tower.** Walking into the base of the Eclipse tower makes the map "break"; it recovers as the player
   walks further in.

## Proposed work

As the owner stated it (2026-12-23):

- Use the Quest tool proposal to **build out a nice UI that manages all the quest features in a logical, categorized way**, "addressing many
  issues like autopilot does". The tool is its own feature near the Autopilot menu item, not a plugin setting.
- **Review the Shadow route** and make sure it is fully up to date, because the owner occasionally goes the wrong direction on it.
- **Stop at the gem store to buy blues to drop gold.** The threshold (550 gold = buy a blue today) should be **configurable**.
- **Fix the mapper** where walking into the base of the Eclipse tower makes the map break and then recover further in.
- The owner's logs hold a number of quests that were performed; they are the evidence to learn from.

The decisions of the earlier items stand and are not restated: its own window plus an engine, the plugin becoming a thin start/stop alias,
collect only when the item is seen, route by the map pathfinder with editable route overrides as fallbacks, web first and the mobile copy after.

Decisions made with the owner at scoping (2026-12-23), details in scope.md:

- The **Eclipse tower map fault is split out** into its own bug item; this item keeps the Quest tool, the Shadow route review and the gem stop.
- The **gem store stop works for every home**, with a configurable gold threshold (it is a setting today, default 600; the owner's figure is 550).
- The **first version holds everything**: the settings in categories, Elite Find as a mode, the glowing-item trigger, nearest-first combing, and the bot acting on the coloured quest step and hint lines to get to the item and collect it.

- The **questbot plugin is retired** in favour of the new quest system (owner, at the tech-plan hand-over): it is deleted, not left as an alias.

## Who benefits

Players who run task master quests with the game client (fewer wrong turns, gold spent on the way, one place to see and steer questing),
and the owner, who gets one maintained quest system and a mapper that holds at the Eclipse tower.

## Constraints and known unknowns

- Unknown: which settings and features the Quest tool manages, and the categories that group them. Autopilot's window is the reference for
  how a many-setting tool is laid out; what the Quest tool's categories are is for scoping.
- Unknown: how much of the Autopilot engine and window can be shared as it is, and how much is tied to fighting (carried from the
  2026-12-06 item).
- Unknown: what is wrong with the Shadow route (which steps send the player the wrong way, or whether the map has changed under it), and
  whether the fault is in the hand-written route arrays, the router, or the position locator. The earlier item noted a wrong-way walk with no
  log, probably the locator and unconfirmed.
- Unknown: where the gem store is for each home, whether it can be a stop on the route, when in a quest the stop should happen, and whether
  the 550 gold figure is the only value to make configurable (for example the number of blues per visit).
- Unknown: what the map does at the Eclipse tower entrance (a wrong or ambiguous room match, a link the map lacks, or a change of area) and why
  it recovers deeper in. No reproduction has been captured yet.
- The Shadow route and the Eclipse tower fault may each turn out to be a separate bug. They are kept in this item as the owner raised them
  together; splitting them into their own items is for scoping.
- Gates stay as they are today: the automation start gate, emergency stop, combat stop with a 30 second resume, and three failed attempts
  stop the bot.
- Quest logs hold character names and are Personal data: any evidence taken from them is counted or scrubbed, never quoted with names, and
  reading the owner's logs needs the owner's go.
- Web first, then the mobile copy (`shatteredarchive-mobile`), which holds the same questbot route arrays.

## Related

- `.ai-plans/proposed/2026-12-06_quest-tool-built-on-map-routing-and-autopilot` (the original Quest tool proposal; this item is the build-out of its tool)
- `.ai-plans/active/2026-12-17_quest-tool-new-quest-types-and-difficulties-with-the-router` (the first slice: route back to the task master, Elite Find in the plugin; its 12 phases are done and awaiting sign-off)
- `apps/game-client/src/features/plugins/core-plugins/questbot.plugin.ts` and its `.annotated`
- `apps/game-client/src/features/autoleveling/` and the Autopilot item in `apps/game-client/src/components/MainMenuBar.tsx`
- `apps/game-client/src/features/worldmap/route/` (quest guide, walker, locator)
- `docs/game/questbot.md`
