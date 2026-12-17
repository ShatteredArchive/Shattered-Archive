# Which game is this? The connection labels (Developer Notes)

Copilot can read one game and sit in a browser that is connected to another: the production game (the DSL) or the owner's own experimental MUD (the Simulacrum). Plan A69 (Phase 69, amendment A78) makes every answer and every send say which game it belongs to, so nothing is ever ambiguous and nothing crosses over.

Worlds are named `dsl` and `sandbox` in code (the ids `copilot-core` already uses for lessons), and `unknown` when a side has not seen a connection. The window calls them **DSL**, **Simulacrum** and **unknown** (`WORLD_LABELS` in `services/copilot-core/src/policy/profile.ts`, the one table the window, the pilot and the tests share).

## What carries the world

| Where | What it says | Set by |
|---|---|---|
| `GET /state` | `world`: the game the server's log feed is connected to | `connectionWorld` in `apps/copilot-server/src/app.ts`, fed by the world router (`bootstrap.ts`) |
| `GET /suggestions` | `world` for the answer, and `world` on each suggestion | the same; a suggestion that already has a world keeps it, and none is stamped while the connection is unknown |
| `GET /hints` | `world` | the same |
| `GET /world/rooms/<id>`, `/world/stats` | `world: 'dsl'`; `?world=` with another world is a 404 | the routes hold the DSL's memory only |
| `GET /world/candidates` | header `X-Copilot-World: dsl` (the map file has no place for a field) | same |
| `GET /world/near?world=` | `world` echoes the one asked for | the world is a parameter of the call, never a fallback |

The Simulacrum's rooms are a separate call (`/world/near?world=sandbox`), never an answer from the DSL's memory under another name.

## What the client does with it

```mermaid
flowchart TD
    A["GET /state gives world (receiving)"] --> C{"receiving and sending both known?"}
    B["browser socket host and port give world (sending)"] --> C
    C -->|"no"| U["line shows unknown, nothing blocked"]
    C -->|"same"| G["line shows both names, sending allowed"]
    C -->|"different"| R["line turns red, every send refused with world-mismatch"]
    S["GET /suggestions"] --> F{"suggestion has a world?"}
    F -->|"no"| X["refused by the client (api.ts)"]
    F -->|"yes"| M{"same as sending?"}
    M -->|"different"| H["not listed (useSuggestions)"]
    M -->|"same or sending unknown"| L["listed"]
```

- `features/copilot/api.ts`: `getSuggestions` drops a suggestion without a `world`; `nearRooms` refuses an answer whose `world` is not the one asked for; `getState` accepts a `world` that is one of the three names.
- `features/copilot/connectionWorld.ts`: the browser's own reading (`get`, and `subscribe` so the label follows a connect or close).
- `features/copilot/useSuggestions.ts`: a suggestion made for the other game is never listed.
- `features/copilot/gate.ts` `guardGate`: wraps the gate the window was given; while the two known worlds differ every send is refused with `world-mismatch` (text in `review.ts`), and nothing is queued. Unknown on either side is shown as such and does not block, so a server that has not yet seen the connection keeps working as before.
- `components/CopilotWindow.tsx`: the line "Receiving from: X / Sending to: Y" (`role="group"`, `aria-label="Copilot connections"`, `data-agreement` = `agree`, `mismatch` or `unknown`), shown whenever Copilot is on.

## The pilot

`.claude/skills/copilot-train/scripts/lib/ui.mjs` reads the line (`readConnections`) and `startTraining` asserts Simulacrum on both sides with the window calling it agreement (`assertConnections`); a session on any other combination stops with what the window said.

## Not done here

The Autopilot panel has no Copilot wiring, so its half of the banner and labels is deferred (plan box 69.2, Autopilot part, see the amendment A78).

Tests: `services/copilot-core/src/policy/profile.test.ts`, `ledger/records.test.ts`; `apps/copilot-server/src/app.test.ts`, `app.hints.test.ts`; the game-client files named above, each with its `.test` beside it; `.claude/skills/copilot-train/scripts/train.test.mjs`.
