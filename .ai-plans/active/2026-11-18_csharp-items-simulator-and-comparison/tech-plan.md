# Tech plan: C# web service — item list categories, item search filters, character simulator and an item comparison tool

Item: item.md · Scope: scope.md · Planned against: ShatteredArchive `feature/2026-11-29_Autopilot-work` @ f1ccd33, DSL `main` @ d0bcb2439 **plus its uncommitted working tree** (line numbers below are those of the working tree on 2026-12-01) · Date: 2026-12-01
Standards: `docs/standards/csharp.md`, `javascript.md` (DSL item page scripts, DSL library page scripts, DSL `Misc/hp-level-up-analysis`), `css.md` (created for this plan) · Data classification: personal (the log study reads gameplay logs; nothing personal is written into the repo)
Edge-case catalog: `theming-dark-mode.md`, `public-page-content.md`, `public-page-seo.md`, `local-only-features.md`, `api-response-caching.md`, `staged-estimates.md`, `search-filters.md`, `game-data-privacy.md`, `overlay-layout.md`, `test-environments.md`, `ansi-color-handling.md`, `persisted-settings-and-defaults.md` · Classifiers added (user-approved 2026-12-01): STAGED-01, APICACHE-02, FILTER-01, FILTER-02, FILTER-03

All paths are in the DSL repo (`C:/Projects/DSL`) unless a repo is named. Short forms: `W/` = `Server/Server.Web.Public/`, `D/` = `Server/Server.Dsl/`, `T/` = `Server/Server.Dsl.Tests/`, `S/` = `Server/scripts/`, `M/` = `Misc/hp-level-up-analysis/`, `BT/` = `C:/Projects/Shattered-AI/tools/browser-test/`.

## Goal

On the DSL website: the item list shows each item's category; the item search has a maximum and minimum highest roll, a working Material filter, ordering by highest roll and a reworked, single-expander filter layout (chosen by the owner from local-only experiments); the character simulator keeps base-class and reclass gains apart, takes typed average gains per stage and handles an odd reclass level; a new page compares up to 8 weapons of one weapon type, or worn items of one slot, side by side; and the double mana gains are measured from the game logs. Each is proven by tests, real requests and screenshots.

## Out of scope

Everything in scope.md "Out of scope", and: any simulator change for double gains (the plan only measures; what the simulator then shows is decided by the owner after the results, as an amendment); the `IsEnchantable` filter (server-side only, no field); `archive-mcp` item filters; saving or sharing a comparison or a character; the damage calculator.

## Workflows (before and after)

### W1 — Searching items        changed by: Phases 3, 4, 5, 10
Before  (`W/wwwroot/js/items/filters.js:79` `Submit`, `W/Controllers/ItemsController.cs:99` `Search`)
```mermaid
flowchart TD
  A["User fills filter fields in _Filters.cshtml (3 collapsed categories)"] --> B["Filters.Submit builds the query from the field ids (filters.js:79)"]
  B --> C["GET /items/search (ItemsController.cs:99)"]
  C --> D["ApplyFilters narrows by 20 of 21 fields (Material never read) (ItemsController.cs:113)"]
  D --> E["_ItemGroupTable renders rows ordered by level then name (_ItemGroupTable.cshtml:83)"]
  E --> F["No category column and no way to ask for the highest roll"]
```
After
```mermaid
flowchart TD
  A["User opens the one Filters expander (layout chosen by the owner, CHANGED)"] --> B["Filters.Submit: a sort choice alone is not a search (CHANGED)"]
  B --> C["GET /items/search with MinHighestRoll, MaxHighestRoll, SortBy (NEW)"]
  C --> V{"Numbers readable and in range?"}
  V -- "no" --> X["400 with a message shown in the notice (NEW)"]
  V -- "yes" --> D["ApplyFilters applies every field incl. Material and highest roll (CHANGED)"]
  D --> E["Order by level or by highest roll (CHANGED)"]
  E --> F["Rows with a Category column and a compare checkbox (NEW)"]
```

### W2 — Estimating hit points and mana for a character        changed by: Phases 6, 7
Before  (`W/wwwroot/js/library/character-creation-simulator.js:314` `refresh`, `W/Controllers/LibraryController.cs:868`, `D/Calculators/HitPointCalculator.cs:109`)
```mermaid
flowchart TD
  A["refresh reads class, level, merits, one Con box, optional reclass level"] --> B{"Reclass level given?"}
  B -- "no" --> C["Every level at the selected class range (projects a reclass class onto base levels)"]
  B -- "yes" --> D["Base levels and reclass levels both use the one Con bonus of the reclass class"]
  C --> E["Totals shown"]
  D --> E
  A --> M["Mana: measured bands only, not enough data for most classes"]
```
After
```mermaid
flowchart TD
  A["refresh reads class, target level, merits (CHANGED)"] --> S{"Reclass class?"}
  S -- "no" --> P1["One stage: class range, Con bonus, or a typed average (NEW)"]
  S -- "yes" --> R{"Reclass level and base class chosen?"}
  R -- "no" --> N["No totals, message in the page error box (NEW)"]
  R -- "yes" --> P2["Base stage and reclass stage each with their own range, Con bonus and typed average (CHANGED)"]
  P2 --> H["Halve hit points and level, floor, odd level handled (pinned by test)"]
  P1 --> T["Totals"]
  H --> T
  T --> Q["Mana per stage: typed average or measured bands (CHANGED)"]
```

### W3 — Comparing items        changed by: Phases 8, 9
Before  (no tool: a player opens each item's own page, `W/Views/Library/ViewItem.cshtml`)
```mermaid
flowchart TD
  A["Player finds items in the item list"] --> B["Opens each item page in its own tab"]
  B --> C["Compares the numbers by eye"]
```
After
```mermaid
flowchart TD
  A["Player ticks up to 8 items of one weapon type or slot in the item list (NEW)"] --> B["Compare button opens /items/compare?ids=... (NEW)"]
  A2["Or types a name on the compare page (NEW)"] --> B
  B --> C["ItemComparison builds rows and marks the best numbers (NEW)"]
  C --> D["Table: weapon rows, armor rows, abilities, same group only"]
  D --> E["Add or remove reloads the page with the new ids"]
```

### W4 — Measuring double mana gains from the logs        changed by: Phase 2
Before  (`M/extract_logs.mjs` then `M/mana_rows.mjs`: level-ups carry class and level but not sex)
```mermaid
flowchart TD
  A["GameLogs text files"] --> B["extract_logs.mjs: level-ups and score blocks"]
  B --> C["mana_rows.mjs: one row per level-up (class, level, mana, merits)"]
  C --> D["mana_bands.mjs: bands by class and level"]
```
After
```mermaid
flowchart TD
  A["GameLogs text files"] --> B["extract_logs.mjs: also reads the sex and reclass level of each score block (CHANGED)"]
  B --> C["mana_rows.mjs: rows carry sex, segments that change sex are skipped (CHANGED)"]
  C --> D["mana_bands.mjs: bands (unchanged)"]
  C --> E["mana_double.mjs: rate of gains at 2x the usual, by class, band and sex (NEW)"]
  F["Extra condensed log, declared female (optional)"] --> E
  E --> G["Aggregated counts only, in test-results.md and the README"]
```

## Standards applied

- **C#** (`csharp.md`): thin controller, logic in a static class in `Server.Dsl` (`ItemComparison`, calculators) and made `public static` where the existing tests already reach the controller (`ItemPagesTests.cs` uses `ItemsController`); a bad request is a `400` with a message; a value unknown for most records is nullable and left out of the JSON; xunit `<Feature>Tests.cs` with hand-written fakes, `async Task` tests; no analyzer, build `-c Release` with no new warnings in touched files; no real log text or names in tests.
- **JavaScript, DSL item page scripts** (`javascript.md`): plain browser script, global object, `var`, no modules; a change goes into the file it belongs to (`filters.js`, `all_items.js`); the one new file is `compare.js` (a new feature) and the temporary local `filter-layouts.js`; errors shown with `textContent`; a `node:test` file in `S/` and a Playwright check with screenshots for every changed script.
- **JavaScript, DSL library page scripts**: the simulator change goes into `character-creation-simulator.js`; errors in `#error-container` with `textContent`; `node:test` in `S/` plus Playwright. Pure helpers are static members so the vm test reaches them.
- **JavaScript, `Misc/hp-level-up-analysis`**: parsing and counting of the new script is tested with `node:test` on made-up lines.
- **CSS** (`css.md`): rules in `W/wwwroot/css/site.css` beside the related ones with the existing prefixes (`filter-`, `cc-`), new prefix `item-compare-`.

## Edit map

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| `D/Cache/ItemCache.cs` | after 152 | `GetItemsByMinimumHitDice` | `GetItemsByHighestRoll(int? min, int? max)` on `DamageMax`; `GetItemsByMaterial(string)` (contains, ignore case) | 3 |
| `W/Models/PageViewModels/Items/FilterViewModel.cs` | 15-16, 29 | `MinimumHitDice`, `Material` | add `MinHighestRoll`, `MaxHighestRoll` (`int?`), `SortBy` (`string?`) | 3 |
| `W/Models/PageViewModels/Items/ItemGroupViewModel.cs` | 5-10 | `class ItemGroupViewModel` | add `SortBy` | 3 |
| `W/Controllers/ItemsController.cs` | 99-108 | `Search` | refuse unreadable or out-of-range numbers (400 `{error}`), pass `SortBy` to the model | 3 |
| same | 113 | `ApplyFilters` | `public static`; apply `MinHighestRoll`, `MaxHighestRoll`, `Material` | 3 |
| same | new, near 292 | `ResolveGroupHeader` | make it `public static`; add `public static Order(IEnumerable<DslItem>, string?)` | 3 |
| same | 212 | `TableLayout = 3` | 4 (Category column), 5 (compare checkbox) | 4, 9 |
| same | new | `[HttpGet("compare")]`, `[HttpGet("compare/suggest")]` | the compare page and its name suggestions | 8 |
| `W/Views/Items/_ItemGroupTable.cshtml` | 65, 83, 126, 129 | Keywords header, `OrderBy`, `data-hit-dice`, keywords cell | Category column; `Order(...)`; `data-highest-roll`; compare checkbox with `data-compare-group` | 4, 9 |
| `W/Views/Items/_Filters.cshtml` | 123-129, 264-270 | Min Hit Dice, filter-actions | two highest-roll fields, sort select; later the chosen layout | 4, 10 |
| same | top script block 7-75 | `$(document).ready` | include the local layout script when its folder exists (the `WorldMapV2.cshtml:115-125` pattern) | 5 |
| `W/wwwroot/js/items/filters.js` | 24-29, 79-100 | `_fieldIds`, `Submit` | add the three ids; a sort alone is not a search; show a 400's message | 4 |
| `W/wwwroot/js/items/all_items.js` | 126-131 | `function inject` | re-tick selected compare boxes after a group is injected | 9 |
| `W/wwwroot/js/items/compare.js` | new | `ItemCompare` | selection (max 8, one group), compare bar, suggestions box | 8, 9 |
| `W/wwwroot/js/items/local/filter-layouts.js` | new, temporary | `FilterLayouts` | the layout switcher (local only) | 5, removed in 10 |
| `W/Views/Items/AllItems.cshtml` | 55, 144 | `all_items.js` include, `search-results` | compare bar, include `compare.js`, link to the compare page | 9 |
| `W/Views/Items/Compare.cshtml` | new | | the comparison page | 8 |
| `W/Models/PageViewModels/Items/CompareViewModel.cs` | new | | page model | 8 |
| `D/Calculators/ItemComparison.cs` | new | | group key, rows, best marks | 8 |
| `D/Calculators/HitPointCalculator.cs` | 42, 83, 90-126 | `PerLevel`, both `Calculate` | per-stage gains (`StageGain`), per-stage Con bonus, typed averages, floor rule; fix the "no woman logged" comments | 6 |
| `D/Calculators/ManaCalculator.cs` | 37, 51, 58-122 | `Acc`, `TryAdd`, both `Calculate` | typed average per stage, `AveragePerLevel`, doubles with floor | 6 |
| `D/Calculators/ClassEstimator.cs` | 13, 27, 71-79 | `ClassEstimate`, `ConBonus`, `ViaBase` | base class gets its own Con bonus | 6 |
| `D/Models/CharacterSimulationModels/CharacterCreationClassSiteInfo.cs` | 15-22 | `CharacterCreationBaseClassOption` | add `con_cap`, `con_hp_bonus_estimate` | 7 |
| `W/Controllers/LibraryController.cs` | 818-842, 835 | `conCap`, `BaseClassOptions` | per-option Con estimate | 7 |
| same | 867-907 | hp endpoint | `baseConStatBonus`, `hpAverage`, `baseHpAverage`; refuse bad values; reclass class without level answers as `ClassEstimator` does | 7 |
| same | 944-958, 987-1049 | `ResolveReclassBase`, mana endpoint | typed averages, per-stage averages and base bands in the answer | 7 |
| `W/wwwroot/js/library/character-creation-simulator.js` | 86-88, 214-359 | `FetchRaceClassFail`, `BuildHpPanel`, `refresh` | `.text` not `.val` on the `<pre>`; two stages with their own boxes; no totals until reclass level and base are set; errors into `#error-container` | 7 |
| `W/wwwroot/css/site.css` | after 2395, after 2795 | `.filter-actions`, `.cc-hp-steps` | compare bar, compare table, stage boxes | 4, 7, 8, 9 |
| `W/Server.Web.Public.csproj` | 20-21, 54 | the `maps\local` removals | same removals for `wwwroot\js\items\local\**` | 5 |
| `S/verify-prod-output.mjs` | 56-58 | `hasLocalScripts` | any `js/<area>/local` | 5 |
| `S/verify-prod-output.test.mjs` | new cases | | a planted `js/items/local` file is caught | 5 |
| `S/filters.test.mjs`, `S/filter-layouts.test.mjs`, `S/compare.test.mjs`, `S/character-creation-simulator.test.mjs` | new | | `node:test` for each changed or new script | 4, 5, 7, 9 |
| `S/all-items.test.mjs` | existing | | cover the inject hook | 9 |
| `T/ItemSearchFilterTests.cs`, `T/ItemComparisonTests.cs`, `T/ItemComparePageTests.cs`, `T/SimulatorEndpointTests.cs` | new | | xunit | 3, 7, 8 |
| `T/ItemPagesTests.cs`, `T/HitPointCalculatorTests.cs`, `T/ManaCalculatorTests.cs`, `T/ClassEstimatorTests.cs` | existing | | new cases | 4, 6 |
| `M/extract_logs.mjs` | 28-37 | score parsing chain (`Reclass@` at 32) | read `SEX` and the reclass level from the same line | 2 |
| `M/mana_rows.mjs` | 22, 28 | `prev.name !== next.name`, `rows.push` | carry `sex`; skip a segment whose sex changes | 2 |
| `M/mana_double.mjs`, `M/mana_double.test.mjs` | new | | the study | 2 |
| `M/README.md` | 109-123 | "Mana in the app", "Check against" | add the double-gain study, correct "all men" | 2 |
| `W/wwwroot/llms.txt`, `W/wwwroot/.well-known/agent-skills/shattered-archive-library.md` | 27, 27-29 | "Character creation simulator", "## Item search" | list the compare page; the new search fields | 8, 11 |
| `docs/items/item-data-pipeline.md` | 194-199 | "Search matches the name", `TableLayout` | search fields, sort, category, compare | 11 |
| `docs/items/item-search-and-compare.md` | new | | developer doc | 11 |
| `docs/character-simulator/hp-mana-estimates.md` | new | | developer doc for the stages | 11 |
| `Server/Docs/WebDeploy.md` | local-only section | `CopilotLocal` | one line for the local script folder, if the section names `maps/local` | 5, 10 |
| indexes: `W/Controllers/`, `W/Views/Items/`, `W/Views/Library/`, `W/wwwroot/js/items/`, `W/wwwroot/js/library/`, `W/wwwroot/css/`, `W/Models/PageViewModels/Items/`, `D/Calculators/`, `D/Cache/`, `Misc/` | | `.annotated` / `.ai-context` | an entry for each new or changed file, only context the code cannot tell | each phase |
| `BT/dsl-items-search-check.mjs`, `dsl-items-layouts-check.mjs`, `dsl-simulator-check.mjs`, `dsl-items-compare-check.mjs` | new (Shattered-AI repo) | | Playwright checks on `http://localhost:5000` | 4, 5, 7, 9 |

Doc-impact run on this map (`node scripts/check-doc-impact.mjs --files ... "" C:/Projects/DSL`, 2026-12-01) named: `docs/items/item-data-pipeline.md`, `docs/site-seo/sitemap-and-seo.md`, `docs/agent/world-map-api.md`, `Server/Docs/WebDeploy.md`, `Server/Docs/RoomLookup.md`, `M/README.md`, `.ai-rules.md`, `docs/autopilot/ability-lag.md`, the agent-skills file and the twelve folders above. Owned by phases: pipeline doc (11), WebDeploy (5, 10), `M/README.md` (2), the agent-skills file (11). To record as "checked, still accurate" in the phase that touches the file: `site-seo/sitemap-and-seo.md` (8, the compare page enters the sitemap by itself: state the count), `agent/world-map-api.md` and `ability-lag.md` (5, they name the csproj or `verify-prod-output` only for the world map and autopilot), `RoomLookup.md` (7), `.ai-rules.md` (5, no rule about local scripts). No `CLAUDE.md` or `docs/claude/*` row: no hook, script of the ShatteredArchive repo or CI changes.

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| TH-01 | TH-01 | the compare table with 8 columns, the suggestion list and the filter panel can overflow | scrollbars are the themed ones (the site root sets `color-scheme: dark`, `site.css:2652`); the list scrolls inside its own height | 8, 9: screenshot at 1280 and 600 px wide with 8 items |
| TH-02 | TH-02 | new checkboxes, selects, text and number inputs | follow the root `color-scheme`; no light native control | 4, 7, 8, 9: screenshots |
| TH-03 | TH-03 | compare checkbox, disabled box, bar buttons, remove links, "best" marks | hover, focus, disabled and checked states are visible; best is shown by more than colour (bold and a mark); contrast AA | 8, 9: screenshots of each state |
| TH-04 | TH-04 | placeholders of the name box, highest-roll fields, typed-average boxes | legible against the control (`--field-placeholder`) | 4, 7, 8: screenshot |
| PUBPAGE-01 | PUBPAGE-01 | every new label, hint, message, tooltip and link on a public page | the exact wording in the table "New public wording" is shown to the owner (text and screenshot) and approved before the phase ends; no other text is added | 4, 7, 8, 9: box "wording approved" |
| SEO-01 | SEO-01 | `/items/compare` is a crawlable view | `ViewData["Title"]` and `["Description"]` set from the model with a page-specific fallback | 8: test on the page model, API check |
| SEO-02 | SEO-02 | description built from item names | fixed template plus names and numbers, whitespace-collapsed, cut at a word boundary, encoded by Razor | 8: test with a long and a quoted name |
| LOCAL-01 | LOCAL-01 | the layout script exists only in the local build | the switch is the MSBuild property `CopilotLocal`, set by `deploy-local.ps1` only, never from a file in the build context | 5: `verify-prod-output.mjs` builds both shapes |
| LOCAL-02 | LOCAL-02 | `Server.Web.Public.csproj` and the output copy are shared by both stacks | the production shape holds no `wwwroot/js/items/local`; the local shape does | 5: `verify-prod-output.test.mjs` plus the real run |
| LOCAL-04 | LOCAL-04 | a second local-only feature (after the world map's) | its own guard case: a planted `js/items/local/x.js` makes the guard fail | 5 |
| APICACHE-01 | APICACHE-01 | `UseResponseCaching` is on (`W/Program.cs:254`) and new GETs take query strings | none of the new actions or calculator parameters is cacheable (no `public` `Cache-Control`); a second query returns its own answer | 3, 7, 8: two requests with different queries, compare bodies |
| APICACHE-02 | APICACHE-02 | tables are cached in IndexedDB by a data hash plus `TableLayout` | `TableLayout` is raised to 4, then 5 | 4, 9: test that the shipped layout differs from 3 and that layouts change the hash, plus a Playwright run that opens the page with a table cached under the old layout |
| STAGED-01 | STAGED-01 | base and reclass levels differ in range, Con bonus and typed average | every input per stage; a typed value belongs to one stage; no reclass level or base = no totals; the odd level is pinned | 6, 7: tests below (E1-E9) |
| FILTER-01 | FILTER-01 | filter fields on the page against `ApplyFilters` | every field narrows; Material is fixed | 3: one test per field; 4: script test of the id list |
| FILTER-02 | FILTER-02 | numeric text boxes bound to `int?` | unreadable or out-of-range numbers get a 400 naming the field and the page shows it | 3, 4: tests and Playwright |
| PRIVNAME-01 | PRIVNAME-01 | the study reads logs holding character names | the extracted events live outside the repo in the scratch folder, deleted after; the output has counts only; a test feeds named rows and asserts no name in the output | 2 |
| OVERLAY-01 | OVERLAY-01 | the suggestion list and the sticky compare bar sit inside the page | the list has a height limit and scrolls itself; the bar does not cover the last table row | 8, 9: screenshot |
| TESTENV-01 | TESTENV-01 | Playwright checks drive the site | scripts open only `http://localhost:5000` (the browser tool also refuses other hosts); the base URL is printed first | 4, 5, 7, 8, 9 |
| TESTENV-02 | TESTENV-02 | fixtures for log lines and items | synthetic: made-up names, made-up levels and gains | 2, 3, 6, 8 |
| E1 | - | reclass at an odd level, for example 31 | base stage has 30 level-ups, the level drops to 15, the reclass stage has `toLevel - 15` level-ups; 31 gives exactly one more base level-up than 30 | 6: calculator test with typed averages, 7: endpoint test |
| E2 | - | typed averages with decimals, halving | each stage total is floored, the halved figure is floored | 6 |
| E3 | - | a typed average that is empty, negative, above 200, `NaN`, infinite or not a number | 400 with the field named; the page shows it in `#error-container`; the estimate is not silently used | 7 |
| E4 | - | only one stage has a typed average | that stage uses it, the other its estimate; the total is a range when the other stage is a range | 6, 7 |
| E5 | - | the one class with no HP range | with typed averages the panel gives totals; without, it says why in the error box | 7 |
| E6 | - | classes with no measured mana (41 of 50) | typed averages give a mana total; an untyped stage says which levels lack data; a stage that is typed needs no data | 6, 7 |
| E7 | - | a reclass class with no reclass level or no base class chosen (clan and special classes start so) | no totals, a one-line message in the error box; fixed-base classes start at 51 | 7: script test and Playwright |
| E8 | - | reclass level below 10 or above the target; a slow answer arriving after a newer one | the server's message is shown in the error box and cleared by the next good answer; only the latest request is shown (`seq`) | 7 |
| E9 | - | HP or mana asked for a reclass class without a reclass level (`archive-mcp` does) | answered as `ClassEstimator` does (reclass at the target level, spread across the bases when several); same JSON shape as before | 7: endpoint test, `pnpm --dir C:/Projects/Shattered-AI/tools/archive-mcp test` |
| E10 | - | class pages and race pages use `ClassEstimator` | numbers change only where the base class's Con bonus differs from the reclass class's; one test names a pair that differs and a pair that does not | 6 |
| E11 | - | compare ids: unknown, an old folded hash (alias), a duplicate, more than 8, items of another group, none, one, a very long query | unknown listed as "not found", alias resolved, duplicates once, the first 8 kept, other groups listed as not compared, none and one give the empty or single view, a query over 2,000 characters answers 400 | 8 |
| E12 | - | best marks with ties, all equal, a missing value, a single item | ties all marked, all-equal and one-item rows unmarked, a missing value never best and shown as "-" | 8 |
| E13 | - | selection: the same item in a group table and in the search results, a group re-injected from cache, "Refresh item data", the limit | one selection by hash; every box of that hash is ticked; refresh keeps the selection; 9th item and other-group boxes are disabled | 9: script test and Playwright |
| E14 | - | search: items with no material or no dice, min above max, a sort alone, an unknown sort value | no-value items are excluded by that filter; min above max gives no rows; a sort alone shows the browse view; an unknown sort is the default | 3, 4 |
| E15 | - | items with no weapon, armor, consumable or slot type | category falls back to slot, then item type, then "unknown" (as `ResolveGroupHeader` does) | 3 |
| E16 | - | old shared search links | existing field names and values are unchanged | 4: Playwright opens a saved query string |
| E17 | - | the layout switcher moves fields | every field id exists once after any layout; Enter still searches; Clear still clears; a value restored from the URL expands its section | 5 |
| E18 | - | log study: a level-up between two score blocks of different sex; fewer than 30 samples | the segment is skipped and counted; the cell is printed as "too few" | 2 |
| E19 | - | the offline export lists `/items/all-items` (`W/Controllers/OfflineController.cs:61`) | the snapshot has no working compare; record whether the bar is inert offline | 9 |
| E20 | - | the sitemap lists attribute-routed GET pages | `/items/compare` appears once, without a query, and the suggest endpoint (JSON) does not | 8: `SitemapServiceTests` plus the generated file |
| E21 | - | the chance of a double gain: women's level-ups from two sources, few samples, a class with no data, a reclass stage that starts above level 14 | the two sources are not pooled silently; under 30 level-ups the figure says it is too few; no data = no line; a stage sums only the bands it covers | 12 |
| E22 | FILTER-03 | a person types a weapon type, a worn slot (`torso` meaning the body slot) or an armor type into the compare name box | the box lists every item of it, including those whose name does not hold the word (a hatchet for axe) | 13 |
| E23 | FILTER-03 | more matches than the list shows (the head slot, the held slot) | the list holds the limit (400, A7), the answer carries the true total and the page says how many are shown of how many, so nothing is dropped without saying | 13 |
| E24 | - | items are already on the page, or none are | with items shown only their group is suggested; with none, any comparable group; under 2 characters nothing | 13 |

Classifiers not applicable: **TH-05** the site is dark only (`W/Views/Shared/_Layout.cshtml:58`, `site.css:2652`). **LOCAL-03** no workspace project is added. **LOCAL-05** no machine address is written. **OVERLAY-02** nothing is portaled outside the page root. **TESTENV-03/04** no app connects to a game and no device state is needed. **ANSI-01/02** the study only strips colour codes to read lines; raw logs are untouched and BEL is not stripped. **SETTINGS-01..09** the only stored value is the local layout name in `localStorage`, with no defaults object, list or migration.

## New public wording (proposed, each needs the owner's yes: PUBPAGE-01)

| Id | Where | Proposed text | Approved |
|---|---|---|---|
| S1 | item table header | `Category` | [x] 2026-12-01 |
| S2 | filter labels and tooltip | `Highest roll at least`, `Highest roll at most`; tooltip `The most one hit can roll: dice times sides, for example 3d9 is 27.` | [x] 2026-12-01 |
| S3 | filter actions | `Sort by` with `Level` and `Highest roll` | [x] 2026-12-01 |
| S4 | item list | box label `Compare <item name>`; bar `<n> selected`, `Compare`, `Clear`; tooltip on a disabled box `Different slot` (amended A7, was `Not the same weapon type or worn slot as the items already selected`); `Up to 8 items` | [x] 2026-12-01 (with the Compare items link) |
| S5 | compare page | title `Compare items`; empty `Choose items to compare.`; box placeholder `Add an item by name or keyword`; `Remove`; row labels `Level`, `Weight`, `Material`, `Found in`, `Dice`, `Lowest roll`, `Highest roll`, `Average`, `Damage type`, `Physical protection` (`Pierce`, `Bash`, `Slash`), `Magical protection`, `Affects`, `Extra flags`, `Spells`; notes `Not found: <n>`, `Not compared, other slot: <n>` (amended A7, was `Not compared (another weapon type or slot): <n>`), `Only the first 8 are shown.` | [x] 2026-12-01 (with the additions listed in A3) |
| S6 | simulator | `Base class: average hp per level`, `Base class: average mana per level`, `Reclass: average hp per level`, `Reclass: average mana per level`, `Con hp bonus, base class levels`, `Con hp bonus, reclass levels`; tooltip `Type what your character really gained per level to replace the estimate for these levels.`; message `Choose the reclass level and the base class to see totals.` | [x] 2026-12-01 (with the additions listed in A2) |
| S7 | filter panel | chips `All`, `Weapons`, `Armor`, `Consumables` (group name `Category`); group titles `Weapons`, `Armor`, `Consumables`, `Effects`, `Other` | [x] 2026-12-01 |
| S8 | simulator | the line about the chance of a double mana gain and its hover text | [x] 2026-12-01 |
| S9 | compare name box | the status line when the list is cut: `<n> of <total> shown, type to narrow` (the owner found the first wording `Showing <n> of <total>: type more to narrow the list` "way too wordy" and chose the short one with a hint) | [x] 2026-12-01 |

The local layout button and its layout names existed only in the local script and shipped nowhere; it was removed in Phase 10.

## Verification toolbox

```
dotnet build C:/Projects/DSL/Server/Server.sln -c Release
dotnet test C:/Projects/DSL/Server/Server.Dsl.Tests -c Release
dotnet test C:/Projects/DSL/Server/Server.Dsl.Tests -c Release --filter "FullyQualifiedName~ItemSearchFilter"        (one feature)
dotnet test C:/Projects/DSL/Server/Server.Dsl.Tests -c Release --collect:"XPlat Code Coverage"
dotnet test C:/Projects/DSL/Server/Server.Jobs.Tests -c Release
node --test C:/Projects/DSL/Server/scripts/*.test.mjs
node --test C:/Projects/DSL/Misc/hp-level-up-analysis/mana_double.test.mjs
node C:/Projects/DSL/Server/scripts/verify-prod-output.mjs                      (builds both shapes, scans them)
pnpm --dir C:/Projects/Shattered-AI/tools/archive-mcp test
powershell -File C:/Projects/DSL/Server/deploy-local.ps1                        (build and recreate the local site, local shape)
node C:/Projects/ShatteredArchive/scripts/check-doc-impact.mjs <item folder> C:/Projects/DSL
```

Local site: `http://localhost:5000` (already running; never started or stopped by a phase). Real requests: `/items/search?MinHighestRoll=46`, `/items/search?SortBy=highest_roll&ItemType=weapon`, `/items/search?MinHighestRoll=abc` (400), `/items/compare?ids=<hash>,<hash>`, `/items/compare/suggest?q=sword`, `/library/character-creation-simulator-hp?class=Ranger&toLevel=51&reclassLevel=31&hpAverage=9&baseHpAverage=14`, `/library/character-creation-simulator-mana?...`, `/library/class-estimate?class=Ranger&race=Human`. Screenshots through `BT/` scripts (`withPage`, `saveShowcase` for the final ones). The DSL repo has no typecheck or lint step beyond the Release build with no new warnings in touched files. Baseline to record in Phase 1: the pass and fail counts of both test projects (on 2026-11-30 `Server.Dsl.Tests` had one failure, `RaceClassSiteConsistencyTests.AnAntiPaladinIsOnlyAHuman_LikeAPaladin`; the working tree now modifies that test file).

## Phases

### [x] Phase 1 — Green baseline
Goal:        the build and every test are measured before any change, so later failures are attributed correctly.
Depends on:  nothing
Workflow:    none

Work
- [x] 1.1 `dotnet build ... -c Release` and record warnings in the files this plan touches
- [x] 1.2 Run `Server.Dsl.Tests`, `Server.Jobs.Tests`, `node --test S/*.test.mjs`, `archive-mcp test`; record counts and every failure by name in test-results.md; a failing test that this plan could touch is fixed or the owner is asked
- [x] 1.3 Record in test-results.md the uncommitted state of the DSL tree (the 2026-11-30 item's files) so later diffs are read against it
- [x] 1.4 Tests: None - measurement only
- [x] 1.5 Docs and indexes: None - no change

Sign-off
- [x] 1.S Exit gate verified and recorded in test-results.md (date): build · all tests of both projects and the script tests recorded · doc-impact check not applicable (no change)

State on exit: nothing changed; baseline recorded.

### [x] Phase 2 — Measure the double mana gains (point 4)
Goal:        the logs say how often a mage's mana gain is twice the usual, for women and for men, and whether the flat +2 for women holds.
Depends on:  Phase 1
Workflow:    W4

Work
- [x] 2.1 `M/extract_logs.mjs:28-37` (score chain, `Reclass@` at 32): read `SEX` and the reclass level from the one line that holds both (the value may be `Not Reclassed`); `score.sex`, `score.reclassAt` as text or number
- [x] 2.2 `M/mana_rows.mjs:22,28`: rows carry `sex`; a segment whose previous and next score differ in sex is skipped and counted (E18)
- [x] 2.3 `M/mana_double.mjs`: exports `parseCondensedLevelUps(text)` for a log without score blocks (declared with `--sex female --class Mage`) and `summarise(rows, {factor, minSamples})`; prints per class, level band (2-14, 15-24, 25-51) and sex: samples, median, p90, count and rate at `factor` times the median (default 2), the male-minus-female mean difference, and "too few" under 30 samples; prints counts only, never a name
- [x] 2.4 Tests: `M/mana_double.test.mjs` on made-up lines and rows: sex split, threshold at exactly 2x, a gain just under, "too few", the condensed parser, a row set with names where the printed output holds none (PRIVNAME-01), sex-change segments skipped (E18)
- [x] 2.5 Run on the real logs: extract to a scratch folder outside the repo, then `mana_rows`, then `mana_double`; also with the condensed female log named in the item as a separate line (not pooled); record aggregated numbers in test-results.md; delete the scratch folder
- [x] 2.6 Docs and indexes: `M/README.md` section "Double mana gains" (what was measured, the commands, the result, correcting "every logged character is a man" with the counts); `M/.annotated` or `Misc/.annotated` entries for the new script
- [x] 2.7 the owner read the results and decided: show the chance of a double gain (2026-12-01, A4): Phase 12

Sign-off
- [x] 2.S Exit gate verified and recorded in test-results.md (date): script tests green · no names in any recorded output · the 2.5 numbers recorded · doc-impact check 0 unresolved · the After diagram of W4 matches the scripts

State on exit: a report exists; no simulator rule is changed.

### [x] Phase 3 — Item search: highest roll, Material, sort, number checks (server)
Goal:        `/items/search` applies every field it is sent, can filter and order by the highest possible roll and refuses unreadable numbers.
Depends on:  Phase 1
Workflow:    W1

Work
- [x] 3.1 `D/Cache/ItemCache.cs` after `:152`: `GetItemsByHighestRoll(int? min, int? max)` on `DamageMax` (items without it are excluded when a bound is given) and `GetItemsByMaterial(string)` (case-insensitive contains, items without material excluded)
- [x] 3.2 `W/Models/PageViewModels/Items/FilterViewModel.cs` (`:15-16`, `:29`) and `ItemGroupViewModel.cs`: `MinHighestRoll`, `MaxHighestRoll`, `SortBy`
- [x] 3.3 `W/Controllers/ItemsController.cs:113`: `ApplyFilters` becomes `public static`; apply the two bounds and Material; `:292` `ResolveGroupHeader` becomes `public static`; add `public static Order(IEnumerable<DslItem>, string?)` (`highest_roll` = `DamageMax` descending, items without it last, then level, then name; anything else = level then name)
- [x] 3.4 `ItemsController.cs:99-108` `Search`: when `ModelState` holds an error, or a highest roll is outside 0-9999, answer `BadRequest(new { error = "<Field> must be a whole number between 0 and 9999" })` (FILTER-02), including the existing numeric fields; pass `SortBy` to the model
- [x] 3.5 Tests: `T/ItemSearchFilterTests.cs` over a synthetic item set (the pattern of `ItemPagesTests.cs`, `[Collection("SitemapService")]`): a `[Theory]` with one case per field of `FilterViewModel` (all but `Config` and `Continents`) asserting it removes at least one item and keeps at least one (FILTER-01; `Continents` depends on the area cache and is covered by the API check 3.6); highest roll min only, max only, both, min above max, items without dice (E14); Material partial and different case; `Order` by highest roll with a no-dice item last; `ResolveGroupHeader` for weapon type, armor type `all` falling to slot, consumable, slot, no display hash, null item type (E15); the 400 for text, negative and above-range values on a highest-roll field and on `MinLevel` (FILTER-02)
- [x] 3.6 API check: `/items/search?MinHighestRoll=46` returns items whose highest roll is at least 46; `?MaxHighestRoll=10&WeaponType=dagger` returns only those; `?Material=wood` returns fewer than all items; `?MinHighestRoll=abc` answers 400 with the message; two requests with different values return different bodies (APICACHE-01); `?Continents=<a continent>` narrows
- [x] 3.7 Docs and indexes: `.annotated` entries for `W/Controllers/`, `W/Models/PageViewModels/Items/`, `D/Cache/`

Sign-off
- [x] 3.S Exit gate verified and recorded in test-results.md (date): build · all tests of `Server.Dsl.Tests` · coverage of the new code · API checks done · doc-impact check 0 unresolved · the After diagram of W1 (server half) matches

State on exit: the server side works through requests; the page does not offer the new fields yet.

### [x] Phase 4 — Item search page: category column, new fields, sort (points 1, 6, Material)
Goal:        the item list shows each item's category, the filter panel offers the highest roll fields and a sort choice, and a returning visitor's cached tables are replaced.
Depends on:  Phase 3
Workflow:    W1

Work
- [x] 4.1 `W/Views/Items/_ItemGroupTable.cshtml` (`:65`, `:83`, `:126`, `:129`): a `Category` header and cell (`ItemsController.ResolveGroupHeader(item)`), `Order(Model.Items, Model.SortBy)`, `data-highest-roll`
- [x] 4.2 `ItemsController.cs:212`: `TableLayout = 4`
- [x] 4.3 `W/Views/Items/_Filters.cshtml` (`:123-129` Weapons, `:264-270` actions): `MinHighestRoll` and `MaxHighestRoll` text areas like the existing numeric fields, with the S2 tooltip; the `SortBy` select (S3)
- [x] 4.4 `W/wwwroot/js/items/filters.js` (`:24-29`, `:79-100`): add `MinHighestRoll`, `MaxHighestRoll`, `SortBy` to `_fieldIds`; a query holding only `SortBy` shows the browse view (E14); a non-OK answer shows the server's `error` in `items-filter-notice` (FILTER-02)
- [x] 4.5 `W/wwwroot/css/site.css` after `:2395`: only what the new select and fields need, with the `filter-` prefix
- [x] 4.6 Tests: `T/ItemPagesTests.cs`: `TableLayout` is not 3 and a layout change changes the group hash for equal data (APICACHE-02); `S/filters.test.mjs` (vm, stand-in document): every id in `_fieldIds` is an element id in `_Filters.cshtml` and a property of `FilterViewModel.cs` (read as text; FILTER-01), a sort alone is not a search, a 400 shows its message, a saved query string loads into the fields (E16)
- [x] 4.7 UI check `BT/dsl-items-search-check.mjs`: open `http://localhost:5000/items/all-items` (print the base URL), search the highest roll at least 46, see the Category column and the order by highest roll; open the page with an IndexedDB table stored under layout 3 and see the Category column after load (APICACHE-02); open a saved query string; shots `phase-04_search-category.png`, `phase-04_highest-roll.png`
- [x] 4.8 Wording S1, S2, S3 shown to the owner (text and the shots) and the yes recorded in test-results.md
- [x] 4.9 Docs and indexes: `.annotated` for `W/Views/Items/`, `W/wwwroot/js/items/`, `W/wwwroot/css/`; developer doc deferred to Phase 11 (named there)

Sign-off
- [x] 4.S Exit gate verified and recorded in test-results.md (date): build · all tests incl. script tests · coverage of the new code · UI check done · wording approved · doc-impact check 0 unresolved · After diagram of W1 (page half) matches

State on exit: points 1 and 6 are visible on the page; the layout is still the old one.

### [x] Phase 5 — Local-only layout experiments for the filters (point 5, step one)
Goal:        on the local site a button switches the filter panel between several layouts, so the owner can use them; production carries none of it.
Depends on:  Phase 4
Workflow:    W1

Work
- [x] 5.1 `W/wwwroot/js/items/local/filter-layouts.js`: a global `FilterLayouts` that adds a layout select at the top of `.filter-card` and re-arranges the existing `.filter-field` nodes (ids kept) into the layout chosen, stored in `localStorage`; it injects its own style element; layouts: **L1 current**; **L2 by what you want** (one common row of name, minimum and maximum level; then Weapons, Armor, Effects, Other); **L3 pick a category first** (chips All, Weapons, Armor, Consumables show only the fields that apply, Effects always shown); **L4 goal first** (Effects and affects first, then narrow by weapon or armor)
- [x] 5.2 `W/Views/Items/_Filters.cshtml` top script block: include the scripts of `wwwroot/js/items/local` when the folder exists (as `W/Views/Maps/WorldMapV2.cshtml:115-125`)
- [x] 5.3 `W/Server.Web.Public.csproj:20-21,54`: remove `wwwroot\js\items\local\**` from Content, None and the output copy unless `CopilotLocal` is true (LOCAL-02)
- [x] 5.4 `S/verify-prod-output.mjs:56-58`: `hasLocalScripts` matches `js/<area>/local`; `S/verify-prod-output.test.mjs`: a planted `js/items/local` file is caught in a production-shape folder and required in a local-shape one (LOCAL-04)
- [x] 5.5 Tests: `S/filter-layouts.test.mjs`: after each layout every field id exists once and none is lost (E17), the Enter handler still reaches `Filters.Submit`, `Filters.Clear` clears fields in every layout, a field value restored from the URL leaves its section visible, the chosen layout is kept
- [x] 5.6 Run `deploy-local.ps1`; `node S/verify-prod-output.mjs` passes (production shape clean, local shape holds the script)
- [x] 5.7 UI check `BT/dsl-items-layouts-check.mjs`: each layout with and without a value set, at 1280 and 600 px; shots `phase-05_layout-L1.png` to `phase-05_layout-L4.png`
- [x] 5.8 the owner used the layouts on the local site and picked L3 (2026-12-01, see A4); Phase 10 builds it
- [x] 5.9 Docs and indexes: `W/wwwroot/js/items/.annotated` (the local folder and why), `Server/Docs/WebDeploy.md` (one line), record `agent/world-map-api.md`, `.ai-rules.md` as "checked, still accurate"

Sign-off
- [x] 5.S Exit gate verified and recorded in test-results.md (date): build · all tests incl. `verify-prod-output` · UI check done · doc-impact check 0 unresolved · After diagram of W1 still matches (layout is local only)

State on exit: the local site has the layout button; a production build has none.

### [x] Phase 6 — Calculators: stages, typed averages, odd reclass level (points 2, 3)
Goal:        hit points and mana are computed per stage, each stage with its own range, Con bonus or typed average, and an odd reclass level is exact.
Depends on:  Phases 1 and 2 (the comment update in 6.4 uses the study's counts)
Workflow:    W2

Work
- [x] 6.1 `D/Calculators/HitPointCalculator.cs:90-126`: `StageGain(double Min, double Max)`; `Calculate(StageGain cls, StageGain? baseGain, int? reclassLevel, int toLevel)`: starting hit points plus `floor(gain * level-ups)` per stage, halve the base stage total with floor, level after = `reclassLevel / 2`, base level-ups = `reclassLevel - 1`; the existing overloads build their stages with `PerLevel` and give the same numbers; the reclass overload takes `int? baseConStatBonus = null` (null = the same as `conStatBonus`, which keeps every old call unchanged)
- [x] 6.2 `D/Calculators/ManaCalculator.cs:58-122`: accumulate in doubles (`Halved` floors as today); `Calculate(..., double? average = null, double? baseAverage = null)` with the class estimates nullable when the stage has an average; `AveragePerLevel(cls, fromLevelExclusive, toLevel, intMerit, female)` returning null when a band is missing
- [x] 6.3 `D/Calculators/ClassEstimator.cs:13,27,71-79`: `ViaBase` uses `ConBonus(b, race)` for the base stage; `ClassEstimate` gains `BaseConBonus`
- [x] 6.4 Update the comments at `HitPointCalculator.cs:42,83` and `ManaCalculator.cs:37,51` to the counts found in Phase 2 (comment only)
- [x] 6.5 Tests (STAGED-01): `T/HitPointCalculatorTests.cs`: base and reclass with different Con bonuses give each stage its own share and changing one leaves the other's share unchanged; reclass 30 and 31 pinned (E1: 31 gives one more base level-up, level after 15, the same reclass level-ups); typed averages with decimals floor (E2); one stage typed (E4); every old test unchanged. `T/ManaCalculatorTests.cs`: typed average for a class with no data, for one stage only, partial missing data returns null for the untyped stage (E6), `AveragePerLevel`. `T/ClassEstimatorTests.cs`: a pair whose base class has a different Con cap gives a different figure than before, a pair with equal caps gives the old figure (E10)
- [x] 6.6 Docs and indexes: `.annotated` for `D/Calculators/`; the developer doc is Phase 11

Sign-off
- [x] 6.S Exit gate verified and recorded in test-results.md (date): build · all tests · coverage of the new code · doc-impact check 0 unresolved · After diagram of W2 (calculator half) matches

State on exit: calculators are staged; endpoints and page still call them as before.

### [x] Phase 7 — Simulator endpoints and page: stages, typed averages, error box (points 2, 3)
Goal:        the simulator shows base-class and reclass stages with their own boxes, takes typed average gains, and refuses to total a reclass class without a reclass level and base.
Depends on:  Phase 6
Workflow:    W2

Work
- [x] 7.1 `D/Models/CharacterSimulationModels/CharacterCreationClassSiteInfo.cs:15-22` and `W/Controllers/LibraryController.cs:835`: each base option carries `con_cap` and `con_hp_bonus_estimate` for the chosen race
- [x] 7.2 `LibraryController.cs:867-907` HP endpoint: `baseConStatBonus`, `hpAverage`, `baseHpAverage`; unreadable, negative, non-finite or above 200 values answer 400 naming the field (E3); a class with no HP range but a typed average answers (E5); a reclass class with no `reclassLevel` is answered through `ClassEstimator.Estimate` with the same JSON shape plus `spread` (E9); the answer carries `base_per_level` and per stage figures
- [x] 7.3 `LibraryController.cs:987-1049` mana endpoint: `manaAverage`, `baseManaAverage`; `per_level_average` and `base_per_level_average` (estimates the page shows as placeholders), the base class's bands, a typed stage needs no data; a reclass class without level as in 7.2
- [x] 7.4 `W/wwwroot/js/library/character-creation-simulator.js`: `FetchRaceClassFail:86-88` writes with `.text` (the `<pre>` ignores `.val`); `BuildHpPanel:214-359` replaces the single Con box with a base-class block and a reclass block (Con bonus, average hp, average mana; placeholders hold the estimates); a base class shows one block; the reclass level and base class are required for a reclass class (fixed-base classes start at 51, clan and special classes start blank: E7); static pure helpers `StageParams(inputs)` and `MissingStageMessage(state)`; server messages and the "choose" message go to `#error-container` and are cleared by the next good answer (E8, `seq` kept)
- [x] 7.5 `W/wwwroot/css/site.css` after `:2795`: the stage blocks with the `cc-` prefix
- [x] 7.6 Tests: `T/SimulatorEndpointTests.cs` (controller called directly, as `ItemPagesTests` does): odd level 31 through the HP endpoint (E1), typed averages (E3 bad values, E4), no-range class with and without a typed value (E5), reclass class without level answers like `ClassEstimator` (E9), a request with only the old parameters returns the old shape (E9), two requests with different parameters return different answers (APICACHE-01); `S/character-creation-simulator.test.mjs`: `StageParams` and `MissingStageMessage` (E7, E8)
- [x] 7.7 `pnpm --dir C:/Projects/Shattered-AI/tools/archive-mcp test` stays green (E9); a real call `/library/character-creation-simulator-hp?class=<a reclass class>&toLevel=51` is recorded before and after
- [x] 7.8 UI check `BT/dsl-simulator-check.mjs`: a base class, a fixed-base reclass class at 51 and at 31, a clan class before and after choosing a base, typed averages in both stages, a bad value, a class with no data; shots `phase-07_stages.png`, `phase-07_odd-level.png`, `phase-07_no-totals.png`
- [x] 7.9 Wording S6 shown to the owner and approved (recorded)
- [x] 7.10 Docs and indexes: `.annotated` for `W/Controllers/`, `W/wwwroot/js/library/`, `D/Models/`; "checked, still accurate" for `Server/Docs/RoomLookup.md` if it still holds no simulator content

Sign-off
- [x] 7.S Exit gate verified and recorded in test-results.md (date): build · all tests incl. script tests and `archive-mcp` · coverage of the new code · API and UI checks done · wording approved · doc-impact check 0 unresolved · After diagram of W2 matches the page as built

State on exit: points 2 and 3 work on the page; the double-gain display waits for the owner (A1).

### [x] Phase 8 — Item comparison: logic, page and suggestions (point 7)
Goal:        `/items/compare?ids=...` shows up to 8 items of one weapon type or one worn slot side by side, with the best numbers marked.
Depends on:  Phase 4
Workflow:    W3

Work
- [x] 8.1 `D/Calculators/ItemComparison.cs`: `GroupKey(item)` (weapon type when known, else a known slot type, else none); `Build(items)` returns rows for level, weight, material, areas, dice, lowest roll, highest roll, average, damage type (weapons), pierce and bash and slash grouped as physical and magic as magical (armor), affects, extra flags and spells; each numeric row marks the best value(s), never level or weight; a missing value is "-" and never best (E12)
- [x] 8.2 `W/Controllers/ItemsController.cs`: `[HttpGet("compare")] Compare(string? ids)`: split on comma, resolve with `ItemCache.GetItemByID` (aliases), drop duplicates, keep the first 8, keep the items with the first item's group and count the rest as not compared, count the unknown ones; a query over 2,000 characters answers 400 (E11); `[HttpGet("compare/suggest")] Suggest(string? q, string? group)`: at least 2 characters, same group, 20 results, JSON `{hash, name, level}`
- [x] 8.3 `W/Models/PageViewModels/Items/CompareViewModel.cs` and `W/Views/Items/Compare.cshtml`: the table with a remove link per item, the name box, notes; `ViewData["Title"]` and `["Description"]` from the model with a fixed fallback (SEO-01, SEO-02)
- [x] 8.4 `W/wwwroot/js/items/compare.js` (the suggestion box: scrolling list with a height limit, choosing an item navigates to the same page with the id added) and `site.css` rules with the `item-compare-` prefix (best mark is bold plus a mark, not colour alone; table scrolls sideways at narrow widths: TH-01, TH-03, OVERLAY-01)
- [x] 8.5 Tests: `T/ItemComparisonTests.cs` (group keys; every row; ties, all equal, missing value, one item: E12); `T/ItemComparePageTests.cs` (unknown, alias, duplicate, ninth item, mixed groups, none, one, long query: E11; description template with a long and a quoted name: SEO-02); `T/SitemapServiceTests.cs` (E20: `/items/compare` listed once without a query, the suggest endpoint not listed); `S/compare.test.mjs` for the suggestion box helpers
- [x] 8.6 API check: `/items/compare?ids=<two sword hashes>` returns 200 and a table with the marks; `?ids=<sword>,<dagger>` notes the dagger as not compared; `/items/compare/suggest?q=sw` returns only comparable items of the group; two different `ids` give different bodies (APICACHE-01)
- [x] 8.7 UI check `BT/dsl-items-compare-check.mjs`: two swords, eight daggers at 1280 and 600 px, two armor pieces of one slot, the empty page, a mixed pair, the suggestion box open; shots `phase-08_compare-weapons.png`, `phase-08_compare-armor.png`, `phase-08_compare-narrow.png`
- [x] 8.8 Wording S5 shown to the owner and approved (recorded)
- [x] 8.9 Docs and indexes: `.annotated` for `W/Views/Items/`, `D/Calculators/`, `W/wwwroot/js/items/`; the sitemap doc `docs/site-seo/sitemap-and-seo.md` recorded as "checked, still accurate" with the new page count, or updated if it lists page counts

Sign-off
- [x] 8.S Exit gate verified and recorded in test-results.md (date): build · all tests incl. sitemap tests · coverage of the new code · API and UI checks done · wording approved · doc-impact check 0 unresolved · After diagram of W3 (page half) matches

State on exit: the compare page works by link and by name; the item list has no checkboxes yet.

### [x] Phase 9 — Pick items for the comparison from the item list (point 7)
Goal:        the item list lets a player tick items and open the comparison; selections survive re-rendering.
Depends on:  Phase 8
Workflow:    W3

Work
- [x] 9.1 `W/Views/Items/_ItemGroupTable.cshtml:128`: a checkbox in the name cell for items with a group key, with `data-hash` and `data-compare-group`; `ItemsController.cs:212` `TableLayout = 5`
- [x] 9.2 `W/wwwroot/js/items/compare.js`: selection by hash (max 8, one group; boxes of other groups and a ninth are disabled with the S4 tooltip), a bar with count, Compare (to `/items/compare?ids=...`) and Clear; every box of a hash stays in step (E13)
- [x] 9.3 `W/wwwroot/js/items/all_items.js:126-131` and `filters.js` (after results are shown): ask `ItemCompare` to re-tick boxes; `W/Views/Items/AllItems.cshtml:55,144`: the bar and the `compare.js` include
- [x] 9.4 Tests: `S/compare.test.mjs`: limit, group lock, same hash in two places, re-injection, clear (E13); `S/all-items.test.mjs`: inject calls the hook; `T/ItemPagesTests.cs`: layout 5 hash differs from layout 4 (APICACHE-02)
- [x] 9.5 UI check (extend `BT/dsl-items-compare-check.mjs`): tick items in a group and in search results, the Compare button opens the page with those items, "Refresh item data" keeps the selection, a page opened with tables cached under layout 4 shows the checkboxes; the offline export page (`OfflineController.cs:61`) is opened as the snapshot and the result recorded (E19); shots `phase-09_list-checkboxes.png`, `phase-09_bar.png`
- [x] 9.6 Wording S4 shown to the owner and approved (recorded)
- [x] 9.7 Docs and indexes: `.annotated` for `W/Views/Items/`, `W/wwwroot/js/items/`

Sign-off
- [x] 9.S Exit gate verified and recorded in test-results.md (date): build · all tests incl. script tests · UI check done · wording approved · doc-impact check 0 unresolved · After diagram of W3 matches

State on exit: point 7 works end to end.

### [x] Phase 10 — Adopt the chosen filter layout (point 5, step two)
Goal:        the filter panel has the one layout the owner picked, and the experiment code is gone.
Depends on:  Phase 5 and the owner's choice (deferred until the owner has used the layouts)

Work
- [x] 10.1 the owner picked L3 (2026-12-01, A4)
- [x] 10.2 `W/Views/Items/_Filters.cshtml`: rewrite to the chosen layout; section titles and any text are shown to the owner first (PUBPAGE-01); field ids unchanged
- [x] 10.3 `site.css`: the chosen layout's rules with the `filter-` prefix, replacing unused ones
- [x] 10.4 Delete `W/wwwroot/js/items/local/`, the include block of 5.2 and the csproj lines of 5.3; keep the generalised `hasLocalScripts` and its test
- [x] 10.5 Tests: update `S/filters.test.mjs` for the new markup (every id once, Enter, Clear, URL-restored expansion: E17); delete `S/filter-layouts.test.mjs`; `node S/verify-prod-output.mjs` passes
- [x] 10.6 UI check: the chosen layout with and without values at 1280 and 600 px and with a saved query string; shots `phase-10_layout.png`
- [x] 10.7 Docs and indexes: `.annotated` for `W/Views/Items/`, `W/wwwroot/js/items/`; `Server/Docs/WebDeploy.md` line from 5.9 removed

Sign-off
- [x] 10.S Exit gate verified and recorded in test-results.md (date): build · all tests · UI check done · wording approved · doc-impact check 0 unresolved · After diagram of W1 matches the final layout

State on exit: one layout, no local-only code left.

### [x] Phase 12 — Show the chance of a double mana gain (added by A4; built before Phase 11)
Goal:        the simulator's mana estimate is followed by how often a level-up was double (2x the usual or more) for this class, for men and for women, with how many level-ups that is out of.
Depends on:  Phase 2 (the study) and Phase 7 (the mana endpoint and panel)
Workflow:    W2, W4

Work
- [x] 12.1 the owner chose: both sources, shown apart (2026-12-01)
- [x] 12.2 `M/mana_double.mjs`: `--json <file>` writes the cells (class, band, sex, source, level-ups, doubles, the usual gain) with counts only; `M/double_gain_codegen.mjs` turns that file into `D/Generated/ClassDoubleGainData.Generated.cs` (a static table, as `ClassManaData.Generated.cs` is made by `mana_codegen.mjs`); the generated file holds no name and no log text
- [x] 12.3 `D/Calculators/DoubleGain.cs`: for a class, the levels of a stage and a sex, the sum of level-ups and doubles over the bands that stage covers; null when there is no data for that class; `TooFew` under 30 level-ups
- [x] 12.4 `W/Controllers/LibraryController.cs` mana endpoint: a `double_gain` block in the answer (factor, and for each sex the level-ups, the doubles and whether it is too few, per source if 12.1 says so); absent when there is no data
- [x] 12.5 `W/wwwroot/js/library/character-creation-simulator.js`: one line under the mana estimate, written with `text` (exact wording shown to the owner first as S8); `W/wwwroot/css/site.css`: nothing unless the line needs a style
- [x] 12.6 Tests: `M/mana_double.test.mjs` (the json cells hold counts only and no name; the codegen output has no name), `T/DoubleGainTests.cs` (sums over bands, a stage that covers two bands, a reclass stage that starts above level 14, no data = null, 29 and 30 level-ups either side of "too few", a class with data for men only), `T/SimulatorEndpointTests.cs` (the block is there for Mage, absent for a class with no data, women's cell too few), `S/character-creation-simulator.test.mjs` (the line text for men only, for both, with a too-few mark, and none)
- [x] 12.7 UI check: `BT/dsl-simulator-check.mjs` Mage (men 14.8% in 25-51) and a class with no data; shot `phase-12_double-gain.png`
- [x] 12.8 Wording S8 shown to the owner (text and the shot) and approved
- [x] 12.9 Docs and indexes: `M/README.md` (how to regenerate), `docs/character-simulator/hp-mana-estimates.md` is Phase 11 (named there), `.annotated` for `D/Calculators/`, `D/Generated/` if it has one, `W/Controllers/`, `W/wwwroot/js/library/`

Sign-off
- [x] 12.S Exit gate verified and recorded in test-results.md (date): build · all tests of both projects and the script tests · coverage of the new code · API and UI checks done · wording approved · doc-impact check 0 unresolved · the After diagrams of W2 and W4 match

State on exit: the simulator shows the chance of a double gain where the logs have data.

### [ ] Phase 11 — Final checks, documentation and showcase
Goal:        every touched project is green with coverage, documentation is complete, and the final screenshots are saved.
Depends on:  Phases 2 to 10 and 12
Workflow:    W1, W2, W3, W4 (final comparison with the built behaviour)

Work
- [x] 11.1 Full runs: `dotnet build` · `Server.Dsl.Tests` and `Server.Jobs.Tests` with coverage · `node --test S/*.test.mjs` and `M/mana_double.test.mjs` · `verify-prod-output.mjs` · `archive-mcp test`; record counts and coverage of the new code
- [x] 11.2 `docs/items/item-search-and-compare.md` (new: the fields, sort, category, the compare page and its ids, selection, caching and `TableLayout`, the After diagrams of W1 and W3) and `docs/character-simulator/hp-mana-estimates.md` (new: stages, typed averages, the odd level, the API parameters, the After diagram of W2); update `docs/items/item-data-pipeline.md:194-199`; `M/README.md` if Phase 2 left anything
- [x] 11.3 End-user text: the approved hints of S1 to S6 are the only end-user documentation (owner's choice: short on-page hints); record that no separate help page exists or is added
- [x] 11.4 `W/wwwroot/llms.txt:27` (compare page) and `shattered-archive-library.md` (`## Item search`: the new field names, `SortBy`, the compare page)
- [x] 11.5 `.annotated` / `.ai-context` of every touched folder up to date
- [x] 11.6 `node C:/Projects/ShatteredArchive/scripts/check-doc-impact.mjs <item folder> C:/Projects/DSL` reports 0 unresolved; each hit updated or recorded as "checked, still accurate"
- [x] 11.7 Showcase through `saveShowcase`, copied to `screenshots/showcase/`: `showcase_01_category-and-highest-roll.png`, `showcase_02_filters.png`, `showcase_03_simulator-stages.png`, `showcase_04_compare.png`
- [x] 11.8 All six wording rows S1 to S6 are marked approved in this plan
- [ ] 11.9 deferred: after `deploy-local.ps1` the owner tests each of the seven points on the local site; waits on the owner

Sign-off
- [x] 11.S Exit gate verified and recorded in test-results.md (date): build · all tests · coverage · API and UI checks done · doc-impact 0 unresolved · every After diagram matches the built behaviour

State on exit: ready for the owner's sign-off.

### [x] Phase 13 — The compare name box finds a whole group (found by the owner while testing; added by A6, reworked by A7)
Goal:        typing a weapon type, a worn slot or an armor type in the compare name box lists every item of it, not 20 of those that happen to have the word in their name, and says when there are more than are shown.
Depends on:  Phase 8 (the suggestions) and Phase 9
Workflow:    W3

Work
- [x] 13.1 `D/Calculators/ItemComparison.cs`: `SuggestionLimit` (400) and `MatchesKind(item, text)`: the text is part of the item's slot, weapon type or armor type, or a game word for the slot (`torso` = body), ignoring case; `GroupKey` is now the slot first (A7)
- [x] 13.2 `W/Controllers/ItemsController.cs` `Suggest`: an item is suggested when its name or keywords match as before, or `MatchesKind`; still only comparable items, still only the group of the items already shown; up to `SuggestionLimit`, in level then name order; the answer is `{ total, items }` so the page can say how many there are
- [x] 13.3 `W/wwwroot/js/items/compare.js`: read the new answer; when `total` is more than the items shown, the status line says how many are shown of how many and to type more (S9); nothing in the list changes otherwise
- [x] 13.4 Tests: `T/ItemComparisonTests.cs` (the match on weapon type, slot and armor type; case; a part of the word; no match on an unrelated word) and `T/ItemComparePageTests.cs` (E22: "axe" finds an axe whose name has no such word; "head" finds the head slot; an armor type finds that armor; E23: more than the limit gives the limit and the true total, and an exact count gives no note; E24: with items already shown only their group is suggested; text under 2 characters none), `S/compare.test.mjs` (the status line with and without a truncation; the old answer shape is not assumed; the disabled-box reason `Different slot`)
- [x] 13.5 API check: `/items/compare/suggest?q=axe` returns every item of weapon type axe (144 in the data) and the total; `q=hatchet` is found by name; `q=head` lists head slot items capped with the true total; with `group=weapon:axe` only axes
- [x] 13.6 UI check `BT/dsl-items-compare-check.mjs`: on the empty compare page type `axe`: the list holds all 144 axes of the data (scrollable, its last entry reachable) and no status note; type `wield` (cut at 400, A7): 400 shown and the note with the true total; `torso`, `head`, `legs`, `feet` and every weapon type list in full; with a sword on the page armor is not offered; choosing one adds it; shots `phase-13_suggest-axe.png`, `phase-13_suggest-wield-cut.png`, `phase-13_compare-sword-dagger.png`
- [x] 13.7 Wording S9 (the status line) and the amended S4 and S5 strings shown to the owner and approved
- [x] 13.8 Docs and indexes: `docs/items/item-search-and-compare.md` (what the box matches, the limit and the note), `.annotated` for `W/Controllers/`, `W/wwwroot/js/items/`, `D/Calculators/`; `llms.txt` line for the compare page (slot, not weapon type)

Sign-off
- [x] 13.S Exit gate verified and recorded in test-results.md (2026-12-01): build · all tests of both projects and the script tests · coverage of the new code · API and UI checks done · wording approved · doc-impact check 0 unresolved · the After diagram of W3 still matches

State on exit: typing a weapon type, slot or armor type lists the whole group; items are compared by slot.

## Risks and rollback

- The DSL tree already holds the 2026-11-30 item's uncommitted changes in the same files: the owner commits that work first, or this work builds on it; rolling back a phase of this plan must not use a whole-file revert of those files.
- Phase 7 changes class page and race page numbers where a base class's Con cap differs from its reclass class's (E10); the test names the pairs and test-results.md lists the changed figures for the owner.
- A calculator parameter name is a contract for `archive-mcp`: new parameters are optional and old calls return the old shape (E9); rollback is removing the new parameters.
- `TableLayout` bumps make every returning visitor re-download the item tables once.
- The local layout script is removed in Phase 10; if the owner never picks, Phase 5's code stays local-only and out of production by the csproj and the guard.
- Rollback of any phase: the phase touches only the files in its Edit-map rows; revert those files; no data format or stored file changes (the item data is untouched).

## Plan amendments

(entries below; the owner's decision on what the simulator shows after the double-gain results will be the next free number)

- **A1 (2026-12-01, Phase 3, minor).** Original plan: Phase 3 edits `FilterViewModel.cs` only for the three new properties. Found by the real API check: `Config` (non-nullable) is reported as required by the model binder on every request, so the new 400 check refused every search, valid ones too (the unit test set the error by hand and missed it). Change: `Config` gets `[BindNever]` and `[ValidateNever]`, with a reflection test that pins both. Same file, no contract change; the edge-case table is unchanged (FILTER-02 is now proven end to end by the API check). Wider impact: the legacy POST `/items/filter` binds the same model and ignores ModelState, so it is not affected.

- **A2 (2026-12-01, Phase 7, minor, deviations from the Phase 7 steps).** (1) The changed endpoints keep their plain-text 400 bodies instead of the `{ error }` object that `csharp.md` names for new endpoints: the page shows `xhr.responseText` and the same endpoints already answered plain text for the reclass messages; one body style per endpoint family. (2) 7.2 and 7.3 say a reclass class with no level "is answered through `ClassEstimator.Estimate`"; the endpoint instead calls the same calculators directly (a named or fixed base gives the same reclass block as an explicit level; only the spread across several bases and nothing chosen takes the `ClassEstimator` path for mana, and the hit point spread is a min and max over the per-base results). Reason: the page needs the reclass block and the typed stages, which `ClassEstimator` does not return; the numbers are identical (tests compare the implicit and the explicit level). (3) A typed average with an any-class reclass and no base class named is a 400 for both hit points and mana (a spread cannot carry a typed stage); not in the plan text, needed to keep STAGED-01. (4) The summary text 'no range published' and the load-failure text 'Error loading the race and class' (the old text, 'Error posting damage calculator data', named the wrong tool and was never shown because `.val()` does nothing on the `<pre>`) were added to wording S6 and approved. Wider impact: `archive-mcp` calls with only class and level still get the same keys (suite green).

- **A3 (2026-12-01, Phase 8, minor, found by the real API and browser checks).** (1) `Compare(string? ids = null)` and `Suggest(string? q = null, string? group = null)` return `JsonResult` for the suggestions: the sitemap scan lists a page only when every parameter has a default and leaves out JSON only by a `JsonResult` return type (read in `SitemapService.cs:535-560`); without both the empty compare page would not have been listed and the suggestions would have been. The sitemap test proves it with the real methods. (2) `site.css` gets `overflow: visible` on `.item-compare-table`: the site sets `overflow: hidden` on every table, which made the table, not the scrolling box, the container of the sticky label column (found at 600 px: the labels left the screen). (3) The `Compare` page model is built by a public static `ItemsController.BuildCompare` so tests reach it without a request (the same seam `ApplyFilters` uses). (4) `PageDescription.CompareTitle` was added next to `ForCompare`. (5) The server leaves a zero out of its JSON, so a level 0 item has no `level` field: `compare.js` shows it as level 0. (6) Wording additions approved with S5: the row label 'Magic', the 'Best' tooltip, 'Suggestions are not available.'. (7) **A consequence of the owner's rule "same weapon type or slot" to be aware of:** items in the `held` slot (food, potions, staves, light sources, 1,834 items) are comparable with each other, so `/items/compare/suggest?q=bread` finds 6 items; the rows that apply to them are the general ones only. Not changed: it is what the rule says. The site is also 8 px wider than a 600 px screen on every page, an existing layout fact the check now allows for.

- **A4 (2026-12-01, owner's decisions, approved by the user).** (1) The filter layout kept is **L3 "Pick a category first"** (answers 5.8 and 10.1): Phase 10 builds it into `_Filters.cshtml` as plain markup with a small chip script in `filters.js`, drops the name box repeated under each category header and the category accordion that only the old layout used, and removes the experiment. Because `scanLocalScripts` would then require a file that no longer exists, its required list is emptied and its tests pass their own list (`scanLocalScripts(dir, required)`). (2) What the simulator shows after the double-gain study (answers 2.7): **"Show the chance"**: next to the mana estimate, how often a level-up was double (2x the usual or more) with the sample sizes. This is **a new Phase 12**, built before Phase 11 (the final phase, whose dependencies now include it); its wording is shown to the owner before it ships (PUBPAGE-01) and which women's data counts is asked at its start. Edge-case rows for it: E21 below.

- **A5 (2026-12-01, Phase 11, minor).** (1) Two more showcase shots than the plan listed: `showcase_03_pick-items` (the picking of items from the list, the bar) and `showcase_06_double-gain` (Phase 12), next to the four planned (`01` category and highest roll, `02` filters, `04` compare, `05` simulator stages). (2) The public agent files (`llms.txt` and the agent skill file) were changed only with the owner's yes to the exact lines (PUBPAGE-01). (3) The DSL repo has no `docs/{service}/.ai-context` convention for `docs/items` or `docs/character-simulator`: no index file was added there. (4) `11.9` is the owner's own testing and sign-off and stays open until then.

- **A6 (2026-12-01, found by the owner at sign-off testing; a new Phase 13).** The owner: searching "axe" in the compare name box does not return all axes, so comparing means typing a lot; "axe is just an example". Checked against the data (local site, 2026-12-01): 144 items are of weapon type axe; the suggestions returned 20, and the box matched only the item's name or keywords, so 15 axes without the word in their name (a hatchet, a Skullcrusher) could never be found while polearms with "axe" in their name were offered. Cause: Phase 8 matched names and keywords only (the item search's own rule) and capped at 20 without saying so. Not caught by the plan's edge cases: E11 to E14 covered ids, limits of 8 and selection, not what a person types into the box. Fix: Phase 13. New edge-case rows E22 to E24 below.

- **A7 (2026-12-01, owner's decisions while testing Phase 13, approved by the user).** The owner, on seeing Phase 13: "It looks like polearm may not even return any data at all?" and "items should be allowed by slot, not just weapon type - e.g. wield, body, torso, etc". Checked: polearm did return data, but 29 of the 114 polearms (the ones with "polearm" in the name or keywords), the same fault as A6. Decisions: (1) **items are compared by slot**, not by weapon type: `ItemComparison.GroupKey` is `slot:<slot>` first and `weapon:<type>` only for an item with no slot, so a sword, an axe and a dagger are one comparison (all are wielded); this supersedes the scope answer "same weapon type or slot" (answers 5.x) and the A3 note (7). A helm and a sword are still not compared (counted as not compared). (2) The name box also matches the slot, with `torso` as the game's word for the body slot (`SlotAliases`). (3) `SuggestionLimit` is 400, not 200, so every weapon type (the largest is sword, 238) and the head, legs and feet slots list in full; the body, wield and held slots are cut and say so. (4) The owner called the first wording of the cut note and the disabled-box reason "way too wordy"; the short wordings S4, S5 and S9 above were chosen ("Short with a hint"). Wider impact: the page text, `llms.txt` and the developer doc no longer say "weapon type"; the compare table for mixed weapons shows both items' dice and damage rows (tested). Not caught by the plan: the catalog has no classifier for a name-only, capped suggestion list that silently omits a kind (proposed to the owner at the end of this phase).

## Progress log

- 2026-12-01: plan written against f1ccd33 and DSL d0bcb2439 plus working tree; standards decided (JS library scripts, DSL analysis scripts, CSS); classifiers STAGED-01, APICACHE-02, FILTER-01, FILTER-02 added with the owner's yes.
- 2026-12-01: implementation started: item moved to active; Phase 1 done (baseline green: Server.Dsl.Tests 1235, Server.Jobs.Tests 132, script tests 61, archive-mcp 635).
- 2026-12-01: Phase 2 done except 2.7 (the owner decides what the simulator shows): 814 level-ups, 33 a woman's; female attempts log shows 26%/10%/30% double rates against male 5.5%/5.3%/14.8%, every female cell under 30 samples, so suggestive not settled. mana_rows now skips and counts sex changes (5).
- 2026-12-01: Phase 3 done: highest roll bounds, Material, SortBy and number checks on /items/search; amendment A1 (Config BindNever and ValidateNever, found by the API check). Server.Dsl.Tests 1290 pass.
- 2026-12-01: Phase 4 done: Category column, highest roll fields, Sort by, number refusal shown in the notice, TableLayout 4. Owner approved wording S1-S3. Server.Dsl.Tests 1291, script tests 70.
- 2026-12-01: Phase 5 done except 5.8 (the owner picks a layout): local-only layout switcher L1-L4, kept out of production by csproj and verify-prod-output (both shapes built, OK). Browser check 33/33. Script tests 84.
- 2026-12-01: Phase 6 done: staged HP and mana calculators (own Con bonus per stage, typed averages, odd reclass level pinned), ClassEstimator gives the base class its own Con bonus. Server.Dsl.Tests 1313.
- 2026-12-01: Phase 7 done: stage-aware HP and mana endpoints, two-stage simulator page with typed averages, odd reclass level, no totals without level and base, page-level error box. Amendment A2. Owner approved wording S6. Server.Dsl.Tests 1346, script tests 95, archive-mcp 635.
- 2026-12-01: Phase 8 done: /items/compare page with the best marks, name box suggestions, listed once in the sitemap. Amendment A3. Owner approved wording S5. Server.Dsl.Tests 1382, script tests 108, browser check 21/21.
- 2026-12-01: Phase 9 done: compare boxes in the item tables, the bar, selection by hash kept across re-rendering, TableLayout 5. Owner approved wording S4. Server.Dsl.Tests 1383, script tests 122.
- 2026-12-01: Owner decisions (A4): filter layout L3 chosen (Phase 10 can proceed); double gains: show the chance (new Phase 12).
- 2026-12-01: Phase 10 done: layout L3 built into the filter panel, the experiment removed, the guard keeps any js/<area>/local folder out of production. Owner approved wording S7. Server.Dsl.Tests 1383, script tests 117.
- 2026-12-01: Phase 12 done: the simulator shows how often a mana gain was double (men, women from the game logs, women from the attempts log apart), per stage. Owner approved wording S8. Server.Dsl.Tests 1401, script tests 123, study tests 17.
- 2026-12-01: Phase 11 done except 11.9 (the owner tests and signs off): full runs green (Server.Dsl.Tests 1401, Jobs 132, script tests 123, study tests 17, archive-mcp 635, production guard OK), developer docs written, six showcase shots, doc impact resolved. Amendment A5.
- 2026-12-01: Owner found at sign-off testing: the compare name box does not list a whole group (axe: 20 of 144, name and keyword match only). Amendment A6, new Phase 13.
- 2026-12-01: Phase 13 done: the name box lists a whole kind (weapon type, slot, armor type, torso = body), up to 400 with the true total said; items are compared by slot (A7); short wordings S4, S5, S9 approved. Server.Dsl.Tests 1427, Jobs 132, script tests 128, study tests 17, production guard OK, four browser checks pass, doc impact 0 unresolved.
- 2026-12-01: classifier FILTER-03 (a suggestion box that matches only a name and cuts its list without saying so) proposed and added to docs/standards/edge-cases/search-filters.md with the owner's yes; sign-off asked again: "Not testing yet".

## Plan sign-off
- [ ] Every phase above is ticked (work, sign-off and heading boxes)
- [ ] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved
- [ ] The After diagrams are in the developer doc(s) (docs/items, docs/character-simulator) and match the built behaviour
- [ ] Owner sign-off recorded: Signed off by the user on <yyyy-mm-dd>
