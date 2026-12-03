# Tech plan: capture everything the new DSL item search offers and rework the item workflow

Item: item.md · Scope: scope.md · Date: 2026-11-30
Planned against: DSL `main` @ d0bcb2439 · Shattered-AI `main` @ 1b1aaf0 · ShatteredArchive `feature/2026-11-29_Autopilot-work` @ f1ccd33
Standards: `docs/standards/csharp.md` (extended: jobs that fetch pages), `docs/standards/javascript.md` (extended: DSL item page
scripts; `tools/archive-mcp`), `docs/standards/typescript.md` (read; no TypeScript change)  ·  Data classification: personal
Edge-case catalog: web-archive-crawl, persisted-settings-and-defaults, public-page-seo, api-response-caching,
game-data-privacy, ansi-color-handling, theming-dark-mode, test-environments, admin-tooling  ·  Classifiers added
(user-approved): WEBARCH-05, WEBARCH-06, WEBARCH-07, ADMIN-04

Paths are in the DSL repo (`C:/Projects/DSL`) unless a repo is named.

## Goal

`items.json` carries, for every item the DSL search serves, its keywords, weight, food and drink values and the other
columns; each existing item keeps its `item_hash`; keyword-named duplicates are folded with the old hash still resolving;
disagreements are on a list the owner resolves; and the site, agent API and MCP show and search the new data.

## Out of scope

The item list categories, filters and comparison tool of `2026-11-18_csharp-items-simulator-and-comparison`; other site
data jobs; game-client and mobile changes; a Copilot feature (Phase 12 only captures its ticket); production deploy.

## Design decisions

| # | Decision | Reason |
|---|---|---|
| D1 | Levels 1-51 come from `Equipment/items.asp`, one request per level (`type=all`, empty keyword); the `aa`-`zz` sweep is no longer used for them | same 6,569 rows as the type sweeps, with weight on every row |
| D2 | Level 0 is requested too. It is used only when the page states `Lvl 0-0`; until then the old pages supply level 0 rows and **only** level 0 rows | the site turns 0 into 1 today and may be fixed later |
| D3 | Slot comes from the 14 `slot=` filter searches; armor type from `Objtype`; weapon class and damage type from their columns | the filters narrow ambiguity in bulk |
| D4 | Search rows are stored in the database under `Key = search:<identity>`, never under a hash of the scraped row. Identity = name without article, level, objtype, area, sorted keywords, dice, p/b/s/e, stat bonuses, spells and spell level, drink liquid | WEBARCH-05. Weight and plain flags are attributes |
| D5 | The export lays search records over the existing records; a matched record keeps its `item_hash`; an unmatched search record is new | owner's decision: merge into existing |
| D6 | A record whose name is a keyword list is folded into its real item; its hash goes to `aliases` | owner's decision |
| D7 | Site value wins where listed and applies at once; manual, identify and contribution data fill gaps; a differing non-empty previous value is listed, and rejecting it restores that value. Ambiguous cases change nothing until approved | owner's decision |
| D8 | Reconciliation decisions live in `Server/Server.Web.Public/ItemReconciliation/reconciliation.json` (tracked, not served); folds are listed in `keyword-folds.json` beside it | reviewable, survives a clean build, same shape as the contributions folders |
| D9 | `keywords` is one space-separated string; unknown new fields are null and left out of the JSON | the site's and game's own form; `docs/standards/csharp.md` |
| D10 | Copilot is not changed in this item | matching keywords against room lines would label any line with a common word |

## Workflows (before and after)

### W1 — item fetch and publish        changed by: Phases 3, 4, 5, 6

Before (entry `Server.Jobs/Program.cs:106,112`):

```mermaid
flowchart TD
    A["keyword_items.asp aa-zz and stat pages (FetchEquipmentPage.cs:215)"] --> B["raw_items.json, cached 30 days"]
    C["category, damage type and flag pages (:690)"] --> D["amend and dedup (:301)"]
    B --> D
    D --> E["save every row, Key = Hash.SortHash (FetchDslEquipmentFromWebAdhoc.cs:39,88)"]
    E --> F["export: fingerprint dedup (ExportItemsAdhoc.cs:345)"]
    F --> G["manual overlay wins by name (:377)"]
    G --> H["identified items overwrite weight and material (:418)"]
    H --> I["contributions fill gaps (:637)"]
    I --> J["ItemDuplicateMerger (:647)"]
    J --> K["items.json (:671,676)"]
```

After:

```mermaid
flowchart TD
    A["NEW items.asp, levels 0-51 and 14 slot filters"] --> P["NEW page check: filter echo, columns, row count"]
    P -->|"page looks wrong"| X["NEW stop the item run, publish nothing"]
    P -->|"fetch failed after 3 retries"| R["NEW record failed page, carry on"]
    P --> S["NEW save search records, Key = search:identity"]
    C["CHANGED old pages, level 0 rows only while the search has none"] --> E["CHANGED save level 0 rows"]
    S --> F["CHANGED export: legacy rows deduped as before"]
    E --> F
    F --> O["NEW lay search records over existing, keep item_hash"]
    O --> K2["NEW fold keyword-named duplicates, keep alias"]
    K2 --> M["CHANGED manual, identified, contributions fill gaps only, add keywords"]
    M --> D["NEW apply reconciliation decisions"]
    D --> J["CHANGED merger carries aliases and new fields"]
    J --> L["CHANGED items.json, reconciliation.json, keyword-folds.json"]
```

### W2 — resolving a disagreement        changed by: Phase 7

Before: there is no step. A manual value silently replaces the scraped one (`ExportItemsAdhoc.cs:377-409`).

```mermaid
flowchart LR
    A["manual value"] --> B["replaces scraped value"] --> C["items.json"]
```

After:

```mermaid
flowchart TD
    A["NEW export finds a differing or ambiguous value"] --> B["NEW pending entry in reconciliation.json"]
    B --> C["NEW Server.Jobs --reconcile-items"]
    C -->|"approve"| D["NEW keep site value, or apply the chosen candidate"]
    C -->|"reject"| E["NEW restore the previous value"]
    C -->|"skip"| B
    C -->|"quit or end of input"| F["NEW stop, earlier decisions saved"]
    D --> G["NEW next export applies decisions"]
    E --> G
```

### W4 — recording what the site changed        changed by: Phase 8b

Before: nothing records it. The database keeps rows and overwrites their timestamp.

```mermaid
flowchart LR
    A["item fetch"] --> B["rows upserted, timestamp overwritten"] --> C["items.json"]
```

After:

```mermaid
flowchart TD
    A["item fetch"] --> B["NEW raw site listing of this run"]
    B --> C["NEW compare with the recorded listing"]
    C --> D["NEW events: added, edited, removed, returned"]
    D --> E["NEW item-history.json"]
    G["NEW one-off seed from git snapshots of items.json"] --> E
    E --> H["NEW item page, changes page, agent API and MCP"]
```

### W3 — opening an item page        changed by: Phase 8

Before (`LibraryController.cs:1230`, `ItemCache.cs:367`):

```mermaid
flowchart LR
    A["view-item/hash"] --> B["GetItemByID"] -->|"found"| C["item page"]
    B -->|"not found"| D["not a valid item"]
```

After:

```mermaid
flowchart LR
    A["view-item/hash"] --> B["CHANGED GetItemByID, then alias lookup"]
    B -->|"own hash"| C["item page with new fields"]
    B -->|"NEW alias"| R["NEW permanent redirect to the current hash"] --> C
    B -->|"not found"| D["not a valid item"]
```

## Standards applied

- C# (`docs/standards/csharp.md`): fetch failures retry 3 times (about 5, 15, 45 s), record, continue, save, exit non-zero;
  a page that looks wrong stops the run; the page source is injected; logic in `Server.Dsl` (thin job and controller);
  unknown values are nullable and omitted from JSON; xunit with hand-written fakes; no new analyzer or formatter.
- Applied reading of "stops the run": the **item** fetch and item export stop; the other jobs of a full run continue; the
  process exits non-zero.
- JavaScript, item page scripts: match the existing files; `node:test` in `Server/scripts/` plus Playwright.
- JavaScript, `tools/archive-mcp`: ES modules, `node --test`, `pnpm lint:experts`, `.ai-experts/` updated.
- Request pacing: one request at a time, 1 s apart, as `FetchEquipmentPage.cs` does today.

## Edit map

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| `Server/Server.Jobs/Program.cs` | 34-73 | `--remerge-items`, `--classes` | add `--items-export`, `--items`, `--reconcile-items` flags; no `AppManager.Init()` | 1, 4, 7 |
| `Server/Server.Jobs/Program.cs` | 106, 112 | `FetchDslEquipmentFromWebAdhoc.Run` | switch the full run to the new path; skip the item export when the fetch stopped; exit code | 9 |
| `Server/Server.Jobs/Adhoc/ExportItemsAdhoc.cs` | 283-677 | `Run(string? bumpSheetPath` | extract `Build(ExportInputs)`, no behaviour change | 1 |
| `Server/Server.Dsl/Models/DslItem.cs` | 51 | `AffectTokenPattern` | accept `+N% ...`, ignore `None` | 2 |
| `Server/Server.Dsl/Models/DslItem.cs` | 91-99 | `public int? Weight` | add `keywords`, `food_hunger`, `drink_liquid`, `drink_food`, `drink_thirst`, `drink_drunk`, `aliases`; `[JsonIgnore] SiteFields` | 2 |
| `Server/Server.Dsl/WebProcessor/ItemSearchPage.cs` | new | | parser for the new page | 2 |
| `Server/Server.Dsl.Tests/Fixtures/search_*.html` | new | | trimmed captures of the new page | 2 |
| `Server/Server.Dsl/WebProcessor/PageFetcher.cs` | new | | retries, pacing, cache, failed list, injected source | 3 |
| `Server/Server.Dsl/WebProcessor/ItemSearchSweep.cs` | new | | levels and slot filters, level 0 detection | 3 |
| `Server/Server.Dsl/WebProcessor/FetchEquipmentPage.cs` | 227-239, 702-715 | `AddDays(30)` | honour `--refresh` | 3 |
| same | 967-981, 1064-1076 | `FetchPostPage`, `FetchPage` | use `PageFetcher`; no silent empty page | 3 |
| same | 631 | `returnItems.Add(new DslItem()` | set `Hash` and `SortHash` | 3 |
| same | 894 | `dmgMaxVal` | read `splitDmg[1]` | 3 |
| `Server/Server.Dsl/WebProcessor/ItemIdentity.cs` | new | | D4 identity | 4 |
| `Server/Server.Jobs/Adhoc/FetchDslEquipmentFromWebAdhoc.cs` | 23-95 | `Run()` | save search records; old sources level 0 only; `--refresh`, `--dry-run` | 4 |
| same | 47 | `internal_type=` | write `InternalType` | 4 |
| `Server/Server.Dsl/WebProcessor/ItemSiteOverlay.cs` | new | | match, apply, precedence, entries | 5 |
| `Server/Server.Dsl/WebProcessor/ItemReconciliation.cs` | new | | entry model, store, decisions | 5 |
| `Server/Server.Dsl/WebProcessor/ItemDuplicateMerger.cs` | 57-95, 373-430 | `Merge`, `Compatible`, `FillGaps` | new fields, keywords in compatibility, aliases | 5, 6 |
| `Server/Server.Jobs/Adhoc/ExportItemsAdhoc.cs` | 377-409 | `manualItemData` | gap fill and entries instead of overwrite | 5 |
| same | 418-452 | `bonusItem.Material` | no overwrite of site values; `ObjectName` to keywords | 5 |
| same | 637, 772-1014 | `EnrichFromIdentifyContributions`, `ParseIdentifyDescription` | read keywords from `Object '...' is type` | 5 |
| `Server/Server.Dsl/WebProcessor/KeywordNameFolder.cs` | new | | D6 | 6 |
| `Server/Server.Jobs/Adhoc/RemergePublishedItems.cs` | 15-35 | `Run` | keeps aliases (through the merger) | 6 |
| `Server/Server.Jobs/Adhoc/ReconcileItemsAdhoc.cs` | new | | approve, reject, skip, quit | 7 |
| `Server/Server.Dsl/Cache/ItemCache.cs` | 44, 367 | `GetItemsByName`, `GetItemByID` | add name-or-keyword search; alias lookup | 8 |
| `Server/Server.Web.Public/Controllers/LibraryController.cs` | 1230 | `ViewItem` | redirect an alias | 8 |
| `Server/Server.Web.Public/Controllers/ItemsController.cs` | 132, 207-223 | `filters.ItemName`, `ComputeGroupHash` | keyword search; hash new fields | 8 |
| `Server/Server.Web.Public/Views/Items/_ItemGroupTable.cshtml` | 70-82, 105-111, 138-148 | `Weight is manually submitted`, `weightSpan` | keywords, food/drink column, tooltip text, remove dead `?` links | 8 |
| `Server/Server.Web.Public/Views/Items/AllItems.cshtml` | top of the page | `ViewData["Description"]` | short note for users | 8 |
| `Server/Server.Web.Public/Views/Library/ViewItem.cshtml` | 77-83 | `Model.Item.Weight` | keywords, food, drink | 8 |
| `Server/Server.Web.Public/wwwroot/js/items/all_items.js` | 12-17 | `SubmitWeight`, `SubmitMaterial` | remove the dead handlers | 8 |
| `Server/scripts/all-items.test.mjs` | new | | `node:test` for the script | 8 |
| `Server/Server.Dsl/AgentApi/ItemNameResolver.cs` | new | | name, then unique keyword match | 8 |
| `Server/Server.Web.Public/Controllers/AgentApiController.cs` | 211-221 | `ResolveItem` | use the resolver | 8 |
| `docs/items/item-data-pipeline.md` | new | | developer doc, with the After diagrams | 4-9 |
| `docs/site-seo/sitemap-and-seo.md` | | item pages | alias redirect | 8 |
| `docs/autopilot/ability-lag.md`, `Server/Docs/RoomLookup.md` | | name `Program.cs`, `LibraryController.cs` | checked, no change | 13 |
| `.ai-context` / `.annotated` in `Server.Dsl/{Cache,Models,WebProcessor,AgentApi}`, `Server.Jobs`, `Server.Jobs/Adhoc`, `Server.Web.Public/{Controllers,Views/Items,Views/Library,wwwroot/js/items}` | | | entries for the new context | each phase |
| Shattered-AI `tools/archive-mcp/src/queries.mjs` | 16-32, 38-55, 222 | `itemRow`, `queryItems`, `ITEM_FILTER_NAMES` | new fields; `keyword` filter | 10 |
| Shattered-AI `tools/archive-mcp/src/server.mjs` | 435-451 | `archive_search_items` | `keyword` parameter and description | 10 |
| Shattered-AI `tools/archive-mcp/src/gear/items.mjs` | 145-162 | `function candidate` | carry keywords | 10 |
| Shattered-AI `tools/archive-mcp/test/item-keywords.test.mjs` | new | | filter and row shape | 10 |
| Shattered-AI `.ai-experts/items.md`, `.ai-experts/gear-search.md`, `doc/tooling.md` | | | Training log lines; regenerate | 10 |
| Other Shattered-AI `.ai-experts/*.md` naming `server.mjs` or `queries.mjs` | | | checked, no change (generated pages) | 10 |
| ShatteredArchive `apps/copilot-server/src/world/lookup.ts` | 114-124 | `loadItems` | **no change**; verified against the new file | 12 |

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| C1 | WEBARCH-01 | the search returns an error page, "No filters were selected" or an unrelated page | each page needs its marker (`Showing:` and `N items found`); without it the page is wrong, never empty | P2 parser tests |
| C2 | WEBARCH-03 | third-party names and keywords are shown on our pages | Razor encoding only, no `Html.Raw` of item text (today `weightSpan` puts a name in an `onclick`) | P8 render test with quotes and `<script>` |
| C3 | WEBARCH-04 | "everything was fetched" | per page, parsed rows equal the page's count; the run report lists failed levels and filters | P2, P3 tests |
| C4 | WEBARCH-05 | a column or flag set changes | same identity; existing records keep their hash; a second run adds nothing | P4, P5 tests; P9 second run |
| C5 | WEBARCH-06 | a result set has no Weight or drink column | stored values are untouched | P5 test |
| C6 | WEBARCH-07 | level 0 returns level 1 | rows are not stored as level 0; reported "level 0 not served"; picked up when the echo matches | P3 test, both echoes |
| C7 | SETTINGS-04 | records enter by search, old pages, manual, identified files, contributions and re-merge | keywords normalised and aliases carried by one helper used by every route | P5, P6 tests per route |
| C8 | SETTINGS-05 | folding rewrites published records | idempotent, inputs not mutated by dry run, nothing written on failure | P6 test; P9 second run |
| C9 | SETTINGS-07 | code rebuilds `DslItem` from named fields (dedup, merger, imports) | a new field is carried by every route | P2 reflection test that fails for an unhandled property; P5 |
| C10 | SEO-01 | the item view changes | title and description still name the item; an alias redirects to one canonical URL; the sitemap lists no alias | P8 test and two live GETs |
| C11 | APICACHE-01 | `/api/agent/damage` resolves `items` by keyword behind a path-keyed cache | `VaryByQuery` stays; two different queries give two answers | P8 live check |
| C12 | PRIVNAME-01 | contributions hold a character name and free text | only the keyword list is taken; no name or description reaches `items.json`, logs, fixtures or the reconciliation file; fixtures are synthetic | P5 test with a synthetic name asserted absent |
| C13 | TH-01 | the item table grows wider | the scrollbar stays dark | P8 screenshot at a narrow width |
| C14 | TH-03 | keyword text under the name is new | readable contrast in the dark table, also on hover and striped rows | P8 screenshot |
| C15 | TESTENV-01 | `archive-mcp` falls back to production, a browser check could too | every check sets the local origin and prints it | P8, P10 |
| C16 | ADMIN-04 | `--reconcile-items` input is closed | run ends, open entry stays pending, earlier decisions kept | P7 test |
| E1 | - | a fetch fails or answers HTTP 500 | 3 retries, recorded, others continue, exit non-zero; failed pages never cached; stored rows of that level remain | P3 tests |
| E2 | - | cached pages are older than the site | `--refresh` ignores caches | P3 test |
| E3 | - | an unknown column, a missing required column (`Name`, `Level`, `Objtype`, `Area Found`, `Extra Flags`) or a count mismatch | item run stops and names the page and difference; nothing published | P2, P4 tests |
| E4 | - | HTML entities, quotes and apostrophes in names, keywords and areas; `windows-1252` | decoded once | P2 test |
| E5 | - | weight `0 lb`, thirst below zero, empty food | 0 and negative are values; empty is null | P2 test |
| E6 | - | two rows differ only in keywords or area (5 groups) | stay two records | P4 test |
| E7 | - | two rows differ only in weight or plain flags, same identity | kept apart by a stable suffix and listed, neither overwritten silently | P4 test |
| E8 | - | one existing record matches several search rows that disagree | agreed fields applied; the rest listed as ambiguous | P5 test |
| E9 | - | an existing record's areas are a joined list | matched by area overlap | P5 test |
| E10 | - | a real item whose name resembles its keywords; two real items share a keyword set | fold only when no search row has that name at that level and exactly one item fits level, area, dice and p/b/s/e; else list | P6 tests |
| E11 | - | alias of an alias, repeated runs | aliases point straight at the living record; no alias equals a living hash; no redirect loop | P6, P8 tests |
| E12 | - | `reconciliation.json` is unreadable | export and job stop; the file is not overwritten | P5, P7 tests |
| E13 | - | a decided value changes again on the site | new pending entry; the old decision is not applied to the new value | P5 test |
| E14 | - | `--dry-run` | no database write, no `items.json`, no reconciliation or fold file; page cache only | P4 test |
| E15 | - | consumers read an older `items.json` without the new fields | absent means unknown | P10 test |
| E16 | - | site flags are one flat list | written as `flags \| bonuses`, which `archive-mcp` splits on (`queries.mjs:28`) | P5 test |
| E18 | - | a stored joined record's areas differ on the site | split; one record keeps the hash; areas the site does not list stay with it; no value is lost | P5 tests |
| E19 | - | identical items in unrelated areas; rows with unknown keywords | identical ones combine; unknown keywords never count as equal | P6 tests |
| E20 | - | a different row wins a merge than last time | the published hash stays the item's hash; the rest are aliases | P6 tests, P9 comparison |
| E21 | - | an area name with spaces, apostrophes or quotes, or one Directions does not have | link is encoded; unknown area is not a link | P8 tests |
| E22 | - | a page failed or a run is partial | nothing it would have listed is recorded as removed | P8b tests |
| E23 | WEBARCH-06 | a column is not shown in this run | no edit is recorded for it | P8b tests |
| E24 | - | first run with no recorded listing; a rerun over the same pages | nothing is "added" the first time; nothing at all the second | P8b tests |
| E25 | - | our mapping or folding logic changes | no history event: the listing compared is the site's raw rows | P8b test |
| E17 | - | `type=all` for a level grows past the server's size limit | the level is reported failed; nothing cleared | P3 test; risk below |

Classifiers not applicable:

| Id | Reason |
|---|---|
| WEBARCH-02 | the pages need no login and carry no session id |
| SETTINGS-01, 02, 03, 06, 08, 09 | no user settings, defaults or list editor is involved |
| SEO-02 | no generated description text changes |
| ANSI-01 | no colour conversion; the existing ANSI strip is reused and raw text stays stored |
| ANSI-02 | no BEL handling is added |
| TH-02, TH-04 | no form control or input is added |
| TH-05 | the site has no live theme switch |
| TESTENV-02 | fixtures are public website captures, no certificate or machine data |
| TESTENV-03, TESTENV-04 | no client connects to a game; no device state is needed |
| ADMIN-01, 02, 03 | no command is sent to a server |

## Verification toolbox

```
dotnet build C:/Projects/DSL/Server/Server.sln -c Release
dotnet test C:/Projects/DSL/Server/Server.Dsl.Tests -c Release
dotnet test C:/Projects/DSL/Server/Server.Jobs.Tests -c Release
dotnet test <project> -c Release --collect:"XPlat Code Coverage"
node --test C:/Projects/DSL/Server/scripts/*.test.mjs
pnpm --dir C:/Projects/Shattered-AI/tools/archive-mcp test
pnpm --dir C:/Projects/Shattered-AI/tools/archive-mcp lint:experts
pnpm --filter @shatteredarchive/copilot-server test
powershell -File C:/Projects/DSL/Server/deploy-local.ps1            (build and recreate the local site)
dotnet run --project C:/Projects/DSL/Server/Server.Jobs -c Release -- --items --dry-run        (after Phase 4)
node C:/Projects/ShatteredArchive/scripts/check-doc-impact.mjs <item folder> C:/Projects/DSL    (and C:/Projects/Shattered-AI)
```

Local site: `http://localhost:5000`. API checks: `/data/items.json`, `/items/search?ItemName=<word>`,
`/items/version`, `/library/view-item/<hash>`, `/api/agent/damage?damage=100&items=<words>`. Screenshots with
`C:/Projects/Shattered-AI/tools/browser-test` (`saveShowcase` for the final ones). No typecheck or lint step exists in the
DSL repo beyond the Release build with no new warnings in touched files.

Baseline on 2026-11-30: `Server.Jobs.Tests` 68 pass; `Server.Dsl.Tests` 1,077 pass and **1 fails**
(`RaceClassSiteConsistencyTests.AnAntiPaladinIsOnlyAHuman_LikeAPaladin`).

## Phases

### [x] Phase 1 — Green baseline, backups and a testable export
Goal:        the tests are green and the export can be run alone and compared before and after later changes.
Depends on:  nothing
Workflow:    none

Work
- [x] 1.1 Find why `AnAntiPaladinIsOnlyAHuman_LikeAPaladin` fails (class data was re-fetched in commit 9725b064b) and ask the owner whether the test or the race list is right; fix as answered (amended: see A1)
- [x] 1.2 Copy `Server/Server.Database/DSL.sqlite` and `wwwroot/data/items.json` to a backup folder outside the repository and record its path in `test-results.md`
- [x] 1.3 `Program.cs:34` (`--remerge-items`): add `--items-export [--out <dir>]`, setting up only the database and `AppManager.AppDataPath` (the `--classes` shape); with `--out` nothing under `wwwroot` is written
- [x] 1.4 Run it for a golden `items.json`
- [x] 1.5 `ExportItemsAdhoc.cs:283` (`Run(`): move the work between the database scan and the file writes into `Build(ExportInputs)`; paths, rows and the manual, identified and contribution folders become inputs with today's values as defaults. No behaviour change
- [x] 1.6 Tests: `Server.Jobs.Tests/ExportItemsBuildTests.cs` pins on synthetic inputs the manual overlay, identified-item update and insert, contribution enrichment and the fingerprint dedup
- [x] 1.7 Run the export again and compare byte for byte with 1.4
- [x] 1.8 Docs and indexes: `Server.Jobs` and `Server.Jobs/Adhoc` indexes (the seam and why)

Sign-off
- [x] 1.S (2026-11-30) Exit gate verified and recorded in test-results.md: build · all tests of both projects green · golden compare identical · coverage of new code · doc-impact check 0 unresolved

State on exit: nothing a user sees changed.

### [x] Phase 2 — The model and the parser for the new page
Goal:        a saved search page parses into complete, decoded rows, and a changed layout is refused.
Depends on:  1
Workflow:    none

Work
- [x] 2.1 `DslItem.cs:91-99`: add the new nullable fields, `aliases` and `[JsonIgnore] SiteFields` (D9)
- [x] 2.2 `DslItem.cs:51`: bonus pattern accepts `+N% ...` and ignores `None`
- [x] 2.3 Fixtures `search_mixed.html`, `search_weapons.html`, `search_consumables.html`, `search_empty.html`, `search_no_filter.html`, trimmed from live captures
- [x] 2.4 `ItemSearchPage.cs`: pick the result table by its header; read the applied filter (`Showing:`), the count, the icons and the columns by name (sort arrows stripped); name and keywords split at `<br>`; flags and bonuses from the spans; spells, food and drink; weight `N lb`; entity decoding; refuse E3 cases
- [x] 2.5 Tests `ItemSearchPageTests.cs`: C1, C3, E3, E4, E5, level echo, every column, a row without keywords reported
- [x] 2.6 Tests `DslItemFieldsTests.cs`: JSON round trip, nulls omitted, new bonus in `affects`, the C9 reflection list
- [x] 2.7 Docs and indexes: `WebProcessor` and `Models` indexes (the column-set and markup gotchas)

Sign-off
- [x] 2.S (2026-11-30) Exit gate: build · all tests of both projects · coverage of new code · doc-impact 0 unresolved

State on exit: the parser exists and nothing calls it.

### [x] Phase 3 — Fetching that cannot lose pages silently
Goal:        every page is fetched, checked or reported; the old pages use the same rules.
Depends on:  2
Workflow:    W1

Work
- [x] 3.1 `PageFetcher.cs`: injected `send` and `delay`; 1 s pacing; 3 retries at about 5, 15 and 45 s; per-page cache with 30-day age and `refresh`; failed pages collected, never cached
- [x] 3.2 `ItemSearchSweep.cs`: levels 0-51 and the 14 slot filters; level 0 kept only on a `Lvl 0-0` echo; a filter that fails is split into level bands; result = rows, slot membership, failed pages, `level0Served`
- [x] 3.3 (amended: see A3) `FetchEquipmentPage.cs:967, 1064`: use `PageFetcher`; require `Name` and `Level` on old pages; honour `refresh` at `:227` and `:702`
- [x] 3.4 `FetchEquipmentPage.cs:894`: `damage_max` from the die size
- [x] 3.5 (amended: see A3) `FetchEquipmentPage.cs:631`: set `Hash` and `SortHash` on category-only items
- [x] 3.6 Tests `PageFetcherTests.cs`, `ItemSearchSweepTests.cs` (fake source): E1, E2, E17, C6, filter split; a test for 3.4 and 3.5
- [x] 3.7 Docs and indexes: `WebProcessor` index

Sign-off
- [x] 3.S (2026-11-30) Exit gate: build · all tests · coverage of new code · doc-impact 0 unresolved

State on exit: the sweep is not yet wired to the job. The old job still runs, now retrying and reporting.

### [x] Phase 4 — Stable identity, storage and the standalone item run
Goal:        `--items` fetches and stores search records that stay the same across runs; `--dry-run` writes nothing.
Depends on:  3
Workflow:    W1

Work
- [x] 4.1 `ItemIdentity.cs` (D4), with the E7 suffix
- [x] 4.2 (amended: see A4) Map search rows to `DslItem` (the item type mapping of `FetchEquipmentPage.cs:432-473`, armor type from `Objtype`, `armor` = `all`, slot from the filters mapped as `:81-99`, `hold` = `held`, weapons `wield`, flags written as `flags | bonuses`)
- [x] 4.3 `FetchDslEquipmentFromWebAdhoc.cs:23`: save search records as `search:<identity>`; save from the old sources only level 0 rows, none of them once `level0Served`, and none when an old page failed (a missing category page would clear stored classification); fix `:47`
- [x] 4.4 `Program.cs`: `--items [--dry-run] [--refresh]`. The new path is reached **only** through `--items`; the full run (`:106, :112`) keeps today's behaviour until 9.2, so a routine job run between phases cannot publish half-built work
- [x] 4.5 Tests: C4, E6, E7, E14, level 0 on and off, a second save adding no rows
- [x] 4.6 Docs and indexes: new `docs/items/item-data-pipeline.md` (sources, identity, flags); indexes of the touched folders
- [x] 4.7 Run `--items --dry-run --refresh` against the live site and record counts, failed pages and `level0Served`

Sign-off
- [x] 4.S (2026-11-30) Exit gate: build · all tests · coverage · 4.7 recorded · doc-impact 0 unresolved

State on exit: search records can be fetched with `--items`; the export does not read them yet, so use `--dry-run`. The full run is unchanged.

### [x] Phase 5 — Merge into existing records, precedence and the new keyword sources
Goal:        the export puts site data on existing records, keeps their hashes and lists every disagreement.
Depends on:  4
Workflow:    W1

Work
- [x] 5.1 (amended: see A5) `ItemSiteOverlay.cs`: match by level, name without article, area overlap, type family, dice, p/b/s/e, stat bonuses and spells (the merger's rules, ignoring weight); apply site fields and record `SiteFields`; unmatched becomes new; `search:` rows are excluded from the fingerprint dedup
- [x] 5.2 `ItemReconciliation.cs`: entry (id from hash, field, previous, proposed), store with atomic write, decisions kept across runs; fields compared: weight, keywords, slot, weapon type, damage type, armor type, food, drink, conflicting stat bonuses; spelling differences (`body`/`about`, `held`/`hold`, label synonyms) are not entries; filling an empty field is not an entry
- [x] 5.3 `ExportItemsAdhoc.cs:377-452`: manual and identified data fill only what the site did not supply; differences become entries; manual flag lines are added only when the site's flags lack them
- [x] 5.4 Keyword sources for items the site gives none: `objectName` of identified files (name and level equal) and the `Object '...' is type` line of contributions, after the ANSI strip
- [x] 5.5 `ItemDuplicateMerger.cs:373-430`: keywords that differ mean different items; new fields gap-filled
- [x] 5.6 Tests: C4, C5, C7, C9, C12, E8, E9, E12, E13, E16; each precedence rule both ways
- [x] 5.7 Docs and indexes: pipeline doc (precedence, entry format)
- [x] 5.8 (A5) `ItemSiteOverlay`: when the records matching one stored item differ in keywords, weight, flags, food or drink,
      split it: the stored record keeps its hash and the areas of one value set, each other set becomes its own record

Sign-off
- [x] 5.S (2026-12-01) Exit gate: build · all tests · coverage · doc-impact 0 unresolved

State on exit: a built catalogue carries the new data. Keyword-named duplicates are still separate; publish nothing yet.

### [x] Phase 6 — Fold keyword-named duplicates, keep their hashes as aliases
Goal:        a duplicate whose name is its keyword list becomes an alias of its real item.
Depends on:  5
Workflow:    W1

Work
- [x] 6.1 `KeywordNameFolder.cs` (D6, E10), after the overlay and before the manual overlay; writes `keyword-folds.json` (kept record, folded name and hash)
- [x] 6.2 `ItemDuplicateMerger.cs:57-95`: a folded loser's hash and aliases go to the winner
- [x] 6.3 Tests: C7, C8, E10, E11, re-merge keeps aliases (`RemergePublishedItems`)
- [x] 6.4 Dry run on the real data; record folds, skipped cases and a sample of 20 for the owner to look at
- [x] 6.5 Docs and indexes: pipeline doc (fold rule, aliases)
- [x] 6.6 (A5) Aliases carry every hash folded away (fingerprint dedup and merger); the export reads the published
      `items.json` and keeps its hash as the item's `item_hash`
- [x] 6.7 (A5) Combine identical items across areas for the whole list: everything equal including keywords (rows without
      keywords are left alone); areas become one comma-separated list; tests for each field that keeps them apart

Sign-off
- [x] 6.S (2026-12-01; owner spot check of the dry run, the full check is 9.7) Exit gate: build · all tests · coverage · 6.4 seen by the owner · doc-impact 0 unresolved

State on exit: not published. The site does not resolve aliases yet.

### [x] Phase 7 — The reconciliation job
Goal:        the owner can approve or reject each listed entry, and stop and resume at any point.
Depends on:  5
Workflow:    W2

Work
- [x] 7.1 `ReconcileItemsAdhoc.cs`: injected reader and writer; shows name, level, area, field, previous, proposed, source; `approve`, `reject`, `skip`, `quit`; saves after each decision; approving one candidate rejects its siblings; end of input quits
- [x] 7.2 `Program.cs`: `--reconcile-items` (no database); not part of the full run; the export prints the pending count
- [x] 7.3 The export applies decisions (reject restores, approve applies)
- [x] 7.4 Tests `ReconcileItemsTests.cs`: each answer, invalid input, C16, E12, E13, decisions applied by the next build
- [x] 7.5 Docs and indexes: how to run it, in the pipeline doc

Sign-off
- [x] 7.S (2026-12-01) Exit gate: build · all tests · coverage · doc-impact 0 unresolved

State on exit: the whole data path works on a developer machine; the site is unchanged.

### [x] Phase 8 — Site pages, search, old links and the agent API
Goal:        the site shows and searches the new data and every old item link still opens an item.
Depends on:  6
Workflow:    W3

Work
- [x] 8.1 `ItemCache.cs:367`: alias lookup; `:44` unchanged; add name-or-keyword search (keyword words matched as prefixes, as the game does)
- [x] 8.2 `LibraryController.cs:1230`: permanent redirect for an alias
- [x] 8.3 `ItemsController.cs:132` uses the new search; `:207` hashes the new fields so browser caches refresh
- [x] 8.4 `_ItemGroupTable.cshtml`: keywords under the name, a Food / Drink column, tooltip text, remove the `?` links; `ViewItem.cshtml:77`: keywords, food, drink; `AllItems.cshtml`: a short note on keywords, weight and food/drink
- [x] 8.5 `all_items.js:12-17`: remove `SubmitWeight` and `SubmitMaterial`
- [x] 8.6 `ItemNameResolver.cs` and `AgentApiController.cs:211`: exact name, then a single name hit, then a unique keyword match, else the candidates
- [x] 8.7 Tests: `ItemCacheAliasTests.cs`, resolver tests, group hash test, view render test (C2, C10, E11), `Server/scripts/all-items.test.mjs`
- [x] 8.8 API check: after `deploy-local.ps1`, the routes in the toolbox: keyword search finds an item, an alias redirects (301) to the item, two `items=` queries give two answers (C11)
- [x] 8.9 UI check: items page, a keyword search, an item view, at desktop and narrow widths (C13, C14), local origin printed (C15); shots `phase-08_<name>.png`
- [x] 8.10 Docs and indexes: pipeline doc, `docs/site-seo/sitemap-and-seo.md`, the user note of 8.4, indexes
- [x] 8.11 (A5) Item list and item view: areas labelled and comma-separated, each known area linking to
      `/directions/all?area=<name>` (`wwwroot/js/directions/filters.js` reads it); an area Directions does not have is plain
      text; tests and screenshots

Sign-off
- [x] 8.S (2026-12-01) Exit gate: build · all tests · node tests · coverage · 8.8 and 8.9 recorded · doc-impact 0 unresolved · W3 diagram matches

State on exit: the site handles both the old and the new `items.json`.

### [x] Phase 8b — Item history: added, edited, removed
Goal:        every run records what the site newly lists, changed or dropped, and each item shows when it arrived and changed.
Depends on:  6, 8 (pages); must finish before Phase 9 so the first real run records the starting point
Workflow:    W4

Work
- [x] 8b.1 `ItemHistory.cs`: compare this run's raw site listing (search rows, plus the old pages' level 0 rows) with the last
      recorded one. Same name, level, area and keywords pair up (a changed value is an edit); a leftover with the same
      name, level and values but another area or keywords is an edit too; the rest are added or removed. Events carry the
      date and the changed fields. A page that failed gives no removals for what it would have listed; a column not shown
      is no change; a second run over the same pages records nothing
- [x] 8b.2 Tracked file `wwwroot/data/item-history.json` (current listing and events); written only by a real run; an
      unreadable file stops the run
- [x] 8b.3 `--item-history-seed`: read every committed `items.json` from git and record the earliest date each item (by
      hash, else name and level) appeared, marked approximate
- [x] 8b.4 Item page: first seen (marked when approximate), last changed, the change list, "no longer listed since" for a
      removed item (it stays in the list)
- [x] 8b.5 A changes page: per run date, items added, edited and removed, with links; in the sitemap with its own title and
      description (SEO-01)
- [x] 8b.6 (amended: see A8) `GET /api/agent/item-changes` (since, type, name; paged as the other agent lists; `VaryByQuery`) and the nginx
      agent limits for it
- [x] 8b.7 Tests: `ItemHistoryTests.cs` (added, edited, renamed area, removed, returned, failed page, hidden column, rerun,
      seed), endpoint and page tests
- [x] 8b.8 API and UI checks on the local site; shots `phase-08b_<name>.png`
- [x] 8b.9 Docs and indexes: pipeline doc (history and the After diagram), user note on the changes page, indexes

Sign-off
- [x] 8b.S (2026-12-01) Exit gate: build · all tests · coverage of new code · 8b.8 recorded · doc-impact 0 unresolved

State on exit: history is recorded from the next real run; earlier dates are approximate.

### [ ] Phase 9 — First real run and local publish
Goal:        the local site serves the new catalogue and the owner has seen what changed.
Depends on:  7, 8
Workflow:    W1, W2

Work
- [x] 9.1 (without `--refresh`: pages fetched the same day) Fresh backup (as 1.2); `--items --dry-run --refresh`; show the owner counts: matched, new, folded, entries by field, failed pages
- [x] 9.2 (amended: see A9) On the owner's go: the real run with `--items`; `deploy-local.ps1`; then switch the full run (`Program.cs:106, :112`) to the new path, where a stopped item fetch skips the item export and failed pages set the exit code
- [x] 9.3 Run it a second time: no new database rows, no new folds, same item count (C4, C8)
- [x] 9.4 Compare before and after: every previous `item_hash` is a record or an alias; keyword coverage; level 0 rows untouched where the site has nothing
- [ ] 9.5 deferred: moved to 16.1; waits on the owner (`--reconcile-items`, 153 entries pending). The owner walks part of the list with `--reconcile-items`; export again and confirm the decisions applied
- [ ] 9.7 deferred: moved to 16.2; waits on the owner's check of the local site. (deferred from 6.S) The owner checks folds, area splits and reconciliation entries on the item pages; findings are fixed before sign-off
- [x] 9.6 (amended: see A9) Record rollback in the pipeline doc: delete database rows with `Key` like `search:%`, restore `items.json`

Sign-off
- [x] 9.S (2026-12-01) Exit gate: 9.3 and 9.4 recorded · all tests · site loads and the 8.8 checks pass on the real data

State on exit: published locally. Production is the owner's step.

### [x] Phase 10 — archive-mcp
Goal:        agents can find an item by keyword and read the new fields.
Depends on:  9
Workflow:    none

Work
- [x] 10.1 `queries.mjs:16` row gains `keywords`, `foodHunger`, `drink` (absent when unknown); `:38` and `:222` gain `keyword`
- [x] 10.2 `server.mjs:435`: the `keyword` parameter and description
- [x] 10.8 (amended: see A11) (A7) An MCP tool for item changes over `/api/agent/item-changes` (`/create-expert` rules: routing, tests, `.ai-experts`, tooling page)
- [x] 10.3 `gear/items.mjs:145`: candidates carry keywords
- [x] 10.4 `test/item-keywords.test.mjs`: filter, row shape, data without the new fields (E15)
- [x] 10.5 API check: `queryItems` against the local `items.json` with the local base set and printed (C15)
- [x] 10.6 `.ai-experts/items.md` and `gear-search.md` Training log lines, `node scripts/ai-experts.mjs --write`, `node scripts/tooling-page.mjs --write`, `pnpm lint:experts`
- [x] 10.7 (amended: see A11) Ask the owner before rebuilding or restarting the running MCP service; verify one live call after

Sign-off
- [x] 10.S (2026-12-01) Exit gate: tests · lint:experts · 10.5 recorded · doc-impact 0 unresolved

State on exit: MCP answers include keywords.

### [x] Phase 11 — Material: concrete examples first
Goal:        the owner decides, from real examples, whether any single-item lookup is worth building.
Depends on:  9
Workflow:    none (a lookup, if approved, is added by a plan amendment)

Work
- [x] 11.1 From the published data list craftable equipment (head, legs, arms, hands, feet, body) still without an armor type, grouped by reason (level 0, not a cloth-to-plate `Objtype`, not in the search)
- [x] 11.2 Pick about ten examples across the groups; isolate each with one query (level plus its rarest keyword word, adding the slot filter or a second word), at most two requests each; record the icons and `Objtype` shown
- [x] 11.3 Bring the examples to the owner (what the page shows, what is still unknown, what "material" they mean) and ask what to build
- [x] 11.4 (not applicable: the owner chose no lookup, 2026-12-01) If a lookup is approved: amend the plan; each answer is stored once as amendment data keyed by `item_hash` with the date and what was seen, so it is never asked again
- [x] 11.5 Docs: the finding and decision in the pipeline doc

Sign-off
- [x] 11.S (2026-12-01) Exit gate: examples and the owner's decision recorded in test-results.md

State on exit: the material question has an answer or an amendment with its own work boxes.

### [x] Phase 12 — Copilot keyword use: capture its own ticket
Goal:        the Copilot use of keywords is a separate work item, and Copilot is confirmed unaffected.
Depends on:  9
Workflow:    none

Work
- [x] 12.1 Create a proposal with `/propose-work`: Copilot uses item keywords (for example choosing the word for `identify` and `lore`); open questions for its own scoping
- [x] 12.2 `pnpm --filter @shatteredarchive/copilot-server test`; run `createNameLabeler` (`apps/copilot-server/src/world/lookup.ts:114`) against the local site and record the item name count
- [x] 12.3 Docs: link the new item from the pipeline doc

Sign-off
- [x] 12.S (2026-12-01) Exit gate: the item exists · tests pass · count recorded

State on exit: no Copilot code changed.

### [ ] Phase 13 — Final checks and showcase
Goal:        everything touched is green, documented and photographed.
Depends on:  10, 11, 12
Workflow:    W1, W2, W3

Work
- [x] 13.1 Release build, all .NET tests with coverage, `node --test` for DSL scripts, `archive-mcp` tests and lint, Copilot tests
- [x] 13.2 (amended: see A12) Ask level 0 again (`--items --dry-run --refresh`) and record whether the site serves it yet
- [x] 13.3 Showcase shots `showcase_01_items_keywords.png`, `showcase_02_keyword_search.png`, `showcase_03_item_view.png`
- [x] 13.4 Developer doc complete with the After diagrams; `docs/autopilot/ability-lag.md` and `Server/Docs/RoomLookup.md` recorded as checked
- [x] 13.5 `check-doc-impact.mjs` for DSL and Shattered-AI
- [ ] 13.6 deferred: moved to 16.3; waits on the owner. (A9, deferred from 9.2) The full job without flags run once by the owner or with the owner's go: the item steps run, the export follows, the other jobs are unaffected

Sign-off
- [x] 13.S (2026-12-01) Exit gate: build · every suite · coverage recorded · shots saved · doc-impact 0 unresolved

State on exit: ready for the owner's testing.

### [x] Phase 14 — No public history views, no note on the item list (A13)
Goal:        the public pages show items, not the Archive's bookkeeping.
Depends on:  13
Workflow:    W3, W4

Work
- [x] 14.1 `Views/Items/AllItems.cshtml`: the whole note under the filters is removed
- [x] 14.2 The changes page is removed (`/items/changes`: action, view, helper), and with it its sitemap entry
- [x] 14.3 The item page no longer shows first seen, last changed, changes or "not listed since" (partial and per-item lookup removed)
- [x] 14.4 Kept: the history file and its recording, `GET /api/agent/item-changes`, `archive_item_changes`; the tool no longer points at the item page
- [x] 14.5 Tests updated; docs (pipeline doc, diagrams, indexes, expert page)

Sign-off
- [x] 14.S (2026-12-01) Exit gate recorded in test-results.md

State on exit: the history is for development (git and the agent API).

### [x] Phase 15 — Keywords in their own column (A14)
Goal:        the item list shows each item's keywords in a column of its own.
Depends on:  14
Workflow:    none

Work
- [x] 15.1 `_ItemGroupTable.cshtml`: a Keywords column after Item Name, empty when unknown; no text under the name
- [x] 15.2 `ItemsController.TableLayout` in the group hash, so browsers drop their cached old tables
- [x] 15.3 Item view line is "Keywords: …" without the bracket
- [x] 15.4 Tests, live check, screenshots, docs, indexes; classifier PUBPAGE-01 added (owner approved)

Sign-off
- [x] 15.S (2026-12-01) Exit gate recorded in test-results.md

State on exit: keywords are a column.

### [ ] Phase 16 — Deferred checks (the owner's; open at sign-off)
Goal:        what was closed out without being run is run.
Depends on:  nothing
Workflow:    W1, W2

Work
- [ ] 16.1 (was 9.5) Walk the reconciliation list: from `DSL/Server`, `dotnet run --project Server.Jobs -c Release -- --reconcile-items`
      (153 pending at sign-off), then `--items-export`, then `deploy-local.ps1`; confirm the decisions applied
- [ ] 16.2 (was 9.7) Check folds, area splits and reconciled values on the item pages
- [ ] 16.3 (was 13.6) Run the full job without flags once: the item steps run, the export follows, the other jobs are unaffected

Sign-off
- [ ] 16.S Findings fixed or captured as work items

## Risks and rollback

- **Matching is the critical rule.** A wrong match puts one item's data on another. Mitigation: the merger's tested rules,
  ambiguous cases listed, a dry run with counts before the first write, backups, and the 9.4 comparison.
- **Level 1 is the largest page** (1,088 rows, about 2.2 MB). If the site's size limit is passed, that level fails and is
  reported; its stored rows stay. Splitting it by item type would lose the Weight column.
- **614 unmatched published rows** stay as they are; they are not understood.
- **The site changed its markup once and can again.** The parser stops rather than guessing.
- **First-run list size** is unknown until the 9.1 dry run; weight, slot and identify differences counted so far are in
  the tens to low hundreds.
- **Existing bad merges** stay: the merger's earlier results are not undone.
- **Not fixed on purpose:** the old scraper still does not decode entities, because that would change old row hashes; the
  merger decodes them.
- **Rollback:** delete database rows with `Key` like `search:%`, restore `items.json` and the two reconciliation files.

## Plan amendments

- **A1 (2026-11-30, Phase 1, step 1.1), approved by user 2026-11-30.** Planned: the AntiPaladin race list or its test is
  wrong; ask which. Found: neither. The test is flaky: it reads `DslClassHelper`'s process-wide list, which other test
  classes fill in parallel (it failed on one full run and passed on the next). Change: test only, using the explicit class
  list its neighbours use, plus a non-empty assertion. No product code or race data changed.

- **A2 (2026-11-30, Phase 1, step 1.3), minor.** Also touched `Server/Server.Jobs/Managers/AppManager.cs`, not in the Edit map:
  `InitPaths()` split out of `Init()` so a standalone flag gets the database path without starting the compressor or the
  scheduler.

- **A3 (2026-11-30, Phase 3), minor.** (a) 3.3 "honour refresh at :227 and :702": the `bypassCache` parameter already does
  that; the job passes it in Phase 4. (b) Setting a `SortHash` on category-only rows would make the full run save 780 rows
  it never saved, so they carry the prefix `category:` and the full run skips them (it keeps today's saved rows until 9.2).
  (c) `FetchDslEquipmentFromWebAdhoc.cs` was touched in this phase: with the new fetcher a failure is no longer printed by
  the fetch itself, and a refused page would have aborted every later job, so the job now lists failed pages, sets the exit
  code and catches the refusal. (d) `FetchEquipmentPage(PageFetcher)` is public for the job tests.

- **A4 (2026-11-30, Phase 4), minor.** (a) The mapping lives in `ItemSearchRecords.cs` together with the identity (the
  Edit map named `ItemIdentity.cs`). (b) An item the filters put in "hold" and one worn slot (3 items) takes the worn slot
  instead of being listed as ambiguous: "hold" only says it can also be held. Two worn slots set no slot.

- **A5 (2026-12-01, Phases 5, 6, 8), approved by user 2026-12-01.** Found by the first export dry run on a database copy
  (10,455 stored records matched, 7 added): (i) 121 old records had merged one item across areas whose site keywords,
  weight or food differ, leaving 49 with undecidable keywords; (ii) about 520 items would change `item_hash` because a
  different row wins the duplicate merge. Owner's decisions: **one entry only when everything matches** (stats, flags,
  weight, food and drink values **and keywords**; any difference keeps separate entries), so an old joined record whose
  areas differ is split, the original keeping its hash; the rule applies to the **whole item list**, identical items in
  different areas combining into one entry; **areas are shown clearly labelled, comma-separated, each opening that area in
  Directions**; the export **keeps the published hash**, the others becoming aliases. D7's "ambiguous" now covers only
  values outside this rule (for example two slots). Also fixed from the same run, as defects of this work: the overlay
  renamed items before the name-matched sources ran (911 manual entries re-added as bare items), and light sources got
  slot `held`. `--items --dry-run` takes `--out <dir>` to keep the would-be files for review.

- **A6 (2026-12-01, Phases 3-5), approved by user 2026-12-01** (owner's instruction). The list pulled from DSL is cached
  **raw**; only what is stored is deduplicated; logic changes must not need a new pull before the 30 days are up. Before:
  the old pages were cached only after processing (`raw_items.json` deduplicated, `equipment_list_from_web.json` parsed)
  under `bin/`. Now: every page, old and new, is cached as sent in `DSL/Data/DslItems/pages/` (owner's folder; git-ignored);
  the JSON files there are outputs rebuilt each run and never read as a cache; `raw_items.json` keeps repeats;
  `search_items_raw.json` holds the new search's unmapped, undeduplicated list. `.gitignore` and `Data/.annotated` are
  added to the Edit map. This also affects the full job run: it fetches every page once more to fill the new cache.

- **A7 (2026-12-01, new Phase 8b; Phases 9, 10), requested and decided by the owner 2026-12-01.** A delta between runs: what
  items were added, edited and removed, so an item's arrival and changes can be dated. Owner's choices: existing items get
  approximate start dates **seeded from the git history of `items.json`** (61 snapshots, 2023-06 to 2026-11); an item the
  site stops listing is **kept and marked removed**; history is visible on **item pages, a changes page, and the agent API
  and MCP**. Design: compare what the **site** lists (the raw rows, not our processed catalogue, so our own logic changes
  never read as game changes). Phase 6 closes on the owner's spot check; the full check of folds and splits on the item
  pages is box 9.7.
- **A8 (2026-12-01, Phase 8b, minor).** 8b.6 planned an nginx change for the new endpoint: not needed, the `AGENT-LIMITS` rules
  cover the whole `/api/agent` prefix. Added while building: level 0 starts again without events when its source changes from
  the old pages to the search; an item listed when recording started and in no older list shows that date as approximate;
  `ItemSearchResult.FailedLevels`. No effect on later phases.
- **A9 (2026-12-01, Phase 9, minor).** The dry run now puts a replaced row where it was, as a save does (it moved them to
  the end, so its result differed from the real run in 25 items). The full run's item step is `FetchDslEquipmentFromWebAdhoc.Run(options)`;
  any failure of it is logged, sets the exit code and skips the export without stopping later jobs. Rollback (9.6) also
  covers the level 0 rows the new path added, not only `search:%`. New box 13.6.
- **A10 (2026-12-01, Phase 9, behaviour change, decided by the owner 2026-12-01).** 118 of 1,210 identify records fitted
  several items equally and list order chose one. They now apply to every equally fitting item. Owner picked this over
  listing them for reconciliation. Published locally; identify contributions (name only) are unchanged.
- **A11 (2026-12-01, Phase 10, minor).** Item changes got their own expert (`item-history`) rather than a mode of `items`.
  The qwen CLI's tool lists and routing test were updated with it, and the character simulator's pick lines were shortened.
  10.7 needed no rebuild: no MCP service was running; live calls were made against a freshly started server.
- **A12 (2026-12-01, Phase 13, minor).** 13.2 asked level 0 with one request, not `--items --dry-run --refresh` (which
  asks every page again; the owner wants cached pages reused for 30 days). W1's After differs as built: reconciliation
  decisions are applied last, after the merges and the hash settling (not before the merger), identical items are combined
  across areas, and the history is written by the same run. The corrected diagrams are in the pipeline doc.
- **A13 (2026-12-01, new Phase 14; reverses parts of A7), decided by the owner at sign-off.** The note on the item list
  is removed ("this whole sentence needs to disappear"), and so are the changes page and the item-page history lines
  ("seeing the changes should really only be dev git"). The agent API and MCP tool stay. Phases 8b and 13 describe the
  views as built then.
- **A14 (2026-12-01, new Phase 15), decided by the owner at sign-off.** "The keywords needs to be a new column that shows
  the keywords per item, when known." The bracket "(what identify and lore take)" is dropped from the item view with it
  (it reused the rejected wording). The group hash gained a layout number so cached tables are renewed.

## Progress log

- 2026-11-30: plan created. Nothing implemented.
- 2026-11-30: implementation started; item moved to `.ai-plans/active/`. DSL and Shattered-AI working trees clean apart from
  DSL game logs. ShatteredArchive already had edits to three `.claude/skills/*/SKILL.md` files that are not part of this work.
- 2026-11-30: Phase 1 done. Flaky race test fixed (A1); backups in `C:/Projects/_backups/dsl-items-2026-11-30/`; export
  moved into `Build(ExportInputs)` with byte-identical output; `--items-export [--out]` added (A2). Observed, not changed:
  integer division in an identified weapon's average damage.
- 2026-11-30: Phase 2 done. New item fields and `ItemSearchPage` parser with trimmed fixtures; export unchanged byte for
  byte. The affects pattern requires a sign on a percent (caught by the golden compare).
- 2026-11-30: Phase 3 done. `PageFetcher`, `ItemSearchSweep`, old pages on the same fetcher, damage maximum and
  category-only identity fixed (A3).
- 2026-11-30: Phase 4 done. `--items [--dry-run] [--refresh]`, stable identity (A4). Live dry run: 6,569 rows, 6,551
  records, 2,001 level 0 items from the old pages, no failed page, level 0 not served, nothing written.
- 2026-12-01: Phase 5 done (A5, A6): merge into stored items with area splits, precedence and the reconciliation list,
  keyword sources, raw page cache in `DSL/Data/DslItems/`.
- 2026-12-01: Phase 6 built and dry-run on the real data (13,829 items, no published hash lost); sign-off waits for the
  owner to see the numbers and the fold sample.
- 2026-12-01: Phase 6 closed on the owner's spot check (full check: 9.7). Item history added as Phase 8b (A7). Phase 7
  done: `--reconcile-items` and the export applying decisions.
- 2026-12-01: Phase 8 done: keywords, food/drink and area links on the item pages, alias redirects, keyword search, agent
  name resolution. The local site currently serves a **preview** of the dry-run catalogue (build output only).
- 2026-12-01: Phase 8b done: item history (run, seed from git, item page, changes page, agent endpoint). The history file is
  seeded; changes are recorded from the first real run (Phase 9).
- 2026-12-01: Phase 9 run and published locally on the owner's go; 9.5 and 9.7 wait on the owner.
- 2026-12-01: Phase 10 done: keyword filter and new fields in archive-mcp, `archive_item_changes`.
- 2026-12-01: Phase 13 checks done. Open: 9.5, 9.7 and 13.6 (the owner's), then sign-off.
- 2026-12-01: Sign-off not given; Phase 14 added from the owner's answer and done.
- 2026-12-01: Phase 15 done (keywords column).
- 2026-12-01: The hover texts added on the item table were removed on the owner's answer (areas heading keeps its old one).
- 2026-12-01: Signed off by the user on 2026-12-01. Open and recorded in Phase 16: the owner's three checks.

## Plan sign-off
- [ ] Every phase above is ticked (work, sign-off and heading boxes) — open: the owner's deferred checks, Phase 16
- [x] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved
- [x] The After diagrams are in the developer doc (`docs/items/item-data-pipeline.md`) and match the built behaviour
- [x] Owner sign-off recorded: Signed off by the user on 2026-12-01
