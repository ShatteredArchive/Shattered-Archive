---
type: proposal
title: A race and class defaults table for buffs and combat abilities, managed in Tools
slug: 2026-12-23_race-and-class-defaults-table-for-buffs-and-combat
created: 2026-12-23
state: proposed
data-classification: internal
---

# A race and class defaults table for buffs and combat abilities, managed in Tools

## Problem or opportunity

Character logic is spread across the ecosystem without a shared idea of who the character is. Autopilot and the Quest tool want to start from sensible defaults (which spell buffs to keep up, which combat abilities to use), but nothing defines those defaults per race and class, and the level, class and race of the character are not tracked in one place that Autopilot's default choices can read. When only the character is known (not yet which class), there is no rule for what to assume.

## Proposed work

- A table that defines the default spell buffs and the default combat abilities for each race and class, so character logic is integrated across the ecosystem (Autopilot, the Quest tool, later userscripts).
- Better tracking of the character's level, class and race, aligned with Autopilot's available default choices for buffs and combat usage. Where only the character is known, use the last known class; where no class is known at all, pick a default (for example warrior).
- Quest and Autopilot default to the connection and user, with the character (race, class) overlaid on top for per-character personalisation.
- Move the world time and identity plugin (`features/plugins/core-plugins/world-time-and-identity.plugin.ts`) into a core aspect of the system, using optimised, lightweight processing that emits events the rest of the system can subscribe to, so it does not cost heavy processing on every line. Use a very lightweight probe on each line, potentially a second probe if the cost of the first would be too much, and only then the proper checks. Evaluate the performance against the logs as part of this work.
- The table is seeded by us and managed under Tools through a UI, so changes over time can be corrected by end users when needed.
- Later, the same pattern extends to userscripts (triggers, aliases, timers): personalised per character over the connection and user defaults. Global scripts stay global, because they are functional scripts invoked by userscripts rather than anything personalised.

This is follow-up work to the character-aware phases of the Quest tool item (the user and per-character settings layers, and the home resolved from the character's clan or kingdom).

## Who benefits

Players, who get working buff and combat defaults for their race and class without hand-building them; the owner and other developers, who get one place that says what a character is and what its defaults are.

## Constraints and known unknowns

- The table is data that end users can correct: where the seed comes from, how a user's corrections are kept and kept apart from the seed (and from updates to it), and whether they sync between web and mobile are not decided.
- Which game facts feed the seed (the Archive's class, race and ability data) and how complete they are for buffs and combat is not checked.
- Where the character's class, race and level are read from today (today the race, class and the world time of day come from the opt-in plugin `world-time-and-identity`, which scans lines of the `score` output and clears race and class at each new login name), and how a "last known class" is remembered per character, is not checked.
- How the connection and user layer, the character overlay and the table's defaults rank against each other for Autopilot is not decided.
- The shape of the userscripts extension (which kinds of script get per-character variants) is for a later item.
- How much a per-line probe costs on the real logs, whether one probe is enough or a second is needed, and which lines the proper checks must still see, are to be measured against the logs; no target is set yet.
- Consumers of the plugin's current events (`shatteredarchive:identity-updated`, `shatteredarchive:world-time-updated`, `shatteredarchive:score-sheet-exp`) and of its `__SA_*` snapshots must keep working through the move; they have not been listed.
- Must not break existing Autopilot setups that already have saved choices.

## Related

- `.ai-plans/active/2026-12-23_quest-tool-window-and-shadow-route-fixes` (the layered settings and the character identity this builds on)
- `.ai-plans/proposed/2026-11-26_class-buff-plugin-with-buff-commands` (predefined per-class buff sets: overlaps on buffs)
- `.ai-plans/active/2026-11-13_editable-autopilot-targets-synced` (user-corrected, personal defaults for Autopilot)
- `apps/game-client/src/features/plugins/core-plugins/world-time-and-identity.plugin.ts` and the identity snapshot in `features/userScripts/userScriptRuntime.ts` (what is moved)
- `.ai-plans/proposed/2026-11-27_class-mechanics-live-tracker` (class-specific mechanics)
