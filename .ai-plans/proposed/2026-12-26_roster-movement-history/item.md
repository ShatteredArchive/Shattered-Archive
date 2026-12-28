---
type: proposal
title: Scheduled roster scan with a history of kingdom and clan movement
slug: 2026-12-26_roster-movement-history
created: 2026-12-26
state: proposed
data-classification: personal
---

# Scheduled roster scan with a history of kingdom and clan movement

## Problem or opportunity

Kingdom and clan affiliation changes over time, and nothing records when. The public rosters show only the present, so a move is
lost once the next one happens, and locally stored affiliation goes stale.

## Proposed work

In the owner's words: "we can make a csharp job as well to scan periodically to help detect movement between kingdom and clan, and
keep an audit log / history of movements over time".

## Who benefits

The owner, for opponent research.

## Constraints and known unknowns

- **Where it runs is undecided.** The C# server is also deployed publicly. The history is about real players, and the opponent-card
  work is local-only (LOCAL-01..06), so scoping must settle whether the job runs only on the owner's machine.
- How often to scan. A one-off download already exists (`apps/opponent-card-server/scripts/fetch-rosters.mjs`, one request a second).
- Loners, renegades and clans without a roster are invisible, so leaving a roster does not say where someone went.
- Where the history is stored and how long it is kept.
- How a rename or a deleted character should appear.

## Related

- `docs/game/opponent-card.md`, "Auditing against the rosters".
- `apps/opponent-card-server/scripts/audit-rosters.mjs`.
