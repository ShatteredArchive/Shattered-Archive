---
type: proposal
title: Search inside AGL and BB fight logs, not only their titles
slug: 2026-12-05_search-inside-fight-logs-agl-and-bb
created: 2026-12-05
state: proposed
data-classification: personal
---

# Search inside AGL and BB fight logs, not only their titles

## Problem or opportunity

The Library menu search for AGL fights matches only the fight's title. Bloodbath (BB) fights are timestamped and usually have many participants,
so a title cannot name them and a person looking for "the fight where <character> used <skill>" has no way to find it. Peeled out of
`2026-12-05_bbwatch-log-parser-and-agl-defences-and-menu` (decision of 2026-12-05): that item gives each fight a timestamped title and a participant list
and makes the menu search match title, time and participants. It does not search the words inside the logs.

## Proposed work

Make searching work inside the fight logs themselves (the pages of the AGL and BB books), for the site menu or the Library page, so a word or phrase
finds the fights whose log contains it. The user's alternative wording: "searching to work inside the logs themselves rather than the title".

## Who benefits

Players and visitors reading AGL and BB fight books; agents that already search book text through `/api/agent/books` (`text` parameter).

## Constraints and known unknowns

- Starts after the BB category exists (the sibling item above); it needs the BB log format.
- Known from the code: `AgentBooks.cs` already searches page text for the agent API (every word on one page, with an excerpt); the Library nav is rendered
  on every page from `BookCache.GetLibraryNavBooks()`, so putting log text into the menu markup is not an option.
- Unknowns: where the search lives (a page, an endpoint the menu calls, or the agent API only), how results are paged, how large the AGL and BB
  log text is in memory, and what to show for a hit (excerpt, fight link).
- Fight logs contain character names (Personal data); search results repeat them exactly as the books already do.

## Related

- `2026-12-05_bbwatch-log-parser-and-agl-defences-and-menu` (parent; adds participants and time to the menu search).
