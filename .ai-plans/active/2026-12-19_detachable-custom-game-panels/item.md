---
type: proposal
title: Custom, detachable game panels in the web client (inventory, abilities, affects)
slug: 2026-12-19_detachable-custom-game-panels
created: 2026-12-19
state: active
data-classification: personal
---

# Custom, detachable game panels in the web client (inventory, abilities, affects)

## Problem or opportunity

A player cannot set up their own views in the web game client, each given a specific task, and keep them on screen (or on a second
monitor) while playing. For example, remembering which weapons and armor they have, seeing their abilities laid out the way they
prefer, or watching the buffs and harmful effects that matter most to them.

## Proposed work

Custom game panels in the web client.

**Managing panels**

- A "new panel" button (a +, add button or similar) creates a panel. A panel can then be edited, removed or temporarily disabled.
- Each panel is assigned a specific task.
- Panels can be detached: either window modals, or an option to fully free float so they can be put on another monitor.
- Panels do not block game input or interaction with any other window.

**Inventory panel**

- The user toggles which items in their inventory show or hide in the list, for example to remember which weapons, armor and so on
  they have.
- For equipment, it should generally track the `eq` page and its dirty logic, to help show what is in inventory versus on the person.
- When a consumable is used it disappears from the list, or its quantity goes down where that applies.

**Ability panel (skills and spells)**

- The user chooses how the information is laid out, for example grouping by skills, spells, songs or another category of ability,
  each with its own layout.
- Layout examples: names only, or names plus cost (hp, mp, stamina, consumable or other resource, as applicable).

**Affect panels**

- A panel similar to the affects summary pane, focused on the buffs the user deems critical.
- A "negative" panel showing detrimental information affecting the character.

The examples are "things like" these, not a closed list of panel types.

## Who benefits

Players using the web game client, starting with the owner.

## Constraints and known unknowns

Constraints

- Panels must not block game input or interaction with any other window.
- Scope as stated is the web game client.

What exists today (checked 2026-12-19, not a design)

- Equipment tracking has a `dirty` flag (`apps/game-client/src/features/equipment/`): set by an optimistic change and not yet
  confirmed by `eq`. It applies to four slots only (wielded, secondary, shield, sheathed); the other slots come from the last `eq`
  snapshot.
- No general tracking of carried (not worn) items was found in the client. The gourd plugin tracks potion gourds only.
- The affects summary pane is `apps/game-client/src/components/AffectsBlock.tsx`.
- In-page floating windows share one stack in which Escape closes the top window (`hooks/useWindowLayer.ts`).

Known unknowns

- How the client learns what is carried and keeps it current (used, dropped, given, sold, picked up, looted, stored), and how sure it
  can be. Whether the `dirty` idea extends to inventory.
- "Free float onto another monitor" means leaving the game's browser window. Which browser feature provides that, which browsers
  must work, and what happens to such a panel when the game tab is closed or reloaded.
- Whether an always-open panel should be closed by Escape like other floating windows.
- Whether panels and their settings are kept per character, per connection or per browser, and whether they sync or can be shared.
- Which panel types are in the first version, and whether several panels of the same type are allowed.
- Where ability names, categories and costs come from.
- How an effect is judged detrimental: a built-in classification, the user's own choice, or both. What counts as "detrimental
  information" beyond affects.
- Whether panels only display, or also let the user act from them (click to cast, wear, quaff).
- Whether the mobile app should get this later.

## Decided while scoping (2026-12-19)

All four panel tasks are in the first version; panels are kept per character; panels display only; negative effects are judged by
built-in rules. Details in `scope.md`.

## Related

- `.ai-plans/proposed/2026-11-26_class-buff-plugin-with-buff-commands` (predefined per-class buff sets; may inform "critical" buffs)
- `.ai-plans/active/2026-12-15_manage-local-indexeddb-assets-ui` (browser-stored client assets; panel settings may be another)
