# Tech plan: Quest bot sequences its steps by what the game has answered, so ability lag cannot put it out of step

Item: item.md · Scope: scope.md · Planned against: enhancement/routing-questing @ 522b0ef2 (working tree holds other items' uncommitted changes; line numbers are as of this tree) · Date: 2026-12-25
Standards: docs/standards/typescript.md (Naming and layout, Types and nullability, Errors, Async and state, Testing)  ·  Data classification: personal (replay fixtures come from game-server logs; only command text, reply kinds and timing are kept)
Edge-case catalog: docs/standards/edge-cases/automation-run-loops.md, shared-event-bus.md, game-text-state.md, connection-lifecycle.md, game-data-privacy.md  ·  Classifiers added (user-approved 2026-12-25): RUNLOOP-16, RUNLOOP-17 (written to automation-run-loops.md at planning time)

## Goal

After this work, the quest bot never sends its next step while the game is still working through commands already sent. The start alias counts as finished only when the game has answered a sentinel sent after its last line; the home gate is cast into an empty queue and judged by the room it lands in; every reply wait is the base wait plus the lag the game still has queued; a silent gate leads to a checked fallback, not a burst. Proof: a simulated first-in-first-out game replays the logged run (17 queued casts, a queued failure, a gate behind them) at 1x to 4x lag and the bot sends the gate once, sends no recall-and-path burst, and reaches the task master.

Binding decisions from the owner (scope.md, 2026-12-25): at the ceiling the bot falls back as today (but the checked fallback); the quest bot only, the Autopilot is not moved; the sentinel is `worth`.

## Out of scope

- Quest defaults (`useShortcuts`, `returnByRecall`, `walkWhenShorter`); the Eclipse Tower map gap; the request-time walk-or-recall comparison.
- Moving the Autopilot onto the new module (its own lag handling stays); any C#, server, Docker or compose change; the mobile app.
- A new setting: the ceiling is a constant (`BARRIER_CEILING_MS`), not a player option.

## Workflows (before and after)

### W1 — A quest cycle's start: alias, travel buffs, gate, walk        changed by: Phases 2, 3
Before  (entry `runStartAlias` questEngine.ts:1261, `tryShortcut` :1168)

```mermaid
flowchart TD
  A["pq start, then runStartAlias (:1261)"] --> B["the alias sends its lines, the game queues them"]
  B --> C{"awaitAliasWork (:1344): 2.5 s with no send AND prompts counted >= lines sent"}
  C -- "any prompt counts, ticks and broadcasts too" --> D["continues while casts are still queued"]
  D --> E["stand, then each travel cast waits 2.5 s for a reply (BUFF_REPLY_MS :174), silence means already on"]
  E --> F["gate cast sent, waits 4 s plus the lag of the bot's OWN casts (gateReplyMs :1147)"]
  F -- "any 'lost your concentration' line" --> G["gate cast again (a queued alias cast was blamed)"]
  F -- "no gate line in time" --> H["recall, the whole home path and pq request, in one burst (walkHome)"]
  F -- "You step through a gate and vanish" --> I["walkToPlace by the map"]
```

After  (NEW and CHANGED steps marked)

```mermaid
flowchart TD
  A["pq start, then runStartAlias"] --> B["the alias sends its lines, the game queues them"]
  B --> C{"CHANGED: 2.5 s with no send decides only WHEN to send the sentinel"}
  C --> S["NEW: sentinel worth sent, wait for Your current worth (drain barrier)"]
  S -- "answered: the queue is empty" --> E["stand, travel casts, each waits 2.5 s PLUS the queued lag (CHANGED)"]
  S -- "ceiling 180 s" --> CE["says so, carries on as today"]
  E --> S2["NEW: drain barrier again, then note the room key"]
  S2 --> F["gate cast sent into the empty queue, waits 4 s PLUS the queued lag (CHANGED)"]
  F -- "ok line" --> P["NEW: wait for the next prompt, then compare the room key"]
  P -- "room changed" --> I["walkToPlace by the map"]
  P -- "room unchanged" --> K["NEW: checked fallback"]
  F -- "failed line, cap not reached" --> G["gate cast again, one in flight"]
  F -- "no line in time" --> R["NEW: drain barrier, then compare the room key"]
  R -- "room changed (the line was missed)" --> I
  R -- "room unchanged or ceiling" --> K
  K --> H["one visible line, then recall, the home path and pq request, sent from an empty queue"]
```

### W2 — One step of a map walk under queued lag        changed by: Phase 4
Before  (`routeWalker.ts` `sendStep`, timers :165, :178, :193)

```mermaid
flowchart TD
  A["a step is sent"] --> B["timer STEP_TIMEOUT_MS 8 s (:165)"]
  B -- "the placed arrival comes" --> C["next step after SETTLE_MS"]
  B -- "8 s pass, queued casts still running" --> D["walk ends: the move was not confirmed"]
```

After

```mermaid
flowchart TD
  A["a step is sent"] --> B["CHANGED: timer 8 s plus the lag the game still has queued (deps.lagMs, at most 20 s)"]
  B -- "the placed arrival comes" --> C["next step after SETTLE_MS"]
  B -- "the game refuses the step" --> R["replan or end at once, as today (not delayed by lag)"]
  B -- "the extended time passes" --> D["walk ends: the move was not confirmed"]
```

## Standards applied

TypeScript (docs/standards/typescript.md):
- **Naming and layout:** the shared module sits beside `autoleveling-lag.ts` as `autoleveling-queue.ts` (kebab-case like its neighbours); quest files stay camelCase; tests are co-located; the simulated game is `autoleveling-queue.testkit.ts` (a test helper like `questEngineTestKit.ts`, imported only by tests).
- **Types and nullability:** no new `any` in production; the new host member is optional (`roomKey?`) so hosts and tests without it keep working.
- **Errors:** a listener that throws is swallowed with nothing logged beyond a fixed line; no game text, names or command text in any warning.
- **Async and state:** every timer the barrier or the waits start is cleared by stop, emergency stop and connection close; the shared log's listener has a unique key and an unsubscribe; a test proves no timer fires or command is sent after stop.
- **Testing:** co-located tests; observable behaviour (what was sent and when) over a simulated queue; every added branch covered.

## Edit map

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| `apps/game-client/src/features/autoleveling/autoleveling-queue.ts` (new) | - | - | `lagOfCommand`, `createCommandLog`, `sharedCommandLog`, `createDrainBarrier`, `DEFAULT_CAST_LAG_MS`, `BARRIER_CEILING_MS` | 1 |
| `.../autoleveling/autoleveling-queue.test.ts` (new) | - | - | unit tests incl. EVENTBUS and RUNLOOP rows | 1 |
| `.../autoleveling/autoleveling-queue.testkit.ts` (new) | - | - | the simulated game: ordered queue, per-command lag, prompts, injected unrelated prompts and failures | 1 |
| `.../autoleveling/autoleveling-lag.ts` | 39-44 and 78 | `lagAllowanceMs`, `abilityNameFromCommand` | read, reused (no change expected) | 1 |
| `.../questing/questEngine.ts` | 172, 174 | `MOVE_REPLY_MS`, `BUFF_REPLY_MS` | the waits become base + allowance | 2 |
| same | 180, 182 | `ALIAS_QUIET_MS`, `ALIAS_MAX_MS` | quiet decides when to send the sentinel; max stays the alias ceiling | 2 |
| same | 245, 492, 1192 | `sentLog` | removed: the shared log is the one owner | 2 |
| same | 247, 1322-1335, 2222-2225 | `aliasWork.prompts`, `watchAliasWork`, the char-data handler | the prompt count is removed | 2 |
| same | 1344-1366 | `awaitAliasWork` | quiet, then barrier, then `done` | 2 |
| same | 391-405, 482-495 | `castRefresh`, `castNextBuff` | reply timers use base + allowance | 2 |
| same | 970-982 | `handleQuestLines` loop, `noteGateLine(plain)` | feeds `barrier.note(plain)` first | 2 |
| same | 1986-2057 | `stopBot`, `isActive`, `onConnectionClosed` | barrier cancelled, counted as active, log reset | 2 |
| same | 1145-1215 | `GATE_REPLY_MS`, `gateReplyMs`, `noteGateLine`, `tryShortcut` | drain before the cast, armed answers, room key, checked fallback | 3 |
| same | 1405-1446 | `recallWalk`, `walkHome` | entered only from a drained, verified state | 3 |
| same | 73-95 | `QuestHost` type | `roomKey?: () => string | null` | 3 |
| `.../questing/questHost.ts` | 59, 91 | `roomTitle`, `onCommandSent` | `roomKey` from `getRoomData()` (room and exits) | 3 |
| `.../questing/questEngineTestKit.ts` | 29-40 | host `sendCommand` | dispatches `shatteredarchive:command-sent` as the live app does | 2 |
| `.../questing/questEngine.buffWait.test.ts`, `questEngine.shortcut.test.ts` | whole files (381, 405 lines) | the old timing expectations | updated to the new rules, plus new cases | 2, 3 |
| `.../questing/questEngine.alias.queue.test.ts`, `questEngine.lagRun.test.ts` (new), `__fixtures__/aliasGateRun.json` (new) | - | - | simulated-queue tests and the scrubbed replay | 2, 5 |
| `.../worldmap/route/routeWalker.ts` | 31, 33, 45, 165, 178, 193, 220 | `STEP_TIMEOUT_MS`, `SHORTCUT_TIMEOUT_MS`, `RouteWalkerDeps` | optional `lagMs` dep added to the timers | 4 |
| `.../worldmap/route/routeWalker.test.ts` | - | the timeout tests | new lag cases | 4 |
| `.../worldmap/useWorldMap.ts` | 138-150 | `sharedRouteWalker` | passes `lagMs` from the shared log | 4 |
| `docs/game/quest-tool.md` | 75-77, 90-92 | alias wait, gate shortcut | rewritten to the built behaviour, W1 After diagram added | 2, 3, 5 |
| `docs/game/autopilot.md` | 348-366 | the lag section | one pointer: the quest tool uses the queue module, the Autopilot keeps its own | 1 |
| `docs/shattered-maps/route-guide.md` | 77 | walker timeouts | the lag extension and W2 After diagram | 4, 5 |
| `docs/game/emergency-stop.md` | 43-44 | quest tool row, walker row | checked: stop now also cancels the barrier | 2 |
| `docs/standards/edge-cases/automation-run-loops.md` | end | RUNLOOP-16, RUNLOOP-17 | written (approved) | planning |
| `autoleveling/.ai-context`, `questing/.ai-context`, `worldmap/.ai-context` | - | - | context the code cannot tell (why `worth`, ordered queue, one owner of the log) | 1, 2, 4 |

Doc impact (`node scripts/check-doc-impact.mjs --files ...`, this session): docs/game-client.md, docs/game/autopilot.md, docs/game/emergency-stop.md, docs/game/quest-tool.md, docs/game/questbot.md, docs/shattered-maps/route-guide.md, docs/shattered-maps/surfaces.md, docs/shattered-maps/worlds.md, plus the three folder indexes. Rows above own the real ones; `game-client.md`, `surfaces.md`, `worlds.md` and `questbot.md` are expected "checked, still accurate" (the first three name `useWorldMap.ts` generally; `questbot.md` is the retired plugin's account).

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| E1 | RUNLOOP-16 | A tick prompt, a channel line or an immortal line arrives while an alias's casts are queued | The alias is not finished until the sentinel is answered, at 1x and 4x lag | Phase 1 `autoleveling-queue.test.ts`, Phase 2 `questEngine.alias.queue.test.ts` |
| E2 | RUNLOOP-17 | A queued cast fails ("lost your concentration") while the gate wait is open | The gate is sent only after a drain; the failure line answers nothing of the gate's; the gate is cast once | Phase 3 `questEngine.shortcut.test.ts` |
| E3 | RUNLOOP-01 | A reply arrives later than the base wait but inside the queued lag | The wait is base + allowance (capped at 20 s), so the run continues; with no reply at all it reaches the ceiling and falls back with one visible line (owner decision: fall back, not pause) | Phases 2, 3 tests: delayed reply, no reply |
| E4 | RUNLOOP-02 | The barrier or the ceiling wait is pending when Stop is pressed | Stop ends it at once; nothing is sent afterwards | Phase 2 stop test with fake timers |
| E5 | RUNLOOP-03 | The gate cast fails and is retried | One in flight; retry only after the previous answer; capped by `buffRetries`; "not enough mana" is not retried; the retry wait includes the allowance | Phase 3 retry tests |
| E6 | RUNLOOP-05 | The connection closes while a barrier, a gate wait or a ceiling wait is pending | All are cancelled, the log is reset, one visible line (already: "Connection lost, stopped"), nothing is sent after | Phase 2 close test |
| E7 | RUNLOOP-06 | The emergency stop is pressed during a barrier | The engine reports itself active and stops: `isActive` counts a pending barrier; the sentinel is not sent again | Phase 2 emergency-stop test (extends `questEngine.emergencyStop.test.ts`) |
| E8 | RUNLOOP-07 | The sentinel's reply or a gate line arrives after Stop | Nothing is sent | Phase 2 and Phase 3 late-reply tests |
| E9 | RUNLOOP-11 | "You step through a gate and vanish." and the room data arrive in either order | The decision is made after the next prompt, from the room key, with the same result in both orders | Phase 3 order test |
| E10 | RUNLOOP-14 | A "Your current worth:" block arrives with no barrier open (the player typed `worth`, a plugin asked) | Nothing is started or sent by it | Phase 1 test |
| E11 | EVENTBUS-01 | The shared log listens to `shatteredarchive:command-sent` | A unique key (`commandLog::command-sent`); an app listener with the default key still receives every event, before and after | Phase 1 test |
| E12 | EVENTBUS-02 | The quest engine and the route walker both read the lag | Exactly one owner listens (the shared log); both read it; one event adds one entry | Phase 1 test |
| E13 | GAMETEXT-01 | The allowance is an estimate from sent text | It is capped (20 s), counts only commands that carry lag, and is cleared when a barrier is answered; an unknown ability counts 0, never a guess above the floor | Phase 1 tests |
| E14 | CONNLIFE-02 | A new session starts after a drop | The log and any pending barrier are empty; nothing learned in the old session delays the new one | Phase 2 close-then-start test |
| E15 | PRIVNAME-01, PRIVNAME-02 | The replay fixture comes from a game-server log | Only command text, reply kind and time offset are kept; no name, chat or tell; test titles and comments carry none | Phase 5 `check-private-names.mjs` and a fixture scan |
| E16 | - | An alias sends no line at all (or the name matches no alias) | No sentinel is sent; the run continues at once as today | Phase 2 test |
| E17 | - | Another sender's `worth` reply (a plugin) arrives before the sentinel's | The barrier may close early; the following waits still carry the allowance, so the harm is bounded; stated in the docs | Phase 1 test pins the behaviour |
| E18 | - | The sent text is empty (hidden input) or ends in CR LF (`n\r\n`) | Empty is ignored; text is trimmed before classification | Phase 1 table test |
| E19 | - | The gate says ok but the room key is unchanged, or the landing room shares the hall's title and exits | Treated as not landed: checked fallback (recall works from anywhere); never a map walk from a wrong room | Phase 3 tests |
| E20 | - | The host has no `roomKey` (tests, other hosts) | The room check is skipped and the gate's ok line decides, as before | Phase 3 test |
| E21 | - | The walker's step is refused ("Alas, you cannot go that way.") while the queue is busy | The refusal replans or ends at once; lag never delays it | Phase 4 test |
| E22 | - | The walker waits for a reply that never comes | It ends at 8 s plus the allowance (at most 28 s), not later | Phase 4 test |
| E23 | - | The lag scaled 1x, 2x, 3x, 4x | At every scale: nothing is sent before the barrier's answer, the gate is sent once, no recall burst | Phase 5 `questEngine.lagRun.test.ts` |

Classifiers not applicable:
- RUNLOOP-04: the work is in the web client (no background-suspended timers); the mobile app is out of scope.
- RUNLOOP-08: no typed-only control is touched; RUNLOOP-09: no recast of an active effect is added (the travel-buff logic keeps its own rule); RUNLOOP-10: no "any of" list; RUNLOOP-12: no new run mode; RUNLOOP-13: no fight handling changes; RUNLOOP-15: no destination handling changes.
- GAMETEXT-02: no full listing is captured; CONNLIFE-01, -03, -04: no socket, per-connection store or character gate is touched.
- LOGPIPE, TESTENV: no log job or device test is built.

## Verification toolbox

- Targeted tests: `bash -c 'cd /c/Projects/ShatteredArchive && pnpm exec jest --config ./jest.config.cjs --runInBand --testPathPatterns "<pattern>"'` (patterns: `autoleveling-queue`, `features/questing`, `route/routeWalker`).
- Full package suite: `pnpm --filter game-client test` (runs `--runInBand`); expected noise: jest's "coverageReporters is not supported in an individual project configuration" notice.
- Coverage of new code: add `--coverage --collectCoverageFrom="apps/game-client/src/features/autoleveling/autoleveling-queue.ts"` (and the changed files of the phase).
- Typecheck: `pnpm typecheck`. Lint: `pnpm exec eslint --max-warnings=0 <changed files>`. Names: `node scripts/check-private-names.mjs`. Documentation: `node scripts/check-doc-impact.mjs .ai-plans/active/2026-12-25_quest-bot-sequencing-under-game-input-lag` (the item is moved by `/implement-plan`).
- No API, UI or screenshot checks: no endpoint, no component and no stylesheet change (the new `[QuestBot]` lines go to the terminal).
- Deploy for the owner's live run: `bash -c 'cd /c/Projects/ShatteredArchive && docker compose -f deploy/docker-compose.shattered-archive-experimental.yml build game-client'`, then `... up -d --no-deps game-client`, then `docker exec shatteredarchive-game-client-1 sh -c "grep -l '<new line text>' /usr/share/nginx/html/assets/*.js"`. Game-client container only; never `game-server`.
- Live check (the owner runs it; Unknowns 1 and 3 of scope.md): one quest start with the buff alias and the gate; read from the game-server log that `worth` was answered after the last cast, and that the room key changed at the gate.

## Phases

### [x] Phase 1 — The command log and the drain barrier, with a simulated game
Goal: a tested module answers "how long is the game still busy with what was sent" and "tell me when the game has answered everything sent so far", and a simulated first-in-first-out game exists to prove it.
Depends on: nothing
Workflow: none (nothing is wired yet)

Work
- [x] 1.1 `features/autoleveling/autoleveling-queue.ts` (new): `lagOfCommand(text)` (trims CR LF, empty is ignored, `c`/`cast` spells by `abilityNameFromCommand` from `autoleveling-lag.ts`: catalog lag when known, else `DEFAULT_CAST_LAG_MS` 3,100; moves, looks and unknown plain commands count 0), exports `DEFAULT_CAST_LAG_MS` and `BARRIER_CEILING_MS` (180,000)
- [x] 1.2 same file: `createCommandLog({ now })` with `record(text)`, `allowanceMs()` (through `lagAllowanceMs`), `markDrained()`, `reset()`; `sharedCommandLog()` bound once to `shatteredarchive:command-sent` with the key `commandLog::command-sent`, and `__resetSharedCommandLogForTests()`
- [x] 1.3 same file: `createDrainBarrier({ send, log, now, setTimer, clearTimer })`: `drain(done)` sends `worth` once (a second `drain` while pending joins the pending one), `note(plain)` closes it on `^Your current worth:`, `cancel()`, `pending()`, the ceiling calls `done('ceiling')`; a reply with no barrier open does nothing; `done('drained')` calls `log.markDrained()`
- [x] 1.4 `autoleveling-queue.testkit.ts` (new): `createGameQueueSim({ scale })` over fake timers: commands queue in order, each reply is emitted when the command is reached, each lag holds the queue (casts 3,100 ms times scale, moves 500 ms, instant commands 0), a prompt follows each reply, and `injectPrompt()`, `injectLine(text)` and `queueFailure(n)` add unrelated prompts, lines and a failing cast
- [x] 1.5 Tests `autoleveling-queue.test.ts`: classification table (E18), allowance of a 17-cast burst and its cap and its reset on a drained answer (E13), the barrier behind a 17-cast burst with unrelated prompts at 1x and 4x (E1), ceiling, cancel and late reply sends nothing, single flight, a reply with no barrier open (E10), an earlier `worth` reply closes it early (E17), shared log: unique key and app listener coexists (E11), one event is one entry (E12)
- [x] 1.6 Docs and indexes: `features/autoleveling/.ai-context` (why a sentinel, why the queue is in order and where the proof is, that the Autopilot keeps its own handling); `docs/game/autopilot.md` one pointer sentence in the lag section (checked, no behaviour change)

Sign-off
- [x] 1.S Exit gate verified and recorded in test-results.md: build · typecheck · lint · all tests of game-client · coverage of `autoleveling-queue.ts` · the doc-impact check reports 0 unresolved

State on exit: the module and the simulator exist and are tested; nothing in the product imports them yet.

### [x] Phase 2 — The start alias is finished when the game has answered
Goal: the start alias wait ends only on the sentinel's answer, every reply wait carries the queued lag, and stop, emergency stop and connection close cancel the barrier.
Depends on: Phase 1
Workflow: W1 (first half)

Work
- [x] 2.1 `questEngine.ts` `awaitAliasWork` (:1344) and `watchAliasWork` (:1322): the 2.5 s send-quiet only decides when to send the barrier; remove the prompt count (`prompts` field :247, increment :2223); with no line sent, skip the barrier (E16); a ceiling answer prints the existing "did not go quiet in time. Carrying on with the quest." line
- [x] 2.2 the engine creates one drain barrier over `api.sendCommand` and the shared log; `handleQuestLines` (:980 region) calls `barrier.note(plain)` before the other readers; `isActive()` (:2017) counts a pending barrier; `stopBot` (:1986) cancels it; `onConnectionClosed` (:2041) cancels it and resets the log
- [x] 2.3 `castNextBuff` (:482) and `castRefresh` (:391): the reply timers become base + `sharedCommandLog().allowanceMs()`; the manual `sentLog` (:245, :492, :1192) is removed (the log is fed by `command-sent`)
- [x] 2.4 `questEngineTestKit.ts` host `sendCommand`: also `DispatchEvent('shatteredarchive:command-sent', { text })`, as the live app does
- [x] 2.5 Tests: new `questEngine.alias.queue.test.ts` over the simulator (the 17-cast burst with a tick prompt and a channel line: `stand` is not sent before the sentinel's answer, 1x and 4x; no alias lines: no sentinel; ceiling: carries on with the line; stop mid-barrier then the late reply: nothing sent (E4, E8); connection close (E6, E14); emergency stop (E7)); update `questEngine.buffWait.test.ts` where it asserts the prompt-count rule; a travel cast behind queued casts is not marked "on" by silence
- [x] 2.6 Docs and indexes: `docs/game/quest-tool.md` (the alias paragraph :77), `docs/game/emergency-stop.md` (checked), `features/questing/.ai-context`

Sign-off
- [x] 2.S Exit gate verified and recorded in test-results.md: build · typecheck · lint · all tests of game-client · coverage of the changed lines of `questEngine.ts` · doc-impact 0 unresolved · the first half of the W1 After diagram matches the behaviour as built

State on exit: the alias wait and the buff and refresh waits are lag-aware; the gate still works as before.

### [x] Phase 3 — The gate goes into an empty queue and is judged by the room
Goal: the home gate is cast only after a drain, its answer is not borrowed from another cast, and the bot falls back only after checking the room.
Depends on: Phase 2
Workflow: W1 (second half)

Work
- [x] 3.1 `questHost.ts` (:59) and the `QuestHost` type: `roomKey?: () => string | null`, from `getRoomData()` (the room title and its exits joined); a missing room gives null
- [x] 3.2 `tryShortcut` (:1168): after `stand` and the travel casts, drain, record the room key, then cast the gate; the gate wait is `GATE_REPLY_MS` + allowance; `noteGateLine` (:1157) answers only while the wait is armed (after the send)
- [x] 3.3 answers: ok then wait for the next prompt (the `game:char-data` the engine already reads) and compare keys (changed: `ensureTravelBuffs` then `walkToPlace` as today, unchanged: checked fallback); silent then drain then compare keys (changed: as ok, unchanged or ceiling: checked fallback); failed: retry as today, one in flight, capped by `buffRetries`; no mana: as today; a host without `roomKey`: the ok line decides (E20)
- [x] 3.4 the checked fallback: one visible `[QuestBot]` line saying what was seen and how long it waited, then the existing `walkHome` / `recallWalk` (:1414, :1437), entered only after a drain so the burst goes into an empty queue
- [x] 3.5 Tests in `questEngine.shortcut.test.ts` over the simulator: the logged run (a failing cast queued ahead: the gate is cast once, no second gate (E2); the gate lands late: no recall burst; the order of the ok line and the room data both ways (E9); ok with the room unchanged (E19); silent gate that landed (drain then key changed); silent and unchanged then fallback with its line; ceiling fallback (E3); no mana and the retry cap (E5); stop and late lines (E8); no `roomKey` (E20)); update the existing tests that expected an immediate burst on silence
- [x] 3.6 Docs and indexes: `docs/game/quest-tool.md` (the gate shortcut :92, and the W1 After diagram once Phase 5 confirms it), `questing/.ai-context`

Sign-off
- [x] 3.S Exit gate verified and recorded in test-results.md: build · typecheck · lint · all tests of game-client · coverage of the changed lines of `questEngine.ts` and `questHost.ts` · doc-impact 0 unresolved · the W1 After diagram matches the behaviour as built

State on exit: the quest bot's start sequence is lag-aware end to end; the route walker still has its fixed timers.

### [x] Phase 4 — The route walker waits out queued lag
Goal: a map walk is not ended by "the move was not confirmed" while the game is still working through queued casts, and a refusal still ends or replans at once.
Depends on: Phase 1
Workflow: W2

Work
- [x] 4.1 `routeWalker.ts` `RouteWalkerDeps` (:45): optional `lagMs?: () => number`; the step timers (:165, :178, :193) and the shortcut timer (:220) wait `STEP_TIMEOUT_MS` / `SHORTCUT_TIMEOUT_MS` plus `deps.lagMs?.() ?? 0` (read when the timer is set)
- [x] 4.2 `useWorldMap.ts` `sharedRouteWalker` (:138): `lagMs: () => sharedCommandLog().allowanceMs()`
- [x] 4.3 Tests in `routeWalker.test.ts`: a reply at 12 s with a 20 s allowance continues the walk; no reply ends at 8 s plus the allowance (E22); a refusal during lag replans or ends at once (E21); the shortcut timer likewise; no `lagMs` dep: today's timings (the existing tests stay green)
- [x] 4.4 Docs and indexes: `docs/shattered-maps/route-guide.md` (:77), `features/worldmap/.ai-context`

Sign-off
- [x] 4.S Exit gate verified and recorded in test-results.md: build · typecheck · lint · all tests of game-client · coverage of the changed lines · doc-impact 0 unresolved · the W2 After diagram matches the behaviour as built

State on exit: the walker is lag-aware; with an empty queue its timings are the same as before.

### [ ] Phase 5 — The logged run replayed, the documentation, the final checks
Goal: the owner's run is a test, the documents describe what was built, and every package check is green.
Depends on: Phases 2, 3, 4
Workflow: W1, W2

Work
- [x] 5.1 `questing/__fixtures__/aliasGateRun.json` (new): built by a scratchpad script from the logged run (not committed): command text (spell names), time offsets and reply kinds only, no names, chat or room text beyond the room keys as placeholders; scanned (E15)
- [x] 5.2 `questEngine.lagRun.test.ts` (new): replays the fixture through the simulator at 1x, 2x, 3x and 4x lag (E23): nothing is sent before the sentinel's answer, the gate is sent once, no recall-and-path burst, the quest is requested only at the task master
- [x] 5.3 Documentation sweep: `docs/game/quest-tool.md` (both W1 After halves in one diagram), `docs/shattered-maps/route-guide.md` (W2 After), the three folder indexes; `node scripts/check-doc-impact.mjs` reports 0 unresolved with `test-results.md` recording each "checked, still accurate" path (including `docs/game-client.md`, `surfaces.md`, `worlds.md`, `questbot.md`)
- [x] 5.4 Full checks: `pnpm --filter game-client test`, `pnpm typecheck`, eslint on every changed file, `node scripts/check-private-names.mjs`, coverage of the new and changed code
- [x] 5.5 Deploy the `game-client` container and verify a new line is in the served bundle (toolbox)
- [ ] 5.6 The owner's live run: one quest start with the buff alias and the gate, then read the game-server log: `worth` answered after the last cast, the gate cast once, the room changed at the gate (scope Unknowns 1 and 3). deferred: needs the owner's character in the game; it stays unticked until the owner has run it and the result is recorded

Sign-off
- [x] 5.S Exit gate verified and recorded in test-results.md: build · typecheck · lint · all tests of game-client · coverage · doc-impact 0 unresolved · both After diagrams match the behaviour as built

State on exit: everything is built, tested and deployed to the local game-client; the live confirmation of the sentinel is the owner's.

## Risks and rollback

- Each phase after Phase 1 reverts on its own, in reverse order; Phase 1 only adds files. There is no stored data, no migration and no setting to roll back.
- The sentinel's ten visible lines appear at each barrier (three per quest at most: the alias, the gate, the fallback); the level-progress plugin reads `worth` output and may take extra readings (scope Unknown 2); Phase 2 checks what it does with them and records it.
- If the live run shows `worth` is not answered in order behind queued casts (scope Unknown 1), the barrier command is one constant; the owner's Decision 3 allows a quieter command to be found then.
- The two other active items edit `questEngine.ts`; `/implement-plan` re-checks the anchors at the start of each phase.

## Plan amendments

### A1 (2026-12-25, Phases 2 and 3: minor, no decision needed)
Original plan: Phase 2 wires the alias barrier and the lag-aware waits; Phase 3 adds the gate drain, the room key and the checked fallback. What changed while building, and why:
- Phases 2 and 3 were built together (the gate code shares the barrier, the log and the shortcut tests with Phase 2); the exit gate ran once over both and is recorded under both.
- The drain before the gate is skipped when the log says nothing that carries lag was sent since the game last answered (`drainIfBusy`): one `worth` fewer per quest, same guarantee.
- While the alias barrier is out the bot keeps listening to the alias's lines (not its own sentinel): a line sent behind the sentinel makes it ask again (a script that casts only after it saw the affects). Not in the plan; found by thinking through the existing "asks for the affects first" test.
- A gate line that arrives while the sentinel after a silent gate is out still answers the gate (the gate stays armed until the drain ends), so a late "You step through a gate" is not lost on a host without a room reader.
- The prompt after the gate line is waited for at most GATE_SETTLE_MS (3 s) before the room is read, so a missing prompt cannot hold the bot.
- Wider impact: `questEngineTestKit.ts` dispatches the `command-sent` event and resets the shared log for each bot; the simulated game's `send` takes an `announce` flag so a test whose host already announces does not count a command twice; four existing tests (buffs, shortcut) changed their timelines because a cast sent behind another cast now waits its base plus the queued lag.
- Phase 4: the replan timer (routeWalker.ts, the search for another way after a refused exit) is NOT lengthened: it waits for the map's search, not for a reply of the game, so queued casts do not delay it. The step timers, the retry after opening a shut way and the shortcut timer are. (Edit map row 4 listed the replan timer; this narrows it.)
- Phase 5: the replay fixture is read with fs (like the map's walk scenarios) because a JSON import is outside the game-client tsconfig include. The W1 After diagram in docs/game/quest-tool.md is the corrected as-built version of the plan's (it adds the re-ask when the alias sent behind the sentinel, the skipped drain, the late gate line and the 3 s settle wait); the W2 After is unchanged in meaning.
- Scope check: files touched are all in the Edit map except `autoleveling-queue.testkit.ts` (planned) and `questHost.test.ts` (a test of the new `roomKey`, same folder).

## Progress log
- 2026-12-25: item, scope (owner's decisions recorded) and plan written; RUNLOOP-16 and RUNLOOP-17 approved by the owner and added to the catalog.
- 2026-12-25: implementation started on the owner's instruction to build the whole plan without pausing; item moved to active/. Phase 1 done: autoleveling-queue.ts (log, barrier, shared log), the simulated game and 42 tests, 100% coverage; one deviation: the test kit also takes an onSent callback so a test can feed its own log (no plan change).
- 2026-12-25: Phases 2 and 3 done together: the alias is finished by the sentinel, every reply wait adds the queued lag, the gate is cast into an empty queue and judged by the room, with the checked fallback (A1). Full game-client suite 498 suites, 8,519 tests green; typecheck and eslint clean; questing 35 suites, 716 tests.
- 2026-12-25: Phase 4 done: the walker's step and shortcut timers add deps.lagMs() (the shared log's allowance), wired in useWorldMap.sharedRouteWalker; refusals still end or replan at once (A1). Worldmap suites 76, 1,510 tests green.
- 2026-12-25: Phase 5 done except 5.6: fixture and replay at 1x to 4x, docs and both After diagrams, full suite 499 suites and 8,536 tests green, typecheck, eslint, private-names, doc-impact; game-client container redeployed (bundle checked). 5.6 (the owner's live run) stays open as deferred.

## Plan sign-off
- [ ] Every phase above is ticked (work, sign-off and heading boxes)
- [x] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved (2026-12-25)
- [x] The After diagrams are in the developer doc(s) (docs/game/quest-tool.md, docs/shattered-maps/route-guide.md) and match the built behaviour
- [ ] Owner sign-off recorded: Signed off by the user on <yyyy-mm-dd>
