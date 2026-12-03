# Scope: C# web service — item list categories, item search filters, character simulator and an item comparison tool

Item: item.md · Type: proposal · Scoped against: ShatteredArchive `feature/2026-11-29_Autopilot-work` @ f1ccd33,
DSL `main` @ d0bcb2439 **plus its uncommitted working tree** (the code this work changes is in DSL) · Date: 2026-12-01
Data classification of this work: personal (rules: docs/standards/data-classification.md, **DRAFT**)

All paths below are in the DSL repo (`C:/Projects/DSL`) unless another repo is named. `Web/` stands for
`Server/Server.Web.Public/`. Everything here was read from code and data; no page was opened in a browser.

## What the work is

Seven changes the owner listed for the Archive site. Three are on the item pages (show each item's category, rework the
search filters, search weapons by top damage), three are in the character simulator (reclassing, manual HP and mana,
mage double gains), and one is a new item comparison tool. The owner's answers under "Decisions" refine points 2, 3, 4, 6
and 7 and add the `Material` filter.

## Current state, point by point

| # | Asked | What the code does today |
|---|---|---|
| 1 | Show the item category | The result table has an `Item Type` column but none for weapon type or armor type (`Web/Views/Items/_ItemGroupTable.cshtml:64-78`; both exist only as `data-` attributes, `:109-110`). All 1,647 items with a weapon type have an item type of `weapon`, `ranged` or `ranged_weapon`, so a sword and an axe look the same there. The all-items page gets its group name from `ResolveGroupHeader` (`Web/Controllers/ItemsController.cs:292-315`); search results are one table with no group (`:98-108`) |
| 2 | Reclassing | Already modelled for HP and mana: reclass level at least 10, HP, mana and level halved with integer division, suggestions 11 and 51, default 51 for a class with one fixed base (`Web/wwwroot/js/library/character-creation-simulator.js:229-236`, `Web/Controllers/LibraryController.cs:942-958`, `Server/Server.Dsl/Calculators/HitPointCalculator.cs:105-126`, `ManaCalculator.cs:108-122`). The creation-point and ability picker part of the page has no reclass input. The simulator files were last committed 2026-10-25, before the item was captured |
| 3 | Set assumed HP / MP by hand | No field takes an HP or mana value. Editable: sex, two merits, target level, flat Con bonus per level, reclass level, base class (`character-creation-simulator.js:224-258`). Mana comes only from measured log bands: 9 of 50 classes have any (`Server/Server.Dsl/Generated/ClassManaData.Generated.cs`). A class with no published HP range (1 of 50) gets no HP **or** mana panel (`:217-219`) |
| 4 | Mage double gains | Not modelled. See "Evidence for point 4" |
| 5 | Rework the filters | One `Filters` toggle holding three collapsed categories: Equipment (Weapons, Armor), Consumables, Misc (`Web/Views/Items/_Filters.cshtml:76-274`). 21 fields on screen; Misc holds 11 of them, including level range, affects and flags, which apply to weapons and armor too. A name box is repeated under every category |
| 6 | Maximum hit dice | Only `Min Hit Dice` exists. It compares `damage_min` (`Server/Server.Dsl/Cache/ItemCache.cs:140-152`), which equals the number of dice for all 1,659 items with dice (`3d9` gives 3). There is no maximum for average damage either |
| 7 | Item comparison | No such page. Nearest: the damage calculator and damage matchup pages (`Web/Controllers/LibraryController.cs:1241-1256`) and armor multipliers by type and slot (`Server/Server.Dsl/Calculators/ArmorCalculators.cs`) |

### Point 2: where one class's figures are applied to the other

The owner's rule (D1): base-class gains and reclass gains differ, one must not be projected onto the other, and both the
base class and the reclass level matter. The class HP ranges and mana bands are already kept separate. Two places are not:

- **The flat Con bonus.** It is estimated from the selected (reclass) class's primary and secondary attributes only
  (`LibraryController.cs:814-842`, `ClassEstimator.cs:27-35`) and applied to the base-class levels as well
  (`HitPointCalculator.cs:116,122`). The Con ceiling it comes from depends on the class.
- **A blank reclass level** computes every level-up at the reclass's range (`character-creation-simulator.js:318-322`).
  Clan and special classes with no fixed base start blank (`:235-236`).

Also: the mana band list under the result shows only the selected class's bands, not the base class's (`:294-297`).
Whether these are what the owner saw was not confirmed with a case.

### Found while scoping, not in the item

- **The `Material` filter does nothing.** The field is on the page and sent by the script (`filters.js:28`), and the view
  model has it (`Web/Models/PageViewModels/Items/FilterViewModel.cs:29`), but `ApplyFilters` never reads it
  (`ItemsController.cs:113-188`). By reading the code, a search on material alone returns every item. Same at DSL HEAD.
- **`IsEnchantable` is the reverse:** the server filters on it (`ItemsController.cs:150`) and the page has no field.

### Evidence for point 4

- The log the item names is in `Books/<character>/…/Sanctum-Supporting-Logs/mage-attempts.txt`: 136 lines, 56 level-up
  lines, hit points 15-19, mana 2-35, with 19 of the 56 at 20 mana or more. Its written procedure changes the character
  to female before levelling.
- The simulator's documentation says every logged character is a man and no woman was logged
  (`HitPointCalculator.cs:43,83`, `ManaCalculator.cs:37,51`). The analysis read only `GameLogs/`
  (`Misc/hp-level-up-analysis/README.md`), not `Books/`, so this log was not part of it.
- That analysis already reports a long high tail in caster mana gains (README, "Mana per level-up") that the moons do not
  explain. **Whether that tail is the "double gain" the owner means was not determined.** No log line says "double".
- Not done here: comparing the female level-ups with male ones, or searching the 739 files under `GameLogs/` for them.

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| Item result table | category (1); possibly a way to pick items to compare (7) | change | `Web/Views/Items/_ItemGroupTable.cshtml`; `TableLayout` must be raised or browsers keep old tables (`ItemsController.cs:208-212`) |
| All-items page and its group tables | category (1); host of the filters | change | `Web/Views/Items/AllItems.cshtml:55-170`, `Web/wwwroot/js/items/all_items.js` (IndexedDB cache) |
| Filter panel | layout (5), new field (6) | change | `Web/Views/Items/_Filters.cshtml`, `Web/wwwroot/js/items/filters.js`; field ids are also the shareable URL's keys (`filters.js:12-29`) |
| Item search server | new filter (6); `Material` (D6) | change | `Web/Controllers/ItemsController.cs:98-188`, `FilterViewModel.cs`, `Server/Server.Dsl/Cache/ItemCache.cs` |
| Character simulator page | reclass (2), manual values (3), double gains (4) | change | `Web/Views/Library/CharacterCreationSimulator.cshtml`, `character-creation-simulator.js` |
| HP and mana calculators and endpoints | (2), (3), (4) | change | `Server/Server.Dsl/Calculators/HitPointCalculator.cs`, `ManaCalculator.cs`, `ClassEstimator.cs`; `LibraryController.cs:863-1058` |
| Class and race pages | consume the same calculators | affected by (4) | `Web/wwwroot/js/library/class-estimate.js`, `view-race.js`, `Web/Views/Library/ViewClass.cshtml`, `_renderClass.cshtml` |
| Level-up log analysis | evidence and regenerated mana data (4) | change | `Misc/hp-level-up-analysis/` |
| Item comparison page | new tool (7) | new | none yet |
| Site navigation, sitemap, agent discovery | a new page is listed in them (7) | change | `Web/Views/Shared/_Layout.cshtml`, `Web/Data/sitemap-routes.xml`, `Web/Services/SitemapService.cs`, `Web/wwwroot/llms.txt`, `webmcp.js`, `.well-known/agent-skills/shattered-archive-library.md` |
| Shattered-AI `tools/archive-mcp` | calls the simulator's calculators; mirrors its TNL formula; has its own item filters | affected by (2)-(4); optional for (6) | `src/archive.mjs:179-180`, `src/experts/character-builder.mjs:55`, `src/experts/lib/tnl.mjs`, `src/queries.mjs:234` |

## Stakeholders

- **Players** (site visitors): every point is visible to them. Shared search links use the current field names.
- **Owner:** source of the game rules behind (2) and (4); approves any new wording or view on public pages
  (`docs/standards/edge-cases/public-page-content.md`, PUBPAGE-01); commits; deploys production.
- **AI and agent consumers:** `archive-mcp` experts and anything reading the calculator endpoints get different numbers if
  a calculation rule changes.
- **Docs:** developer docs in DSL `docs/` cover the item data pipeline (`docs/items/item-data-pipeline.md`) but no file there
  was found for the item pages' search and filters, the character simulator or a comparison tool. No end-user help page for
  them was found (a search for help, guide and FAQ views returned only an admin page).

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| Item catalogue (13,828 items) | Public | read, sent to browser | shown in a new column and a new page |
| Class and race figures, mana bands | Public | read, sent | rules or bands may change (2)-(4) |
| HP, mana, level and merit choices typed into the simulator | Internal (not tied to a person) | sent as query parameters; not stored today | (3) adds values; storing them was not asked for |
| Item search and comparison selections | Internal | URL parameters; item tables cached in the browser | (7) may add a selection to the URL |
| Gameplay logs under `Books/` and `GameLogs/` | **Personal** (character names) | read locally for (4) | only derived counts may leave them: no log lines with names in code, tests, work-item documents or the PR |

## Inputs for sizing

Not sized: that is for a human. Counts from this session:

- Points in the item: 7, in three groups (item pages: 1, 5, 6; simulator: 2, 3, 4; new tool: 7).
- Repos with code changes: 1 (DSL). A second (Shattered-AI) only if calculator rules or inputs change, or its item filters
  are to match.
- Filter fields: 22 in the view model, 21 on the page, 20 of those applied by the server.
- Calculator files: 3; files matching `HitPointCalculator|ManaCalculator|ClassEstimator|class-estimate|race-class-estimates`
  under `Server/`: 13, three of them test files.
- Classes: 50; with any measured mana data: 9; with no HP range: 1.
- Items: 13,828; with weapon type 1,647; with armor type 1,934 (608 of them `all`); with any P/B/S/E value 4,752; with
  dice 1,659; with affects 2,097; with a spell 697.
- New surfaces: 1 page (7); at least 1 new filter field (6); per-level override inputs (3). No database migration or data
  backfill is implied by the item.
- Existing tests: `HitPointCalculatorTests`, `ManaCalculatorTests`, `ClassEstimatorTests`, `ClassManaDataTests`,
  `ItemPagesTests` (name and keyword search, group hash) and the item pipeline tests in `Server/Server.Dsl.Tests`. No test
  found for the hit dice or other filters, `ApplyFilters`, or the calculator endpoints. No JavaScript test file under
  `Web/`.
- Deploy: the web service (`Server/deploy-local.ps1` locally; production is the owner's).
- Questions still open for the plan: 5, listed at the end. Unknowns: under "Risks and unknowns".

## Dependencies and order

- **The DSL working tree holds the uncommitted 2026-11-30 item-search work** (signed off 2026-12-01), which changed the same
  files: `ItemsController.cs`, `_Filters.cshtml`, `_ItemGroupTable.cshtml` and the item data. Points 1, 5, 6 and 7 build on
  that state. It still has the owner's deferred checks (its Phase 16: item reconciliation and local publish).
- Point 4 needs evidence before any rule changes (item's own constraint). A change to mana bands then flows to points 2 and
  3, the class and race pages and `archive-mcp`.
- Point 7 shares "what is a category" with point 1.
- Point 5 moves the fields that point 6 adds to.
- New wording, labels and layout on public pages need the owner's yes before they ship.

## Risks and unknowns

- **Point 2:** whether production has the current simulator was not checked. The game's rounding when halving HP and mana
  is recorded as unconfirmed (`HitPointCalculator.cs:46-47`). No logged case was checked for the Con bonus a base class
  gets before a reclass.
- **Point 3:** only 9 of 50 classes have measured mana, so most mana gains would be typed.
- **Point 4:** whether sex matters and whether male mage logs show the same rolls are open. The female log may contradict
  the "no woman was logged" statement on which the flat +2 modelling rests.
- **Point 7:** which stats compare across weapons and armor, how many items at once, whether different weapon types may
  be mixed, and where the page is reached from. 608 items have armor type `all`.
- **Point 1:** which value is the category for items that have none of weapon, armor or consumable type (the group page
  falls back to slot, then item type).
- **Shared links and caches:** renaming a filter field breaks saved search URLs; a table change without a `TableLayout`
  bump shows stale tables.
- **Data class:** reading the logs for point 4 raises this work to Personal. Nothing in the item stores or publishes it.
- The pages were not opened in a browser, so layout problems the owner sees may include some not visible in the markup.

## Out of scope

The item does not ask for: saving or sharing simulator characters or comparisons, gear-set building or optimisation, new
item data or item pipeline changes, equipment in the HP or mana estimate, changes to the damage calculator, mobile or game
client changes, or filter changes in the agent API or `archive-mcp`.

## Decisions (the owner's answers, 2026-12-01)

| # | Question | Answer | What it means for the scope |
|---|---|---|---|
| D1 | Point 2: what is missing from reclass? | "A base class gains are different than the reclass gains, a projection of one shouldn't be used on the other. The base class and level reclassed both matter" | Correct how figures are kept per class phase (see the section on point 2 above). Reaches the class pages through `ClassEstimator` |
| D2 | Point 3: what does a typed value mean? | Override the estimated gain per level | HP and mana per-level inputs, filled from the estimate where one exists and typed where none does; totals are computed from them |
| D3 | Point 4: what is a double gain? | A mana roll about twice the usual | Such rolls are inside the measured bands already; the question is whether they are a separate, predictable group and whether sex matters |
| D4 | Point 6: what should the new filter limit? | The highest possible roll: "1d46, if i want to find that 46, I cant find it" | Search on `damage_max` (equals dice x sides for all 1,659 dice items). The page has only a minimum dice field today, no maximum; that minimum compares the dice count |
| D5 | Point 7: what are "abilities"? | Affects, extra flags and item spells | The comparison shows all three |
| D6 | The `Material` filter that does nothing | Fix in this item | Part of point 5; the server has to apply it |
| D7 | One item or several? | Keep as one | One plan in phases |

### Still open for the plan

- D1 with D2: a per-level override presumably has to be given separately for base-class levels and reclass levels (an
  inference from D1, to confirm), and may be one number or a low and high.
- D1: which Con bonus the base-class levels should use, and the evidence for it.
- D3: what counts as "about twice", and whether male level-ups show it as often as female ones.
- D4: whether an upper bound on the highest roll is wanted besides the lower bound that finds the 46, and whether results
  should be orderable by it (the table is ordered by level, then name: `_ItemGroupTable.cshtml:83`).
- Point 7: which numeric stats compare across weapons and armor, how many items at once, whether weapon types may be
  mixed, and where the tool is reached from.
