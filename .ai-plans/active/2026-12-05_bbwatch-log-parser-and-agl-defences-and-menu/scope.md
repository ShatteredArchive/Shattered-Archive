# Scope: Bloodbath (bbwatch) log processing, defence tracking for AGL, and a year/month AGL menu

Item: item.md · Type: proposal · Scoped against: release/dev @ 36a603ea (ShatteredArchive); DSL repo main @ d0bcb2439; DslLogViewer @ c02929e · Date: 2026-12-05
Data classification of this work: personal (rules: docs/standards/data-classification.md, DRAFT: owner has not confirmed it). Fight logs contain character names; the work itself carries no secrets.

## What the work is

Four changes requested together. (1) The AGL fight processing also tracks defences, as the DslLogViewer parser now does. (2) A new log
parser reads `bbwatch` output, the DSL feature added on 2026-12-05, and turns it into Bloodbath (BB) data the way the AGL jobs do for
AGL. (3) The site gets a BB category beside AGL. (4) The AGL fights menu can also be browsed by year and month.

All of the code is in the DSL repo (`C:\Projects\DSL\Server`) and the DslLogViewer repo. This repo (ShatteredArchive) holds only the work-item folder.

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| `DSL/Server/Server.Jobs/Adhoc/AglDockerFightProcessor.cs` | Builds night summaries, round and fight summaries from Docker jsonl; its header comments say it mirrors DslLogViewer (`damageParser.ts`, `buildRoundSummaryLines`, `buildFightSummaryLines`). Has no defence handling | change (1) | `:88`, `:228`, `:418`, `:502`; `grep -ci defen` over `Server.Jobs/Adhoc` finds only `ExportItemsAdhoc.cs` (item defence, unrelated) |
| `DSL/Server/Server.Jobs/Adhoc/AglFightProcessor.cs`, `AglDayProcessor.cs`, `AglDockerDayProcessor.cs`, `AglSummaryAugmentor.cs`, `AglLogColorizer.cs` | The other AGL pipeline stages: day index, hand-saved-log fights, Docker day extraction, augmentation, colouring | possibly change (1); pattern for (2) | `Server.Jobs/Program.cs:157-162` runs them in order |
| `DSL/Server/Server.Jobs/Program.cs` | The job list; a new BB job is registered here | change (2) | `Program.cs:141-175` |
| New BB processor(s) in `Server.Jobs/Adhoc/` | Read bbwatch text, write BB data | new (2) | no `bbwatch` text found in any `*.cs` under `C:\Projects\DSL` or in DslLogViewer |
| `DslLogViewer/dsl-log-viewer/src/damageParser.ts` and `test/defences.test.mjs` | Source of truth for the defence rules (dodge, parry, shield block, danger sense, slip, pit guard, 2nd arm) and the defender-versus-attacker pairing | reference for (1) | `README.md` "Defence tracking", lines 40-55 |
| `DSL/Server/Server.Dsl/Cache/BookCache.cs` | Loads AGL books from `wwwroot/data/agl/` and `wwwroot/data/agl-docker/`; builds title, pages, de-duplicates Docker fights against earlier titles | change (1), (3) | `:88-249` |
| `DSL/Server/Server.Core/Constants.cs` | `BookCategory` enum: Uncategorized, AGL, PlayerBook, WorldEvent, Guides | change (3) if BBs are a book category | `:35-47` |
| `DSL/Server/Server.Web.Public/Views/Shared/_nav.cshtml` | Library menu: "AGL Fights" dropdown, flat, `OrderByDescending(DisplayTitle)`, with a search box, `max-height:65vh` | change (3), (4) | `:171-186` |
| `DSL/Server/Server.Web.Public/wwwroot/js/shared/nav.js`, `wwwroot/css/site.css` | Menu search script (`agl-nav-search`) and menu styles | change (4) | grep `agl-nav-search`: 3 files |
| `DSL/Server/Server.Web.Public/Controllers/LibraryController.cs`, `Views/Library/Library.cshtml`, `Views/Library/ViewBook.cshtml` | Book routes and pages; AGL is looked up by title, other categories by id | change (3) | `LibraryController.cs:463-465`; 11, 8 and 1 `BookCategory` references |
| `DSL/Server/Server.Web.Public/Services/SitemapService.cs` | Sitemap key for AGL is the title, for others the id | change (3) | `:625-653` |
| `DSL/Server/Server.Dsl/AgentApi/AgentBooks.cs`, `AgentAgl.cs` | Agent books endpoint lists only `PublicCategories` (AGL, PlayerBook, Guides, WorldEvent); `/api/agent/agl` rows | change (3), possibly (1) | `AgentBooks.cs:28,41`; `AgentAgl.cs:15,215` |
| `DSL/Server/Server.Dsl.Tests/AgentAglTests.cs`, `AgentBooksTests.cs`, `PlayerBookTests.cs` | Existing tests that pin AGL rows, the public categories and the sitemap key | change (tests) | 3 test files reference the categories; there is no test file for the Jobs processors |
| Shattered-AI `archive_agl` and `archive_bloodbath` experts and `llms.txt` / agent skill text on the site | Agent-facing description of AGL and Bloodbath data | possibly change | `wwwroot/llms.txt` and `.well-known/agent-skills/shattered-archive-library.md` mention AGL |

## Stakeholders

- **Players and site visitors**: read AGL fight books, will see the BB category and the new menu grouping.
- **The owner**: runs the jobs on this machine, supplies the bbwatch logs, decides what a BB book shows; production deploys are theirs.
- **DslLogViewer maintainers (the owner)**: the defence rules live there; the C# jobs mirror them by hand, so the two copies must agree.
- **Agent consumers** (Copilot, the Archive MCP experts, `/api/agent/*`): AGL and book listings feed them; a new category changes what they list.
- **Docs**: DSL has per-folder `.ai-context` / `.annotated` indexes (for example `Server.Web.Public/Views/Shared/.annotated`, `Services/.annotated`), and the site has `llms.txt`.

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| Docker game-server `server.log-*.jsonl` and hand-saved game logs (character names, combat lines) | Personal | Read | Same input, now also bbwatch lines |
| AGL night files `agl.log.summary.augmented.json` and `agl.log.json.gzip` under `wwwroot/data/agl*/` | Personal (character names in fights) | Write, Store | Gain defence fields; already public on the site, so no widening |
| New BB data files under `wwwroot/data/` (name and shape undecided) | Personal | Write, Store | New, same handling as AGL |
| Site menu and book pages | Public | Send | New category and month grouping |
| Agent books/AGL endpoints | Public | Send | Could list BB books |

No secrets, tokens or accounts are involved. No change raises data to a higher class; the BB output would be published the way AGL output already is, so the owner should confirm that BB fight logs are fine to publish with character names.

## Inputs for sizing

Not sized: that is for a human. Facts counted:

- Repos touched: 2 for certain (DSL, DslLogViewer for reference or change), plus possibly Shattered-AI (experts, docs). Items here: 1 folder.
- AGL existing data: 25 Docker night files (`agl-docker`, newest folder dated 2026-11-21), 23 night files and 56 legacy single-fight files (`agl`). Command: `find wwwroot/data/agl* -name "*.augmented.json"` / non-augmented `*.json`.
- AGL job classes: 6 (`Agl*` in `Server.Jobs/Adhoc`), 5 of them called from `Program.cs`, plus `AglSummaryAugmentor`.
- `BookCategory` references: 155 occurrences across 53 files; most of those files are the individual `Books/*.cs` book classes with 2 references each. The consumers that matter here are `Constants.cs`, `BookCache.cs`, `IBookModel.cs`, `DynamicBook.cs`, `AgentBooks.cs`, `LibraryController.cs`, `SitemapService.cs`, `Library.cshtml`, `ViewBook.cshtml`, `_nav.cshtml` and 2 test files (`AgentBooksTests.cs`, `PlayerBookTests.cs`). Command: Grep `BookCategory|bookCategory` over `Server`.
- Menu code: one block in `_nav.cshtml` (lines 171-186), one script (`nav.js`), one stylesheet.
- Defence kinds named in the DslLogViewer README: 7 (dodge, parry, shield block, danger sense, slip, pit guard, 2nd arm).
- Existing tests: 3 DSL test files pin AGL/book behaviour; 0 for the Jobs processors; DslLogViewer has `defences.test.mjs`.
- Docker logs on this machine: December 2026 folder holds files up to 2026-12-05; a case-insensitive `rg -l bbwatch` over the November and December Docker log folders returned no file. That is not proof the text is absent (my notes record that log searches give false negatives when quotes, ANSI or JSON escapes are not stripped).
- Unknowns: 8 (see below).

## Dependencies and order

- Item (2) needs a real bbwatch sample first; without the output format nothing can be parsed or tested. This is a blocker on the owner.
- Item (3) needs (2) to produce data to show, and depends on the decision of whether BBs are a new `BookCategory` or a separate section.
- Item (1) depends on the DslLogViewer defence rules being stable; it changes the AGL JSON that `BookCache.cs` reads, so the reader and the writer change together, and existing nights need reprocessing to show defences.
- Item (4) is independent of (1)-(3) except that it should be built so the BB category can reuse it.
- `Program.cs` runs jobs in order; a new BB job needs its place relative to the AGL ones.

## Risks and unknowns

- The bbwatch output format and its source are unknown (nothing in code, logs, or DslLogViewer). A wrong guess would build a parser for lines that never appear.
- It is unknown whether bbwatch lines reach the Docker game-server jsonl, the hand-saved logs, or both. AGL has both pipelines; BB might need one or two.
- The DslLogViewer defence logic is TypeScript; the AGL job is C# that mirrors it by hand. Whether to port it again, share fixtures or tests between the two, or have the job call the viewer, is undecided. Drift between the copies is a risk.
- Existing AGL night files carry no defence fields; whether old nights are rebuilt (Docker source logs may no longer exist for older nights, and 56 legacy files come from hand-saved logs) is unknown.
- AGL books are keyed by title for the sitemap, agent endpoints and the controller; a BB category with a different key scheme would need changes in each. A title collision between AGL and BB would be handled differently from today's de-duplication (`BookCache.cs:210-231`).
- The agent endpoints and `PublicCategories` list are pinned by tests; adding a category changes those tests and the public sitemap, and nothing was checked for external consumers of the sitemap.
- The menu is rendered server-side in `_nav.cshtml` and filtered by `nav.js`; I did not read `nav.js`, so how the search and any grouping would interact is unknown.
- Nested Bootstrap dropdowns (year, month, fight) on small screens were not examined.
- Character names appear in book titles and bodies; a new category repeats that exposure, so the owner's publishing rule for BBs is unknown.
- Callers of the AGL JSON shape outside the DSL repo (for example Shattered-AI scripts such as the one that builds `combat-observed.json` from AGL logs, named in `CombatObservedStore.cs`) were not examined.

## Out of scope

- Changing how AGL fights, winners or damage are computed, other than adding defences.
- Reprocessing or editing past game logs themselves.
- Changing the in-game `bbwatch` feature.
- Agent expert changes, mobile or game-client changes, unless the owner asks for them.
- Anything beyond the four listed items, such as search across both categories.

## Decisions for the human

1. **How BBs appear on the site.**
   - A new `BookCategory` (`BB`) with its own menu entry and book pages: matches AGL, touches the enum, the controller, sitemap and agent books listing.
   - A separate section and page, not books: fewer shared consumers touched, but a different look from AGL.
2. **Where defences come from for AGL.**
   - A C# port of the DslLogViewer rules inside the Docker fight processor (the pattern already used for round and fight summaries); two copies to keep in step.
   - Reuse the viewer's output or run it: one copy of the rules, but a Node dependency in a C# job.
3. **Existing AGL nights.**
   - Reprocess every night that still has source logs, so defences show on old fights.
   - Defences only for fights processed from now on: older books stay as they are, and the books show a mix.
4. **Year/month menu.**
   - Replace the flat list with year then month submenus.
   - Keep the flat list and add the year/month view as a second entry beside it (as requested wording "another menu category").
### Answers recorded 2026-12-05

1. BBs: a new `BookCategory` with its own menu entry and book pages, like AGL.
2. Defences: a C# port of the DslLogViewer rules inside the Docker fight processor.
3. Existing nights: reprocess every night whose source logs still exist; the rest stay without defences.
4. Menu: the flat list is **replaced** by year then month submenus. Search stays: typing a name filters the tree to the matching fights and
   shows them as an expanded tree (the matching years and months open). This adds a requirement not in the original item: `nav.js` and the
   `agl-nav-search` input have to work against the grouped tree. Whether the BB menu gets the same year/month tree was not asked.

Added during `/tech-plan` (2026-12-05):

- AGL defences: the owner chose to **build it and ship it dormant**. Reason found while planning: none of the 25 AGL Docker night extracts or the
  hand-saved AGL text logs holds a defence line (the game shows those only to the fighters; an AGL log is a spectator's). Today's AGL books are unchanged.
- Test seam: the new logic is pure and lives in `Server.Dsl`; `Server.Jobs` stays thin (it has no test project).
- `js/shared/nav.js` follows the `js/items` rule (recorded in `docs/standards/javascript.md`).
- The BB menu uses the same year/month tree and search as AGL.
- BB fights are timestamped with many participants. This plan gives each BB a timestamped title and a participant list, and the tree search matches
  title, time and participants. **Searching the words inside log bodies is peeled out** into its own proposed item
  (`2026-12-05_search-inside-fight-logs-agl-and-bb`).

### Still open

5. **bbwatch input.** Provide a sample of the output (and say whether it comes from the Docker server log or hand-saved logs) before any parser is planned.
