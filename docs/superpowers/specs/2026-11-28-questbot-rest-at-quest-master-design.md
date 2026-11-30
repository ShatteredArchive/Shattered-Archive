# Quest Bot: "Rest at quest master" setting

## Intent
Stop the second `recall` after a turn-in by letting the player rest with the quest master. Optional, so resting in
the home resting room stays available.

## Design (approved)
A "Rest at quest master" checkbox in the Quest Bot config UI, for all home locations, off by default.

When on:
- After turn-in: rest in place. If the gem merchant was visited, `recall` and walk back to the quest master first.
- Auto-restart: `stand`, the built-in buffs and `pq request find`, with no movement.
- After failed quests: `recall` and walk to the quest master.
- Rest commands naming furniture (`rest cot`) become `rest`; other rest commands are unchanged.

When off: resting-room behavior as before. Verminasia gets back its kingdom resting and return routes and `rest cot`.

Non-goals: the combat-resume-while-navigating problem.

## Approaches
- **Checkbox over the existing paths (picked):** works with every home location's data.
- A second set of path arrays per location: harder to keep in step.
- Hardcoding Verminasia to rest at the quest master: not optional.
