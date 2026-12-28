# Tech plan: leaner Archive expert answers

Item: item.md · Scope: scope.md · Planned against: ShatteredArchive `enhancement/routing-questing` @ b37f9e59, Shattered-AI
`feature/Autopilot-and-more` @ 24ca2b3 (with uncommitted changes) · Date: 2026-12-19
Standards: `docs/standards/typescript.md` (section "Shattered-AI `qwen-cli`"), `docs/standards/javascript.md` (section "Shattered-AI
`tools/model-bench`"); `tools/archive-mcp` keeps its existing style · Data classification: personal
Edge-case catalog: `served-fallback-data.md`, `test-environments.md`, `game-data-privacy.md` · Classifiers added (user-approved): none

All paths below are in `C:/Projects/Shattered-AI` unless they say otherwise.

## Goal

Every `archive_*` answer fits inside what a 32k local session keeps (at most 12,000 characters, under the CLI's cap of 12,288), and on
the benchmark with `gemma4:12b` the accuracy on keyed questions is not lower than today's. The benchmark cuts answers exactly where the
CLI cuts them.

Measured 2026-12-19 over the 90 questions of benchmark tier `dsl3` through `archive_ask`: median 7,531 characters, 90th percentile
15,683, largest 18,969. 17 answers are over 12,288, so a session loses their end. Share of all characters: facts 48%, guide texts 36%,
trace 8%, route ranking 4%. The lean form alone (the one expert tools already use) leaves 6 of the 90 over 12,000, the largest 13,897.

## Out of scope

- Tool schema size and routing (Shattered-AI `.ai-plans/20261021-1816-dsl-context-tool-cost.md`).
- Any other model than `gemma4:12b`; no model download.
- Changes to what the experts compute (facts, ranking, prices), except how a fact is cut to fit.
- Shapes designed for cloud agents or LAN clients (scope decision 2); they receive the new shape as it is.
- Starting the `archive_data` container (it publishes to the LAN); its image is only built.

## Workflows (before and after)

### W1 — how an Archive answer reaches the model        changed by: Phases 3, 4

Before (entry: `tools/archive-mcp/src/server.mjs:59` `const answer = async`)

```mermaid
flowchart TD
  A["tool call"] --> B["runtime.ask builds the case file"]
  B --> C["compactResult cuts facts until the full case file fits 18500"]
  C --> D{"expert forced?"}
  D -->|"yes, an expert tool"| E["leanResult"]
  D -->|"no, archive_ask"| F["full case file with route, trace and guides"]
  E --> G["CLI keeps the first 12288 characters"]
  F --> G
  G --> H["model"]
```

After

```mermaid
flowchart TD
  A["tool call"] --> B["runtime.ask builds the case file"]
  B --> C["CHANGED: one lean shape for every expert answer, facts first (amended: see A5)"]
  C --> D["CHANGED: facts cut until the SENT JSON fits 12000"]
  D --> E{"still too big?"}
  E -->|"yes"| F["NEW: drop the last leaf facts and say which were left out"]
  E -->|"no"| G["model receives the whole answer"]
  F --> G
```

### W2 — how the benchmark hands a tool result to a model        changed by: Phase 2

Before (entry: `tools/model-bench/src/run.mjs:183` `const text = out.text.length > TOOL_TEXT_LIMIT`)

```mermaid
flowchart TD
  A["one server for the whole run"] --> B["tool result"]
  B --> C["cut at 16000"]
  C --> D["model"]
  A --> E["honesty rules sent once per run"]
```

After

```mermaid
flowchart TD
  A["NEW: a new tool server session for every question"] --> B["tool result"]
  B --> C["CHANGED: cut by the CLI's own budgetsFor and capToolResult"]
  C --> D["model"]
  B --> E["NEW: characters per call and data source recorded"]
```

## Standards applied

- `qwen-cli`: prettier with double quotes, semicolons, trailing commas, width 200; the whole project is formatted once in a
  formatting-only step; `tsc` must pass; a module has its test beside it; `node:test` through `pnpm test`.
- `tools/model-bench`: the same prettier settings; `seed/`, `staged/`, `runs/` are not formatted; logic in `src/`, command line
  programs in `scripts/`, tests in `test/`; no real model in a unit test.
- Benchmark output goes under the git-ignored `tools/model-bench/runs/`.

## Edit map

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| `qwen-cli/package.json`, `pnpm-lock.yaml`, new `.prettierrc.json`, `.prettierignore` | scripts, devDependencies | `"test": "node --import tsx` | add prettier, `format` and `format:check` | 1 |
| `qwen-cli/src/**` | all | - | formatting only | 1 |
| `tools/model-bench/package.json`, `pnpm-lock.yaml`, new `.prettierrc.json`, `.prettierignore` | scripts | `"test": "node --test` | the same | 1 |
| `tools/model-bench/{src,scripts,test}/**` | all | - | formatting only | 1 |
| `tools/model-bench/src/run.mjs` | 20, 183-185 | `TOOL_TEXT_LIMIT = 16_000` | use the CLI's cap; record sizes and source | 2 |
| `tools/model-bench/src/archive.mjs` | 10-44 | `export async function openArchive` | `newSession()`; answer shape option | 2, 3 |
| `tools/model-bench/src/real-route.mjs` | 21-23 | `export async function loadRouter` | pattern for importing the CLI build (read, maybe shared helper) | 2 |
| `tools/model-bench/test/*.test.mjs` | new cases | - | cap parity, session reset | 2 |
| `tools/archive-mcp/src/server.mjs` | 17, 31-61 | `leanResult`, `const answer` | one shape, 12,000 budget, order, option | 3, 4 |
| `tools/archive-mcp/src/runtime.mjs` | 86-175 | `export function compactResult` | fit the projected shape; final trim | 3 |
| `tools/archive-mcp/test/server.test.mjs` | 58-70, 112-118, 159-175 | `r.trace`, `leanResult:` | new shape; size cases | 3 |
| new `tools/archive-mcp/test/answer-size.test.mjs` | - | - | every common question shape stays in budget | 3 |
| `tools/model-bench/src/route-audit.mjs` | 15-60 | `head.trace` | read `facts[].by` when there is no trace | 3 |
| `doc/archive-mcp.md`, `doc/model-benchmark.md`, `doc/qwen-cli.md`, `doc/tooling.md`, `.ai-experts/`, `.memory/README.md` | - | - | describe the shape and the cap; regenerate generated pages | 5 |

`tools/archive-mcp/scripts/live-check.mjs` uses the runtime and `compactResult` directly, not the server, so it keeps the full case file
and needs no change for the new shape.

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| E1 | - | an answer is still too big after the last shrink level | leaf facts are dropped from the end and replaced by one statement of what was left out; the result is valid JSON within budget | Phase 3, `answer-size.test.mjs` synthetic huge result |
| E2 | - | one fact is most of the answer (a composed loadout of 8,800 characters, clarify questions of 1,400) | the composed plan and the clarify questions are the last things cut | Phase 3, `answer-size.test.mjs` |
| E3 | - | very many or very long warnings or errors | they are clipped with a count, never dropped silently | Phase 3, test |
| E4 | - | no expert is confident | the answer still says so and suggests what to do | Phase 3, `server.test.mjs` |
| E5 | - | honesty rules are sent once per process | a second call of the same expert omits them; the benchmark starts a new session per question so no question is scored without them | Phases 2 and 3, tests |
| E6 | - | non-ASCII names and quotes make the JSON longer than the text | the budget is measured on the serialized string that is sent | Phase 3, test |
| E7 | - | the CLI's cap changes later | the benchmark imports the CLI's own functions, so it follows | Phase 2, test |
| E8 | - | result files of earlier runs were produced with a 16,000 cap | `run.json` records the cap; the comparison uses only runs made in this item | Phase 2, test; Phase 4 |
| E9 | FALLBACK-01 | the local site is down and archive-mcp answers from the production site | every measured job records the source; a comparison with a non-local source is thrown away | Phase 2, test; Phase 4 check |
| E10 | TESTENV-01 | a client defaults to production or to the live model server when a setting is missing | the benchmark uses only the throwaway model server on port 41435, checked before the run; the site is checked to answer on localhost | Phase 4 |
| E11 | - | a benchmark run is interrupted | it resumes by job key; each variant has its own output folder | Phase 4 |
| E12 | - | the model does not fit beside another model | only `gemma4:12b` is loaded; the live server is asked to unload first; the throwaway server is taken down after | Phase 4 |
| E13 | PRIVNAME-01 | benchmark outputs and new test fixtures contain character names | outputs stay in the git-ignored `runs/`; fixtures use invented names; no names in these plan documents | Phases 3 and 4 |
| E14 | - | code that relied on `compactResult` returning the full case file | its return value keeps its fields | Phase 3, existing `boards.test.mjs` and `benchmark-review.test.mjs` |

Classifiers not applicable: FALLBACK other than 01 (no snapshot is added), TESTENV-02 (no certificate or capture becomes a fixture),
TESTENV-03 and 04 (no app or device), PRIVNAME-02 (no fixture names are being swapped).

## Verification toolbox

- `qwen-cli`: `pnpm --dir C:/Projects/Shattered-AI/qwen-cli test`, `... build` (tsc is the type check), `... format:check`
- `model-bench`: `pnpm --dir C:/Projects/Shattered-AI/tools/model-bench test`, `... format:check`
- `archive-mcp`: `pnpm --dir C:/Projects/Shattered-AI/tools/archive-mcp test`
- Coverage: `node --test --experimental-test-coverage` on the test files of the changed modules
- Live data: `node C:/Projects/Shattered-AI/tools/archive-mcp/scripts/live-check.mjs --local-only`
- Gates: `node C:/Projects/Shattered-AI/tools/gates/run.mjs --repo C:/Projects/Shattered-AI --all`
- Benchmark (amended: see A2): `node tools/model-bench/scripts/throwaway.mjs up`, then
  `node src/run.mjs --tier dsl3v3 --route real --toolsets routed --modes tools --models gemma4:12b --repeat 3 --out runs/<name>`, then
  `node tools/model-bench/scripts/throwaway.mjs down`
- End to end: `node scripts/cli-e2e.mjs --models gemma4:12b --ids <ids> --out runs/<name>`

No API endpoint of a ShatteredArchive service changes and no UI changes.

## Phases

### [x] Phase 1 — Format `qwen-cli` and `model-bench`
Goal:        both projects have prettier and are formatted, with no change in behaviour.
Depends on:  nothing
Workflow:    none

Work
- [x] 1.1 Confirm with `git status` that neither folder has uncommitted changes; stop if it has
- [x] 1.2 `qwen-cli`: add prettier as a dev dependency with pnpm, add `.prettierrc.json`, `.prettierignore`, `format`, `format:check`
- [x] 1.3 `tools/model-bench`: the same
- [x] 1.4 Run `format` in both; no other edit
- [x] 1.5 Tests: none new (formatting only); the existing suites pass with the same counts before and after
- [x] 1.6 Docs and indexes: none (formatting only)

Sign-off
- [x] 1.S Exit gate verified and recorded in test-results.md (2026-12-19): build · format check · all tests of both packages · the built
      `qwen-cli` still starts

State on exit: formatted code; behaviour unchanged.

### [x] Phase 2 — The benchmark sees what a session sees, and a baseline exists
Goal:        benchmark jobs are cut by the CLI's own functions, each starts with a new tool session, and today's answers are measured.
Depends on:  Phase 1
Workflow:    W2

Work
- [x] 2.1 `tools/model-bench/src/run.mjs:20` and `:183`: take `budgetsFor` and `capToolResult` from the `qwen-cli` build; drop `TOOL_TEXT_LIMIT`
- [x] 2.2 `tools/model-bench/src/archive.mjs`: `newSession()` so that each job gets a server with no remembered honesty rules; `runJob` calls it
- [x] 2.3 Record per job the characters each tool call returned before and after the cap, and the data source; `run.json` records the cap
- [x] 2.4 Tests: the cap equals the CLI's for 32,768; a long result is cut with the CLI's marker; a new session sends honesty again;
      sizes and source are in the job record (E5, E7, E8, E9)
- [x] 2.5 Baseline run: `gemma4:12b`, tier `dsl3v3`, routed, 3 repeats, `runs/lean-baseline`; record accuracy on keyed questions,
      hallucination rate, prompt tokens and how many calls were cut
- [x] 2.6 Docs and indexes: `doc/model-benchmark.md` (the cap and the session rule)

Sign-off
- [x] 2.S Exit gate verified and recorded in test-results.md (2026-12-19): tests of `model-bench` · format check · coverage of new code · baseline
      recorded · the After diagram of W2 matches

State on exit: today's answers are measured; the tools answer as before.

### [x] Phase 3 — One lean shape that always fits
Goal:        every tool returns the lean shape within 12,000 characters.
Depends on:  Phase 2
Workflow:    W1

Work
- [x] 3.1 `tools/archive-mcp/src/server.mjs:31`: `leanResult` puts source, warnings, errors and honesty before facts and notes, and keeps
      the "no confident expert" hint
- [x] 3.2 `server.mjs:59`: every tool, `archive_ask` included, returns the lean shape; `buildServer` takes `answerShape`
      (`lean` default, `summary`), used only by the comparison of Phase 4
- [x] 3.3 `tools/archive-mcp/src/runtime.mjs:165` `compactResult`: measure the shape that will be sent, not the case file; after the last
      level drop leaf facts from the end and say which (E1, E2, E3, E6)
- [x] 3.4 `summary` shape: the lean shape fitted to 6,000 characters plus one line naming the expert's own tool for the full detail
- [x] 3.5 `tools/model-bench`: `--answer-shape` option passed to the server it builds
- [x] 3.6 `tools/model-bench/src/route-audit.mjs`: read `facts[].by` where there is no trace
- [x] 3.7 Tests: update `server.test.mjs`; new `answer-size.test.mjs` with the common question shapes and synthetic oversize cases
      (E1-E6, E14)
- [x] 3.8 Docs and indexes: annotations in the changed modules; `doc/archive-mcp.md` (shape and budget)

Sign-off
- [x] 3.S Exit gate verified and recorded in test-results.md (2026-12-19): tests of `archive-mcp` and `model-bench` · coverage of new code · live
      check · the measurement over the 90 questions reports none over 12,000 · the After diagram of W1 matches

State on exit: answers fit; which shape stays is decided in Phase 4.

### [x] Phase 4 — Compare one answer with summary-then-detail, and keep one
Goal:        the shape that stays is chosen from measured results and the other is removed.
Depends on:  Phase 3
Workflow:    W1

Work
- [x] 4.1 Check that the site answers on localhost and the throwaway model server is the one used (E10, E12)
- [x] 4.2 Run `lean` and `summary` with the same command as the baseline, into `runs/lean-one` and `runs/lean-summary`
- [x] 4.3 Compare the three: accuracy on keyed questions, hallucination rate, prompt tokens, tool calls per question, cut calls (none
      allowed in the new shapes). The noise between repeats sets the margin
- [x] 4.4 Read the replies of every keyed question that scores lower than in the baseline and fix what the answer shape caused; rerun
      those ids
- [x] 4.5 Keep the shape that is not below the baseline on keyed accuracy and hallucination and uses the fewest prompt tokens; remove
      the other and its options. If neither qualifies, record it, keep the answer within budget by the closest variant and ask the owner
- [x] 4.6 Tests: the suites pass after the removal
- [x] 4.7 Docs and indexes: record the comparison table in `doc/model-benchmark.md`

Sign-off
- [x] 4.S Exit gate verified and recorded in test-results.md (2026-12-19): tests · comparison table recorded · throwaway server down

State on exit: one shape in the code, chosen by measurement.

### [x] Phase 5 — End to end, documentation and deploy
Goal:        the real CLI answers with the new shape, and every document that describes it is current.
Depends on:  Phase 4
Workflow:    none

Work
- [x] 5.1 Build `qwen-cli`; run `cli-e2e` with `gemma4:12b` on the questions whose answers were over the cap before
- [x] 5.2 Regenerate `doc/tooling.md` and `.ai-experts/` with their scripts; update `doc/qwen-cli.md` and `.memory/README.md`
- [x] 5.3 `docker compose -f docker-compose.cuda.yml build archive_data` (build only, not started)
- [x] 5.4 Tests: all suites of the three packages, the live check and the gates
- [x] 5.5 Docs and indexes: no user-visible effect in the ShatteredArchive web apps, so no end-user document changes

Sign-off
- [x] 5.S Exit gate verified and recorded in test-results.md (2026-12-19): build · format check · all tests · coverage · live check · gates · end to
      end run · the After diagrams match the behaviour

State on exit: done, uncommitted, waiting for the owner's sign-off.

## Risks and rollback

- A shorter answer can drop something a model used: the baseline comparison is the guard, and Phase 4 reads every lower-scoring reply.
- `gemma4:12b` scores are noisy; three repeats give the margin, and a difference inside it is not counted either way.
- The benchmark imports the CLI build, so a stale build would measure an old cap: the test in 2.4 and the build step guard it.
- Rollback: the changes are uncommitted files in Shattered-AI; reverting `server.mjs` and `runtime.mjs` restores the old answers, and
  the formatting step is separate from every behaviour change.

## Plan amendments

- A1 (2026-12-19, Phase 2, minor): a question starts with nothing sent because the harness clears the server's memory of sent honesty rules
  (new `honestySent` option of `buildServer`), not by building a new server per question. Same effect, the data cache is kept. So
  `server.mjs` is edited in Phase 2 too.
- A2 (2026-12-19, all phases, minor): `pnpm --dir ... up` is pnpm's update command, not the script. The throwaway server is started and
  stopped with `node scripts/throwaway.mjs up|down`.
- A3 (2026-12-19, Phase 3, minor): `compactResult` promises the size limit only when it is given the shape that will be sent. Without one
  it returns the whole case file as before (an existing coordinator test and the live check read it).
- A4 (2026-12-19, Phase 3, minor): the description of `archive_ask` no longer promises a trace and an answer guide.
- A5 (2026-12-19, Phase 4, step 4.4): the facts come first and the honesty rules after them, not before as planned in 3.1. With the rules first a
  reply left out the number that was asked for. Nothing is cut any more, so the order need not protect against a cut. The hint of an unrouted
  answer now says there is nothing to quote and that asking again will not help: with the short unrouted answer the model searched its memory
  again and again.

## Progress log

- 2026-12-19: started; baseline green; Phase 1 done (prettier 3.10.3, formatting only).
- 2026-12-19: Phase 2 done; baseline 0.930 (keyed 0.946), 17 of 283 calls cut; 8 jobs redone after the site container restarted mid-run.
- 2026-12-19: Phase 3 done. First lean run: keyed 0.930 against 0.946, more tool calls on unanswerable questions; both causes fixed (A5) and both shapes run again.
- 2026-12-19: Phase 5 done; end to end 17/17 through the CLI, none cut; lookup tools fitted too (A7). Waiting for the owner's sign-off.
- 2026-12-19: Phase 4 done; lean kept, summary removed. Keyed accuracy over six seeds 0.933 before, 0.935 lean; no cut answers.
- A6 (2026-12-19, Phase 4, minor): step 4.5 needed three more seeds of the keyed questions, because one question moved on identical tool results.
  The throwaway server stays up until the end-to-end run of Phase 5 is over.
- A7 (2026-12-19, Phase 5, minor): Phase 3 missed the lookup tools that run no expert. They sent pretty-printed JSON capped at 20,000
  (`archive_abilities` 20,051, `archive_expert` 18,956, `archive_search_items` 14,440). They now send compact JSON fitted to the same limit
  (`fitJson` in `server.mjs`). The seven benchmark questions that use them were run again.

## Plan sign-off
- [x] Every phase above is ticked (work, sign-off and heading boxes)
- [x] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved
- [x] The After diagrams are in the developer docs (`doc/archive-mcp.md` and `doc/model-benchmark.md` in Shattered-AI) and match the built behaviour
- [ ] Owner sign-off recorded: Signed off by the user on <yyyy-mm-dd>
