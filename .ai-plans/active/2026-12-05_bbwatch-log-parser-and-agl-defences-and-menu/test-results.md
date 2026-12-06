# Test results: bbwatch log processing, AGL defences, year/month menu

## Baseline (2026-12-05, before Phase 1)
Commands (from C:/Projects/DSL): `dotnet build Server/Server.sln -c Release`; `dotnet test Server/Server.Dsl.Tests -c Release --no-build`; `node --test Server/scripts/`
Results: build OK (0 errors, 1588 existing warnings) · C# tests 1469/1469 passed · node tests 145/145 passed
Note: the DSL working tree already held uncommitted edits by the owner (216 changed paths excluding GameLogs, including Server.Core/Constants.cs, Server.Jobs/Program.cs, SitemapServiceTests.cs). They are not part of this work.

## Phase 1 — Defence engine in Server.Dsl (2026-12-05)
Commands (from C:/Projects/DSL): `dotnet build Server/Server.sln -c Release`; `dotnet test Server/Server.Dsl.Tests -c Release`; `node --test Server/scripts/`
Results: build OK (0 errors; no warning names Fights/FightDefences.cs) · typecheck n/a (C#) · lint n/a (none configured) · C# tests 1511/1511 (42 new) · node tests 145/145 · coverage: no coverage tool is configured in the DSL repo; every branch of FightDefences has a named test (17 rule wordings, skill-word forms, non-defence lines, over-400, ANSI plus room prefix, trailing marker, ParseEvent, CanonActor, pair tally, inferred / several / none unnamed attacker, You folding, second arm, VisibleRow, empty input, exact round block text, fight block with All defenders, zero-denominator dash)
Tests added: Server.Dsl.Tests/FightDefencesTests.cs
Edge cases covered: E2 (damage-word defence line is an event with no damage), E3 (inferred / several / none), E7 (ANSI and room prefix), E8 (trailing marker, over 400), E9 (VisibleRow, All defenders row). E6: made-up names only (Zorin, Kelpie, Moss); see amendment A2 for how the real-name scan is done.
Classifiers proposed / approved and added / declined: none this phase
API: none in this phase · Incremental screenshots: none
Docs: Server/Server.Dsl/Fights/.ai-context and .annotated created; no end-user effect (nothing is wired yet)
Skipped verification: none
Doc impact: `node scripts/check-doc-impact.mjs` scans the ShatteredArchive working tree only. Its findings are other items' uncommitted changes (game-client files such as MainContainer.tsx and autoleveling-engine.ts): unrelated change: other active items. It does not scan the DSL repo, so the DSL docs and folder indexes of this phase were checked by hand: the new Fights folder has both index files and no existing DSL doc names FightDefences.

## Phase 2 — Defences in the Docker AGL pipeline and book (2026-12-05)
Commands (from C:/Projects/DSL): `dotnet build Server/Server.sln -c Release`; `dotnet test Server/Server.Dsl.Tests -c Release --no-build`; `node --test Server/scripts/`; `dotnet run --project Server/Server.Jobs -c Release --no-build -- --agl-docker --no-extract`; scratch harness (session scratchpad, outside the repo): `dotnet run -c Release -- <scratch dir>`
Results: build OK (0 errors) · typecheck n/a · lint n/a · C# tests 1517/1517 (48 new in total since baseline: 42 in Phase 1, 6 in AglDefencesBookTests) · node tests 145/145 · coverage: no tool configured; each added branch is exercised (ClassifyEvent defence branch, defence round/fight lines, FightSummary.Defences null and non-null, BuildDefenceRows, augmentor copy, Defences page present and absent, the rounds that hold only defences) by the unit tests plus the harness run
Tests added: Server.Dsl.Tests/AglDefencesBookTests.cs (no Defences key without rows; rows survive save and load; an old night file loads with null; no page without rows; page text per pair, kinds, unnamed attacker, All defenders; single row has no All row). FightDefencesTests.cs gained nothing; BuildPageText is covered in AglDefencesBookTests.
Real runs:
- All 25 real Docker nights rebuilt with the new code (`--agl-docker --no-extract`): `git status` of `Server.Web.Public/wwwroot/data/agl-docker` and `AGL/docker` shows NO change (E4 proven: output byte-identical, including the gzip files), `Server.Web.Public.csproj` untouched.
- Scratch made-up night of 10 log lines through the real extractor and fight stages: extractor kept 8 of 10 (dropped the out-of-arena line and the defence line with no `[ Room ]` prefix: E1), 1 fight, `Defences` = 2 rows (Zorin vs Kelpie 2/4 defended with the unnamed danger-sense line inferred onto the only attacker; Kelpie vs You 1/1 with a second arm), defence lines kept verbatim in the fight log (E7), Round and Fight blocks show the Defences section, the damage-word defence line was not counted as damage (E2: total damage 35.5 = the five damage lines only), the book builder adds page 5 "Defences" and with `Defences = null` the book has exactly the old five pages (E4), and `FightSummary` serialises as `{"TotalDamage":1.0,"DamageBreakdown":{},"DamageCount":{}}` with no Defences key (E5).
Edge cases covered: E1, E2, E4, E5, E7 (above); E3, E8, E9 in Phase 1 tests.
Classifiers proposed / approved and added / declined: none this phase (LOGPIPE-01 exercised by E1)
API: none · Incremental screenshots: none
Docs: Server.Jobs/Adhoc/.annotated (AglDockerFightProcessor, AglSummaryAugmentor entries), Server.Dsl/Cache/.annotated (BookCache entry), Server.Dsl/Models/BookModels/.annotated (AglAugmentedModels entry). Developer doc `docs/fights/agl-and-bb-books.md` comes in Phase 7. No end-user effect: dormant on today's data (every AGL book is unchanged, proven above).
Skipped verification: none
Doc impact: DSL repo is not scanned by check-doc-impact (see A3); the DSL folder indexes of every touched folder (Server.Jobs/Adhoc, Server.Dsl/Cache, Server.Dsl/Models/BookModels, Server.Dsl/Fights) were updated by hand. No stray files: only intended files are new.

## Phase 3 — Year and month tree for the AGL menu (2026-12-05)
Commands (from C:/Projects/DSL): `dotnet build Server/Server.sln -c Release`; `dotnet test Server/Server.Dsl.Tests -c Release`; `node --test Server/scripts/`; `powershell Server/deploy-local.ps1 -NoVerify`; from C:/Projects/Shattered-AI/tools/browser-test: `node dsl-library-menu-check.mjs <item>/screenshots/incremental`
Results: build OK (0 errors) · typecheck n/a (C#/JS, none configured) · lint n/a (none configured) · C# tests 1533/1533 (16 new in BookMenuTreeTests since Phase 2) · node tests 156/156 (11 new in nav-tree.test.mjs) · coverage: every branch of BookMenuTree (grouping, unknown date, keyword cap, over-cap name, dedupe) and of NavTree.Filter has a test
Tests added: Server.Dsl.Tests/BookMenuTreeTests.cs; Server/scripts/nav-tree.test.mjs
Edge cases covered: E16 (keyword cap and boundary test; nav HTML 118.9 KB after, about 101 KB before, 260 fights, see A5), E17 (unknown-date group), E18 (regex characters, case, accents, no match), E19 (opening another year closes the first, a month keeps its year open: browser check), E20 (menu scrolls inside the window at 1280x720 and 800x500), E21 to E24 (color-scheme dark, placeholder rgb(138,138,153), hover and focus states, native dark input: browser check and screenshots), E27 (owner approved the wording on 2026-12-05)
Classifiers proposed / approved and added / declined: none this phase
API: none (page render only; the real home page rendered 5 years, 30 months, 260 fights)
Browser check: dsl-library-menu-check.mjs, 17 checks, ALL PASS, against the local deploy at http://localhost:5000
Incremental screenshots (opened and looked at): phase-03_years.png, phase-03_month-open.png, phase-03_search.png, phase-03_search-none.png, phase-03_focus.png, phase-03_scroll-1280x720.png, phase-03_scroll-800x500.png
Docs: Server.Web.Public/Views/Shared/.annotated (_nav entry, new _FightMenu entry), Server.Web.Public/wwwroot/js/shared/.annotated (nav.js), Server.Dsl/Fights/.annotated (BookMenuTree) and .ai-context; Views/Shared/.ai-context checked, still accurate (describes the folder in general terms). End-user doc: the menu itself, no help text added (PUBPAGE-01).
Skipped verification: none
Doc impact: check-doc-impact scans only the ShatteredArchive tree (A3): its findings are unrelated change: other active items. DSL docs searched for nav.js, agl-nav-search, AGL Fights, _nav.cshtml: only an old .ai-plans plan and a review report name them, checked, still accurate (history, not feature docs).

## Phase 4 — bbwatch parser (2026-12-05)
Commands (from C:/Projects/DSL): `dotnet build Server/Server.sln -c Release`; `dotnet test Server/Server.Dsl.Tests -c Release`; `node --test Server/scripts/`; `dotnet run --project Server/Server.Jobs -c Release --no-build -- --agl-docker --no-extract`; scratch: `dotnet run --project <scratchpad>/bbscratch -c Release -- <Docker log>`
Results: build OK (0 errors) · typecheck n/a · lint n/a · C# tests 1556/1556 (23 new in BbWatchParserTests: 13 facts, 10 theory rows) · node tests 156/156 · coverage: every branch of BbWatchParser (start, level, pair, moves-on, kill, win and tie, mid-BB start, 60 minute quiet gap, win grace, unknown line, defence, damaged JSON, multi-line data) has a test
Tests added: Server.Dsl.Tests/BbWatchParserTests.cs
Edge cases covered: E6 (names in the tests are made up; a scan of every new file for the real names of the sample found none), E7 (the feed line keeps its ANSI in Raw and is read without it; one data string with several lines), E11 (an unknown line is an Other event; damaged, truncated and incomplete JSON lines are skipped)
Real runs: (1) AGL regression: the damage reader was moved to Server.Dsl/Fights/FightLineClassifier.cs; `--agl-docker --no-extract` rebuilt all 25 real nights and `git status` of Server.Web.Public/wwwroot/data/agl-docker stayed empty (byte-identical). (2) The parser on the owner's Docker log of 2026-12-05 (72 MB, still open by Docker): 5 BBs in 1.4 s; counts only: the tournament has 3552 events (3527 feed lines, 1641 damage, 0 defence, 1886 other), two BBs lack an announcement (they began in the previous file), one Out for Blood BB never finished, four BBs have no feed. No names printed or stored.
Classifiers proposed / approved and added / declined: none this phase
API: none · Incremental screenshots: none
Docs: Server.Dsl/Fights/.annotated (FightLineClassifier, BbWatchParser) and .ai-context; Server.Jobs/Adhoc/.annotated (AglDockerFightProcessor entry). No end-user effect (nothing runs the parser yet).
Skipped verification: none
Doc impact: DSL repo is not scanned by check-doc-impact (A3); the touched folders' indexes are listed above.

## Phase 5 — BB job (2026-12-05)
Commands (from C:/Projects/DSL): `dotnet build Server/Server.sln -c Release`; `dotnet test Server/Server.Dsl.Tests -c Release`; `node --test Server/scripts/`; `dotnet run --project Server/Server.Jobs -c Release --no-build -- --bb` (twice); `-- --agl-docker --no-extract`
Results: build OK (0 errors) · typecheck n/a · lint n/a · C# tests 1568/1568 (12 new in BbNightsTests: the extractor filter, HasFight, grouping by start date with a BB past midnight, the download lines read back as the same BB and give the same bytes, BbInfo and FightAggregate.Bb with and without a BB) · node tests 156/156 · coverage: every branch of BbNights and BbInfo has a test; the two Jobs classes have no test project (thin: file walking and writing) and are proved by the real runs below
Edge cases covered: E1/E10 (the extractor lists only server.log-*.jsonl; the filter is the tested IsCandidateLine and is final before the first run; the 80 extracts all come from jsonl), E13 (BbNightsTests: a BB that starts on 12-05 and ends on 12-06 stays in 12-05), E14 (two real runs: the night json, the gzip and the index hash identical, the index has 80 lines both times), AGL unchanged (second AGL rebuild: git status of wwwroot/data/agl-docker empty)
Real runs: 1st run extracted 80 Docker logs (1.5 MB of BB lines in DSL/BB/docker) and found 134 BBs, 1 with a fight, in 1 night; the night file holds 1 fight (type Single Elimination Tournament, levels 51-51, finished, 5 players, 5540 log lines, 2 top dealers, no Defences key); the gzip holds 3552 lines. Counts only, no names recorded here.
Classifiers proposed / approved and added / declined: none this phase
API: none · Incremental screenshots: none
Docs: Server.Jobs/Adhoc/.annotated (two processors) and .ai-context; new DSL/BB/.ai-context; Server.Dsl/Fights indexes (BbNights) below. Developer doc docs/fights/agl-and-bb-books.md is written in Phase 7. No end-user effect (the site does not read the files yet).
Skipped verification: none (the scratch-night run of 5.4 replaced by the real run, see A6)
Doc impact: DSL repo is not scanned by check-doc-impact (A3).

## Phase 6 — BB category on the site (2026-12-05)
Commands (from C:/Projects/DSL): `dotnet build Server/Server.sln -c Release`; `dotnet test Server/Server.Dsl.Tests -c Release`; `node --test Server/scripts/`; `powershell Server/deploy-local.ps1 -NoVerify`; `node <scratchpad>/apicheck.mjs`; from tools/browser-test: `node dsl-bb-menu-check.mjs <item>/screenshots/incremental`
Results: build OK (0 errors) · typecheck n/a · lint n/a · C# tests 1583/1583 (15 new in BbBooksTests) · node tests 156/156 · coverage: every branch of BbBooks (title with and without type, singular, unknown date, taken titles, info page with winner, tie, none, null) and of BuildBbBooks (no night, no fights, no Bb info) has a test
Tests added: Server.Dsl.Tests/BbBooksTests.cs (title, info page, books of a night, download link name, category numbers, public category and title key, agent list by category)
Edge cases covered: E12 and E26 (title has date, time, type, count and no names; duplicate gets #2 and #3), E15 (every BookCategory keeps its number, BB is 5), E25 (two BB pages have two titles and so two meta descriptions: the page returns 'Read "<title>" in the ShatteredArchive library.'), E27 (wording approved), E28 (/api/agent/books?category=BB gives 1 book and AGL gives 260: different bodies), E29 (owner approved publishing names)
API (local, http://localhost:5000): GET /api/agent/books?category=BB -> 200, matched 1, key = title, path /library/book/BB/<title>, 5 pages; GET /api/agent/books/BB/<title> -> 200 with pages; GET the book page -> 200 (title in <title>, download link /data/bb/2026-12-05/bb.log.json.gzip); GET that gzip -> 200; GET /sitemap-books.xml -> 1 BB url (AGL 259, Guides 17, PlayerBook 22, WorldEvent 4) and it answers 200; GET /library/book/BB/nope -> 302 /error; GET /library/book/5/<title> -> 302 /error
Browser check: dsl-bb-menu-check.mjs, 14 checks, ALL PASS (Bloodbaths right after AGL Fights; same search box; title form; search by a participant read from data-search and by the start of the time of day; no-match line; the AGL box is not affected; the book page shows BB> lines and the Bloodbath page; the Library page lists it)
Incremental screenshots (opened and looked at): phase-06_bb-menu.png, phase-06_bb-search-participant.png, phase-06_bb-book.png, phase-06_library-page.png
Classifiers proposed / approved and added / declined: none this phase
Docs: indexes updated (Server.Core, Server.Dsl/Cache, Server.Dsl/AgentApi, Controllers, Services, Views/Shared .annotated); llms.txt and agent-skills checked, still accurate (no category names); developer doc in Phase 7
Skipped verification: sitemap has no unit seam (static BookCache): proved live above
Doc impact: DSL repo is not scanned by check-doc-impact (A3).

## Phase 7 — Final checks, documentation and showcase (2026-12-05)
Commands (from C:/Projects/DSL): `dotnet build Server/Server.sln -c Release`; `dotnet test Server/Server.Dsl.Tests -c Release`; `node --test Server/scripts/`; (from C:/Projects/ShatteredArchive) `node scripts/check-doc-impact.mjs <item folder>`; `node dsl-fights-menu-showcase.mjs <item>/screenshots/showcase`
Results: build OK (0 errors; no warning names a file of this work) · typecheck n/a · lint n/a · C# tests 1583/1583 · node tests 156/156
Docs: DSL docs/fights/agl-and-bb-books.md (new: commands, stages and what each keeps, the BB rules, Defences, the menu, where the tests are, the W1 to W3 diagrams as built); no end-user documentation: the only user-visible effect is the menu labels, the BB books and the Library list, whose wording the owner approved (PUBPAGE-01), with no help text added
Doc impact: 15 DOC hits, all other active items' uncommitted game-client files (scan covers the ShatteredArchive tree only, A3): unrelated change: other active items. None names a DSL file.
Name scan (E6): no real character name in any new code, test, doc, index or script. Only the generated data (DSL/BB/docker/**, wwwroot/data/bb/**) holds real names, the data the owner approved publishing.

### Incremental screenshots (progress, git-ignored)
phase-03_years, _month-open, _search, _search-none, _focus, _scroll-1280x720, _scroll-800x500; phase-06_bb-menu, _bb-search-participant, _bb-book, _library-page (real names appear in these; they stay out of the PR)

### Final showcase screenshots (shipped with the PR; real names replaced by made-up ones in the page)
showcase_01_agl-menu-tree.png, showcase_02_menu-search.png, showcase_03_bb-menu.png, showcase_04_bb-book.png, showcase_05_library-page.png (checked: no phase-* file in showcase/, no showcase_* file in incremental/)

### Final state
- Full build, C# tests 1583/1583 (+114 from the baseline of 1469), node tests 156/156 (+11), browser checks dsl-library-menu-check.mjs 17/17 and dsl-bb-menu-check.mjs 14/14 against the local deploy, API and sitemap checks (Phase 6).
- Real runs: the 25 AGL nights rebuild byte-identical (three times: Phase 2, after the classifier move, after the night builder overload); the BB job twice on the owner's logs gives identical bytes.
- Files changed in C:/Projects/DSL (new): Server.Dsl/Fights/{FightDefences,FightLineClassifier,BookMenuTree,BbWatchParser,BbNights,BbBooks}.cs (+ .ai-context, .annotated); Server.Jobs/Adhoc/{BbDayProcessor,BbFightProcessor}.cs; Server.Web.Public/Views/Shared/_FightMenu.cshtml; Server.Dsl.Tests/{FightDefencesTests,AglDefencesBookTests,BookMenuTreeTests,BbWatchParserTests,BbNightsTests,BbBooksTests}.cs; Server/scripts/nav-tree.test.mjs; docs/fights/agl-and-bb-books.md; BB/ (extracts, index, .ai-context); Server.Web.Public/wwwroot/data/bb/2026-12-05/ (night file and gzip).
- Changed: Server.Core/Constants.cs (BB = 5); Server.Dsl/Cache/BookCache.cs, AgentApi/AgentBooks.cs, Models/BookModels/AglAugmentedModels.cs, Books/DynamicBook.cs; Server.Jobs/Adhoc/{AglDockerFightProcessor,AglFightProcessor,AglSummaryAugmentor}.cs, Program.cs; Server.Web.Public/{Controllers/LibraryController.cs, Services/SitemapService.cs, Views/Shared/_nav.cshtml, Views/Library/Library.cshtml, wwwroot/css/site.css, wwwroot/js/shared/nav.js, Server.Web.Public.csproj}; folder indexes.
- In the other repos: Shattered-AI tools/browser-test: dsl-library-menu-check.mjs, dsl-bb-menu-check.mjs, dsl-fights-menu-showcase.mjs. ShatteredArchive: docs/standards/javascript.md (js/shared section), docs/standards/edge-cases/log-extraction-pipelines.md (LOGPIPE-01) and its README row.
- Doc impact summary: 15 DOC hits, all unrelated change: other active items; 0 unresolved folder indexes.
