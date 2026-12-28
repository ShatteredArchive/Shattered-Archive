---
type: proposal
title: Quest bot sequences its steps by what the game has answered, so ability lag cannot put it out of step
slug: 2026-12-25_quest-bot-sequencing-under-game-input-lag
created: 2026-12-25
state: active
data-classification: personal
---

# Quest bot sequences its steps by what the game has answered, so ability lag cannot put it out of step

## Problem or opportunity

The owner ran the quest bot with a start alias (the buff script) and the home gate shortcut. In their words: "it had trouble when my alias ran and the timings of everything fell far out of alignment and it got confused and failed. ... if navigation is happening or shortcuts are being hit, but the room isn't moving there's a high chance we're in some type of ability lag or similar."

The game keeps one input queue per character and works through it in order. Each cast holds the queue for about 3.1 to 3.4 s (about 5 s after one of the skills in this run); a plain move costs about 0.5 s. Everything sent in the meantime, by the alias or by the bot, waits its turn, and its answer arrives late. The bot decides what to do next from clocks and counts, so when the queue is long its decisions run ahead of the game.

### What the game-server log shows (one run, times from the moment the alias ran, T+0; scrubbed: no names)

| T+ (s) | What happened | What it means |
|---|---|---|
| 0.0 | `pq info`, then the start alias sends 17 casts in one burst | the queue now holds 17 casts, about 62 s of work |
| 0.0 to 45 | one cast answer about every 3.3 s | the game is working through the queue in order |
| 48.1 | the bot sends `stand` and `c fly` | the alias is judged done, with 4 casts still queued (dark immunity, giant strength, intimidate, duskblade) |
| 50.6 | the bot sends the gate cast | behind the 4 queued casts and the fly cast |
| 55.1 | "You lost your concentration." (the queued giant strength cast) | the bot takes it as the gate's answer and sends the gate again at T+55.1 |
| 59.1 | the second gate's wait (4 s) runs out with no gate answer | "no answer": the bot sends `recall`, the whole 18-step home path and `pq request` in one burst |
| 71.6 | the first gate opens (the gate cast of T+50.6) | the bot is now somewhere it did not plan for |
| 74.9 | the second gate opens | |
| 78.1 onward | `recall`, then the path steps, one per 0.5 s | the path was written for the recall room, and happened to start from it, so this run reached the task master by luck |

After the task master the run went on for about 12 s: the first quest was cleared by the bot, a second was asked for, and the map walked toward it. One step was refused ("Alas, you cannot go that way."), the walk went back and up through the Eclipse Tower gateway and the orb, and the last command it sent was a step south of the Chamber of Rest. Nothing was sent for the next two minutes. The client's own terminal output is not in the server log, so why it stopped is not established here; the Eclipse Tower area is one the map has no rooms for (see `2026-12-23_map-breaks-at-the-base-of-the-eclipse-tower`).

### Causes found in the code (`apps/game-client/src/features/questing/questEngine.ts`)

1. **The alias is judged finished too early.** `awaitAliasWork` (line ~1344) continues when 2.5 s have passed with nothing sent and "every line it sent has had its prompt", counted as one `game:char-data` event each (line ~2222). Any prompt counts: the one answering `pq info` and `a` before the casts, ticks, and lines another player or an immortal causes. In this run 17 prompts had arrived when 13 of the 17 casts were done. The 2.5 s quiet window is shorter than the gap between two casts (3.1 to 3.4 s), so it is true between every pair of casts.
2. **An answer is credited to the wrong command.** `noteGateLine` (line ~1157) takes any "You lost your concentration." while a gate is awaited as the gate's answer; here it belonged to a cast the alias had queued earlier, so a second gate was sent for nothing.
3. **The lag allowance does not see the alias's casts.** `gateReplyMs` (line ~1147) adds `lagAllowanceMs(sentLog, ...)` to the 4 s base, but `sentLog` holds only the bot's own casts; the 17 alias casts are not in it (only the bot's own travel-buff and gate casts are), so the wait was 4 s plus a few seconds for `c fly`, not the 20 s the queue needed.
4. **Silence is read as failure, and the fallback is a burst.** On "no answer" `walkHome` / `fromRecall` (lines ~1200 and ~1180) send `recall`, the whole path and the request at once, from wherever the character is, without knowing whether the gate is about to open. The two gates and the recall all ran.
5. **Nothing checks that the room moved.** A step or shortcut is taken as done when its text arrives or its timer ends, never by comparing the room before and after.

## Proposed work

A design from the log review, for the owner to accept, change or reject. Nothing is built yet.

**The principle.** The game's input queue is first in, first out. A command is finished when its answer has arrived, and not before. So the bot should move on by what the game has said, use a timer only as a safety net, and never act on silence by sending more.

1. **A drain barrier.** A small helper, `whenDrained(callback)`, sends one harmless sentinel command (candidate: `worth`, which the bot already sends and which has a fixed first line, "Your current worth:") and calls back when its answer arrives. Because the queue is in order, that answer means everything sent before it has been processed, the alias's casts included. This replaces "quiet for 2.5 s and enough prompts" for the start alias, and is used before any step that must not run early (the gate, the recall, the first step of a walk).
2. **Send a gate only into an empty queue.** Order: travel buffs, barrier, then the gate cast. The next cast result ("You step through a gate and vanish.", "You failed.", "You lost your concentration.", not enough mana) is then the gate's answer, because nothing else is queued. This removes the wrong-command credit without parsing who a line belongs to.
3. **A progress check by room, for every shortcut and walk step.** After a gate or a walk step the bot expects the room to change. The room comes from the GMCP room data the position service already reads. If it has not changed when the step's allowance ends, decide by evidence, in this order:
   - the game is still answering earlier commands (prompts or cast results are still arriving, or the barrier has not come back): this is lag, so wait again, resend nothing, fall back to nothing;
   - the game refused the step ("Alas, you cannot go that way.", "The ... is closed.", "You can't"): replan, as the route walker already does;
   - the barrier has come back and the room is the same: the step really failed, so take the fallback.
4. **A fallback that checks first.** When a gate has failed or been silent, the bot drains the queue, reads the room, and only then chooses: the room is a gate landing, so go on by the map from there; the room is still the hall, so recall and walk the usual path; the room is somewhere else, so ask the position service and replan. It never sends recall, the path and the request in one burst after a silence.
5. **Lag budgets that see everything sent.** The alias's lines, which `api.onCommandSent` already reports, go into `sentLog` with the cast lag from the Autopilot's catalog (`lagAllowanceMs` and `castLagMs` already exist), so the allowance of every wait covers the whole queue and not just the bot's own casts.
6. **A hard ceiling that stops, not improvises.** If a wait passes a ceiling (for example 3 minutes with no answer at all), the bot stops and says what it was waiting for and what it last saw. It does not guess.
7. **One shared place.** The barrier, the queue model and the progress check live in one module that the quest engine uses first and the Autopilot can use later (`autoleveling-lag.ts` already holds the lag model for both).

**How it would be proven.** A simulated game for the tests: a first-in-first-out queue where each command takes its lag (casts 3.1 to 5 s, moves 0.5 s, instant commands 0), fed with this run's command stream and with the lag scaled 1x to 4x. The tests assert what the bot sent and when: nothing is sent before the barrier, the gate is sent once into an empty queue, a silent gate never produces a recall plus path burst, a refused step replans, and a stuck room stops the run with a clear line. The replay harness over the game-server logs (`walkScenarios`) then checks the walks of past runs still come out the same.

## Who benefits

The owner and every player who runs the quest bot with a buff alias or the gate shortcut, and later the Autopilot, which has the same queue and the same kind of waits.

## Constraints and known unknowns

- The sentinel is a guess to confirm: `worth` is cheap and unique, but the game must answer it in order with the casts. The log shows this for `stand` (answered after the last queued cast), but a sentinel run in the live game would settle it. A different command may be better.
- How long the longest legitimate queue is (the alias of this run held 62 s; a longer buff list holds longer), which sets the ceiling.
- Why the run stopped in the Eclipse Tower is not established; the client terminal output of that run is needed. It may be the map gap of the earlier item, not lag.
- No change to the quest defaults is proposed here. Other open decisions: stop or fall back at the ceiling (recommended: stop), and whether the Autopilot is brought onto the same module in this item or after.

## Related

- `2026-12-25_map-findings-reports-and-route-follow-ups` (same engine, the walk-or-recall hand-in)
- `2026-12-23_quest-tool-window-and-shadow-route-fixes` (the quest tool, start alias and shortcut phases)
- `2026-12-23_map-breaks-at-the-base-of-the-eclipse-tower`
- `apps/game-client/src/features/autoleveling/autoleveling-lag.ts` (the lag model both tools can share)
- Log: the game-server log of 2026-12-25 (UTC 2026-12-26), `server.log-2026-12-26.jsonl`, from 02:22:35 to 02:24:16 UTC
