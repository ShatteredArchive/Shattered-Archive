---
type: proposal
title: Capture everything the new DSL item search offers (keywords, weight, flags, satiety) and rework the item workflow
slug: 2026-11-30_dsl-item-search-new-fields-and-keywords
created: 2026-11-30
state: completed
data-classification: personal
---

# Capture everything the new DSL item search offers (keywords, weight, flags, satiety) and rework the item workflow

## Problem or opportunity

The DSL website updated its item search. As the owner describes it:

- It now shows **item weight**.
- The **extra flags** changed.
- It now shows **food hunger (satiety)**.
- **Keywords are available for the first time.** The item's name on the site is its long name (display name); the
  keywords are what can be used to target the item with skills such as `identify` and `lore`.

There is a lot of new information, and the adhoc C# job that fetches items does not yet pull in all of it.

## Proposed work

1. Review the new search pages and compare them against what the adhoc C# job fetches today.
2. Update the job to pull in all the data the DSL website now offers.
3. Make sure the information is parsed properly, given how much of it is new.
4. **Capture the keywords. The owner marked this as critical: "We MUST capture this information."**
5. Review the item amendment process, the item deduplication process and the whole item workflow in light of the newly
   available data.
6. Check search coverage. The keyword search is the proposed starting point, running `aa` to `zz`. That may not be
   sufficient on its own, and there may be other search permutations worth exploring.

Pages the owner gave:

| Page | URL |
|---|---|
| Top level equipment list | https://www.dsl-mud.org/algoron/equipment.asp |
| A clicked-through category page | https://www.dsl-mud.org/algoron/Equipment/cloth_arms.asp |
| Search page | https://www.dsl-mud.org/algoron/Equipment/items.asp?type=all&class=&material=any&slot=any&other=&dtype=&flag=&stat=&minlvl=1&maxlvl=51&keyword=aa&searched=1 |

## Added by the owner during planning (2026-11-30)

- **Drink liquid and drink information** are part of the new data too.
- **Level 0:** the owner will report to the DSL site owner that level 0 items are missing from the search. The work must
  account for the gap, and for it possibly being fixed later (not accepted yet, no timeline).
- **Reconciliation list:** use the search to narrow down weapon class, material, slot, damage type and more where they are
  ambiguous, and list what has to be reconciled.
- **Material (end phase):** where the material of craftable equipment is unknown, find it from the material indicator icon
  at the top of the search results, isolating the single item, researched so it is not rescanned repeatedly, and kept as
  amendment data. The owner deferred the method: that end phase starts by bringing concrete examples.
- **Precedence:** where the site explicitly lists weight, drink contents, satiety and the like, the site wins; manual data
  fills what the site does not have. These are surfaced on a reconciliation list the owner resolves with an adhoc job like
  the approve/reject jobs for item contributions and creature lore.
- **Copilot (end stage):** plan a Copilot use of keywords as a last phase that likely needs its own ticket and scoping.

## Who benefits

Anyone using Shattered Archive item data, in particular players who need the keyword to `identify` or `lore` an item.

## Constraints and known unknowns

- Whether `aa` to `zz` finds every item is not known.
- Items whose names the two-letter sweep would miss (for example two symbols; quotes are supported but such names also
  contain letters) are thought to be rare. The owner rates checking these as very low priority.
- Which other search permutations (type, class, material, slot, damage type, flag, stat, level range) add items or
  information is not known.

## Related

- The job, in the DSL repo: `Server/Server.Jobs/Adhoc/FetchDslEquipmentFromWebAdhoc.cs`, which calls `FetchSearchItems`
  and then `DeduplicateSearchItems` in `Server/Server.Dsl/WebProcessor/FetchEquipmentPage.cs`.
- Seen while capturing (2026-11-30), not researched further: `FetchSearchItems` already sweeps `aa` to `zz`, but by POST to
  `equipment/keyword_items.asp`, not the `Equipment/items.asp` URL above, and also reads the stat-bonus pages.
  `FetchEquipmentPage.cs` has no mention of keyword, weight, satiety or hunger as item fields.
- Item model: `Server/Server.Dsl/Models/DslItem.cs` (`Affects` is derived from the `ExtraFlags` string, so a change to
  the site's extra flags reaches it).
- Existing tests: `Server/Server.Dsl.Tests/ParseEquipmentTableTests.cs`, `LiveSiteRegressionTests.cs`.
- `.ai-plans/proposed/2026-11-18_csharp-items-simulator-and-comparison`: item list categories, search filters and an item
  comparison tool, all of which read the same item data.
