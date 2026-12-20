# Scope: Smaller archive expert answers with the same or better quality

Item: item.md · Type: proposal · Scoped against: ShatteredArchive `enhancement/routing-questing` @ b37f9e59, Shattered-AI
`feature/Autopilot-and-more` @ 24ca2b3 plus its uncommitted changes of 2026-12-19 · Date: 2026-12-19
Data classification of this work: Personal (rules: docs/standards/data-classification.md, DRAFT)

## What the work is

Maintain or improve the quality of the Shattered Archive expert answers while reducing how much prompt an agent needs for them. The
experts already compute in scripts, so the cost is in the text returned. The work is about tool results, not tool definitions.

## Found while scoping

**Real sessions do not receive the whole of the longest answer.** `qwen-cli` cuts every tool result to a budget before the model sees it:
12,288 characters on the default 32k window (`qwen-cli/src/history.ts:19-32`, applied at `qwen-cli/src/chat.ts:197`, window default at
`qwen-cli/src/config.ts:55`). The cut drops the end of the text. For the best-gear question:

| Form | Characters | Cut off | What the model loses |
|---|---|---|---|
| `archive_ask` | 17,904 | 5,616 | the clarifying questions, warnings and the rules |
| The simulator's own tool | 13,287 | 999 | the end of the answer; each section probed was still present |

**The benchmark does not see the same thing.** It cuts at 16,000 (`tools/model-bench/src/run.mjs:20` and `:184`), so an answer between
12,288 and 16,000 characters is whole in a benchmark run and cut in a real session.

**Token counts are higher than first stated.** `history.ts:25` records about 2.5 characters a token, measured on a real session. At that
rate the two forms above are about 7,200 and 5,300 tokens (22% and 16% of a 32k window). `item.md` used 4 characters a token.

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| `Shattered-AI/tools/archive-mcp` | Builds and shrinks the answers | change | `src/runtime.mjs:25` (budgets), `:86` (answer view), `:113` (`compactResult`); `src/server.mjs:17` (`MAX_CHARS`), `:31-46` (`leanResult`), `:59-61` (which form is sent) |
| Expert definitions | Hold the recipe, rules and answer shape that travel with answers | change | `tools/archive-mcp/experts/*.json` |
| `Shattered-AI/qwen-cli` | Caps results; its routing preface also sends the recipe and rules, so they can reach a model twice | change | `src/history.ts:19-32`, `src/chat.ts:197`, `src/archive-route.ts:82-92` |
| `Shattered-AI/tools/model-bench` | Judges quality; uses its own cap | change | `src/run.mjs:20`, `:184`; `src/archive.mjs:14` |
| `archive_data` container | Serves the same tools over SSE and bakes the code into an image | config (rebuild) | `docker-compose.cuda.yml:325-363`, `tools/archive-mcp/Dockerfile:1` |
| `ShatteredArchive/apps/copilot-server` | Reads the expert definitions folder, not tool answers | affected only if definition files change shape | `deploy/docker-compose.shattered-archive-experimental.yml:506`, `apps/copilot-server/src/suggest/wiring.test.ts:157` |

## Stakeholders

| Who | Why |
|---|---|
| Players asking through an agent | They get the answers, and today can get a cut one |
| The owner | Runs the local models, approves GPU benchmark runs, commits and deploys |
| `qwen-cli` sessions | Main consumer found in the code |
| Benchmark runs | Results before and after a shape change may not be comparable |
| Cloud agents using the `archive_*` tools, including sessions in this repository | They receive the changed answers, but the shape is not designed for them (decision 2) |
| LAN clients of `archive_data` | `docker-compose.lan-data.yml` publishes the service to the LAN; the shape is not designed for other clients (decision 2) |
| Developer docs | `Shattered-AI/doc/archive-mcp.md`, `doc/tooling.md` (generated), `doc/qwen-cli.md`, `doc/model-benchmark.md`, `.ai-experts/*.md` (48) |
| End-user docs | None found for the answer shape |

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| Public game data (classes, items, areas, boards) | Public | Read, send to the model | Shape only |
| Player offers and notes from game logs, with character names | Personal | Read, send to the model | Shape only |
| Raw game log search results (`archive_logs`, this machine only) | Personal | Read, send to the model | Shape only |
| Tool results in `qwen-cli` session records | Personal | Store, log (`qwen-cli/src/chat.ts:196`) | None expected |
| Tool results in benchmark run files | Internal or Personal | Store | None expected |
| Route log of questions (`ARCHIVE_ROUTE_LOG`) | Personal | Log | None expected |

Nothing found moves data to a higher class. Restricted data is not involved.

## Inputs for sizing

Not sized: that is for a human.

- Repos: 1 to change (Shattered-AI); ShatteredArchive holds this item and reads the expert definitions.
- Areas that build, cap or judge answers: 3 (`tools/archive-mcp`, `qwen-cli`, `tools/model-bench`).
- In `tools/archive-mcp`: 50 expert definitions, 47 handlers, 49 test files, 51 `registerTool(` calls in `server.mjs`, 83 `await check(`
  lines in `scripts/live-check.mjs` (file and line counts).
- Test files naming `compactResult` or `leanResult`: 4 (`grep -l` over `tools/archive-mcp/test`).
- Questions measured: 5. One of the 5 is over the 12,288 cap.
- Deploy artifacts: 1 image (`archive_data`). No database change, migration, secret or nginx change found.
- New or changed endpoints: none found to be required.
- Unknowns listed below: 7.

## Dependencies and order

- A quality judgement by model needs a benchmark run, and GPU runs need the owner's go.
- The benchmark's cap and the session's cap differ today. Until they agree, a benchmark result does not show what a session would see.
- `Shattered-AI/.ai-plans/20261021-1816-dsl-context-tool-cost.md` has steps open that change the same context (step 3, a stable tool set;
  step 7, a benchmark run).

## Risks and unknowns

1. How often a real session has had a result cut. Session records were not read: they hold personal data.
2. Which other questions exceed 12,288. Only five were measured; item lists, boards, log searches and routes were not.
3. How much of an answer a model uses, so what can be left out without loss. Not measured.
4. Whether past benchmark grades were affected by the different cap.
5. Real token counts per answer for the models in use.
6. Which clients besides `qwen-cli` and the benchmark depend on the current fields (LAN clients, cloud agents).
7. Result limits of those other clients.

If a wrong assumption is made about what a model needs, rules such as "state the source" or "do not invent a price" could stop reaching it
and answers would get less honest without any test failing.

## Out of scope

- The cost of tool definitions and routing (the existing Shattered-AI plan).
- New experts or new game data.
- Changing which model is used, or the window size.
- The C# agent API's own response shapes, unless planning finds that trimming has to happen there.

## Decisions for the human

Answered by the owner on 2026-12-19:

1. **The cut in real sessions:** kept inside this item, not filed as a separate bug. Cut answers continue until this work changes it.
2. **Which consumers set the shape:** the local 32k models only.
3. **One call or several:** decided in the plan, by comparing both on the benchmark.
