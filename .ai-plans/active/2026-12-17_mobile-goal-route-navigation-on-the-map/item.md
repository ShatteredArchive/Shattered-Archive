---
type: proposal
title: Goal route navigation on the map, for the mobile app
slug: 2026-12-17_mobile-goal-route-navigation-on-the-map
created: 2026-12-17
state: active
data-classification: personal
---

# Goal route navigation on the map, for the mobile app

## Problem or opportunity

The web game client can now guide a player to a destination on the map; the phone app cannot. The web item
(`2026-12-05_goal-route-navigation-on-the-map`, on branch `feature/Autopilot-and-more`, PR #210) decided "game client only for the first
version; the phone's `world-map` tab follows later" (its `scope.md`, decision 2; the phone app is under "Out of scope" in its
`tech-plan.md`). So routing on mobile is in no existing plan, and the phone is behind the web client on this feature.

## Proposed work

Port goal route navigation on the map to the mobile app (`shatteredarchive-mobile/dsl-client`). What the web client has today:

- set a destination on the map and see the fastest route drawn;
- guided walking, one room at a time, with Stop in reach;
- route options: what to avoid, locked doors, quests, tales and gateposts;
- remembered shortcuts, offered as the first step of a route;
- quest-master guidance: a quest master names a place and the route window opens with the way there, without walking by itself.

The phone already has a `world-map` tab (`app/(tabs)/world-map.tsx`), shares the map renderer, and carries a generated copy of the locator
(`features/world-map/locate` and `position`, kept in step by `scripts/check-locator-parity.mjs`).

Sequencing, per the owner: finish the web routing first (sign-off), then port. This starts after the web routing is signed off.

## Who benefits

Players on the phone app, who today can see the map but not be guided across it.

## Constraints and known unknowns

- **Order:** starts only after the web routing is signed off (finish web before porting).
- **Does the phone know the player's room?** It drives the game connection differently from the web client; whether it has the position
  the route needs is not known.
- **Walking and the connection:** how guided walking works with the phone's connection manager and its background keepalive is not known.
- **Emergency stop (`~~`):** how it interacts with a walk on the phone is not known. The emergency stop item covers web and mobile.
- **Two repositories:** the phone's locator copy is generated from this repository, so a core change is a change in a second repository
  that the owner commits.
- **Which web features come over in the first mobile version** (options, shortcuts, quest guidance) is not decided.

## Related

- `.ai-plans-completed/2026-12-05_goal-route-navigation-on-the-map/` (web item: `item.md`, `scope.md`, `tech-plan.md`)
- `.ai-plans-completed/2026-11-27_automation-emergency-stop/` (web and mobile)
- `.ai-plans/proposed/2026-12-06_quest-tool-built-on-map-routing-and-autopilot/` (builds on map routing; mentions a mobile copy)
- ShatteredArchive PR #210; mobile PR #16 (`ShatteredArchive-Mobile-Apps`)
- Mobile docs: `docs/features/world-map.md` in the mobile repository
