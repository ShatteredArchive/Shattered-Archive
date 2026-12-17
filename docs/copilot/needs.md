# Hunger and thirst

When the game says `You are hungry.` or `You are thirsty.`, Copilot on the Simulacrum proposes the next command from fixed rules instead of asking the model.
Each command is a suggestion like any other: it is approved, rejected or corrected, and buying keeps its spend floor ([trust-and-approval.md](trust-and-approval.md)).

## The rules

Thirst comes first. The inventory is read once before anything else.

```mermaid
flowchart TD
  A["hungry or thirsty, no fight"] --> B{"inventory seen?"}
  B -- "no" --> I["inventory"]
  B -- "yes" --> F{"thirsty and a fountain here?"}
  F -- "yes" --> D["drink"]
  F -- "no" --> C{"carrying food or a drink?"}
  C -- "yes" --> E["eat or drink it"]
  C -- "no" --> S{"a shop here that sells it, and money?"}
  S -- "yes" --> L["list, then buy"]
  S -- "no" --> W{"a way to a fountain or a shop?"}
  W -- "yes" --> M["one step towards it"]
  W -- "no" --> R["rest once, then nothing more"]
```

## Where the knowledge comes from

- **The game's lines** (`services/copilot-core/src/needs/needs.ts`): `NeedsTracker` follows hunger and thirst, the inventory, shop lists, an empty water skin, a refusal for lack of money and resting.
  `nextNeedStep` is the flow above. Both are pure.
- **The Builder's data** (`apps/copilot-server/src/needs/world.ts`): which items are food or drink and the word typed for them, fountains, what a shopkeeper carries, and the way there.
  The way never passes a door and walks around rooms with an aggressive creature.
- **Checks on the model** (`apps/copilot-server/src/needs/check.ts`): a `buy` after a refusal for lack of money, and an `eat` of something the inventory does not show, are not offered.

## Limits

- Simulacrum only: the data is its Builder's. On the DSL the model is asked as before.
- A coin lying on the floor is not picked up by these rules.
- The game serves the first shopkeeper it finds in a room (`act_obj.c find_keeper`), so two shopkeepers in one room show only one's wares. A shop is asked again after the character has left and come back.
- A suggestion already on screen stays until it is answered or a minute old, so a need announced meanwhile is served after it.
- A drink container is assumed to hold something that quenches thirst.

## Fire Field's food and water

`node scripts/build-provisions.mjs --builder <key file> [--write]` (in `.claude/skills/copilot-train`) gives the road-worn merchant bread and a water skin, lays 200 silver at the
Ashen Trailhead and keeps the two shopkeepers at their posts. The key needs the `builder` tier. It is safe to run again. A save asks for a copyover.

## Tests

`needs.test.ts` (core), `world.test.ts`, `check.test.ts`, `wiring.needs.test.ts`, `producer.test.ts` (server), `provisions.test.mjs` (the area patch).
