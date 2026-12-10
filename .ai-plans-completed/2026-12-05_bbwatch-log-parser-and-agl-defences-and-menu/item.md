---
type: proposal
title: Bloodbath (bbwatch) log processing, defence tracking for AGL, and a year/month AGL menu
slug: 2026-12-05_bbwatch-log-parser-and-agl-defences-and-menu
created: 2026-12-05
state: completed
data-classification: personal
---

# Bloodbath (bbwatch) log processing, defence tracking for AGL, and a year/month AGL menu

## Problem or opportunity

DSL gained a `bbwatch` feature today (2026-12-05) that lets a player watch a Bloodbath (BB). The Archive turns AGL logs into
browsable fight books through the ad hoc C# jobs, but has nothing for BBs. Separately, the log parser (DslLogViewer) just gained
defence tracking, which the AGL processing does not use. And the AGL fights menu on the site is one long flat list, newest first,
so it takes a lot of scrolling to reach older fights.

## Proposed work

In the user's words, "add support to the log parser adhoc csharp jobs to process bb's in a similar way that we do for AGL logs":

1. Update AGL logs to track defences as well, a feature just added to the dsl-log-parser.
2. Add a new log parser for bbwatch.
3. Add a new category for BBs on the site, next to AGL.
4. Improve the AGL menu to view by year/month as another menu category, to help reduce how long scrolling is.

## Who benefits

Players and visitors who read AGL and BB fight books; the owner, who gets BBs processed the same way as AGL; later experts and
agent endpoints (`archive_agl`, `archive_bloodbath`) that could draw on the new data.

## Constraints and known unknowns

Facts seen while capturing (not a design):
- The C# jobs are in the DSL repo, not this one: `Server/Server.Jobs/Adhoc/` holds `AglDayProcessor`, `AglFightProcessor`,
  `AglDockerDayProcessor`, `AglDockerFightProcessor`, `AglSummaryAugmentor` and `AglLogColorizer`, all called from `Server.Jobs/Program.cs`.
- The site menu is in `Server/Server.Web.Public/Views/Shared/_nav.cshtml` ("AGL Fights" dropdown, a flat list ordered by
  `DisplayTitle` descending, with a search box). Books are keyed by `Constants.BookCategory.AGL`.
- The defence tracking is in the DslLogViewer repo (`dsl-log-viewer/src/damageParser.ts`, `test/defences.test.mjs`, README "Defence tracking").
  The AGL jobs are C#.
- No `bbwatch` text was found in the C# code or DslLogViewer.

Unknowns:
- What bbwatch output looks like (a sample log or the in-game help text is needed), and where those logs come from (hand-saved
  game logs, the Docker game-server jsonl, or both, as AGL has both).
- Whether the AGL defence tracking should reuse the DslLogViewer parser or be a C# port, and what AGL books show (per-fight rows,
  totals, both).
- What "a log parser for bbwatch" outputs (fight books like AGL, structured JSON for the agent API, or both).
- Whether already-processed AGL days are reprocessed to add defences.
- The year/month menu: whether it replaces the flat list or sits beside it, and whether the BB category gets the same grouping.
- How the new BB category appears in the sitemap, `llms.txt` and the agent endpoints that currently cover AGL.

## Related

- DslLogViewer defence tracking (separate repo, `c:\Projects\DslLogViewer`).
- `archive_agl` expert and `/api/agent/agl` (AGL league expert); `archive_bloodbath` expert already exists.
- No overlapping item in `.ai-plans/{proposed,active}`.
