# Scope: capture everything the new DSL item search offers and rework the item workflow

Item: item.md · Type: proposal · Scoped against: ShatteredArchive `feature/2026-11-29_Autopilot-work` @ f1ccd33,
DSL `main` @ d0bcb2439 (the code this work changes is in DSL) · Date: 2026-11-30
Data classification of this work: personal (rules: docs/standards/data-classification.md, **DRAFT**)

All paths below are in the DSL repo (`C:/Projects/DSL`) unless another repo is named.

## What the work is

Compare the DSL website's new item search with what the adhoc C# job fetches, then update the job to capture and parse
everything the site now offers, above all the item **keywords**. With that data available, review the amendment,
deduplication and whole item workflow.

## What the new search offers

Checked by fetching the live site on 2026-11-30.

### Columns, against what the job keeps today

| New column | Today | Notes |
|---|---|---|
| Name, with `keywords: ...` under it | name only | **Keywords are not captured.** Both are in one cell, split by `<br>` |
| Level | kept | header carries a sort arrow (`Level ▲`) |
| Objtype | kept as `Item Type` | header renamed |
| Armor p/b/s/e | kept | `///` for items with no armor values |
| Avg Dam | kept | |
| Dam Type | kept (from category pages) | |
| Weapon Class | kept (from category pages) | header was `Weapon Type` |
| Weight | **not captured** | `N lb`, whole pounds. A `weight` field exists, filled only by manual and identify data |
| Area Found | kept | |
| Extra Flags | kept | **markup changed:** one `<span>` per flag or bonus, no separator, no `\|` grouping |
| Spell Level, Spell Affect, Spell Affect2, Spell Affect3 | partly | headers renamed from `Spell 1..3` |
| Food Hunger | **not captured** | the old `food.asp` already shows `Hunger Value`, which is also ignored |
| Drink Liquid, Drink Food, Drink Thirst, Drink Drunk | **not captured** | not mentioned by the owner; thirst can be negative |

### How the search behaves

- URL: `Equipment/items.asp` (GET) with `type`, `class`, `material`, `slot`, `other`, `dtype`, `flag`, `stat`,
  `minlvl`, `maxlvl`, `keyword`, `searched=1`. The keyword box searches names and keywords.
- An empty search over the default level range is refused ("No filters were selected").
- A single level (`type=all&minlvl=N&maxlvl=N`) is accepted. **Requesting levels 1 to 51 one at a time returned 6,569
  rows, the same set as sweeping by type**, with a Weight value on every row. Today's job makes 676 keyword requests
  plus category, damage-type, flag and stat pages.
- **The columns shown depend on the result set.** Armor-only and other-only results have no Weight column, so which
  query is used decides which fields arrive.
- **Level 0 items are never returned.** `minlvl=0`, blank and `-1` all behave as 1.
- Some broad queries return HTTP 500 (`type=other` over levels 1-51, `keyword=a`).
- The first table on the page is the filter form, not the results.
- Cells contain HTML entities (for example quoted item names). The page declares `windows-1252`.
- One new bonus label, `+N% Spell Dmg (casters)`, does not match the pattern that derives `affects`
  (`Server/Server.Dsl/Models/DslItem.cs:51`). Apart from it and an empty `None` bonus entry, the flag labels already
  occur in the published data.

### Coverage against current data

| Measure | Count |
|---|---|
| Rows from the new per-level sweep (levels 1-51) | 6,569 |
| Rows with keywords | 6,569 (1 to 10 words; punctuation seen: `'` `_` `-`) |
| Last job output (2026-11-18) | 8,684 |
| ... of which have no name+level in the new search | 2,001, all level 0 |
| Published `items.json` rows | 16,942 |
| ... matched by name and level to a new row (leading article ignored) | 6,180 |
| ... level 0, so unreachable by the new search | 6,700 |
| ... level above 0 with no match | 4,062 (cause not determined; only 100 of them match by name at another level) |

- The old endpoints the job reads (`keyword_items.asp`, category and stat pages) still answer, keep their old columns,
  carry level 0 items and show **no keywords**. Every item found on the checked old pages and missing from the new
  search was level 0.
- **Two-letter sweep question:** every one of the 6,569 rows has two adjacent letters in its name or keywords, so none
  of them would escape `aa`-`zz` on that ground. The sweep itself was not run against the new page. The per-level
  sweep makes it unnecessary for levels 1-51.

### Keywords also exist outside the website

- All 1,210 files in `DslScripts/data/identified_items` have an `objectName` field, which is the keyword list. The
  export reads it into `ObjectName` and drops it (`Server/Server.Jobs/Adhoc/ExportItemsAdhoc.cs:23-24`, 418-628).
- 165 of 166 identify contributions contain the game's `Object '...' is type` line, which names the keywords. The
  parser does not extract them (`ExportItemsAdhoc.cs:940-1016`).
- Cross-check: of 983 identify files matched by name and level, the site's keywords agree on 980 and weight on 983.
  Published rows that already have a weight agree with the site on 1,124 of 1,133.

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| Item fetcher: sweep, table parser | new source, new markup, new columns | change | `Server/Server.Dsl/WebProcessor/FetchEquipmentPage.cs:215-299, 967-1076` |
| Item fetcher: web amendment from category pages | which old pages are still needed | change | `FetchEquipmentPage.cs:690-965` |
| Item fetcher: dedup and area merge | merge key ignores keywords and weight | change | `FetchEquipmentPage.cs:301-688` (`SortHash` at 371) |
| Item model | keywords, hunger, drink fields; weight stops being manual-only | change | `Server/Server.Dsl/Models/DslItem.cs:91-99` |
| Job save step | row identity, display hash | change | `Server/Server.Jobs/Adhoc/FetchDslEquipmentFromWebAdhoc.cs:23-95` |
| Export: history dedup, manual overlay, identify imports | precedence between sources; excludes weight from identity today | change | `ExportItemsAdhoc.cs:155-281, 283-684, 772-938` |
| Duplicate merger and re-merge job | new fields in compatibility and gap filling | change | `Server/Server.Dsl/WebProcessor/ItemDuplicateMerger.cs:57-95, 373-430`, `RemergePublishedItems.cs` |
| Published and manual data | new fields; possible backfill | change | `Server/Server.Web.Public/wwwroot/data/items.json`, `item-manual-data.json` |
| Site item list and item view | cache version hash omits new fields; URLs use `item_hash` | change if surfaced | `Controllers/ItemsController.cs:207-223`, `Views/Items/_ItemGroupTable.cshtml`, `Views/Library/ViewItem.cshtml`, `Services/SitemapService.cs:764-780` |
| Cache, agent API, calculators | read items by hash or name | consumer | `Cache/ItemCache.cs`, `Controllers/AgentApiController.cs:211-213` |
| Shattered-AI `tools/archive-mcp` | reads `/data/items.json` for item and gear experts | consumer | `src/datasets.mjs` (`items`) |
| ShatteredArchive `apps/copilot-server` | reads `item_name` from `/data/items.json` | consumer | `src/world/lookup.ts:116-120` |

### How the workflow runs today

```mermaid
flowchart TD
    A["keyword_items.asp aa-zz, plus stat pages"] --> B["raw_items.json, cached 30 days"]
    C["category, damage-type and flag pages"] --> D["amendment: slot, weapon, armor, damage type"]
    B --> E["dedup by row hash, merge areas by SortHash"]
    D --> E
    E --> F["database upsert, key Hash.SortHash, never pruned"]
    F --> G["export: history dedup by fingerprint"]
    H["item-manual-data.json, by name"] --> G
    I["identified items and contributions"] --> G
    G --> J["ItemDuplicateMerger"]
    J --> K["items.json: site, agent API, MCP, Copilot"]
```

## Stakeholders

| Who | Why |
|---|---|
| Players using the site item pages | would see keywords, weight and food values; item page links depend on `item_hash` |
| Owner | runs the job, reviews merges and manual data, deploys production |
| MCP and agent users (`archive_search_items`, gear experts) | answers come from `items.json` |
| Copilot server | matches item names from `items.json`; keywords are what targeting uses |
| Item identification contributors | their data is a second keyword and weight source |
| DSL website | third-party; the job's request pattern is a load on it |
| Docs | no document in `DSL/docs` mentions the item data or `items.json` |

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| Public item data from the DSL site (names, keywords, stats, areas) | Public | read, write, store, publish | more fields stored and published |
| Item database rows and the job's cache files | Public | read, write | new fields |
| `items.json`, `item-manual-data.json` (tracked in git) | Public | read, write, publish | new fields |
| Identified-item files | Public | read | one more field kept, if used for keywords |
| Identify contributions (hold a character name and a free-text description) | Personal | read (already read by the export) | none intended; only item facts may be carried into published data |

## Inputs for sizing

Not sized: that is for a human.

- Repos: 2 with code changes (DSL, Shattered-AI; see Decisions), 1 input data repo (DslScripts).
- 31 C# files in `Server/` reference `DslItem` or `ItemCache` (`grep "ItemCache\.|DslItem\b" -- *.cs`).
- Fetcher 1,086 lines, export job 1,076 lines.
- New item fields: keywords, food hunger, four drink fields. Existing field with a new source: weight.
- Existing item tests: 65 `[Fact]`/`[Theory]` declarations in 6 files (`ParseEquipmentTableTests` 10,
  `ItemDuplicateMergerTests` 33, `FindEquipmentListMatchTests` 4, `DamageTypeReconcilerTests` 10,
  `DslItemAffectsTests` 6, `LiveSiteRegressionTests` 2). No test calls the sweep, the web dedup or the export.
- Saved equipment page fixtures are all in the old layout; none has the new search layout.
- A data backfill of published rows is implied.
- Developer docs for the item workflow: none found.
- Deploy: `Server.Web.Public` (data and any page changes); `Server.Jobs` runs locally.

## Dependencies and order

- Row identity and merge rules need settling before the job writes new rows to the database (see the first risk).
- The parser needs saved fixtures of the new layout before it can be tested.
- Consumers can use keywords only after `items.json` carries them.
- Outside this repo: the DSL site's markup and behaviour, which just changed and can change again.

## Risks and unknowns

1. **A plain re-run on the new pages would duplicate the catalogue and change item URLs.** `item_hash` is a hash of the
   whole scraped row (`FetchEquipmentPage.cs:1040-1044`), so new columns give new hashes. It also varies with the
   columns a given query shows. The database is upsert-only, and the export's fingerprint includes the flag set, which
   the new search lists more fully, so old and new rows would not fold together (`ExportItemsAdhoc.cs:333-352`).
2. **Pointing the current parser at the new page would fail quietly:** it reads the first table (the filter form), would
   put keywords into the name, would run flags together, and would not find `Level`, `Item Type` or `Spell 1..3`.
3. **Failed pages are silent.** Fetch errors are caught and return no rows (`FetchEquipmentPage.cs:976-980, 1071-1075`),
   so an HTTP 500 just reduces coverage.
4. **The job's 30-day caches** would return the old sweep unless bypassed (`FetchEquipmentPage.cs:227-239, 702-715`).
5. **Keywords are not one per name.** 108 names have different keywords on different rows; the area merge would join 28
   groups whose keywords differ and 31 whose weight differs; 78 published rows match more than one keyword set. The
   manual overlay and identify imports match **by name** only.
6. **Defects seen in the existing code** (read, and counted in the last job output; not run):
   - Category-page-only items get no `Hash` or `SortHash`, so the job never saves them
     (`FetchEquipmentPage.cs:631-660`, `FetchDslEquipmentFromWebAdhoc.cs:74-78`): 780 rows. All of them already have
     a published row with the same name and level.
   - `damage_max` is computed as dice count squared for category-page rows (`FetchEquipmentPage.cs:894`): 52 wrong
     rows in the job output, none in the published file.
   - The display hash writes `internal_type` from `ItemType` (`FetchDslEquipmentFromWebAdhoc.cs:47`).
   - HTML entities are not decoded by the scraper; the merger decodes them later because decoding at the source would
     change every affected row hash (`ItemDuplicateMerger.cs:218-222`).
   - The "add weight" link on the item list only writes to the browser console (`wwwroot/js/items/all_items.js:12-14`).

**Unknown:**
- Why 4,062 published rows above level 0 have no match (removed from the site, crafted, imported, or renamed).
- Whether any page shows keywords for level 0 items. None of those checked does.
- Whether spell, hunger or drink columns can be hidden by some result sets in the way Weight is.
- What triggers the HTTP 500s (response size is a guess), and whether the site limits request rates.
- Whether `Server/Server.Web.Public` code beyond the files listed reads item flags in a form the new labels would break.
- Consumers outside the repos searched.

## Out of scope

The item does not ask for: the list categories, filters or comparison tool
(`ShatteredArchive/.ai-plans/proposed/2026-11-18_csharp-items-simulator-and-comparison`), changes to other site data
fetch jobs, game-client or mobile changes, or a production deploy.

## Decisions

Answered by the owner, 2026-11-30:

| # | Question | Decision | What it brings into scope |
|---|---|---|---|
| 1 | Existing records, now that rows would hash differently | **Merge into existing records** | a rule that matches new rows to existing records; `item_hash`, item links and history are kept; unmatched records stay as they are |
| 2 | Level 0 items and missing keywords | **Keep the old pages for level 0, and fill keywords from identify data** wherever the site has none | both sources stay; identified-item files and contributions become a keyword source |
| 3 | How far keywords, weight, food and drink are surfaced | **Everywhere** | `items.json`, site item pages and search, agent API, Shattered-AI archive-mcp, Copilot server lookups |
| 4 | The defects in risk 6 | **Fix in this item** | the listed defects are part of the work |

Decision 5 (site against manual values) was answered during planning, below.

## Findings and decisions added during planning (2026-11-30)

- **The 4,062 unmatched rows are mostly explained.** 3,448 of them have a keyword list as their name (the area agrees in
  3,447, dice in 598 of 598) and their real item is also published: they are duplicates in the live file. 614 remain
  unexplained, mostly furniture, containers, fountains and trees. Decision: **fold** each into its real item and keep the
  old `item_hash` as an alias.
- **The material indicator icon** summarises the result set: it appears for `cloth_armor` to `plate_armor` and weapon
  classes. Single searches for a clothing, jewelry, generic armor and treasure item showed no icon. It is the armor type
  (`armor_type`), not the object material. Decision: defer to an end phase that brings concrete examples.
- **Filters narrow ambiguity in bulk.** The `material` filter equals `Objtype`; the `slot` filter (14 values) resolves 865
  of 11,360 rows without a slot and 47 of 65 `accessory` rows, and disagrees with about 104 published slots.
- **Level 0:** `minlvl=0&maxlvl=0` returns "Lvl 1-1". Account for it now; pick level 0 up if the site starts serving it.
- **Precedence** (decision 5): the site wins where it lists a value; manual data fills gaps; disagreements are listed. The
  site value applies at once and a reject restores the previous value; ambiguous cases change nothing until approved.
- **Copilot:** an end phase captures a separate work item for a Copilot use of keywords.
- **User documentation** goes on the item list page.

With decision 3, Shattered-AI `tools/archive-mcp` is changed, not only a consumer, so the code repos changed are two
(DSL, Shattered-AI). ShatteredArchive `apps/copilot-server` gets its own work item (see Findings). With decision 2, the keyword data in
identify contributions is read alongside a character name: only item facts may be carried into published data.
