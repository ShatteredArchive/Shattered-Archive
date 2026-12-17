# Copilot hints: fast, then local, then frontier (Developer Notes)

"What is worth trying in this room?" is answered by the **fastest tier that knows**, and every answer the slower tiers give becomes something the faster tiers
know next time. The code is `apps/copilot-server/src/hints/` (the tiers) and `apps/copilot-server/src/suggest/hintFacts.ts` (how Copilot uses them); the user
scripts are in `docs/userscripts/room-hints/`.

## What was found first (Phase 42)

- The `hint` user script and its C# provider (`/api/agent/room-hints`) are a **word list**: the nouns of the room text turned into commands, minus what the owner's
  logs show the game rejecting. `docs/userscripts/room-hints/evaluate.mjs` measured it against the owner's logs (2026-11-12, 2,036 rooms with a description, 4,053
  variants): **coverage 78.0%** of rooms get at least one suggestion, but **recall only 32.3%** of the things the game recognised in the logs (50.4% of the recognised
  words are not in the room text at all: an unlisted or hidden object no word list can name; 13.7% are lexicon gaps; by verb `open` 80%, `look in` 35%, `enter` 23%,
  `read` 1%).
- **Copilot never used it.** The producer's archive lookup had no endpoint for the interaction sphere (`ENDPOINT.interaction` was undefined), so hints reached
  Copilot only if the model happened to call `archive_interaction` itself.

## The tiers

```mermaid
flowchart TD
  Q["a room: name, exits, description from the recent lines"] --> L{"learned: taught for this room?"}
  L -->|"yes"| A["answer at once, named 'taught'"]
  L -->|"no"| I{"instant: the word list on the DSL site"}
  I -->|"commands"| A2["answer, named 'instant'"]
  I -->|"nothing"| M{"local model allowed (COPILOT_HINTS_LOCAL=1)?"}
  M -->|"yes, and it answers"| A3["answer, named 'local model'"]
  M -->|"no, or nothing"| T["escalate: one open ticket per room per hour (unknown-situation, key hint:room)"]
  T --> C["Claude (or the owner) answers in a session: POST /hints/rules"]
  C --> R["a learned rule: the next ask in this room is answered by the first tier"]
```

| Tier | Where | Cost | Notes |
|---|---|---|---|
| `learned` | a ledger, `rules.jsonl` in the Copilot data folder (`hints/`) | an in-memory lookup | what the owner (`source: owner`) or Claude (`source: claude`) taught; an owner rule beats a Claude rule, the newest wins within a source; a rule is a fact shown to the model, never a command that runs |
| `instant` | `GET /api/agent/room-hints` on the DSL site (needs `COPILOT_ARCHIVE_URL`) | a local HTTP call, 3 s limit | what the findings prove (`findings[].worked`) first, then the other worked commands, then the suggestions, the struck-off ones removed, at most 6 |
| `local` | `POST /api/agent/room-hints/ai` (the owner's Ollama, `hint:ai`) | seconds to minutes, **GPU** | off unless `COPILOT_HINTS_LOCAL=1`: a model is never started silently |
| `escalated` | an `EscalationTicket` for the active character | none | reason `unknown-situation`, sphere `interaction`, situation key `hint:<room>`; with nobody playing there is nothing to file it under, so it is tried again next time |

A tier that throws, times out or answers nothing is "cannot answer" and the next one is asked; no tier's failure is ever a failed suggestion.

## How Copilot uses it

`routeSituation` takes an optional `hints` function and asks it for **every** situation outside a fight (not only when the model is in the interaction sphere);
`createHintFacts` finds the room in the situation (name, exits and sector from the game state, the description from the lines between the room name and the
`[Exits:` line) and gives the prompt a block: `HINTS FOR THIS ROOM (what is worth trying here; the fastest source that knew is named; check before acting)`.
A hint is never a command: whatever Copilot suggests from it still goes through the policy gate and the owner.

**On the Simulacrum, `open <listed exit>` hints are removed** (`dropOpenExits` in `suggest/commandText.ts`, applied to the prompt block and to
`GET /hints`). The word list offers `open` for every listed exit, which is right for the DSL, but merc-mud leaves a closed exit out of the list, so
a listed one is already open. A `open <thing>` that is not a listed direction is kept.

**What the model is told** (Phase 82). The instant tier says which commands the logs prove (`proven`) and which only come from the room text. The prompt gets
two lines: what was answered in this room before, then **at most three guesses**. A taught rule is one line.

**The two worlds.** The log evidence is the DSL's, matched by room name (`hints/scope.ts`). On the Simulacrum it is used only for a room **mirrored** from the DSL
(every Simulacrum room of that name lies in an `arkane_` area), and is called DSL evidence there; in any other room only the guesses from the room text are
left, and a rule taught in the DSL is not used. Recognising a mirrored room needs the Builder (`COPILOT_BUILDER_URL`, see [models.md](models.md)); without it
no room counts as mirrored. A taught rule records the world of the connection it was taught in.

## Routes (Copilot server)

| Route | Answer |
|---|---|
| `GET /hints?title=&description=&exits=N,S` | `{ tier, commands, notes, tried, ms, world }`, with `proven`, `guesses` and `taughtIn` when the tier knows them; 400 for no title, a title over 200 characters, a description over 4,000 or bad exits; 503 without the tiers |
| `GET /hints/rules` | `{ rules }` |
| `POST /hints/rules` | body `{ title, commands: [1-8 lines], source: "owner" \| "claude", note? }`; 201 `{ rule }`; 400 with the reason; the same room, source and day replaces the earlier answer |

## The refinement loop (owner, Copilot, Claude)

1. **Owner, in the game:** `hint` asks Copilot first (what was taught, instantly), then shows the word list. `hint:teach enter orb | look in gate` tells Copilot what works in the room
   you stand in (several commands separated by `|`, because the client splits on `;`). Nothing is sent to the game.
2. **Copilot:** every suggestion asks the tiers about the room; a room nobody knows opens one ticket for it.
3. **Claude, in a teaching or training session:** the open `hint:` tickets are the third tier (see the `copilot-teach` skill): answer from evidence, never by playing, and post the rule.
4. **Measure:** after the word list or the log miner changes, run both measures (below).

## Measuring the hints

Two measures, answering different questions:

| Measure | Run | Question |
|---|---|---|
| `docs/userscripts/room-hints/evaluate.mjs` | with Node, in this repo | from the room text alone, how many of the things the game recognised does the word list name? (the Phase 42 numbers above) |
| `--hint-grade` | in the DSL repo: `dotnet run --project Server/Server.Jobs -- --hint-grade --cut 2026-11-01 --out <report.md>` | of the commands a player is shown, how many do something? It builds the hints from the logs before `--cut` and grades them on the logs after it |

`--hint-grade` reports, for the `hint` alias and for Copilot's six: lines per room, the share of tried commands that did something, the share the game rejected,
the useful things and doors found, and the position of the first useful line. A command the later logs never typed is **unknown**, not wrong. Its `--detail`
file holds words players typed, which can be names: keep it out of every repository.

What the 2026-12-12 grading changed (baseline, alias: 19.1 lines a room, 68% of tried commands useful, 21% rejected):

- the alias no longer lists socials nobody has seen a room answer;
- a word that rooms reject far more often than it does anything (`wall`, `window`, `shelf`, `symbol`) is dropped, unless this room's own history shows it;
- commands the logs prove are listed as `findings[].worked`, and Copilot offers them first;
- "nothing came of it" replies (`noEffect`) no longer count as something that worked.

After: 9.4 lines, 71% useful, 18% rejected, the same share of useful things found; Copilot's six went from 68% useful and 19% rejected to 78% and 13%, and
find 25% of the useful things instead of 17%. Most useful things are still not found: they are words the room text never says.

## Files and tests

| File | Holds |
|---|---|
| `hints/types.ts`, `engine.ts` | the answer shape and the tier selection (stop at the first, escalate once per room per hour) |
| `hints/rules.ts` | the learned rule, its validator, `learnedTier` |
| `hints/instant.ts` | the two clients of the DSL site's routes and what they keep of the answers |
| `hints/scope.ts` | what of an answer may be used in the world of the connection |
| `hints/wiring.ts` | builds the tiers from the config, the character and the ticket ledger |
| `suggest/hintFacts.ts` | the room of a situation and the facts for the prompt |
| `app.ts` | the three routes; `bootstrap.ts` opens the rules ledger |

Tests sit beside each file (`*.test.ts`, 100% on the new files), the routes in `app.hints.test.ts`, the whole path in `bootstrap.test.ts`; the user scripts in
`docs/userscripts/room-hints/hint.test.mjs` (in `pnpm test:guards`).
