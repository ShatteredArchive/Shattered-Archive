# Scope: Quest bot sequences its steps by what the game has answered, so ability lag cannot put it out of step

Item: item.md · Type: proposal · Scoped against: enhancement/routing-questing @ 522b0ef2 (working tree has other items' uncommitted changes) · Date: 2026-12-25
Data classification of this work: Personal, because the replay fixtures are derived from game-server logs (rules: docs/standards/data-classification.md, DRAFT: "owner to confirm", line 3); the code and the plan are internal

## What the work is

The quest bot decides its next step from clocks and counts, but the game answers in order and late whenever its input queue holds casts. The item proposes moving the bot onto "a step is done when the game has answered", with a drain barrier, a room-change progress check for shortcuts and walks, a fallback that looks before it acts, and one shared place for the lag model. The evidence is one run in the game-server log (item.md) and five causes found in the engine.

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| `apps/game-client/src/features/questing/questEngine.ts` (2,596 lines) | Holds every wait named in the item: the alias wait, the gate wait, the buff-cast wait, the walk and fallback | change | `awaitAliasWork` :1344, prompt count :2222, `noteGateLine` :1157, `gateReplyMs` :1147, `tryShortcut` :1168, `walk` :313, `castNextBuff` :484, `sentLog` :245 and :492, `runStartAlias` :1261, `watchAliasWork` :1321 |
| `questing/questHost.ts` (111 lines) | Gives the engine `onCommandSent` (every line that reaches the game, alias lines included), `sendBatch` and `roomTitle` (the room's title only, not its id) | change, if a room id or a barrier hook is needed | :59 `roomTitle`, :91 `onCommandSent` |
| `questing/questConfig.ts`, `questSettingsSchema.ts`, `questWindowModel.ts` | A setting for the ceiling or for stop-versus-fallback, if the owner wants one | change, optional | `walkWhenShorter` is the nearest example of a setting added in all three |
| `questing/` tests: 34 test files; the ones that pin the waits: `questEngine.buffWait.test.ts` (381 lines), `questEngine.shortcut.test.ts` (405), `questEngine.movement.test.ts` (195) | The existing expectations of the timed waits change, and a simulated game with a queue is new | change and new | file list in `questing/` |
| `features/autoleveling/autoleveling-lag.ts` | The lag model both tools use (`lagAllowanceMs`, `effectiveLagMs`); the proposal puts the shared barrier and queue model beside it | change or new neighbour | importers: `autoleveling-engine.ts`, `autoleveling-class-defaults.ts`, `questEngine.ts` |
| `features/movement/movementTracker.ts` (wired in `pages/MainContainer.tsx:53`; the Autopilot imports it) | Already tells a move's success by a room diff (room, sector and exits) with a head-of-queue timeout; the room-change progress check can read it instead of building a second one | read, possibly reuse | header lines 1 to 24 |
| `features/worldmap/route/routeWalker.ts` | The map walker the quest uses for gate landings and Normal quests keeps fixed timeouts of 8 s per step and 15 s per shortcut | change, if the walk is to wait out queued lag | `STEP_TIMEOUT_MS` :31, `SHORTCUT_TIMEOUT_MS` :33, timers :165, :178, :193, :220 |
| `features/questWalk.ts` | The bridge the quest reads the route's position through (`here()`, `state()`) | read | `here` used at questEngine.ts:1115 |
| `features/autoleveling/autoleveling-engine.ts` | The Autopilot has its own queue-build-up and lag handling (`hasQueueBuildup` :971, `lagAllowanceMs` :2297 and :2778) | none now; change only if the Autopilot is moved onto the shared module (Decision 2) | |
| `docs/game/quest-tool.md` (start alias wait, gate shortcut, lines 75 to 92) and `docs/game/autopilot.md` | Describe the waits as built | change | grep of "start alias", "gate" |
| `docs/standards/edge-cases/automation-run-loops.md` | Classifiers that apply to the plan: RUNLOOP-01 (an outer timer shorter than the lag the engine queued), -02, -03, -07, -11, -15 | read; a new classifier may be proposed in the plan | file headings |

Not touched: the C# server, the game server, the site, Docker and compose files, the mobile app.

## Stakeholders

- **The owner**: runs the bot with a buff alias and the gate shortcut, and decides the open points below.
- **Players who run the quest bot** with a start alias, travel buffs or a home gate; the change alters when the bot sends each step.
- **Autopilot users**, if the shared module is adopted there (Decision 2).
- **Documentation**: developer docs for the quest tool and the Autopilot; the in-app text of any new setting.
- **Other active items in the same files**: `2026-12-23_quest-tool-window-and-shadow-route-fixes` (the quest engine and its start alias and shortcut phases) and `2026-12-25_map-findings-reports-and-route-follow-ups` (the walk-or-recall hand-in in `returnToMaster`).

## Data touched

| Data | Class | Read / Write / Store / Send / Log | Change in handling |
|---|---|---|---|
| The commands the bot and the alias send, and the game's replies, in memory | internal | Read | A queue model of what is outstanding is kept in memory for the run; nothing new is stored or sent |
| A sentinel command's reply text | internal | Send / Read | One extra visible command per barrier (see Risks) |
| Replay fixtures built from game-server logs | Personal (the logs name characters, other players and chat) | Read, then Store as a fixture | Must be reduced to command, reply shape and timing, with names and chat removed before anything enters the repo |
| This item's evidence (timings of one run, room names) | internal | Store | Already written without names |

## Inputs for sizing

Not sized: that is for a human. Countable facts:

- 1 package touched for certain (`apps/game-client`); 0 other repos; 0 endpoints, 0 storage keys, 0 migrations, 0 deploy artifacts (the `game-client` container is rebuilt as for any client change).
- `questEngine.ts`: 2,596 lines; 49 `sendCommand(` calls and 17 `setTimeout(` or `setInterval(` calls (counted with `grep -c`). The waits named in the item are 5 of the 17 timers; the rest were not classified.
- 5 causes in the item, each with a line in `questEngine.ts`; 1 route-walker file with 2 fixed timeouts.
- Existing tests: 34 test files in `questing/` (3 pin the waits above, 1,117 lines among them with the lag test of the Autopilot), 1 `autoleveling-lag.test.ts` (136 lines), `movementTracker.test.ts` and `movementTracker.roomCache.test.ts`, `walkScenarios.test.ts` in `worldmap/route`. No test today models a game queue with per-command lag.
- Existing modules that overlap the proposal: 3 (the lag model, the movement tracker, the route walker's timeouts).
- Unknowns: 6 (see below). Decisions for the human: 3.

## Dependencies and order

- The shared barrier and queue model come first; the alias wait, the gate and the fallback then use them, and the route walker after. The Autopilot move, if chosen, comes last.
- The simulated game for tests is needed before any of the waits change, so the old behaviour can be pinned first and the new one compared.
- The two other active items edit `questEngine.ts` too; the changes must be sequenced with them, not merged blindly.
- Nothing outside this repo blocks the work. One live run is needed to confirm the sentinel (Unknown 1); the owner runs it.

## Risks and unknowns

1. **The sentinel is unconfirmed.** `worth` should answer in order behind queued casts (the log shows `stand` answered after the last queued cast), but no run of it behind a long queue exists. It prints about 10 visible lines each time, so a barrier before every step would flood the terminal; a quieter command, or squelching the output, may be needed. Which commands the game answers with no output is not known.
2. **`worth` has other readers.** `level-progress.plugin.ts` learns experience figures from `worth` output (lines 13 to 46), so extra `worth` commands would feed it; whether that is harmful was not checked.
3. **Whether the room id is available to the engine.** `QuestHost.roomTitle` gives a title only and many rooms share titles; the route's `here()` gives an id only when the position service has placed the character, which fails in places the map lacks (the Eclipse Tower). The `movementTracker` room diff works without the map. Which of them the progress check should read is open.
4. **Why the last run stopped is not established.** The client terminal output is not in the server log. The stop came after a walk through the Eclipse Tower; the cause may be the map gap, a walker timeout, or the bot's own stop, and a fix for lag alone may not change it.
5. **The longest legitimate queue.** The run held 62 s of casts; a longer buff list holds longer. The ceiling is unknown until the owner chooses it.
6. **The fixed walker timeouts.** Whether 8 s per step and 15 s per shortcut ever end a walk because of queued lag (and not only because of a real refusal) is not shown by the log; RUNLOOP-01 says the same mistake was made once in the Autopilot.
- A wrong assumption on 1 or 3 would leave the barrier or the room check wrong in the live game while the simulated tests pass; the live run guards that.
- Data (flag for the owner, rule 4 of the classification doc): storing fixtures from game-server logs would store Personal data where none is stored today, unless they are reduced to command text, reply shape and timing with every name and chat line removed or replaced; the check is `scripts/check-private-names.mjs`.

## Out of scope

- Changing quest defaults (`useShortcuts`, `returnByRecall`, `walkWhenShorter`).
- Fixing the Eclipse Tower map gap (its own item).
- The request-time walk-or-recall comparison (deferred in `2026-12-25_map-findings-reports-and-route-follow-ups`).
- Server-side or C# changes; any change to how the game queues commands.
- Rewriting the Autopilot's own lag handling, unless Decision 2 says otherwise.

## Decisions for the human

Answered by the owner on 2026-12-25:

1. **When a wait passes the ceiling with no answer from the game at all: fall back as today** (recall and the usual path), not stop. Consequence for the plan: the fallback must still be the checked one of the proposal (drain, read the room, then choose), so that "as today" means the same destination and not the same unchecked burst; the ceiling is then the one place a wrong fallback can still occur, and its line to the terminal says so.
2. **The Autopilot: the quest bot only for now.** The shared module is built beside `autoleveling-lag.ts` and used by the quest bot; the Autopilot's behaviour and tests stay out of scope.
3. **The sentinel: `worth`.** Consequence for the plan: its ten visible lines and the level-progress plugin's reading of them (Unknown 2) are accepted; the plan must keep the number of barriers per quest low (the alias, the gate and the fallback, not every step) and check that the plugin is not misled.
