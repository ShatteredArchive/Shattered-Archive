# Tech plan: Bloodbath (bbwatch) log processing, defence tracking for AGL, and a year/month AGL menu

Item: item.md · Scope: scope.md · Planned against: ShatteredArchive release/dev @ 36a603ea; DSL main @ d0bcb2439; DslLogViewer @ c02929e · Date: 2026-12-05
Standards: `docs/standards/csharp.md`, `docs/standards/javascript.md` (section "DSL website shared page scripts", added 2026-12-05), `docs/standards/css.md`
Data classification: personal (fight logs hold character names; no secrets) · rules: `docs/standards/data-classification.md` (DRAFT, owner has not confirmed it)
Edge-case catalog: `log-extraction-pipelines.md`, `game-data-privacy.md`, `ansi-color-handling.md`, `log-tailing.md`, `overlay-layout.md`, `theming-dark-mode.md`, `public-page-seo.md`, `public-page-content.md`, `search-filters.md`, `api-response-caching.md` · Classifiers added (user-approved): LOGPIPE-01

All code paths below are in the DSL repo (`C:\Projects\DSL`) unless they start with `ShatteredArchive:` or `DslLogViewer:`. A path `Server/...` means `C:\Projects\DSL\Server\...`.
Line numbers are as of the commits above; each carries an anchor.

## Goal

1. A fight in the Docker AGL pipeline that contains defence lines gets a per-pair Defences tally (in its round and fight summaries, in a new `Defences` field of the night JSON, and on a Defences page of its book); a fight with none is byte-for-byte unchanged.
2. A new `bbwatch` log processor turns the Docker server logs into timestamped Bloodbath (BB) fight data, the same way the AGL processors do, and a new `BB` book category serves it on the site (book pages, sitemap, agent books API, Library page).
3. The Library menu shows AGL and BB fights as a year, then month, then fight tree instead of one flat list; typing in its search box filters the tree to fights whose title, time or participants match and opens the matching years and months.

## Out of scope

- The hand-saved AGL pipeline (`AglDayProcessor`, `AglFightProcessor`, `AglLogColorizer`, 23 night files and 56 legacy files from 2025): no defence tracking there. Its inputs are spectator logs with no defence lines, and it is not the pipeline new nights come through. Say so to the owner at hand-over.
- Searching the words inside fight log bodies: peeled out to `2026-12-05_search-inside-fight-logs-agl-and-bb`.
- BB rows in `/api/agent/agl` (`AgentAgl.cs`) or a new BB agent expert: BB books appear in `/api/agent/books` only.
- Changing how AGL winners, damage or titles are computed.
- Any change to the in-game `bbwatch` feature or to DslLogViewer.

## Workflows (before and after)

### W1 — AGL night processing (Docker pipeline)    changed by: Phases 1, 2
Before  (entry `Server/Server.Jobs/Program.cs:157-160`, `AglDockerDayProcessor.Run` then `AglDockerFightProcessor.Run`)
```mermaid
flowchart TD
  A["Docker server.log jsonl"] --> B["AglDockerDayProcessor.ProcessDayAsync keeps GO or coliseum room lines, AglDockerDayProcessor.cs:94-138"]
  B --> C["*.agl.jsonl extract plus index line"]
  C --> D["AglDockerFightProcessor.ClassifyEvent: FightStart, Damage or Other, AglDockerFightProcessor.cs:166-226"]
  D --> E["BuildNightSummary and BuildFightRaw with round and fight summary lines, :262-416"]
  E --> F["AglSummaryAugmentor.BuildAugmentedSummary, AglSummaryAugmentor.cs:84"]
  F --> G["agl.log.summary.augmented.json and agl.log.json.gzip under wwwroot/data/agl-docker"]
  G --> H["BookCache loads FightAggregate, builds book pages, BookCache.cs:204-249 and :382"]
```
After  (NEW and CHANGED steps marked)
```mermaid
flowchart TD
  A["Docker server.log jsonl"] --> B["AglDockerDayProcessor unchanged, keeps GO or coliseum room lines"]
  B --> C["*.agl.jsonl extract plus index line"]
  C --> D["CHANGED ClassifyEvent tries FightDefences.ParseLine first, a defence line becomes a Defence event and is never damage"]
  D --> E["CHANGED round and fight summary lines append the Defences block only when a defence event exists, FightSummary carries the pair rows"]
  E --> F["CHANGED augmentor copies the rows to FightAggregate.Defences, null when none"]
  F --> G["night JSON gains a Defences property only for fights that have one"]
  G --> H["CHANGED BookCache adds a Defences page only when the fight has rows"]
```

### W2 — Library menu for fights    changed by: Phases 3, 6
Before  (`Server/Server.Web.Public/Views/Shared/_nav.cshtml:171-186`, `wwwroot/js/shared/nav.js:35-47`)
```mermaid
flowchart TD
  A["Page render calls BookCache.GetLibraryNavBooks"] --> B["AGL books ordered by DisplayTitle descending, one flat ul"]
  B --> C["search box agl-nav-search"]
  C --> D["nav.js hides li whose link text lacks the query, title text only"]
```
After
```mermaid
flowchart TD
  A["Page render calls BookCache.GetLibraryNavBooks"] --> B["NEW BookMenuTree.Build groups AGL books by year then month, newest first"]
  A --> B2["NEW same helper builds the BB tree"]
  B --> C["CHANGED _nav renders Fights AGL and Fights BB as year, month, fight submenus, each fight link carries its search text"]
  B2 --> C
  C --> D["CHANGED nav.js filters the tree by title, time and participants and opens matching years and months"]
  D --> E["empty query restores the closed tree"]
```

### W3 — BB data flow (new)    changed by: Phases 4, 5, 6
Before  none: no BB data exists on the site.
After
```mermaid
flowchart TD
  A["Docker server.log jsonl"] --> B["NEW BbDayProcessor keeps bbwatch lines, writes *.bb.jsonl extract and index"]
  B --> C["NEW BbFightProcessor uses BbWatchParser to split BBs and build participants, damage and timestamps"]
  C --> D["bb.log.summary.augmented.json and bb.log.json.gzip under wwwroot/data/bb/date"]
  D --> E["NEW BookCache loads wwwroot/data/bb as BookCategory.BB with a timestamped title and a participant list"]
  E --> F["book page, sitemap, agent books API, Library page, BB menu tree"]
```

## Standards applied

- **C#** (`docs/standards/csharp.md`): match the surrounding file, no analyzer; logic as static classes in `Server.Dsl` with the Jobs classes thin (naming and layout); xunit in `Server.Dsl.Tests`, one `<Feature>Tests.cs`, asserting concrete behaviour and every added branch and error path (testing); `async Task` tests (async in tests); an unknown value is `null` and omitted from the JSON with `NullValueHandling.Ignore` (types and nullability); no character names in committed fixtures (security-sensitive code).
- **JavaScript** (`docs/standards/javascript.md`, section added today): `nav.js` stays plain browser script with `var`, no module and no build; failures shown with `textContent`; testable logic in a global object; a `node:test` file in `Server/scripts/` plus a Playwright check with screenshots.
- **CSS** (`docs/standards/css.md`): rules in `site.css` beside the related `.agl-fight-menu` rules, existing prefixes.
- Razor views are not a language here: they follow the surrounding views.

## Edit map

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| `Server/Server.Dsl/Fights/FightDefences.cs` | new | — | Port of `DEFENCE_RULES`, `parseDefenceLine`, `canonActor`, `computeDefenceStats`, `visibleRow` and `buildDefenceLines` from `DslLogViewer:dsl-log-viewer/src/damageParser.ts:256-579`; `DefenceRow` type | 1 |
| `Server/Server.Dsl.Tests/FightDefencesTests.cs` | new | — | Cases mirror `DslLogViewer:dsl-log-viewer/test/defences.test.mjs` `CASES` (lines 14-31) with made-up names | 1 |
| `Server/Server.Dsl/Fights/.ai-context`, `.annotated` | new | — | Index for the new folder | 1 |
| `Server/Server.Jobs/Adhoc/AglDockerFightProcessor.cs` | 57 | `internal enum DockerEventKind { FightStart, Damage, Other }` | Add `Defence` | 2 |
| same | 59-72 | `internal sealed class DockerLogEvent` | Add `Defence` payload (kind, second, defender, attacker) | 2 |
| same | 166-176 | `ClassifyEvent`, `var plain = StripAnsi(rawData)` | Try `FightDefences.ParseLine(plain)` before the damage loop, return a Defence event | 2 |
| same | 262-305 | `BuildNightSummary`, `new FightSummary {` | Fill `FightSummary.Defences` from the fight's events; a fight with only defence events still has no damage row so it is skipped as today (`:277`) | 2 |
| same | 344-416 | `BuildFightRaw`, `FlushRound`, `BuildFightSummaryLines(allFightDmg)` | Defence events join the round (and keep the round gap rule) and are written as `MessageType "defence"` raw lines; summaries receive all events | 2 |
| same | 420-483, 504-543 | `BuildRoundSummaryLines`, `BuildFightSummaryLines` | Damage tallies use only damage events; append `FightDefences.BuildLines(events, "round"/"fight")` when any defence event exists | 2 |
| `Server/Server.Jobs/Adhoc/AglFightProcessor.cs` | 102-107 | `public class FightSummary` | Add `[JsonProperty(NullValueHandling = Ignore)] List<DefenceRow>? Defences` (the hand-saved pipeline serialises this class, so the attribute keeps its files unchanged) | 2 |
| `Server/Server.Jobs/Adhoc/AglSummaryAugmentor.cs` | 99-103 | `var fa = new FightAggregate {` | Copy `fsum.Defences` to `fa.Defences` | 2 |
| `Server/Server.Dsl/Models/BookModels/AglAugmentedModels.cs` | 119-150 | `public sealed class FightAggregate` | Add `Defences` (nullable, omitted when null) | 2 |
| `Server/Server.Dsl/Cache/BookCache.cs` | 484-527 and after the target page | `// Page 1: Damage by Source`, `perSource` | Add a Defences page only when `fight.Defences` has rows (DSL `{x` colour codes like the other pages) | 2 |
| `Server/Server.Jobs/Program.cs` | 131-132 | after the `--ability-lag` block, before `try` | New flags `--agl-docker` (day then fight processor) and `--bb` (BB processors); the full run (`:157-160`) also calls the BB processors | 2, 5 |
| `Server/Server.Dsl/Fights/BookMenuTree.cs` | new | — | `Build(IEnumerable<IBookModel>)` returns year, month, books newest first; date from the title prefix `yyyy-MM-dd`, else an "Unknown date" bucket; invariant-culture month names | 3 |
| `Server/Server.Dsl/Books/DynamicBook.cs` | 78-83 | `public string? RecommendedBook`, `BookContents` | Add `string? SearchKeywords` (participants and time, capped) | 3, 6 |
| `Server/Server.Dsl.Tests/BookMenuTreeTests.cs` | new | — | Grouping, order, unknown date, keyword cap | 3 |
| `Server/Server.Web.Public/Views/Shared/_nav.cshtml` | 171-186 | `<a id="agl-books" ... AGL Fights` | Replace the flat list with the tree; add the BB entry (Phase 6); a `data-search` attribute per fight link | 3, 6 |
| `Server/Server.Web.Public/wwwroot/js/shared/nav.js` | 35-47 | `// AGL fight nav search` | Tree filter in a global object plus the existing handlers | 3 |
| `Server/scripts/nav-tree.test.mjs` | new | — | `node:test` for the filter logic, loaded like `select-search.test.mjs` | 3 |
| `Server/Server.Web.Public/wwwroot/css/site.css` | 2708-2740 | `.agl-fight-menu`, `.agl-nav-search` | Year and month submenu rows, open state, focus and hover | 3 |
| `Server/Server.Web.Public/Views/Shared/.annotated`, `.ai-context` | `_nav.cshtml` entry | "AGL Fights" in the Purpose text | Update the nav entry (tree, BB) | 3, 6 |
| `Server/Server.Web.Public/wwwroot/js/shared/.annotated` | existing | — | Update the `nav.js` entry | 3 |
| `Server/Server.Dsl/Fights/BbWatchParser.cs` | new | — | Pure parser from the sample (Phase 4 amendment fixes the line shapes) | 4 |
| `Server/Server.Dsl.Tests/BbWatchParserTests.cs`, `Server/Server.Dsl.Tests/Fixtures/bbwatch-sample.jsonl` | new | — | Tests on a scrubbed, made-up-name fixture | 4 |
| `Server/Server.Jobs/Adhoc/BbDayProcessor.cs`, `BbFightProcessor.cs` | new | — | Extract, parse, write `wwwroot/data/bb/<date>/bb.log.summary.augmented.json` and `bb.log.json.gzip`, same csproj copy rule as `AglDockerFightProcessor.TryEnsureCopyToOutput` (`:582-639`) | 5 |
| `Server/Server.Jobs/Adhoc/.ai-context`, `.annotated` | existing | — | New processors | 5 |
| `Server/Server.Core/Constants.cs` | 35-47 | `public enum BookCategory` | Append `[Description("BB")] BB = 5` (never renumber) | 6 |
| `Server/Server.Dsl/Cache/BookCache.cs` | 204-249 | `// Load Docker-based AGL fights` | Load `wwwroot/data/bb/` as `BookCategory.BB` with the BB title builder and `SearchKeywords` | 6 |
| same | 355-380, 382, 495 | `ExtractDateFromFight`, `BuildTitleFromFight`, `BuildPagesFromFight`, `agl.log.json.gzip` | New BB title builder; the download link file name becomes a parameter (`bb.log.json.gzip` for BB) | 6 |
| `Server/Server.Web.Public/Controllers/LibraryController.cs` | 459-491 | `ViewBook`, `if(bookCategory == ...AGL.ToString())` | BB resolves by title like AGL | 6 |
| `Server/Server.Web.Public/Services/SitemapService.cs` | 637-660 | `Constants.BookCategory.AGL => book.Title` and the round-trip | BB keyed by title | 6 |
| `Server/Server.Dsl/AgentApi/AgentBooks.cs` | 28, 41 | `PublicCategories`, `KeyOf` | Add BB to both | 6 |
| `Server/Server.Dsl.Tests/AgentBooksTests.cs`, `SitemapServiceTests.cs` | 79-85 and existing | public categories, sitemap key | Updated and new cases for BB | 6 |
| `Server/Server.Web.Public/Views/Library/Library.cshtml` | 42-47, 197-206 | `var aglBooks`, `<h2 class="h5 mb-2">AGL Fights</h2>` | A BB list beside the AGL list (wording shown to the owner first, PUBPAGE-01) | 6 |
| `Server/Server.Web.Public/wwwroot/llms.txt`, `.well-known/agent-skills/shattered-archive-library.md` | existing AGL mentions | `AGL` | Mention BB books (wording shown to the owner first) | 6 |
| `docs/fights/agl-and-bb-books.md` (DSL) | new | — | Developer doc: pipelines, data files, defence tally, menu tree, the After diagrams of W1 to W3 | 7 |
| `Shattered-AI:tools/browser-test/dsl-library-menu-check.mjs` | new | — | Playwright check of the menu and BB pages | 3, 6, 7 |

Documentation impact (`node scripts/check-doc-impact.mjs --files ...` run in this plan): 17 hits in ShatteredArchive docs, all because file names such as `Library.cshtml`, `Program.cs` and `Constants.cs` also exist in this repo; none describes the DSL files. `docs/web-server.md` and `docs/context.md` name `LibraryController.cs`; they are checked in Phase 7 and recorded `checked, still accurate` or updated. The one folder-index finding (`./`) is the ShatteredArchive root from a bare file name and is not a real folder. The DSL repo has no developer doc for AGL or books and no end-user guide for them (the site has no help page for the library); `docs/agent/README.md` and `docs/site-seo/sitemap-and-seo.md` do not mention AGL (grep). End-user text for this work is only the menu and page labels, which PUBPAGE-01 requires the owner to see first, so no end-user document is created.

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| E1 | LOGPIPE-01 | A defence line reaches the parser only if `AglDockerDayProcessor` keeps it (`GO!!!` or a coliseum room name, `AglDockerDayProcessor.cs:19-26,101-117`), and an extract that exists is never rebuilt (`:53`) | Stages listed: extract, classify, summarise, augment, write, load. A defence line with the arena room prefix survives all of them; one with no room prefix is dropped by the extractor and that is stated in the developer doc. No extract is rebuilt for this work | Phase 2: end-to-end run on a made-up night (2.7) asserts the field and the Defences page; Phase 7 doc |
| E2 | - | A defence line contains a damage word ("senses they're about to be hit and deflects the blow") | Counted as a defence, never as a 10.5 hit | 1.2 test, 2.2 test over `ClassifyEvent` output |
| E3 | - | Unnamed-attacker defence (danger sense), one named attacker for that defender, none, or several | One attacker: attributed and counted as inferred. Otherwise an "unnamed attacker" row | 1.2 tests for each of the three |
| E4 | - | A fight with no defence line | JSON, summaries and book pages identical to today: no `Defences` property, no header line, no page | 2.2 test (serialised aggregate has no `Defences` key), 2.7 real run: `git diff --stat` over `wwwroot/data/agl-docker` is empty after reprocessing all 25 nights |
| E5 | - | `FightSummary` is also serialised by the hand-saved pipeline | `Defences` omitted when null so `agl.log.summary.json` files are unchanged | 2.2 test: serialise a `FightSummary` without defences and assert no `Defences` text |
| E6 | PRIVNAME-01 | Fixtures and tests | Made-up names only, no names from any real log; a scan of every new committed fixture and test for the owner's registered names and for names in the viewer's own tests | 1.2, 4.2: a test that fails when a fixture contains a name from a fixed deny list kept in the test; Phase 7 scan |
| E7 | ANSI-01 | Defence lines in the log carry ANSI colour and a room prefix | Parsed after stripping ANSI and the `[ Room ]` prefix; the raw line is stored as is in `FightLogLines` | 1.2 (ANSI and prefixed input), 2.2 (raw payload kept) |
| E8 | - | A one-letter trailing marker after two spaces (viewer README line 58) and lines over 400 characters | Marker ignored; over-length line is not a defence | 1.2 |
| E9 | - | Rows: only pairs the game would have shown (You in the pair, or a defence was seen) | Port `visibleRow` unchanged; the "All defenders" row only for the fight block when more than one row | 1.2 |
| E10 | LOGTAIL-01 | The `*.jsonl` folder also holds a plain-text `server-<date>.log` twin | The BB extractor lists only `server.log-*.jsonl` (the AGL extractor's rule, `AglDockerDayProcessor.cs:87`) | 5.2 test over a folder holding both: the twin yields nothing |
| E11 | - | bbwatch format is not known yet | Parser never throws: an unknown line is an "other" event; a night with no BB is skipped with a console line like AGL's "No events"; Phase 4 starts by recording the format as amendment A1 | 4.0, 4.2 |
| E12 | - | Two BBs begin in the same minute, or one night holds many | Title includes date and time to the second plus the fighter count; a still-duplicate title gets ` #2`; the title is the URL key so it must resolve (sitemap round-trip) | 6.2 tests |
| E13 | - | A BB crosses midnight | Date is the start time, as AGL (`BookCache.ExtractDateFromFight`); the file folder is the earliest event's date | 5.2 test |
| E14 | - | Re-running a job | Output overwritten, no duplicate book, the index line appended only on first extraction | 5.2 test (run twice, count books and index lines) |
| E15 | - | Existing enum values are stored (DB categories) | `BB = 5` appended; no renumbering | 6.2 test pins the numeric values of every category |
| E16 | - | The menu is on every page | Participant text per fight capped at 2000 characters, cut at a name boundary; the nav HTML size before and after is recorded in `test-results.md` | 3.2 test (cap), 3.4 (size) |
| E17 | - | A title without a leading date, or "unknown-date" | Goes to an "Unknown date" group at the end; never throws | 3.2 test |
| E18 | - | Search text with regex characters, mixed case, accents, or empty | Plain substring on lower-cased text; empty restores the closed tree; no match shows a "No fights match" row built with `textContent` | 3.3 node tests |
| E19 | - | The menu nests three levels and `nav.js` hides sibling submenus with a descendant search (`nav.js:7-8`) | Opening a month does not close its parent year; opening another year closes the first; a click outside closes all | 3.4 Playwright steps |
| E20 | OVERLAY-01 | The tree grows past the viewport | The menu keeps `max-height:65vh; overflow-y:auto`; reachable to its last row at the smallest window | 3.4 screenshots at 1280x720 and 800x500, `scrollHeight > clientHeight` asserted |
| E21 | TH-01 | Menu surface can overflow | Scrollbar follows the dark surface (`color-scheme: dark` or `scrollbar-color`) | 3.4 screenshot with the scrollbar visible |
| E22 | TH-02 | The search box is a native input | Dark, as `.agl-nav-search` is | 3.4 screenshot |
| E23 | TH-03 | Year, month and fight rows have hover, focus-visible and active states | Each distinguishable on the dark surface | 3.4 hover and focus shots |
| E24 | TH-04 | Placeholder, caret and selection in the search box | Legible | 3.4 screenshot with a focused empty box and typed text |
| E25 | SEO-01 | BB pages use `ViewBook.cshtml`, whose description is `Read "<Title>" in the ShatteredArchive library.` (`ViewBook.cshtml:5-9`) | Distinct per BB because the title is distinct | 6.4 two GETs of two BB pages return different meta descriptions |
| E26 | SEO-02 | Description text built from game data | The BB title holds a date, time and a count, no character names | 6.2 test on the title builder |
| E27 | PUBPAGE-01 | New public strings: the BB menu label, year and month labels, search placeholder, "No fights match", the Library page BB heading, `llms.txt` wording | Exact wording and a screenshot shown to the owner and accepted before Phase 6 ships; no explanatory text added | 3.4 and 6.4 steps (owner yes recorded in `test-results.md`) |
| E28 | APICACHE-all | `/api/agent/books?category=BB` is cached on path only | The existing `VaryByQuery()` stays on the books endpoint; BB works through it | 6.3 two GETs with different `category` values return different bodies |
| E29 | PRIVNAME-01 | BB books publish character names exactly as AGL books do | Owner confirms BB fights may be published with names (scope risk) before Phase 6 deploys | 6.5 box, recorded in `test-results.md` |
| E30 | - | The scratch night used for the real run (2.7, 5.4) | Made-up names, in a clearly dated scratch folder, and removed with its index line and output after the check; `git status` of the DSL repo shows no stray file | 2.7, 5.4 sign-off |

Classifiers not applicable:
- LOGTAIL-02 (silent source read as idle) and LOGTAIL-03 (rotation checkpoints): the jobs read finished files once; there is no tail or checkpoint.
- ANSI-02 (BEL stripping): no BEL handling is added.
- TH-05 (live theme switch), TH-06 (new theme layer), TH-07 (colour literals rewritten), TH-08 (light theme tints): the DSL site menu is a single dark surface with literal colours, and this work adds rules in the same style, with no theme system.
- OVERLAY-02 (portaled overlay): the menu is not portaled.
- FILTER-01 and FILTER-02 (server filter fields, numeric binding): no server filter or number input is added; the search is a client-side substring match.
- FILTER-03 (suggestion box cut): the tree search shows every match and has no cap.
- SEO-01 and SEO-02 apply and are rows above; no new Razor page is added.
- PRIVNAME-01 is applied in E6 and E29.

## Verification toolbox

Run from bash with a subshell (`bash -c 'cd C:/Projects/DSL && ...'`, no bare `cd`):
- Build: `dotnet build Server/Server.sln -c Release` (no new warnings in files touched).
- C# tests: `dotnet test Server/Server.Dsl.Tests -c Release` (run the whole project every phase).
- Node tests: `node --test Server/scripts/*.test.mjs`.
- Typecheck and lint: none configured for C# or the plain page scripts (`csharp.md`, `javascript.md`).
- Coverage: no coverage tool is configured in the DSL repo; each added branch and error path has a named test (stated in the Work boxes).
- Job runs: `dotnet run --project Server/Server.Jobs -c Release -- --agl-docker` and `-- --bb` (flags added in Phases 2 and 5).
- Deploy for live checks: run `Server/deploy-local.ps1` (C# or its `wwwroot` data changed), then the live checks. Production is the owner's.
- API: `GET /api/agent/books?category=BB` and `GET /library/book/BB/<title>` against the local site.
- UI: `node C:/Projects/Shattered-AI/tools/browser-test/dsl-library-menu-check.mjs` (new), screenshots to `screenshots/incremental/phase-NN_<name>.png`, the final ones through `saveShowcase` to `screenshots/showcase/`.
- Doc impact: `node scripts/check-doc-impact.mjs <item folder>` from ShatteredArchive.

## Phases

### [x] Phase 1 — Defence engine in Server.Dsl (not wired)
Goal:        The viewer's defence rules and tally exist as tested C# in `Server.Dsl`, used by nothing yet.
Depends on:  nothing
Workflow:    none (W1 begins in Phase 2)

Work
- [x] 1.1 `Server/Server.Dsl/Fights/FightDefences.cs` (new): `DefenceKind` names, the rule table (`DEFENCE_RULES`, `damageParser.ts:294-318`, including the `SK` skill-word pattern at `:293`), `ParseLine(string)` normalising as `parseDefenceLine` does (`:331-346`: ANSI, CR/LF, room prefix, trailing marker, over 400 characters), `CanonActor`, `DefenceRow`, `Compute` (`:488-522`, pair rows, unnamed inference), `VisibleRow` (`:525`), `BuildLines(events, "round" or "fight")` (`:547-579`, same ANSI colours and the same text). Input is a small `FightEvent` record (source, target, value, optional defence) so the Jobs classes map their events to it.
- [x] 1.2 Tests `Server/Server.Dsl.Tests/FightDefencesTests.cs`: one case per rule form (the 17 `CASES` of `defences.test.mjs:14-31`, made-up names) asserting kind, defender, attacker, second arm; a damage-word line is a defence (E2); named, single-inferred, none and several attacker cases (E3); ANSI and room-prefixed input (E7); trailing marker and over-400 characters (E8); `VisibleRow` and the "All defenders" row (E9); `BuildLines` output for a two-row fight equals the text in the viewer README block (spot-check strings, ANSI included); empty when no event has a defence; a fixture-name scan (E6).
- [x] 1.5 Docs and indexes: `Server/Server.Dsl/Fights/.ai-context` and `.annotated` for the new folder (only what the code cannot tell: the rules mirror DslLogViewer `damageParser.ts`, keep them in step; wording sources). End-user doc: no user-visible effect, nothing is wired.

Sign-off
- [x] 1.S Exit gate verified and recorded in test-results.md (2026-12-05): build · all `Server.Dsl.Tests` tests green · node tests green · doc-impact check reports 0 unresolved for this phase's files

State on exit: `FightDefences` exists and is tested; no job, book or page uses it.

### [x] Phase 2 — Defences in the Docker AGL pipeline and book
Goal:        A fight with defence lines gets the Defences block in its summaries, a `Defences` field in the night JSON and a Defences book page; every existing night is unchanged.
Depends on:  Phase 1
Workflow:    W1

Work
- [x] 2.1 `AglDockerFightProcessor.cs:57,59-72,166-176`: add the `Defence` event kind and its fields; `ClassifyEvent` calls `FightDefences.ParseLine` on the stripped line first and returns a Defence event (anchor: before `if (!FalsePositive.IsMatch(plain))`).
- [x] 2.2 `AglDockerFightProcessor.cs:262-305,344-416,420-483,504-543`: defence events enter the round and the fight's event list; damage tallies use damage events only; round and fight summary builders append `FightDefences.BuildLines`; `FightSummary.Defences` is filled; raw defence lines keep `MessageType "defence"` and the original payload. `AglFightProcessor.cs:102-107` and `AglAugmentedModels.cs:119-150`: the nullable `Defences` property with `NullValueHandling.Ignore`; `AglSummaryAugmentor.cs:99-103`: copy it. Tests `Server/Server.Dsl.Tests/AglDefencesBookTests.cs` (the augmentor, book builder and models are reachable from `Server.Dsl.Tests` only for the parts in `Server.Dsl`; the Jobs steps are proved by 2.7): serialised `FightAggregate` without defences has no `Defences` key (E4); with rows it does and round-trips; `FightSummary` without defences serialises without the key (E5); the book builder adds the Defences page only with rows; page text names each pair and kind.
- [x] 2.3 `BookCache.cs:484-527`: the Defences page (after the target page, same style as the other pages).
- [x] 2.4 `Program.cs:131-132`: flag `--agl-docker` runs `AglDockerDayProcessor.Run()` then `AglDockerFightProcessor.Run()` and returns, so reprocessing never runs the web-fetching jobs.
- [x] 2.7 Real run (no unit seam in Jobs): with a dated scratch night of made-up names that includes defence lines (arena-room-prefixed and one without a prefix) placed under the Docker log root and the AGL docker index, run `-- --agl-docker`, then check the output night JSON has the `Defences` rows for the prefixed lines only (E1), the Defences lines appear in the fight log, and a damage-word defence line is not counted as damage (E2). Then reprocess the real nights: `git -C C:/Projects/DSL diff --stat -- Server/Server.Web.Public/wwwroot/data/agl-docker` shows nothing (E4). Remove the scratch night, its index line and its output (E30).
- [x] 2.5 Docs and indexes: `Server/Server.Jobs/Adhoc/.ai-context` and `.annotated` (defence events flow, the extractor filter caveat of E1), `Server/Server.Dsl/Cache/.annotated`, `Server/Server.Dsl/Models/BookModels/.annotated`. Developer doc comes in Phase 7. End-user doc: no user-visible effect on today's data (dormant), recorded.

Sign-off
- [x] 2.S Exit gate verified and recorded in test-results.md (2026-12-05): build · all tests of `Server.Dsl.Tests` and the node scripts · the 2.7 run output and the empty `git diff --stat` recorded · scratch night removed and `git status` clean of strays · the After diagram of W1 matches what was built

State on exit: AGL defence tracking works end to end and is dormant on today's data; `--agl-docker` is the way to reprocess.

### [x] Phase 3 — Year and month tree for the AGL menu
Goal:        The AGL entry in the Library menu is a year, month, fight tree with a search that matches title, time and participants and opens the matching branches.
Depends on:  nothing (independent of Phases 1 and 2)
Workflow:    W2

Work
- [x] 3.1 `Server/Server.Dsl/Fights/BookMenuTree.cs` (new) and `DynamicBook.cs:78-83` (`SearchKeywords`): grouping by year then month, newest first, month names from `CultureInfo.InvariantCulture`, "Unknown date" last, keyword cap of 2000 characters cut at a name boundary.
- [x] 3.2 Tests `Server/Server.Dsl.Tests/BookMenuTreeTests.cs`: order across a year boundary, a fight in a single month, a title with no date and "unknown-date" (E17), the keyword cap (E16), month names stay English under a non-English current culture.
- [x] 3.3 `nav.js:35-47` and `Server/scripts/nav-tree.test.mjs` (new): the filter logic in a global object (`NavTree.Filter(entries, query)` returns the visible ids and the branches to open); the jQuery handlers call it. Tests: matches on title, on time text, on a participant; empty query restores the closed tree; regex characters, upper case, no match (E18); `textContent` only.
- [x] 3.4 `_nav.cshtml:171-186` renders the tree (`data-search` per fight link); `site.css:2708-2740` rules for year and month rows. Playwright `dsl-library-menu-check.mjs`: open Library, the AGL entry, a year, a month, a fight link opens its book; open one year then another (the first closes) and a month keeps its year open (E19); type a participant or date and see only matching fights with their branches open; clear the box; menu scroll at 1280x720 and 800x500 (E20); dark scrollbar, native input, hover and focus, placeholder and caret (E21 to E24). Shots `phase-03_menu-collapsed.png`, `phase-03_menu-year-open.png`, `phase-03_menu-search.png`, `phase-03_menu-scroll-small.png`. Record the nav HTML size before and after (E16). Show the owner the wording (labels, placeholder, "No fights match") and the screenshots and record the yes (E27).
- [x] 3.5 Docs and indexes: `Server/Server.Web.Public/Views/Shared/.annotated` and `.ai-context` (the AGL nav entry is now a tree), `wwwroot/js/shared/.annotated` (`nav.js`), `Server/Server.Dsl/Fights/.ai-context` (`BookMenuTree`). End-user doc: the menu itself, no help text added (PUBPAGE-01).

Sign-off
- [x] 3.S Exit gate verified and recorded in test-results.md (2026-12-05): build · all C# and node tests · Playwright check and screenshots recorded · owner's yes on the wording recorded · doc-impact 0 unresolved · the After diagram of W2 (AGL part) matches what was built

State on exit: the AGL menu is the tree. The BB entry does not exist yet.

### [x] Phase 4 — bbwatch parser (pure, in Server.Dsl)
Goal:        `BbWatchParser` turns bbwatch lines into BB fights (start, end, participants, damage per source and target, optional defences) and is proved on a scrubbed sample.
Depends on:  Phase 1 (defence engine, if bbwatch shows defences) and the owner's bbwatch sample
Workflow:    W3

Work
- [x] 4.0 Gate: the owner supplies a bbwatch sample (a stretch of the Docker server log or a saved log, with the command that produced it). Scrub it into `Server/Server.Dsl.Tests/Fixtures/bbwatch-sample.jsonl` with made-up names and record the format (start and end markers, the line shapes, whether lines carry a room prefix, whether the logging path is the Docker jsonl) in Plan amendment A1 before 4.1. (done: sample found in the owner's own Docker log, see A1).
- [x] 4.1 `Server/Server.Dsl/Fights/BbWatchParser.cs` (new): `Parse(IEnumerable<string> jsonlLines)` returns BB fights (index, start and end timestamps, participants, damage events through the existing damage rules, defence events through `FightDefences`). Reuse the damage verb table and source and target extraction already in `AglDockerFightProcessor` by moving them into `Server.Dsl` only if the sample shows the same damage lines (decision recorded in A1); otherwise BB-specific parsing. An unknown line is an `other` event, never an exception (E11).
- [x] 4.2 Tests `Server/Server.Dsl.Tests/BbWatchParserTests.cs` on the fixture: the BBs found and their start and end; participants list is the union of sources and targets and keeps first-seen order; a second BB in the same night; a night with no BB yields none; an unknown line is kept as `other`; a truncated final line; the ANSI and room-prefix handling (E7); fixture-name scan (E6).
- [x] 4.5 Docs and indexes: `Server/Server.Dsl/Fights/.ai-context` and `.annotated`. End-user doc: none, no user-visible effect yet.

Sign-off
- [x] 4.S Exit gate verified and recorded in test-results.md (2026-12-05): build · all tests green · A1 recorded and the fixture scrubbed (scan recorded) · the After diagram of W3 (parser step) matches what was built

State on exit: the parser exists and is tested; no job runs it, no page shows it.

### [x] Phase 5 — BB job
Goal:        `--bb` reads the Docker server logs and writes BB night files under `wwwroot/data/bb/<date>/`; running it twice changes nothing.
Depends on:  Phase 4
Workflow:    W3

Work
- [x] 5.1 `Server/Server.Jobs/Adhoc/BbDayProcessor.cs` (new), shaped on `AglDockerDayProcessor.cs:28-138`: lists only `server.log-*.jsonl` (E10), keeps the lines the sample shows (A1) and writes `<out>/<year>/<month>/<day>/<stem>.bb.jsonl`, a `.stub` for a day with none, and an index; skips an existing extract or stub (E1 for BB: the filter is final before the first real run, so a stub is never stale; if A1 changes it afterwards the stubs are removed by hand, noted in the developer doc).
- [x] 5.2 `BbFightProcessor.cs` (new), shaped on `AglDockerFightProcessor.Run` (`:95-134`): uses `BbWatchParser`, builds `NightSummary` and `AglSummaryAugmentor.BuildAugmentedSummary` output with the BB files `bb.log.summary.augmented.json` and `bb.log.json.gzip` in `wwwroot/data/bb/<yyyy-MM-dd>/` (date of the earliest event, E13), copy-to-output rules in `Server.Web.Public.csproj` through the same `TryEnsureCopyToOutput` shape. Tests for the parts that live in `Server.Dsl` are in Phase 4; the folder-listing and de-duplication rules are tested by 5.4.
- [x] 5.3 `Program.cs:131-132` and `:157-160`: flag `--bb`; the full run calls the BB processors after the AGL ones.
- [x] 5.4 Real run with a scratch night of made-up names (as 2.7): `-- --bb`, assert the night JSON and gzip exist, the twin plain-text log yields nothing (E10), a second run leaves the files and the index lines identical (E14), a BB crossing midnight lands in the start date's folder (E13); then the owner's real logs: run `-- --bb`, record how many BBs and nights were found and the first titles. Remove the scratch night (E30).
- [x] 5.5 Docs and indexes: `Server/Server.Jobs/Adhoc/.ai-context` and `.annotated` (the two BB processors, flag, output folder, the stub caveat). Developer doc in Phase 7. End-user doc: none yet.

Sign-off
- [x] 5.S Exit gate verified and recorded in test-results.md (2026-12-05): build · all tests · the two real runs recorded · scratch removed and `git status` shows only intended files · the After diagram of W3 (job steps) matches what was built

State on exit: BB data files exist; the site does not read them.

### [x] Phase 6 — BB category on the site
Goal:        BB fights are books in a new `BB` category: menu tree entry, book page, sitemap, agent books API and the Library page list.
Depends on:  Phases 3 and 5
Workflow:    W2, W3

Work
- [x] 6.1 `Constants.cs:35-47`: `BB = 5`. `BookCache.cs:204-249`, `:355-380`, `:382`, `:495`: load `wwwroot/data/bb/`, build the BB title (`yyyy-MM-dd HH:mm:ss : Bloodbath (N fighters)` form, to be fixed in A1 with the sample), `SearchKeywords` from participants and time, and the download link file name as a parameter.
- [x] 6.2 Tests `Server/Server.Dsl.Tests/BbBooksTests.cs` and updates to `AgentBooksTests.cs` (`:79-85`) and `SitemapServiceTests.cs`: the title builder (date, time, count, `#2` suffix for a duplicate, no names, E12 and E26); BB books load from a made-up data folder with category `BB`; every `BookCategory` keeps its numeric value (E15); BB is in `PublicCategories` and keyed by title; the sitemap includes a BB book and the round-trip resolves it; the download link names `bb.log.json.gzip`.
- [x] 6.3 `LibraryController.cs:459-491`, `SitemapService.cs:637-660`, `AgentBooks.cs:28,41`: BB resolves by title. API check: `GET /api/agent/books?category=BB` lists the BBs and `GET /api/agent/books/BB/<key>` returns a page; a different `category` value returns a different body (E28).
- [x] 6.4 `_nav.cshtml` BB tree entry using `BookMenuTree`; `Library.cshtml:42-47,197-206` BB list; `llms.txt` and the agent-skills file mention BB. UI check with Playwright: the BB menu tree and its search by a participant and a time, a BB book page, the Library page; two BB pages return different meta descriptions (E25). Shots `phase-06_bb-menu.png`, `phase-06_bb-book.png`, `phase-06_library-page.png`. Show the owner every new string and the screenshots and record the yes (E27).
- [x] 6.5 Owner confirms BB fights may be published with character names, as AGL fights are (E29); recorded before deploy. (done: approved 2026-12-05, see A7).
- [x] 6.6 Docs and indexes: `Server/Server.Core/.ai-context` and `.annotated` (the new enum value), `Server/Server.Dsl/Cache`, `Server/Server.Dsl/AgentApi`, `Server/Server.Web.Public/Controllers`, `Services`, `Views/Library`, `Views/Shared` indexes where an entry mentions AGL keys. End-user doc: none beyond the labels.

Sign-off
- [x] 6.S Exit gate verified and recorded in test-results.md (2026-12-05): build · all tests · API and UI checks done · owner's yes on wording and on publishing recorded · doc-impact 0 unresolved · the After diagrams of W2 and W3 match what was built

State on exit: BB books are live on the local site; production deploy is the owner's.

### [x] Phase 7 — Final checks, documentation and showcase
Goal:        Every touched package is green, documentation matches the code, and the final screenshots exist.
Depends on:  Phases 1 to 6
Workflow:    W1, W2, W3

Work
- [x] 7.1 Full checks: `dotnet build Server/Server.sln -c Release`, `dotnet test Server/Server.Dsl.Tests -c Release`, `node --test Server/scripts/*.test.mjs`; every failing test fixed now, whoever wrote it.
- [x] 7.2 `docs/fights/agl-and-bb-books.md` (DSL, new): the pipelines and flags (`--agl-docker`, `--bb`), the stages and what each keeps (E1), where data lands, the Defences tally and its dormant state, the BB title and keywords, the menu tree, how to reprocess, and the After diagrams of W1 to W3. If the DSL docs folder has an index, add it. End-user doc: no user-visible effect beyond the menu labels and BB books, reason recorded.
- [x] 7.3 ShatteredArchive docs hits from the plan's doc-impact run (`docs/web-server.md`, `docs/context.md` and the name-collision hits): each opened and recorded `checked, still accurate: <reason>` or updated; run `node scripts/check-doc-impact.mjs <item folder>` to 0 unresolved.
- [x] 7.4 Showcase: `showcase_01_agl-menu-tree.png`, `showcase_02_menu-search.png`, `showcase_03_bb-menu.png`, `showcase_04_bb-book.png`, `showcase_05_library-page.png` through `saveShowcase`, copied to `screenshots/showcase/`; viewed and free of real character names (data-classification rule 3: made-up or scrubbed data only, or crops).
- [x] 7.5 Scan every new committed file for real character names (E6).
- [x] 7.6 Owner-facing hand-over note: the hand-saved AGL pipeline has no defence tracking and why; defences are dormant on today's data; log-body search is the sibling item.

Sign-off
- [x] 7.S Exit gate verified and recorded in test-results.md (2026-12-05): build · all tests · doc-impact 0 unresolved · showcase shots present and checked · After diagrams are in `docs/fights/agl-and-bb-books.md` and match the behaviour as built

State on exit: the work is complete and ready for the owner's own testing and sign-off.

## Risks and rollback

- **bbwatch format is unknown.** Phases 4 to 6 are written against an interface; A1 may change the parser, the extractor filter, the BB title and the number of processors. If the sample shows the feature is not reachable through the Docker jsonl, the BB job needs another input and the plan is amended before Phase 5.
- **Defences will not appear in AGL books today.** The tally is correct but dormant; the owner has accepted this. It only shows when an AGL log holds a defence line (a fighter's log, or a future game change).
- **Jobs has no test project.** Logic that matters is in `Server.Dsl` and tested there; the thin Jobs steps are proved by real runs on scratch nights (2.7, 5.4). A mistake in the Jobs glue is caught only by those runs.
- **Scratch data in real folders.** The real-run checks write made-up nights into the Docker log and AGL data folders; the Work boxes remove them and the sign-off checks `git status`.
- **The menu is on every page.** Participant text raises nav size for every page view; the 2000-character cap and the measured size are the limit; if the measured growth is unacceptable to the owner, the per-fight participants move to the sibling search item.
- **Three-level submenus.** `nav.js` hides siblings with descendant searches; Playwright steps in E19 prove the behaviour.
- **Stale extracts.** The extractor skips existing extracts and stubs. This work does not change the AGL filter; a later filter change needs the extracts removed (LOGPIPE-01).
- **Publishing names.** BB books repeat character names like AGL books; the owner's confirmation (6.5) gates deploy.
- Rollback: each phase is its own set of file changes, reverted with git; data files written by the jobs are tracked under `wwwroot/data` and reverted the same way. `BB = 5` has no stored rows until Phase 6 ships.

## Plan amendments

A1 is reserved for the bbwatch format (Phase 4.0).

- **A2 (2026-12-05, Phase 1, minor)** Edge case E6 said a test would fail when a fixture holds a name from a deny list kept in the test. A committed list of real character names would itself publish them (Personal data), so no deny list is committed. Instead: fixtures and tests use made-up names only, and Phase 7 step 7.5 scans every new committed file against a list of real names kept outside the repository (taken from the viewer tests and the owner's logs, run locally, never written to a file in the repo). Effect: 1.2 no longer has a "fixture-name scan" test; 4.2 and 7.5 are scans, not tests.
- **A4 (2026-12-05, Phase 2, minor)** (a) 2.7 said to place a scratch night in the Docker log root and the AGL docker index and run the job. The job's roots are fixed paths and the extractor would also have extracted the owner's unprocessed days (28 Nov to 5 Dec), so instead a scratch console project in the session scratchpad (outside the repo) calls the real private methods by reflection (`AglDockerDayProcessor.ProcessDayAsync`, `AglDockerFightProcessor.LoadEventsAsync` and `BuildNightSummary`, `AglSummaryAugmentor`, `BookCache.BuildPagesFromFight`) on a made-up night. Nothing scratch was written into the repo, so the E30 cleanup is moot for Phase 2. (b) `--agl-docker` gained `--no-extract` (rebuild the nights already in the index without extracting new days), needed to prove E4 on the real nights without writing the owner's new extracts. (c) `Program.cs` line numbers drifted by the owner's uncommitted edits: the `--ability-lag` block is at 127-131, the AGL calls at 159-162. (d) The book's Defences page text is built by `FightDefences.BuildPageText` (Server.Dsl) so it is unit-tested; `BookCache` only adds the page. (e) E5 (a `FightSummary` is serialised without `Defences`) cannot be tested from `Server.Dsl.Tests` (Jobs class); it is proved by the scratch harness, which serialises a `FightSummary` and shows no `Defences` key. Effect on later phases: none; Phase 5.4 can use the same harness for the BB job.
- **A3 (2026-12-05, Phase 1, note)** `scripts/check-doc-impact.mjs` scans only the ShatteredArchive working tree, so it reports other items' game-client changes and cannot see the DSL repo. Findings of that kind are recorded as `unrelated change: <item>`; the DSL docs and folder indexes of each phase are checked by hand and recorded in `test-results.md`.

- **A5 (2026-12-05, Phase 3, minor, wording approved by the owner 2026-12-05)** (a) The menu markup is a new partial `Views/Shared/_FightMenu.cshtml` (model `FightMenu`, built by `BookMenuTree.Build`) that `_nav.cshtml` calls once for AGL, instead of inline Razor in `_nav.cshtml:171-186`, so Phase 6 reuses it for BB. New models `MenuMonth`, `MenuYear`, `FightMenu` live in `Server.Dsl/Fights/BookMenuTree.cs`. (b) Submenus open in place (accordion, static CSS) and not as fly-outs, because the menu has `overflow-y:auto` and would clip a `left:100%` submenu. (c) Hidden branches use an `.agl-hidden` class (`display:none !important`): Bootstrap nested-dropdown CSS has `.dropdown-submenu{display:block !important}`, which defeats jQuery `.toggle()` on the li. (d) The placeholder colour changed from #555 to #8a8a99 (contrast on the dark field, E22 to E24) and `color-scheme: dark` was added to `.agl-fight-menu` (E21). (e) `data-search` is written only when the book has participants (nav.js falls back to the link text): this cut the home page from 130.6 KB to 118.9 KB with 260 AGL fights. Nav HTML (E16): about 101 KB before the tree (estimated by removing the year and month wrappers and data-year/data-month from the rendered page) and 118.9 KB after, the same on every page; gzip is not measured. (f) Screenshot names are `phase-03_years`, `_month-open`, `_search`, `_search-none`, `_focus`, `_scroll-1280x720`, `_scroll-800x500` (not the four names planned). (g) The menu is an accordion, so the tallest state is one open month (1396 px of content): it scrolls inside the 65vh box at both sizes. (h) The check opens the collapsed bar (hamburger) first: at 1280 px wide the site bar is collapsed. Effect on later phases: Phase 6 passes `Category = BB` to the same partial; nothing else.
- **A1 (2026-12-05, Phase 4, sample found in the owner's own Docker log; the owner's shape decisions stand)** The gate 4.0 asked the owner for a sample. The sample exists already: the local Docker log (`GameLogs/ShatteredArchive/Docker/game-server/2026/12/04/server.log-2026-12-05.jsonl`, a player typed bbwatch at 18:51:41 on 2026-12-05 and watched a tournament). Format as read from it: (a) jsonl, one object per line, `payload.data` holds one or several game lines (ANSI, \r\n). (b) `Bloodbath System: '...'` lines go to EVERYONE: "A new <type> is about to begin!" (types seen: Out for Blood, Single Elimination Tournament, Last Man Standing) with "The level range is a-b" or "Level range: a-b", "The sponsor of this Bloodbath is...", "The two combatants in the elimination will be X (fights: n) and Y (fights: n)!", "...preparation time is through...", "X moves on to the next round!", "X ***DESTROYED*** Y in the tournament!" / "X offed Y! 1 fighter remains.", "Congratulations to X on their Bloodbath [tournament ]win, with N kills!" (a tie is "This BB had more than one winner!" plus one line each). (c) The bbwatch feed is `BB> ` plus an ordinary fight line ("X's chop injures Y.", "X's chop DISMEMBERS Y!", "X's freezing bite misses Y.", "A spirit draws life from X.", "X is DEAD!!", "X floats west.") and goes ONLY to a player who typed bbwatch: of the five BBs in that file only the tournament has feed lines (3527). (d) Damage lines have the same shape and verbs as AGL lines, so the damage reader was MOVED unchanged from AglDockerFightProcessor into `Server.Dsl/Fights/FightLineClassifier.cs` (decision for 4.1) and the 25 real AGL nights still rebuild byte-identical. The feed carries no [ Room ] prefix. (e) No defence line appears in the sample (a watcher sees third-person text; the bystander "X senses they're about to be hit..." is the only shape that can appear), so the feed goes through FightDefences and ships dormant here too. (f) The log files rotate by day: a BB that spans the rotation has its tail in the next file with no announcement, so its type and levels are empty (BB #2 and #1 of the sample). The parser therefore takes the BBs of ONE file and Phase 5 must decide how to join a tail: recorded as the first work of Phase 5. (g) The live log is held open by Docker: the job must open it with shared read access (the first scratch run failed with "being used by another process"). (h) Instead of a scrubbed fixture file (4.0, 4.2) the tests build their jsonl from inline made-up lines with the real shapes (`BbWatchParserTests`), which is scrubbed by construction; a scan of every new file for the real names of the sample found none (E6). (i) 4.1: the parser returns BbFight {Index, Type, LevelMin/Max, Start, End, Finished, Winners, Participants, Events, FeedLines}. A BB with FeedLines 0 is announced but has nothing to show: Phase 5 decides whether such BBs are written (recommended: no).
- **A6 (2026-12-05, Phase 5, minor)** (a) 5.1: `BbDayProcessor` redoes an extract or stub when the Docker log file is NEWER than it (the AGL extractor keeps the first one): the day's log is still being written when the job meets it, so an AGL-style skip would freeze a partial day. The filter is the pure `BbNights.IsCandidateLine` (tested). (b) 5.2: the job reads all extracts as ONE stream, so a BB that runs across the log rotation is joined (A1 f). `AglDockerFightProcessor.BuildNightSummary` gained an internal overload taking the fights already split, because the gap rule would cut a BB (a tournament has ten quiet minutes between rounds). New in Server.Dsl: `BbNights` (IsCandidateLine, HasFight, ByNight, DownloadLines) and `BbInfo`; `FightAggregate.Bb` is omitted from the JSON when null, so AGL files are unchanged (proved by the second AGL run, 0 changed files). (c) The copy rules are static `Content Update` entries for `wwwroot\data\bb\**` (json, gzip) in `Server.Web.Public.csproj`, not `TryEnsureCopyToOutput` (the CopyWwwroot target copies the folder anyway). (d) 5.4: no scratch night. The owner's real log holds a watched BB, so the real run is the proof; the midnight rule (E13) is proved by `BbNightsTests` because the data holds no BB that crosses midnight, and E10 (the twin .log is ignored) because the extractor only lists `server.log-*.jsonl`. (e) Real result: 134 BBs found in 80 extracts, 1 with a fight (bbwatch is a day old; earlier BBs have announcements only), 1 night folder. Run twice: the night files and the index are byte-identical. (f) `DownloadLines` writes the night's events as jsonl in the Docker log shape with Node-style JSON escaping (' and > left readable). (g) New untracked folder `DSL/BB/docker/` (80 extracts, 1.5 MB) like `AGL/docker`; whether to commit it is the owner's. Effect on later phases: Phase 6 loads `wwwroot/data/bb/<date>/bb.log.summary.augmented.json` and reads `FightAggregate.Bb`.
- **A7 (2026-12-05, Phase 6, minor, wording and publishing approved by the owner 2026-12-05)** (a) 6.1: the title is `yyyy-MM-dd HH:mm:ss : <type> (N fighters)` (type in place of the planned fixed word "Bloodbath"; "Bloodbath" when the type is unknown), built by the pure `BbBooks.BuildTitle`; the info page text by `BbBooks.BuildInfoText`; assembly by the public `BookCache.BuildBbBooks` so it is unit-tested (a loader that reads the static folder has no seam). `BuildPagesFromFight` got a `logFileName` parameter. (b) 6.3: `AgentBooks.KeyedByTitle` is the single rule for title-keyed categories; the controller still compares the category NAME (so "5" is not BB, tested live: redirect to the error page). (c) 6.4: `llms.txt` and the agent-skills file name no book categories (only `/api/agent/books`, which lists them), so nothing was added there (checked, still accurate). Wording approved: menu entry and Library heading "Bloodbaths" (shown only when a BB exists), the title form, and the "Bloodbath" page (Type, Levels, Winner(s), Fighters). (d) 6.5: the owner approved publishing BB fights with character names, as AGL fights are (E29). (e) The sitemap has no unit seam (static BookCache), so it is proved live: sitemap-books.xml lists the BB url and it answers 200. (f) New `dsl-bb-menu-check.mjs` in tools/browser-test (14 checks). Effect on later phases: Phase 7 showcase shots contain real character names from the owner's own log (the owner approved publishing them).
- **A8 (2026-12-05, Phase 7, minor)** (a) 7.2: the developer doc is `C:/Projects/DSL/docs/fights/agl-and-bb-books.md` (the DSL repo has no docs index file; its docs folders hold plain pages). It carries the W1 stage diagram (as built, with the shared `FightLineClassifier`), the W2 menu diagram and the BB data flow (W3 After, with `BbWatchParser` and `BbFightProcessor`); each matches the built code. (b) 7.3: `check-doc-impact` scans only the ShatteredArchive tree (A3); its 15 DOC hits all name other items' uncommitted game-client files, none names a DSL file. Recorded as unrelated change: other active items. (c) 7.4: the showcase shots swap real character names for made-up ones in the page before the shot (a browser-side text swap in `dsl-fights-menu-showcase.mjs`; the site is untouched), so the committed images hold no real names. The incremental shots do hold real names and stay git-ignored. (d) 7.5: the scan found no real name (the names seen in the owner's log and the AGL titles) in any new code, test, doc, index or script; the only files that hold them are the generated data files `DSL/BB/docker/**` and `wwwroot/data/bb/**`, which are the real BB data the owner approved publishing.

## Progress log

- 2026-12-05 Plan written against the commits above. Owner decisions recorded in scope.md.
- 2026-12-05 Item activated (moved to .ai-plans/active). Baseline green: build OK, 1469 C# tests, 145 node tests. The DSL working tree already held the owner's uncommitted edits (Constants.cs, Program.cs, SitemapServiceTests.cs and others); my edits to those files sit on top of them.
- 2026-12-05 Phase 1 done: Server.Dsl/Fights/FightDefences.cs and FightDefencesTests.cs (42 tests), index files. Amendments A2 (E6 scan) and A3 (doc-impact scope) recorded.
- 2026-12-05 Phase 2 done: defences wired into the Docker AGL pipeline (Defence event kind, round and fight blocks, FightSummary/FightAggregate.Defences, book page 5, `--agl-docker [--no-extract]`). All 25 real nights rebuild byte-identical; a made-up night shows the full path. Amendment A4 (harness by reflection instead of scratch nights in the repo, `--no-extract`, BuildPageText seam).
- 2026-12-05 Phase 3 done: AGL menu is a year > month > fight tree (BookMenuTree, _FightMenu partial, NavTree search in nav.js, CSS). 1533 C# tests and 156 node tests pass; Playwright dsl-library-menu-check.mjs 17/17 on the local deploy; owner approved the wording. Amendment A5.
- 2026-12-05 Phase 4 done: BbWatchParser and the shared FightLineClassifier (moved out of the AGL Docker job, 25 real nights byte-identical). 1556 C# tests pass (23 new). Real run on the owner's log: 5 BBs in 1.4 s, one with a feed. Amendment A1 records the format and the findings Phase 5 must handle.
- 2026-12-05 Phase 5 done: BbDayProcessor and BbFightProcessor, flag --bb, BbNights/BbInfo/FightAggregate.Bb in Server.Dsl. Real run on the owner's logs: 134 BBs, 1 with a fight, 1 night; second run byte-identical; AGL nights unchanged. 1568 C# tests (12 new). Amendment A6.
- 2026-12-05 Phase 6 done: BookCategory.BB = 5, BB books (BuildBbBooks, BbBooks), controller, sitemap, agent API, Bloodbaths menu entry and Library list. 1583 C# tests (15 new). API, sitemap and a 14-check browser run pass on the local deploy. Owner approved the wording and publishing names. Amendment A7.
- 2026-12-05 Phase 7 done: final checks green (1583 C# tests, 156 node tests, build 0 errors), docs/fights/agl-and-bb-books.md, five showcase shots with made-up names, scan for real names clean. Amendment A8. Waiting for the owner's own testing and sign-off.

- 2026-12-10 Signed off by the user on 2026-12-10 (their own testing completed). Doc-impact re-run: only other active items' uncommitted files hit, 0 unresolved folder indexes.

## Plan sign-off
- [x] Every phase above is ticked (work, sign-off and heading boxes)
- [x] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved (every hit recorded as unrelated change, see A3 and A8)
- [x] The After diagrams are in the developer doc(s) (DSL docs/fights/agl-and-bb-books.md) and match the built behaviour
- [x] Owner sign-off recorded: Signed off by the user on 2026-12-10
