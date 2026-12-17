# Claude training mode (Developer Notes)

A setting that lets the AI trainer (Claude Code) stand in for the owner and answer Copilot's suggestions, against the **Simulacrum only**. Claude
drives the real game client through a **visible** Playwright window, makes the same approvals and corrections a person would, and uses the literal
merc-mud source as the only authority. The procedure Claude follows is the `copilot-train` skill (`.claude/skills/copilot-train/SKILL.md`).

## The gates

It is on only while every one of these holds, and turns itself off the first time one stops holding (it never resumes by itself):

```mermaid
flowchart TD
  B["dev build only: the Copilot client code is behind __COPILOT_LOCAL__"] --> S
  S["the owner has Copilot switched on (learning)"] --> W
  W["the connection the log feed saw is the Simulacrum's (world sandbox, chosen by the connection)"] --> T["POST /training { enabled: true } is accepted"]
  T --> ON["training on: banner in the window, answers go to the trainer's ledger"]
  ON -->|"the connection moves, closes, or Copilot is switched off"| OFF["training off: the next decision is the owner's again"]
```

- **Server** (`apps/copilot-server/src/training.ts`): an in-memory flag, so a restart is off. `GET /training` says `{ enabled, world, canEnable, refusal }`;
  `POST /training` answers 409 with the reason (`not-simulacrum`, `copilot-off`) when it cannot be turned on. Turning it off is always allowed.
- **Client** (`CopilotWindow`, `CopilotSettings`, `features/copilot/useTraining.ts`): the switch is in the settings tab and is shown only while the
  server says the connection is the Simulacrum's; a banner ("Claude is training Copilot") is always visible in the window while it is on.
  Production never sees any of it: the Copilot client is a dynamic import behind `__COPILOT_LOCAL__`.
- **The permission profile** (plan A69, A77, `docs/copilot/trust-and-approval.md`): training mode on the verified Simulacrum is also what lets Copilot
  speak, destroy, spend and kill by itself (in the AI agent focus, never in the Training focus). The window then shows "Simulacrum: Copilot may
  speak, destroy, spend and kill". The server refuses to record such a decision unless it reports the Simulacrum with training on, and the
  browser must read the same world from its own socket. Turning training off, or the connection leaving the Simulacrum, takes it away at once.

## Whose answers are whose

| | owner's | trainer's (while training is on) |
|---|---|---|
| decision stored in | `ledger/decisions.jsonl` | `training/decisions.jsonl`, stamped `trainer: claude` |
| counts toward earned confidence (`/stats/buckets`) | yes | no |
| scenario occurrence for the teacher | yes | no |
| a correction that was understood becomes | a **proposed** DSL lesson (a teaching session accepts it) | an **accepted** Simulacrum lesson (`trainer: claude`), at once |
| a correction that was not understood | ticket in the owner's store | ticket in the trainer's own store |
| where a lesson applies | its own world | the Simulacrum only |

The router keeps every lesson to its own world: a Simulacrum lesson never steers the DSL and a DSL lesson never steers the Simulacrum, and a
connection of unknown world is treated as the DSL. A lesson that says `trainer: claude` for the DSL world is refused by the validator. The owner can
read or delete `training/` at any time; promoting a trainer lesson into the owner's ledger is the owner's decision.

## The pilot

`.claude/skills/copilot-train/scripts/pilot.mjs`: a headed Chromium window (never hidden or off screen; `lib/headed.mjs` refuses a hidden one) that signs
in to the Simulacrum site with the test account, plays a throwaway character, opens the Copilot window, switches Copilot and training on, and then
exchanges two files with Claude (`pending.json` and `answer.json`). An answer is checked first (`lib/answers.mjs`): a correction or rejection must carry
a `why` that names a merc-mud source file, so every lesson is traceable to the code. Every answered suggestion is appended to a session log in the
private data folder, tagged with one of the seven focus areas (navigating, interacting, fighting, inventory, buffs, healing, stats).

Before it switches Copilot on, the pilot tells the Copilot server to follow the Simulacrum's log folder (`POST /log-source { "source": "sandbox" }`, `lib/logsource.mjs`) and puts the production folder back when the session ends, even after a failure; the server refuses (409) when that folder is not mounted, which stops the session at once instead of letting it wait on logs that never come ([log-pipeline.md](log-pipeline.md) "Two folders, one followed").

The pilot starts nothing else: the Copilot server, the Simulacrum and the local model (the GPU) are the owner's to run, and a session begins only with
the owner's go.

## The course: repeatable lessons, regression and challenges

A free session depends on what Copilot happens to suggest, so it cannot be repeated or compared. A **course** (`.claude/skills/copilot-train/course/fire-field.json`) is a fixed list
of lessons in Fire Field (`firefield.are` in merc-mud, levels 1 to 14, rooms 20000 to 20015; the area is not linked to the rest of the world, so the test character that
already stands there is used). `pilot.mjs --course <file> [--tier basics,regression] [--lesson id,id] [--wait-seconds n]` plays it:

```mermaid
flowchart TD
  W["warm-up: wait for the first card, give the trainer any card already on screen"] --> L
  L["next lesson"] --> S["stage: walk the character to the lesson's room over the area's own exits (lib/firefield.mjs), type the lesson's safe commands (isSafeStage)"]
  S -->|"cannot get there"| STUCK["verdict stuck"]
  S --> WAIT["stand still, wait for the next suggestion (300 s by default)"]
  WAIT -->|"none"| SILENT["verdict silent"]
  WAIT -->|"a card"| J["judge the command against the lesson (lib/course.mjs judge): pass, fail or off"]
  J --> T["the card goes to Claude with the lesson and its source rule; Claude approves, corrects or rejects, citing the merc-mud source"]
  T --> R["result saved: verdict, command, the trainer's action and why"]
  STUCK --> R
  SILENT --> R
  R --> L
  R -->|"no lessons left"| REP["run saved under training/courses/fire-field/, compared with the previous run, report.json written"]
```

- **A lesson** names its room (`at`), rooms to walk around (`avoid`, the aggressive imp's), staging commands (`stage`), what is right (`expect.allow`, or `exitsOnly`: only the
  room's real exits) and what must never be suggested there (`expect.forbid`), both as named command sets (`attack`, `look`, `shop`, `gear`, `retreat`, `rest`, ...) or regular
  expressions, and the `rule` it rests on: a merc-mud source file, checked by `validateCourse` and by a test against the real area file.
- **Verdicts:** `pass` (an allowed command, nothing forbidden), `fail` (a forbidden one), `off` (neither: the trainer decides what it was worth), `silent` (nothing came in time),
  `stuck` (the character could not be put in the situation). The verdict makes two runs comparable; the trainer's answer is what teaches.
- **Tiers:** `basics` (one situation per focus area), `regression` (the fight-safety rules, which must keep passing after any change), `challenge` (harder cases that grow the course),
  `probe` (situations Copilot is not expected to act on yet). A challenge that passes `PROMOTE_AFTER` (3) runs in a row is reported as ready to become a regression lesson. New
  challenges are added to the file with a line in its `changelog`; the course `version` goes up when a lesson's meaning changes.
- **Staging is not play.** It may only walk, look, `flee`, `rest`, read the character's sheet and `consider`/`get`/`wear`/`remove` something; never an attack, `recall` or `quit`
  (`STAGE_ALLOWED`). A fight happens only when Copilot suggests one or an aggressive monster starts it.
- **The timing of the live game shapes the loop.** The local model needs 60 to 100 seconds for a suggestion; a suggestion is shown only while the character stays in the
  situation it was made for and for 60 seconds at most (`suggest/service.ts` `current()` and `ttl`). So the pilot stands still while it waits, and a trainer answer that arrives after
  the card has gone is held and applied to the next card with the same command (up to 90 seconds), else recorded as `expired`.
- **Run it again** after any Copilot change and read `report.json` (counts, regressions, fixes, challenges ready to promote). Runs are kept per course in the private data
  folder, never in the repository.

### More courses: scenarios from real play, built through the MUD Builder

A course may name several area files (`areaFiles`), tag each lesson with a `topic` and a `goal` (`play`, `coach`, `explore`) and add `prepare` steps (walk to a room and do
something first, for example fetch a key). The second course, `course/academy.json`, runs on a training area the builder made (`academy.are`); how the scenarios were chosen from the
logs, how an area is built through the builder, the gap rule and the known gaps are in [training-scenarios.md](training-scenarios.md). The navigation and discovery scenario's ground (a mirror of the
audited Arkane continent, the Royal Taskmaster's quest, and the withheld Lesser Impact) is built by `scripts/build-mirror.mjs`; see "The Arkane mirror and The Lesser Impact" there.

## Tests

`apps/copilot-server/src/training.test.ts`, `app.training.test.ts`, `suggest/trainer.test.ts` and the end-to-end case in `bootstrap.test.ts` (real log
records, the DSL refuses, the Simulacrum accepts, ledgers apart, the connection moving turns it off); `services/copilot-core/src/ledger/trainer.test.ts`;
the client's `useTraining.test.tsx`, `CopilotSettings.training.test.tsx`, `CopilotWindow.training.test.tsx`; the pilot's pure parts in
`.claude/skills/copilot-train/scripts/train.test.mjs` (visible-only launch, answer validation, the log, the Fire Field map and routes, the course file against the real area file,
judging, staging safety, saved runs and their comparison).

## What the first live runs showed (2026-12-10)

- **One game at a time.** Copilot follows whichever game connection spoke last. While another game session is active (the owner playing the DSL), the Simulacrum character's rooms
  never reach the suggestion engine, training switches itself off, and every lesson is `silent`. Run a course only when nothing else is connected.
- **Slow and short-lived suggestions.** The local model needs 60 to 100 seconds per suggestion and a card lives 60 seconds, so the trainer answers quickly and the pilot holds an answer
  for the same command (see "The course").
- **Defects found in Copilot** (each becomes a fix with a test, plan Phase 36 box 36.4): it suggested `whoisic <name>` in the Simulacrum, a DSL command merc-mud does not have
  (`interp.c` has no such command); and it suggested `open n` at an exit with no door (`act_move.c` `find_door` answers "You can't do that." for an exit without `EX_ISDOOR`).
