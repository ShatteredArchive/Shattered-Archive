---
type: proposal
title: Credit map contributors per area, and show the credits from a small info icon
slug: 2026-12-23_credit-map-contributors-per-area-behind-an-info-icon
created: 2026-12-23
state: proposed
data-classification: internal
---

# Credit map contributors per area, and show the credits from a small info icon

## Problem or opportunity
The world map credits everything to one person. The line under the map title is built from the manifest's `credits`, and it reads "Map data by Azah ...". The Umbrus Caelum area was contributed by a different community member, not by Azah, so today it is credited to the wrong person. Its rooms and links carry the source kind "walked" with no credit at all, so nothing in the data says who made it.

The credit line also takes room on the page and in the game client's World Map window.

## Proposed work
In the owner's words:
- Attribute Umbrus Caelum properly (to its real contributor, not Azah).
- Remove the credit line (the "bar") under the title.
- Perhaps make the credits a settings item or an info item that people can open to see the contributions: some small icon in the top bar that does not take much space and expands to show the credits.

## Who benefits
- Contributors, who are credited for their own work.
- Players, who keep more room on the map page and in the map window.
- The owner, for a credit that stays correct as more areas are added by different people.

## Constraints and known unknowns
- The record `credit` field exists, and the manifest `credits` list is the distinct credits of the published records (`publish/audited.ts`); how a credit is tied to an area, not only to a record, is not decided.
- The contributor's handle and the exact credit wording they want are to be given by the owner when this is scoped (no player names are written into the item).
- Who else contributed to other areas, and how areas map to contributors, are not known.
- The surfaces involved: the world map web page (the DSL repo's public web project) and the game client's World Map window (`apps/game-client/src/features/worldmap`). Whether production shows the same line is not known.
- Where the icon lives (map toolbar, the client's top bar, a settings or info item) is open.
- The map data change is a publish of the local audited folder; production publishing is the owner's step.

## Related
- `.ai-plans/active/2026-12-23_map-breaks-at-the-base-of-the-eclipse-tower` (where this was raised, recorded as its amendment A3; not built there)
- `docs/shattered-maps/surfaces.md` (the credit line), `docs/shattered-maps/import-azah.md` (the Azah credit), `docs/shattered-maps/world-map-api.md` (manifest `credits`)
