# Test results

## Baseline (2026-11-30)

| Check | Command | Result |
|---|---|---|
| DSL build | `dotnet build Server/Server.sln -c Release` | 0 warnings, 0 errors |
| DSL tests | `dotnet test Server/Server.Dsl.Tests -c Release` | first run 1,077 passed, 1 failed; second run 1,078 passed |
| DSL job tests | `dotnet test Server/Server.Jobs.Tests -c Release` | 68 passed |
| DSL script tests | `node --test Server/scripts/*.test.mjs` | 59 passed |
| archive-mcp | `pnpm --dir tools/archive-mcp test`, `lint:experts` | 626 passed; all gates pass |
| copilot-server | `pnpm --filter @shatteredarchive/copilot-server test` | 64 suites, 1,084 tests passed |

Flaky test found and fixed with the owner's approval (A1): `AnAntiPaladinIsOnlyAHuman_LikeAPaladin` read
`DslClassHelper`'s process-wide class list while other test classes filled it in parallel. After the fix: three full runs,
1,078 passed each time.

## Phase 1 — Green baseline, backups and a testable export (2026-11-30)

Commands: `dotnet build Server/Server.Jobs -c Release`; `dotnet test Server/Server.Jobs.Tests -c Release` (and
`--collect:"XPlat Code Coverage"`); `dotnet test Server/Server.Dsl.Tests -c Release` (three runs);
`dotnet run --project Server/Server.Jobs -c Release -- --items-export --out <folder>`

Results: build 0 errors, no warning in a touched file · job tests 75/75 · DSL tests 1,078/1,078 three times ·
coverage: `Build` 75% of lines (moved code, pinned by the new tests); `Run` and `Write` need the database and were verified
by running the export · typecheck and lint: the DSL repo has none

Backup (outside every repository): `C:/Projects/_backups/dsl-items-2026-11-30/` holds `DSL.sqlite`, `items.json`,
`item-manual-data.json`, each hash-checked against its source.

Golden compare: export before and after the `Build` seam, `items.json` and `items_merged_duplicates.json` byte-identical;
two runs before the change were also identical (the export is deterministic). 16,943 items. The published file and the
database were unchanged by these runs.

Tests added/updated: `Server.Jobs.Tests/ExportItemsBuildTests.cs` (7: newest row wins, different stats stay, manual
overlay, identified update, identified insert, contribution fill, contribution insert);
`RaceClassSiteConsistencyTests` (A1).
Edge cases covered: none planned for this phase. `--items-export --out` without a folder prints a message and exits 2 (run).
Classifiers proposed / approved and added / declined: none
API: none in this phase
Incremental screenshots: none
Docs: indexes `Server.Jobs/.annotated`, `Server.Jobs/Adhoc/.annotated`, `Server.Dsl.Tests/.annotated` · no end-user effect:
nothing a user sees changed

Observed, not changed: an identified weapon's `average_damage` is computed with integer division
(`ExportItemsAdhoc.cs`, `(dmgMinVal * (1 + dmgMaxVal)) / 2`), so 1d4 gives 2, not 2.5.

Doc impact:
- docs/autopilot/ability-lag.md checked, still accurate: it describes `--ability-lag`; the new flag sits beside it
- docs/site-seo/sitemap-and-seo.md checked, still accurate: nothing about the sitemap or Program.cs behaviour it names changed
- Server/Server.Jobs/Managers/ checked, still accurate: `InitPaths` is the path setup split out of `Init`, said in its XML comment
- Books/Melchaleve/GAMELOG_STUBS.md unrelated change: game logs written by the owner's stack
- Books/Melchaleve/Melchaleve_Omnibus.md unrelated change: game logs
- ChatGPT/Melchaleve/omnibus/Umbral Trial - IC Transcript.md unrelated change: game logs
- Deep Review/PLAN.md unrelated change: game logs
- Deep Review/reports/summary.md unrelated change: game logs
- Deep Review/reports/unclassified.md unrelated change: game logs
- docs/forum-archive/README.md unrelated change: game logs
- docs/forum-archive/recon-notes.md unrelated change: game logs
- repo root unrelated change: game logs written by the owner's stack

## Phase 2 — The model and the parser for the new page (2026-11-30)

Commands: `dotnet build Server/Server.sln -c Release`; `dotnet test Server/Server.Dsl.Tests -c Release` (and coverage);
`dotnet test Server/Server.Jobs.Tests -c Release`; `--items-export --out <folder>` compared with the golden output

Results: build 0 errors, no warning in a new or changed file · DSL tests 1,105/1,105 · job tests 75/75 · coverage:
`ItemSearchPage` every line, all branches but two null-conditionals · export byte-identical to the golden output

Tests added: `ItemSearchPageTests.cs` (columns of mixed, weapon and consumable pages; keywords; flags; entities; zero and
negative; empty, refused and unrelated pages; ten changed-page refusals; malformed tables; rows without keywords),
`DslItemFieldsTests.cs` (round trip, nulls omitted, affects, the property list). Fixtures `search_*.html` (8), trimmed to
filter form, echo and table; checked for the site footer's email address and player names. The entity row is synthetic.

Edge cases covered: C1 (refused and unrelated pages throw), C3 and E3 (count mismatch, unknown and missing columns, cell
count), E4 (entities, apostrophes), E5 (0 lb, thirst -1, empty is null), C9 (property list test), level echo exposed for C6
Classifiers proposed / approved and added / declined: none
API: none in this phase
Incremental screenshots: none
Docs: indexes `Server.Dsl/WebProcessor`, `Server.Dsl/Models`, `Server.Dsl.Tests` · no end-user effect: the parser is not
called yet

Found by the golden compare and fixed: the first affects pattern also matched a container's "50% Weight Multiplier"; a
percent now needs its sign.

## Phase 3 — Fetching that cannot lose pages silently (2026-11-30)

Commands: `dotnet build Server/Server.sln -c Release`; `dotnet test Server/Server.Dsl.Tests -c Release` (and coverage);
`dotnet test Server/Server.Jobs.Tests -c Release`

Results: build 0 errors, no warning in a new file · DSL tests 1,133/1,133 · job tests 77/77 · coverage: `PageFetcher` and
`ItemSearchSweep` every line (one default-argument branch each); changed lines of `FetchEquipmentPage` executed except
the live-site default constructor; its other uncovered lines are untouched legacy paths

Tests added: `PageFetcherTests.cs` (cache age and refresh, spacing, retry waits, failure listed and not cached, network
error, timeout, cancellation, 4xx, refused page, HTTP GET/POST adapter), `ItemSearchSweepTests.cs` (every level and slot
asked once, level 0 both ways, echo mismatch for level and slot, failed level, band split and failed band, slot membership,
warnings), `FetchEquipmentPagesTests.cs` (damage maximum, category-only identity, failed page not cached, changed header,
sweep caching both ways), `Server.Jobs.Tests/FetchEquipmentJobTests.cs` (failed pages listed with exit 1; changed page
stops the job without throwing)

Edge cases covered: E1 (retries, listed, not cached), E2 (refresh), E17 (failed level listed), C3 (failed pages in the
result), C6 (both echoes)
Classifiers proposed / approved and added / declined: none
API: one request per shape to the live site to confirm the echo of a slot with a level band ("Head, Lvl 1-10")
Incremental screenshots: none
Docs: indexes `Server.Dsl/WebProcessor`, `Server.Jobs/Adhoc` · end user: no visible effect

## Phase 4 — Stable identity, storage and the standalone item run (2026-11-30)

Commands: `dotnet build Server/Server.sln -c Release`; both test projects (with coverage);
`Server.Jobs --items --dry-run --refresh` against the live site, run from a copy of the build

Results: build 0 errors · DSL tests 1,148/1,148 · job tests 84/84 · coverage: `ItemSearchRecords` every line;
`RunItems` every line; the legacy full-run save loop needs the real database and is unchanged apart from calling the
shared row builder · typecheck and lint: none in this repo

4.7 live dry run: exit 0 · 51 level searches and 14 slot searches · 6,569 rows, 6,551 records (18 identical repeats
collapse) · 2,001 level 0 items from the old pages · level 0 not served ("Lvl 1-1") · no failed page, no missing Weight
column · database and `items.json` hashes unchanged

Tests added: `ItemSearchRecordsTests.cs` (mapping, slots, identity both ways, variants), `Server.Jobs.Tests/ItemRunTests.cs`
(dry run, stored keys and second run, level 0 from old pages and from the search, failed old page, failed level, changed page)

Edge cases covered: C4 (identity unchanged by weight, flags, hidden columns; second run adds no rows), C6, E6, E7, E14
Classifiers proposed / approved and added / declined: none
API: the live dry run above
Incremental screenshots: none
Docs: `DSL/docs/items/item-data-pipeline.md` created · indexes (Phase 5 gate below) · end user: no visible effect

## Phase 5 — Merge into existing records, precedence and the new keyword sources (2026-12-01)

Commands: `dotnet build Server/Server.sln -c Release`; both test projects with coverage; `--items --dry-run --out <dir>`
on a scratch copy of the database

Results: build 0 errors · DSL tests 1,180/1,180 · job tests 97/97 · coverage: `ItemSiteOverlay`, `ItemReconciliation`,
`ItemDuplicateMerger` every line; `ExportItemsAdhoc.Run` needs the database and was exercised by the dry runs

First dry run on a database copy found, and these were fixed or decided (A5): 911 manual entries re-added because the
overlay renamed items before the name-matched sources ran (now renamed afterwards); light sources given slot `held`; 121
old records joined areas whose values differ (now split); about 520 items would change `item_hash` (Phase 6). After the
two fixes: 10,455 stored records updated, 7 added; added level 0 items dropped from 1,156 to 245, all category-only.

Tests added/updated: `ItemSiteOverlayTests.cs` (matching, precedence, splits by keywords, weight, flags, food and drink,
decisions kept, unreadable list, merge rules), `Server.Jobs.Tests/ExportPrecedenceTests.cs` (site against manual,
identified and contribution values; keyword sources; rename after matching; contribution sender never written);
raw cache (A6): `FetchEquipmentPagesTests` (raw list keeps repeats, second run asks nothing, only a failed page is asked
again, refresh), `ItemRunTests` (raw search list written unmapped)

Edge cases covered: C4, C5, C7 (manual, identified, contribution routes), C9, C12, E8 (as amended: split), E9, E12, E13,
E16, E18
Classifiers proposed / approved and added / declined: none
API: none in this phase
Incremental screenshots: none
Docs: `DSL/docs/items/item-data-pipeline.md` (raw cache, precedence, split, list format) · indexes `Data/.annotated` ·
end user: no visible effect until publish

## Phase 6 — Keyword-named duplicates, aliases, area combine, published hash (2026-12-01)

Commands: `dotnet build Server/Server.sln -c Release`; both test projects with coverage; `--items --dry-run --out <dir>`
from the raw page cache (no request to the site)

Results: build 0 errors · DSL tests 1,202/1,202 · job tests 101/101 · coverage: `ItemAliases`, `ItemDuplicateMerger`
every line; `KeywordNameFolder` 33 of 34 reported lines (a wrapped expression)

6.4 dry run on the real data (database and `items.json` hashes unchanged):
- published 16,942 -> would be 13,829 items
- published hashes: 13,563 still the item's address, 3,379 now redirect, **0 lost**
- level 1+: 6,905 items, 6,212 (90%) with keywords, 6,214 with weight (published: none, 1,146)
- level 0: 6,924 (published 6,700; the rest are category-only items never saved before), 192 with keywords from identify
- food hunger on 281 items, drink liquid on 170 · weapons without weapon type: 602 -> 13
- 3,442 keyword-named rows folded, 48 fit different items and stay · 1 row combined across areas · 130 items split by area
- reconciliation list: 116 pending (slot 77, weight 31, keywords 7, damage type 1)
- no row without name, level or hash; no alias equals a living hash

Defects found by the real data and fixed before this record: stored duplicates of one real item blocked 1,101 folds;
three manual entries keyed by folded names were re-added as items without a hash.

Tests added: `ItemFoldingTests.cs` (folds, skips, several stored rows of one item, combine and each keeping-apart field,
merger aliases, published hash, alias uniqueness, re-merge), `ExportPrecedenceTests` (published hash kept, keyword row
folded, folded names reach every source, manual-only item gets a hash)

Edge cases covered: C7, C8 (dry run writes nothing; idempotence is checked at 9.3), E10, E11, E19, E20
Classifiers proposed / approved and added / declined: none
API: none in this phase
Incremental screenshots: none
Docs: pipeline doc (folding, areas, hashes and aliases) · indexes `Server.Dsl/WebProcessor` · end user: no visible effect
until publish

## Phase 7 — The reconciliation job (2026-12-01)

Commands: `dotnet build Server/Server.sln -c Release`; both test projects with coverage; `--reconcile-items` run once

Results: build 0 errors · DSL tests 1,202/1,202 · job tests 117/117 · coverage: `ReconcileItemsAdhoc` every line,
`ItemReconciliation` 100 of 102 · the real command found no list yet (0 pending) and wrote nothing

Tests added: `ReconcileItemsTests.cs` (each answer saved, siblings rejected, skip and wrong answer, closed input, unreadable
file untouched, decisions applied by the next build, not applied to a changed value, reaching a folded item, every listed
field restorable)

Edge cases covered: C16 (ADMIN-04: closed input), E12, E13
Classifiers proposed / approved and added / declined: none
API: none in this phase
Incremental screenshots: none
Docs: pipeline doc (command and decisions) · index `Server.Jobs/Adhoc` · end user: operator command, documented in the
developer doc; no site effect

## Phase 8 — Site pages, search, old links and the agent API (2026-12-01)

Commands: `dotnet build Server/Server.sln -c Release`; both test projects with coverage; `node --test Server/scripts/*.test.mjs`;
`Server/deploy-local.ps1` (with today's data, then the preview of the dry-run catalogue in the build output, owner approved)

Results: build 0 errors · DSL tests 1,217/1,217 · job tests 117/117 · script tests 61/61 · coverage: `ItemNameResolver`,
`ItemText` and the new `ItemCache` methods every line · deploy verify 0 failing

API (local, http://localhost:5000):
- with today's data: `/items/search?ItemName=signet` 18 results, area links, no `?` links; `/items/version` 200;
  `/api/agent/damage?items=signet ring` resolved
- preview data: an alias `/library/view-item/<hash>` -> 301 to the current hash (200); keyword searches "signet baar",
  "donbalaan", "telk razor" -> 1 result each with keywords; two `items=` keyword queries -> two different items, none
  unresolved; `/sitemap-items.xml` 13,829 URLs, current hash listed, alias not; two item pages, two descriptions;
  `/directions/all?area=...` 200

Incremental screenshots: phase-08_items-page.png, phase-08_keyword-search.png, phase-08_item-view.png,
phase-08_item-view-areas.png, phase-08_narrow.png (700 px: dark color scheme on the overflowing table, keyword text
rgb(162,169,176) on rgb(33,37,41))
Found on screenshots and fixed: the area list printed "A ,B" spacing (Razor whitespace); now "A, B".
Also fixed in the same views: the item view put names into a script unescaped (a name could close the script tag).

Tests added: `ItemPagesTests.cs` (alias redirect, own and unknown hash, name/keyword search, resolver order and reasons,
group hash, area links, food and drink words, no unencoded item text in the views), `Server/scripts/all-items.test.mjs`
Edge cases covered: C2, C10, C11, C13, C14, C15 (origin printed: http://localhost:5000), E11, E21
Classifiers proposed / approved and added / declined: none
Docs: pipeline doc (site behaviour, preview), `docs/site-seo/sitemap-and-seo.md` (alias redirect) · end user: the note on
the item list page, column tooltips, search label · indexes: Cache, AgentApi, Controllers, Views/Items, Views/Library,
wwwroot/js/items

Doc impact:
- Server/Server.Web.Public/Helpers/ checked, still accurate: new `ItemText.cs` says what it does in its XML comments
- Server/Server.Web.Public/Views/Shared/ checked, still accurate: the new partial carries its own comment
- Server/Docs/RoomLookup.md checked, still accurate: it describes the room lookup routes; only the item view action of LibraryController changed

## Phase 8b — Item history: added, edited, removed (2026-12-01)

Commands: `dotnet test Server/Server.sln -c Release --collect:"XPlat Code Coverage"`; `node --test Server/scripts/*.test.mjs`;
`dotnet …/Server.Jobs.dll --item-history-seed`; `Server/deploy-local.ps1` (then `-SkipBuild` with the preview catalogue and demo
changes in the build output, then `-SkipBuild` again with the real history); `scripts/check-doc-impact.mjs`

Results: build 0 errors · DSL tests 1,240/1,240 · job tests 127/127 · script tests 61/61 · coverage: `ItemHistory` 154/154,
`ItemHistoryCache` 40/40, `AgentItemChanges` 28/28, `ItemChanges` 25/25, `ItemHistorySeedAdhoc` 33/33, `ItemSearchSweep` 60/60 ·
the history lines of `RunItems` all run (the uncovered lines of that file are the old full-run method) · deploy verify 0 failing ·
lint/typecheck: none for this project beyond the compiler

Seed: 61 committed item lists, 39,231 first-seen keys; every one of the 16,942 published hashes has a date.

API (origin printed: http://localhost:5000):
- real history: `/api/agent/item-changes` 200, total 0, no `recordingSince`; `/items/changes` 200 "Nothing is recorded yet";
  an item view "First seen: 2023-06-19 (approximate …)"; `/sitemap-routes.xml` lists `/items/changes`
- demo changes (made up over real preview items, build output only, since removed): no filter 3; `type=edited` 1 with
  before/after; `name=&since=` 1; `limit=2` nextOffset 2, `offset=2` 1 and no nextOffset; `since=yesterday` and
  `type=moved` 400 with the reason

Incremental screenshots: phase-08b_changes-page.png, phase-08b_item-edited.png, phase-08b_item-added.png,
phase-08b_item-removed.png
Found while checking and fixed: "Last changed" showed for an added or removed item; an item listed from the start with no older
date showed no first-seen date; the changes page said "newest 500" with three entries.

Tests added: `ItemHistoryTests.cs`, `ItemHistorySeedTests.cs`, history cases in `ItemRunTests.cs` and `ItemPagesTests.cs`
Edge cases covered: E22 (failed level and failed old page remove nothing), E23 (hidden column), E24 (first run, rerun), E25
(the listing holds the site's own words)
Classifiers proposed / approved and added / declined: none
Docs: pipeline doc (history section and diagram, seed command, preview rewrites the sitemaps) · end user: the changes page
explains itself, linked from the item list note; agent index, `llms.txt`, the site skill file · indexes: WebProcessor, Cache,
AgentApi, Jobs/Adhoc, Views/Shared
Doc impact: 0 unresolved
Skipped verification: none. A real change between two real runs cannot be seen until Phase 9 has run twice.

## Phase 9.1 — Backup and dry run before the first real run (2026-12-01)

Backup: `C:\Projects\_backups\dsl-items-2026-12-01-pre-run\` (database, `items.json`, manual data, seeded item history);
dry-run files in its `dry-run\` folder. Database (48a7d619e21f03f8) and published `items.json` (999535160ddf9743) unchanged.
`--refresh` not used: every page was fetched this morning and the owner wants cached pages reused for 30 days.

Command: `--items --dry-run --out <backup>\dry-run` · exit 0 · failed pages 0
- search 6,569 rows, 6,551 records; level 0 from the old pages 2,001 (the search still answers level 0 with level 1)
- export: 10,455 items updated, 65 added, 130 split by area; 3,442 keyword-named rows folded (48 stay); 1 combined across areas
- 16,942 published -> 13,829 items; 13,563 hashes kept, 3,379 redirect, 0 lost
- level 1+: 6,905 items, 6,212 with keywords, 6,214 with weight; level 0: 6,924, 192 with keywords
- reconciliation 116 pending: slot 77, weight 31, keywords 7, damage type 1
- the new `items.json` is byte-identical to the one previewed on the local site
- history starting point: 8,684 listed rows, no events; a second dry run compared against it recorded 0 added, edited,
  removed and returned (E24 on real data); the seeded history file was put back afterwards

## Phase 9.2 to 9.4 and 9.6 — First real run and local publish (2026-12-01)

Owner's go given (AskUserQuestion). Commands: `--items` twice; `deploy-local.ps1`; `--items-export --out <scratch>`;
`dotnet test Server/Server.sln -c Release --collect:"XPlat Code Coverage"`; database counts and a before/after compare, read only

Run 1: exit 0, no failed pages, 8,552 rows saved, 13,829 items published, 0 published hashes lost; history started
(8,684 listed rows, 0 events).
- Not byte-identical to the previewed dry run: 25 of 13,829 items differed in details (area order, aliases, which of two
  same-named items took a name-only value) and the order differed. Cause: the dry run put replaced rows at the end, a save
  leaves them in place. A re-export from the database is identical to what was published. Fixed (A9).
Switch of the full run: tests DSL 1,240/1,240, job 131/131; coverage of `FetchDslEquipmentFromWebAdhoc` 123/126 (the
uncovered lines are the real database write, exercised by run 2).
Run 2 (9.3, with the new code): exit 0; database 30,840 item rows before and after (24,023 before run 1; 6,551 `search:`);
3,442 folds and 13,829 items again; `items.json` byte-identical; 0 history events.
9.4: all 24,023 earlier rows present with unchanged payloads; 16,942 published hashes: 13,563 kept, 3,379 aliases, 0 lost;
the 6,700 level 0 items that kept their hash lost no value. Keywords level 1+ 0 -> 6,212 of 6,905; weight 1,146 -> 6,214;
level 0 keywords 0 -> 192, weight 203 -> 203.
Site on the real data (origin printed: http://localhost:5000): deploy verify 0 failing; alias -> 301 to the current hash;
`/items/version` 200; "signet baar", "donbalaan", "telk razor" 1 row each; sitemap 13,829 item URLs; history endpoint and
changes page "recording since 2026-12-01, no change seen yet". `/api/agent/damage?items=signet ring` now answers
"12 items match": the exact name it used to hit was a keyword-only entry, folded into "an Ofcol signet ring".
Screenshots: phase-09_items-page.png, phase-09_keyword-search.png, phase-09_item-view.png, phase-09_item-view-areas.png,
phase-09_narrow.png
Found, not changed: 118 of 1,210 identify records fit several items equally, and list order decides which one gets the
material, weight or keywords (waiting on the owner).
Docs: pipeline doc (full run, rollback). Indexes: no new file.
Skipped verification: the full job without flags has not been run end to end since its item steps changed (it runs every
job); deferred to 13.6.

## A10 — Identify ties apply to every equally fitting item (2026-12-01, owner's decision)

Commands: `dotnet test Server/Server.sln -c Release`; `--items-export` to a scratch folder, then published twice;
`deploy-local.ps1`
Results: DSL 1,240/1,240 · job 132/132 (new: `AnIdentifiedItemGoesToEveryItemThatFitsItEquallyWell_AndNoOther`) · published
equals the scratch export, a second export identical · deploy verify 0 failing; `/items/version` 200; sitemap 13,828 item URLs
Effect: 73 items differ from the first real run (material 57, weight 17, keywords 17, flags 13); one more cross-area combine
(13,829 -> 13,828); original published hashes lost 0; reconciliation pending 116 -> 153 (keywords 20, weight 55, slot 77,
damage type 1)
Seen, not changed: items with a repeated flag: 176 before this work, 66 after the first run, 71 now. 8 of 166 identify
contributions name several items and still go to the first.

## Phase 10 — archive-mcp: keywords, food and drink, item changes (2026-12-01)

Commands: in `Shattered-AI/tools/archive-mcp`: `pnpm test`, `node scripts/lint-experts.mjs`, `node scripts/inventory.mjs`,
`node scripts/ai-experts.mjs --write`, `node scripts/tooling-page.mjs --write`, `node scripts/live-check.mjs --local-only`;
in `qwen-cli`: `pnpm test`; a stdio MCP client against a freshly started server

Results: archive-mcp tests 635/635 (one failed before this phase: `doc/tooling.md` stale since the Phase 8b endpoint) · lint
0 errors, 47 experts, 1,588 examples leave-one-out · live check all pass · qwen CLI 574 pass, 0 fail ·
coverage: the archive-mcp package has no coverage script

API (origin printed: http://localhost:5000): live check "signet baar" -> the signet ring of Baaren Gaer with keywords; item
history "recording since 2026-12-01, 0 changes". Over MCP stdio: `archive_search_items {keyword}` -> 1 item with keywords and
food hunger 15; `archive_item_changes {}` and filtered -> an honest no-match with the basis; `archive_ask` "which items were
added to the item list this month" -> answered by `item-history`.

Found and fixed: the live check's endpoint count was stale (14 endpoints); the character simulator answer went past its
20,000 character limit through long joined area lists (a pick now names two areas and counts the rest, 19,982).
10.7: no service was rebuilt or restarted. The `archive` MCP server is a process the client starts from `.mcp.json` (reconnect
to load the new code); the `archive_data` SSE container had been stopped for four weeks and was left alone.

Tests added: `test/item-keywords.test.mjs` (keyword filter, row shape, data without the new fields (E15), question reading,
history expert, area cap)
Edge cases covered: E15, C15
Classifiers proposed / approved and added / declined: none
Docs: `doc/archive-mcp.md`, `doc/tooling.md`, `doc/archive-experts-inventory.md`, `.ai-experts` (generated blocks and training
logs of item-history, items, gear-search, character-simulator), `.memory`
Skipped verification: no model run (the qwen CLI tool lists are checked by its tests only)

### Doc impact, Shattered-AI (Phase 10)

- unrelated change: saved output of earlier benchmark runs, a record of what was, not documentation:
  - `tools/model-bench/runs/ctx-1/report.md`
  - `tools/model-bench/runs/LAUNCH-READINESS.md`
  - `tools/model-bench/runs/LONG-RUN-FINDINGS.md`
  - `tools/model-bench/runs/real-report-cols.md`
  - `tools/model-bench/runs/real-report.md`
  - `tools/model-bench/runs/real-smoke2/report.md`
  - `tools/model-bench/runs/REPORT.md`
  - `tools/model-bench/runs/SCORER-REVIEW.md`
  - `tools/model-bench/runs/smoke-1-rescored/report.md`
  - `tools/model-bench/runs/smoke-1/report.md`
  - `tools/model-bench/runs/smoke-2/report.md`
  - `tools/model-bench/runs/staged-backup-1792674666830/.ai-experts/abilities.md`
  - `tools/model-bench/runs/staged-backup-1792674666830/.ai-experts/areas.md`
  - `tools/model-bench/runs/staged-backup-1792674666830/.ai-experts/armor-focus.md`
  - `tools/model-bench/runs/staged-backup-1792674666830/.ai-experts/autoleveling.md`
  - `tools/model-bench/runs/staged-backup-1792674666830/.ai-experts/bestiary.md`
  - `tools/model-bench/runs/staged-backup-1792674666830/.ai-experts/change-notes.md`
  - `tools/model-bench/runs/staged-backup-1792674666830/.ai-experts/character-builder.md`
  - `tools/model-bench/runs/staged-backup-1792674666830/.ai-experts/character-creation.md`
  - `tools/model-bench/runs/staged-backup-1792674666830/.ai-experts/character-simulator.md`
  - `tools/model-bench/runs/staged-backup-1792674666830/.ai-experts/classes.md`
  - `tools/model-bench/runs/staged-backup-1792674666830/.ai-experts/combat-math.md`
  - `tools/model-bench/runs/staged-backup-1792674666830/.ai-experts/currency.md`
  - `tools/model-bench/runs/staged-backup-1792674666830/.ai-experts/directions.md`
  - `tools/model-bench/runs/staged-backup-1792674666830/.ai-experts/dragon-armor.md`
  - `tools/model-bench/runs/staged-backup-1792674666830/.ai-experts/enchanting.md`
  - `tools/model-bench/runs/staged-backup-1792674666830/.ai-experts/equipment-slots.md`
  - `tools/model-bench/runs/staged-backup-1792674666830/.ai-experts/experience.md`
  - `tools/model-bench/runs/staged-backup-1792674666830/.ai-experts/gear-prices.md`
  - `tools/model-bench/runs/staged-backup-1792674666830/.ai-experts/gear-search.md`
  - `tools/model-bench/runs/staged-backup-1792674666830/.ai-experts/items.md`
  - `tools/model-bench/runs/staged-backup-1792674666830/.ai-experts/library.md`
  - `tools/model-bench/runs/staged-backup-1792674666830/.ai-experts/market.md`
  - `tools/model-bench/runs/staged-backup-1792674666830/.ai-experts/merits.md`
  - `tools/model-bench/runs/staged-backup-1792674666830/.ai-experts/news.md`
  - `tools/model-bench/runs/staged-backup-1792674666830/.ai-experts/npc-shops.md`
  - `tools/model-bench/runs/staged-backup-1792674666830/.ai-experts/orientation.md`
  - `tools/model-bench/runs/staged-backup-1792674666830/.ai-experts/player-auctions.md`
  - `tools/model-bench/runs/staged-backup-1792674666830/.ai-experts/player-shops.md`
  - `tools/model-bench/runs/staged-backup-1792674666830/.ai-experts/races.md`
  - `tools/model-bench/runs/staged-backup-1792674666830/.ai-experts/README.md`
  - `tools/model-bench/runs/staged-backup-1792674666830/.ai-experts/rooms.md`
  - `tools/model-bench/runs/staged-backup-1792674666830/.ai-experts/site-discovery.md`
  - `tools/model-bench/runs/VALIDATION-1.md`
- unrelated change: dated reports, handoffs and another program's documents that name files called server.mjs, archive.mjs or prompt.ts:
  - `.qwen/handoff/20261019-212155-9d72.md`
  - `.qwen/handoff/20261029-092208-35e0.md`
  - `.qwen/maintenance/update-report-2026-10-03.md`
  - `.qwen/maintenance/update-report-2026-10-04.md`
  - `.qwen/maintenance/update-report-2026-10-12.md`
  - `.qwen/maintenance/update-report-2026-10-20.md`
  - `.qwen/maintenance/update-report-2026-10-27.md`
  - `doc/story-program/01-requirements.md`
  - `doc/story-program/02-architecture.md`
  - `doc/story-program/03-persona-framework.md`
  - `doc/story-program/04-story-server.md`
  - `doc/story-program/05-mobile-app.md`
  - `doc/story-program/06-repo-and-tooling.md`
  - `doc/story-program/07-world-and-character-depth.md`
  - `doc/story-program/08-custom-models-and-media.md`
  - `doc/story-program/09-worlds-scenarios-and-story-links.md`
  - `doc/story-program/10-transient-and-vault-stories.md`
  - `doc/story-program/g2-compose.md`
  - `doc/story-program/g6-staging-volume.md`
  - `doc/story-program/plans/P1-persona-core-and-qwen-personas.md`
  - `doc/story-program/plans/P2-repo-scaffold.md`
  - `doc/story-program/plans/P3-story-server-foundation.md`
  - `doc/story-program/plans/P4-story-engine.md`
  - `doc/story-program/plans/P4B-world-and-character-depth.md`
  - `doc/story-program/plans/P4C-scenarios-links-transient-vault.md`
  - `doc/story-program/plans/P5-mobile-foundation.md`
  - `doc/story-program/plans/P6-mobile-features.md`
  - `doc/story-program/plans/P6B-mobile-world-and-character-depth.md`
  - `doc/story-program/plans/P6C-mobile-scenarios-links-transient-vault.md`
  - `doc/story-program/plans/P7-hardening-and-signoff.md`
  - `doc/story-program/README.md`
  - `shattered-archive-comfyui/CHANGELOG.md`
  - `shattered-archive-comfyui/README.md`
- checked, still accurate: the generated blocks are current (`ai-experts.mjs --check` passes); they only list the files that changed:
  - `.ai-experts/abilities.md`
  - `.ai-experts/agl.md`
  - `.ai-experts/anote.md`
  - `.ai-experts/areas.md`
  - `.ai-experts/armor-focus.md`
  - `.ai-experts/autoleveling.md`
  - `.ai-experts/best-in.md`
  - `.ai-experts/bestiary.md`
  - `.ai-experts/bloodbath.md`
  - `.ai-experts/character-builder.md`
  - `.ai-experts/character-creation.md`
  - `.ai-experts/classes.md`
  - `.ai-experts/combat-math.md`
  - `.ai-experts/currency.md`
  - `.ai-experts/directions.md`
  - `.ai-experts/dragon-armor.md`
  - `.ai-experts/dragons.md`
  - `.ai-experts/enchanting.md`
  - `.ai-experts/equipment-slots.md`
  - `.ai-experts/experience.md`
  - `.ai-experts/faq.md`
  - `.ai-experts/gear-prices.md`
  - `.ai-experts/history-notes.md`
  - `.ai-experts/interaction.md`
  - `.ai-experts/library.md`
  - `.ai-experts/logs.md`
  - `.ai-experts/market.md`
  - `.ai-experts/merc-rom.md`
  - `.ai-experts/merits.md`
  - `.ai-experts/news.md`
  - `.ai-experts/npc-shops.md`
  - `.ai-experts/older-notes.md`
  - `.ai-experts/ooc-notices.md`
  - `.ai-experts/orientation.md`
  - `.ai-experts/player-auctions.md`
  - `.ai-experts/player-notes.md`
  - `.ai-experts/player-shops.md`
  - `.ai-experts/quest-notes.md`
  - `.ai-experts/races.md`
  - `.ai-experts/rooms.md`
  - `.ai-experts/site-discovery.md`
  - `.ai-experts/stories.md`
- checked, still accurate: benchmark question and answer material; no tool was removed or renamed:
  - `tools/model-bench/seed/ANSWERS.md`
  - `tools/model-bench/seed/QUESTIONS.md`
  - `tools/model-bench/seed/ROUTER-WORKLIST.md`
  - `tools/model-bench/seed/SUITE-FULL.md`
  - `tools/model-bench/seed/SUITE.md`
- checked, still accurate: names these common file names in passing; a search of the docs for the old tool count, expert count and item total found only the places updated:
  - `.ai-rules.md`
  - `.claude/commands/annotate-tree.md`
  - `.claude/commands/annotate.md`
  - `.claude/commands/deep-review.md`
  - `.claude/skills/create-expert/SKILL.md`
  - `.memory/01-mission-and-rules.md`
  - `.memory/02-landscape.md`
  - `.memory/04-tooling-design.md`
  - `.memory/05-decisions.md`
  - `.memory/06-directives-and-questions.md`
  - `CLAUDE.md`
  - `doc/ai-assistant-architecture.md`
  - `doc/ai-context-conventions.md`
  - `doc/archive-experts-review-2026-10-23.md`
  - `doc/browser-testing.md`
  - `doc/challenge-gate.md`
  - `doc/copilot-spheres.md`
  - `doc/custom-models.md`
  - `doc/docs-hub.md`
  - `doc/docs-standard.md`
  - `doc/market-findings.md`
  - `doc/mcp-tooling.md`
  - `doc/mechanical-gates.md`
  - `doc/memory-classifier.md`
  - `doc/mobile-testing.md`
  - `doc/model-benchmark.md`
  - `doc/model-config.md`
  - `doc/optional-toggles.md`
  - `doc/personas.md`
  - `doc/pinning-and-updates.md`
  - `doc/pulling-text-models.md`
  - `doc/qdigest.md`
  - `doc/qwen-cli.md`
  - `doc/qwen-scratch-exec.md`
  - `doc/race-class-review.md`
  - `doc/README.md`
  - `doc/setup.md`
  - `doc/stack-management.md`
  - `doc/testgen.md`
  - `doc/training-custom-models.md`
  - `doc/troubleshooting.md`
  - `doc/twenty-questions.md`
  - `doc/workspace-config.md`
  - `tools/browser-test/README.md`
- qwen-cli/src/ checked, still accurate: one tool name added to two lists and one routing question; nothing the code does not say itself

## Phase 11.1 and 11.2 — Material: what the site can tell (2026-12-01)

Published list: 2,143 items in head, legs, arms, hands, feet and body; 563 without an armor type: level 0 398 (the search does
not serve level 0); not in the search under this name and level 71; in the search as `clothing` 37, `container` 30,
`jewelry` 24, `potion` / `drink` / `trash` 3. A material is already known for 41 of the 563 (identify, manual data).

Live site (one request a time, 1.5 s apart, at most two per item; only the "Showing:" line, icon names, row name and Objtype
kept):

| Item (level) | Objtype | Single result | Icon |
|---|---|---|---|
| a black "chantilly" lace chemise (5) | clothing | 1 | none |
| a long blue robe (37) | clothing | 1 | none |
| a forest green tuxedo (35) | clothing | 1 | none |
| a Bloodshackle satchel (20) | container | 1 | none |
| a miner's poke (1) | container | 1 | none |
| a red panda plushie backpack (10) | container | 1 | none |
| a minor globe of invulnerability (27) | jewelry | 1 | none |
| a circlet of bloodied thorns of Abaddon (51) | jewelry | 1 | none |
| control: a pair of red steel greaves (20) | plate_armor | 1 | Plate Mail |
| control: a dark blue smock (20) | cloth_armor | 1 | Cloth |
| control: a bastard sword (20) | weapon | 1 | Sword |

Two other tries found no single item (query words matched none): a plate control and "a sturdy wooden table".
Armor Material filter on four of the examples (`cloth` twice, `all` = Non-Material Specific twice): 0 items each.

Finding: the icons show the armor type or weapon class that `Objtype` already states, and an item whose `Objtype` names no
material has no icon and is not listed under any material filter. A single-item lookup would learn nothing new.

Phase 11.3 to 11.5 (2026-12-01): examples shown to the owner (AskUserQuestion); decision: **close it, no lookup**. 11.4 does
not apply. Finding recorded in the pipeline doc.

## Phase 12 — Copilot keyword use: its own item (2026-12-01)

Proposal: `.ai-plans/proposed/2026-12-01_copilot-use-item-keywords/item.md` (captured, not scoped).
Commands: `pnpm --filter @shatteredarchive/copilot-server test` · `createNameLabeler` run with tsx against the local site
(origin printed: http://localhost:5000)
Results: 1,084/1,084 (equals the baseline). Labeler: 1,921 creature names; item names 16,525 before -> 13,441 now. Every one
of the 3,304 names that left the list is either a keyword string of the item it became (3,302, e.g. `ring signet Baaren`) or
differs from it only by a leading article (2, which the labeler strips): no display name is lost. No Copilot code changed.
Docs: pipeline doc links the proposal.

## Phase 13 — Final checks and showcase (2026-12-01)

13.1 Release build 0 errors (25 warnings) · DSL tests 1,240/1,240 · job tests 132/132 · script tests 61/61 ·
archive-mcp 635/635, lint 0 errors · Copilot server 1,084/1,084 (phase 12, same day) · qwen CLI 574 pass, 0 fail (phase 10)
Coverage (lines): ItemSearchPage 160/160, PageFetcher 53/53, ItemSearchSweep 60/60, ItemSearchRecords 99/99,
ItemSiteOverlay 119/119, ItemReconciliation 101/102, ItemAliases 33/33, KeywordNameFolder 34/34, ItemDuplicateMerger 257/257,
ItemHistory 154/154, ItemHistoryCache 40/40, AgentItemChanges 28/28, ItemNameResolver 11/11, ItemText 10/10,
ItemChanges 25/25, ItemHistorySeedAdhoc 33/33, ReconcileItemsAdhoc 40/40, DslItem 51/51, FetchDslEquipmentFromWebAdhoc
123/126 (the database write, exercised by the real runs), FetchEquipmentPage 511/598 and ExportItemsAdhoc 485/693 (mostly
older code; the publishing method needs the database and was exercised by the real runs).
13.2 Level 0, one request: HTTP 200, "Showing: Lvl 1-1 — 1088 items found": **still not served**.
13.4 Pipeline doc holds the After diagrams of W1 (as built), W2, W3 and W4; every file name it mentions exists in the code.
`docs/autopilot/ability-lag.md` and `Server/Docs/RoomLookup.md`: checked, still accurate: unrelated change: 2026-11-30 item
work does not touch what they describe.
13.5 `check-doc-impact.mjs`: DSL 0 unresolved, Shattered-AI 0 unresolved.
13.6 deferred: the full job without flags runs every job on this machine; waits on the owner.

### Incremental screenshots (progress, git-ignored)
- phase-08_item-view-areas.png
- phase-08_item-view.png
- phase-08_items-page.png
- phase-08_keyword-search.png
- phase-08_narrow.png
- phase-08b_changes-page.png
- phase-08b_item-added.png
- phase-08b_item-edited.png
- phase-08b_item-removed.png
- phase-09_item-view-areas.png
- phase-09_item-view.png
- phase-09_items-page.png
- phase-09_keyword-search.png
- phase-09_narrow.png

### Final showcase screenshots (shipped with the PR)
- showcase_01_items_keywords.png
- showcase_02_keyword_search.png
- showcase_03_item_view.png
- showcase_04_item_changes.png

## Final state

Build and every suite above pass. Local site: the new catalogue (13,828 items), history recording since 2026-12-01,
reconciliation 153 pending. Production, the commit and the reconciliation walk are the owner's.

### Files changed
C:/Projects/DSL (86):
- `.gitignore`
- `Data/.annotated`
- `Server/Data/sitemap-items.xml`
- `Server/Data/sitemap-routes.xml`
- `Server/Data/sitemap.xml`
- `Server/Server.Dsl.Tests/.annotated`
- `Server/Server.Dsl.Tests/RaceClassSiteConsistencyTests.cs`
- `Server/Server.Dsl/AgentApi/.annotated`
- `Server/Server.Dsl/Cache/.annotated`
- `Server/Server.Dsl/Cache/ItemCache.cs`
- `Server/Server.Dsl/Models/.annotated`
- `Server/Server.Dsl/Models/DslItem.cs`
- `Server/Server.Dsl/WebProcessor/.annotated`
- `Server/Server.Dsl/WebProcessor/FetchEquipmentPage.cs`
- `Server/Server.Dsl/WebProcessor/ItemDuplicateMerger.cs`
- `Server/Server.Jobs/.annotated`
- `Server/Server.Jobs/Adhoc/.annotated`
- `Server/Server.Jobs/Adhoc/ExportItemsAdhoc.cs`
- `Server/Server.Jobs/Adhoc/FetchDslEquipmentFromWebAdhoc.cs`
- `Server/Server.Jobs/Managers/AppManager.cs`
- `Server/Server.Jobs/Program.cs`
- `Server/Server.Web.Public/Controllers/.annotated`
- `Server/Server.Web.Public/Controllers/AgentApiController.cs`
- `Server/Server.Web.Public/Controllers/ItemsController.cs`
- `Server/Server.Web.Public/Controllers/LibraryController.cs`
- `Server/Server.Web.Public/Program.cs`
- `Server/Server.Web.Public/Views/Items/.annotated`
- `Server/Server.Web.Public/Views/Items/AllItems.cshtml`
- `Server/Server.Web.Public/Views/Items/_Filters.cshtml`
- `Server/Server.Web.Public/Views/Items/_ItemGroupTable.cshtml`
- `Server/Server.Web.Public/Views/Library/.annotated`
- `Server/Server.Web.Public/Views/Library/ViewItem.cshtml`
- `Server/Server.Web.Public/Views/Shared/.annotated`
- `Server/Server.Web.Public/wwwroot/.well-known/agent-skills/shattered-archive-library.md`
- `Server/Server.Web.Public/wwwroot/data/items.json`
- `Server/Server.Web.Public/wwwroot/js/items/.annotated`
- `Server/Server.Web.Public/wwwroot/js/items/all_items.js`
- `Server/Server.Web.Public/wwwroot/llms.txt`
- `docs/site-seo/sitemap-and-seo.md`
- `Server/Server.Dsl.Tests/DslItemFieldsTests.cs`
- `Server/Server.Dsl.Tests/FetchEquipmentPagesTests.cs`
- `Server/Server.Dsl.Tests/Fixtures/search_consumables.html`
- `Server/Server.Dsl.Tests/Fixtures/search_empty.html`
- `Server/Server.Dsl.Tests/Fixtures/search_mixed.html`
- `Server/Server.Dsl.Tests/Fixtures/search_no_filter.html`
- `Server/Server.Dsl.Tests/Fixtures/search_spelldmg.html`
- `Server/Server.Dsl.Tests/Fixtures/search_thirst.html`
- `Server/Server.Dsl.Tests/Fixtures/search_weapons.html`
- `Server/Server.Dsl.Tests/ItemFoldingTests.cs`
- `Server/Server.Dsl.Tests/ItemHistoryTests.cs`
- `Server/Server.Dsl.Tests/ItemPagesTests.cs`
- `Server/Server.Dsl.Tests/ItemSearchPageTests.cs`
- `Server/Server.Dsl.Tests/ItemSearchRecordsTests.cs`
- `Server/Server.Dsl.Tests/ItemSearchSweepTests.cs`
- `Server/Server.Dsl.Tests/ItemSiteOverlayTests.cs`
- `Server/Server.Dsl.Tests/PageFetcherTests.cs`
- `Server/Server.Dsl/AgentApi/AgentItemChanges.cs`
- `Server/Server.Dsl/AgentApi/ItemNameResolver.cs`
- `Server/Server.Dsl/Cache/ItemHistoryCache.cs`
- `Server/Server.Dsl/WebProcessor/ItemAliases.cs`
- `Server/Server.Dsl/WebProcessor/ItemHistory.cs`
- `Server/Server.Dsl/WebProcessor/ItemReconciliation.cs`
- `Server/Server.Dsl/WebProcessor/ItemSearchPage.cs`
- `Server/Server.Dsl/WebProcessor/ItemSearchRecords.cs`
- `Server/Server.Dsl/WebProcessor/ItemSearchSweep.cs`
- `Server/Server.Dsl/WebProcessor/ItemSiteOverlay.cs`
- `Server/Server.Dsl/WebProcessor/KeywordNameFolder.cs`
- `Server/Server.Dsl/WebProcessor/PageFetcher.cs`
- `Server/Server.Jobs.Tests/ExportItemsBuildTests.cs`
- `Server/Server.Jobs.Tests/ExportPrecedenceTests.cs`
- `Server/Server.Jobs.Tests/FetchEquipmentJobTests.cs`
- `Server/Server.Jobs.Tests/ItemHistorySeedTests.cs`
- `Server/Server.Jobs.Tests/ItemRunTests.cs`
- `Server/Server.Jobs.Tests/ReconcileItemsTests.cs`
- `Server/Server.Jobs/Adhoc/ItemHistorySeedAdhoc.cs`
- `Server/Server.Jobs/Adhoc/ReconcileItemsAdhoc.cs`
- `Server/Server.Web.Public/Helpers/ItemChanges.cs`
- `Server/Server.Web.Public/Helpers/ItemText.cs`
- `Server/Server.Web.Public/ItemReconciliation/keyword-folds.json`
- `Server/Server.Web.Public/ItemReconciliation/reconciliation.json`
- `Server/Server.Web.Public/Views/Items/Changes.cshtml`
- `Server/Server.Web.Public/Views/Shared/_ItemAreas.cshtml`
- `Server/Server.Web.Public/Views/Shared/_ItemHistory.cshtml`
- `Server/Server.Web.Public/wwwroot/data/item-history.json`
- `Server/scripts/all-items.test.mjs`
- `docs/items/item-data-pipeline.md`

C:/Projects/Shattered-AI (39):
- `.ai-experts/README.md`
- `.ai-experts/change-notes.md`
- `.ai-experts/character-simulator.md`
- `.ai-experts/gear-search.md`
- `.ai-experts/items.md`
- `.memory/03-current-state.md`
- `.memory/README.md`
- `doc/archive-experts-inventory.md`
- `doc/archive-mcp.md`
- `doc/tooling.md`
- `qwen-cli/src/archive-route.test.ts`
- `qwen-cli/src/policy.ts`
- `qwen-cli/src/prompt.ts`
- `tools/archive-mcp/experts/change-notes.json`
- `tools/archive-mcp/experts/facts.json`
- `tools/archive-mcp/experts/gear-search.json`
- `tools/archive-mcp/experts/inventory.json`
- `tools/archive-mcp/experts/items.json`
- `tools/archive-mcp/experts/spheres.json`
- `tools/archive-mcp/scripts/live-check.mjs`
- `tools/archive-mcp/src/archive.mjs`
- `tools/archive-mcp/src/datasets.mjs`
- `tools/archive-mcp/src/experts/character-simulator.mjs`
- `tools/archive-mcp/src/experts/items.mjs`
- `tools/archive-mcp/src/gear/items.mjs`
- `tools/archive-mcp/src/queries.mjs`
- `tools/archive-mcp/src/server.mjs`
- `tools/archive-mcp/test/helpers/fake-archive.mjs`
- `tools/archive-mcp/test/server.test.mjs`
- `tools/archive-mcp/test/spheres.test.mjs`
- `.ai-experts/item-history.md`
- `tools/archive-mcp/experts/item-history.json`
- `tools/archive-mcp/src/experts/item-history.mjs`
- `tools/archive-mcp/test/item-keywords.test.mjs`
- `tools/browser-test/output/showcase/2026-11-30_dsl-item-search-new-fields-and-keywords/01-items_keywords.png`
- `tools/browser-test/output/showcase/2026-11-30_dsl-item-search-new-fields-and-keywords/02-keyword_search.png`
- `tools/browser-test/output/showcase/2026-11-30_dsl-item-search-new-fields-and-keywords/03-item_view.png`
- `tools/browser-test/output/showcase/2026-11-30_dsl-item-search-new-fields-and-keywords/04-item_changes.png`
- `tools/browser-test/output/showcase/2026-11-30_dsl-item-search-new-fields-and-keywords/manifest.json`

C:/Projects/ShatteredArchive (7):
- `.claude/skills/implement-plan/SKILL.md`
- `.claude/skills/pr-package/SKILL.md`
- `.claude/skills/pr-review/SKILL.md`
- `docs/standards/csharp.md`
- `docs/standards/edge-cases/admin-tooling.md`
- `docs/standards/edge-cases/web-archive-crawl.md`
- `docs/standards/javascript.md`

## Phase 14 — No public history views, no note on the item list (2026-12-01)

Commands: `dotnet test Server/Server.sln -c Release` with coverage; `node --test Server/scripts/*.test.mjs`; archive-mcp
`pnpm test` and lint; `deploy-local.ps1`
Results: DSL 1,234/1,234 · job 132/132 · script 61/61 · archive-mcp 635/635, lint 0 errors · coverage `ItemHistoryCache`
17/17, `AgentItemChanges` 28/28, `ItemHistory` 154/154 · deploy verify 0 failing
Live (origin printed: http://localhost:5000): `/items/changes` 404; `/api/agent/item-changes` 200; the routes sitemap no
longer lists the page; the item list has no note and no link; the item view has no history lines and still shows keywords
Incremental screenshot: phase-14_items-page.png · showcase_03 retaken; showcase_04 (changes page) removed, so the final
showcase shots are 01, 02 and 03
Tests removed with the views: the changes-page and wording cases and the per-item history cases
Docs: pipeline doc (history is read in git or from the agent API; diagrams), indexes of Views/Shared and Cache, the
item-history expert page

## Phase 15 — Keywords in their own column (2026-12-01)

Commands: `dotnet test Server/Server.sln -c Release`; `node --test Server/scripts/*.test.mjs`; `deploy-local.ps1`
Results: DSL 1,235/1,235 (new: `ANewTableLayoutChangesEveryGroupsHash`) · job 132/132 · script 61/61 · deploy verify 0 failing
Live (origin printed: http://localhost:5000): search table heads "Item Name, Keywords, Item Type, …" with one cell per head
in every row; the name cell holds only the name; an item without keywords has an empty cell; the axe group table has the
header and 144 keyword cells; item view line "Keywords: plate donbalaan"
Screenshots: phase-15_search.png; showcase 01, 02 and 03 retaken
Classifiers proposed / approved and added / declined: PUBPAGE-01 proposed and added (new file
`docs/standards/edge-cases/public-page-content.md`)
Docs: pipeline doc; indexes of Controllers and Views/Items

## Sign-off (2026-12-01)

Hover texts removed on the owner's answer (Weight and Material have none, "Areas Found" keeps "'The' and 'Le' are ignored";
the search label stays); `TableLayout` 3. DSL 1,235/1,235, job 132/132, script 61/61; deploy verify 0 failing; live: no
added hover text left, column checks as in Phase 15; showcase shots 01 to 03 retaken.
**Signed off by the user on 2026-12-01.** Not run, owned by Phase 16: the reconciliation walk, the owner's check of folds and
area splits, one full job run without flags. Not done: production deploy, commits.
