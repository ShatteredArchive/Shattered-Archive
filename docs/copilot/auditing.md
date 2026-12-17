# Auditing mode: record the DSL, replay it on the Simulacrum

Auditing is a mode of Copilot **training** (one scenario at a time, never a default). What a player did on the DSL is recorded from the **offline**
game-server logs, the same commands are replayed against the Simulacrum, and the differences are reported. The live DSL service never sees any of it:
nothing in the audit connects to the DSL, and a recording can only be made from a log that already exists.

```mermaid
flowchart LR
  LOG["game-server jsonl (offline)"] --> REC["ActionRecorder: DSL connections only"]
  REC --> STEPS["steps.jsonl (world dsl)"]
  STEPS --> REPLAY["auditReplay"]
  REPLAY -->|"each command"| PORT["SimulacrumPort (the caller's)"]
  PORT --> SIM["the Simulacrum"]
  SIM --> PORT
  PORT --> REPLAY
  REPLAY --> REPORT["report: identical, different, refused, DSL-only"]
```

## The steps

`pnpm --filter @shatteredarchive/copilot-server audit:actions --logs <game-server log folder> --out <steps.jsonl> [--from YYYY-MM-DD] [--to YYYY-MM-DD]`
writes one JSON step per line (`apps/copilot-server/src/world/auditActionsCli.ts`, `actionRecorder.ts`; the pure part is `recordSteps` in
`services/copilot-core/src/audit/record.ts`):

| Field | Meaning |
|-------|---------|
| `index`, `at` | the step's number across the run and its time (ms) |
| `world` | always `"dsl"`: the audit replays the DSL onto the Simulacrum, never a world onto itself |
| `command` | what the player sent, trimmed; a bare Enter is not a step |
| `roomBefore` | the room title when it was sent, when known |
| `expected` | `room` (the title shown afterwards) and `lines` (what the game printed until the next command, ANSI removed) |

Rules the recorder keeps:

- Only a connection to the DSL's own port (`dsl-mud.org:4000`) is read; a connection to the Simulacrum or any other target adds nothing.
- **Nothing typed before the login is recorded** (it is a name and a password), a reconnect records nothing until its own login, and the character's
  name is replaced by `<name>` in every recorded line. A real character name never reaches the steps file.
- A step keeps at most 200 lines. The steps file is game text: it belongs in the private data folders, never in the repo.

## The replay

`auditReplay(steps, port)` (`services/copilot-core/src/audit/replay.ts`) sends each step's command through a `SimulacrumPort` and returns one verdict
per step. The replay owns no connection; the caller supplies the port, which is how the module stays unable to reach the DSL.

| Verdict | Meaning |
|---------|---------|
| `identical` | the same room (when the DSL one is known) and the same lines that matter |
| `different` | it answered, but the room or the lines differ; `differences` names each (`room: "A" -> "B"`, `missing: ...` = the DSL showed it, `extra: ...` = only the Simulacrum did, or `order of the lines differs`) |
| `refused` | the command was not run there: the Simulacrum's own gate refused it, or it is one the replay never sends (`quit`, `password`, `delete`, `shutdown`, `reboot`, `copyover`, `reset`, `suicide`) |
| `dsl-only` | the engine did not know the command (its `Huh?`, or the port's `unknown` flag), unless the DSL answered `Huh?` too, which is then compared as usual |

"The lines that matter" (`compare.ts`): ANSI removed, spaces collapsed, blank lines dropped, a prompt line (`<...>` or `[...]` alone) dropped, the echo
of the command dropped, and every run of digits written as `#` so damage, coins and hit points do not count as differences.

A step whose `world` is not `dsl` makes the whole replay throw before anything is sent. A failure of the port stops the run, so a half-replayed audit
is never mistaken for a whole one. `renderAuditReport(results)` prints the counts and each step that was not identical.

## Limits

- The replay is as good as the recording: two runs of a game differ by chance (a mob wandering, a random message), so a `different` is a lead to read,
  not a defect by itself.
- The Simulacrum is not the DSL (it is the owner's own merc-mud, with its own areas), so a replay is meaningful for the world that mirrors the DSL
  (the Arkane mirror, A67) and for the commands both games share.
- The **live port is not built here**: an adapter that logs in to the Simulacrum and answers `perform` is owner-run (it needs the Simulacrum up and
  a local account) and belongs to the two-connections phase of the plan. The module, the recorder and the report are tested with a scripted port and
  recorded fixtures.

## Tests

`services/copilot-core/src/audit/audit.test.ts` (recording, comparing, replaying, the report), `apps/copilot-server/src/world/actionRecorder.test.ts` and
`auditActionsCli.test.ts` (the offline log to steps, the CLI).
