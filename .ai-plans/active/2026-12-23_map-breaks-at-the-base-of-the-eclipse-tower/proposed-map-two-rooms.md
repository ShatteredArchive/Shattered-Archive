# Proposed map: the Eclipse tower base

Date: 2026-12-23 · Plan: tech-plan.md Phase 3 · Built on the published folder with versionId `abcb8abc9b3b30de` (395 areas, 24,441 rooms) · Data class: titles, ids and counts only.

Nothing is published. The commands below write only private working files.

**Superseded on 2026-12-23 (plan amendment A4).** The owner asked for one room under the new name that also answers to the old names, not two rooms. This two-room proposal stays as the record of what the logs showed (the path table, the typed exits and their counts are still the evidence); the one-room proposal is written at Phase 3C.5, after the core and the readers can hold an older title.

## What the owner decided (2026-12-23)

- The newest titles and text are the accurate ones; the older titles and text stay supported in case the game brings them back. So **both** names get a room: the old Storm Keep rooms stay as they are, and new rooms carry the new names (Plan amendment A2).
- The tower holds an orb and a mirror. The orb leads back to the old keep (Chamber of Rest). The mirror is a shortcut to the new hall (Chamber of Repose). Going up and north from the tower reaches the same hall. All four of these are on the map below.

## The path, room by room

Each room is one that the walk from the recall trail into the hall passes, and the way back. "Evidence" is from the owner's logs (the region trace, then the replay).

### New names

| # | Room (as the game prints it now) | Exits | State on the map | Evidence |
|---|---|---|---|---|
| 1 | A Trail in the Forest (az11086) | N, NE, S, W | on the map | published; W leads to the old Tower Gateway (the slot holds one link) |
| 2 | Eclipse Tower Gateway | E (door), U | **added** as eclipse-tower-r1 | 246 arrivals, all off the map before; traced 5 walks W from the trail, 7 U to the tower |
| 3 | Eclipse Tower | D, U | **added** as eclipse-tower-r2 | 268 arrivals, all off the map before; traced 1 D to the gateway, 5 U to Darkmoor Ascent |
| 4 | Darkmoor Ascent (umbrus-caelum-r6) | U, D | on the map | traced 11 D to the tower, 6 U |
| 5 | The Dusk Firmament (umbrus-caelum-r3) | U, D | on the map | 11 D, 2 U |
| 6 | Umbrus Caelum (umbrus-caelum-r1) | N, D | on the map | 2 N, 7 D |
| 7 | Nightfall Courtyard (umbrus-caelum-r2) | N, S, U | on the map | |
| 8 | Outer Ward (umbrus-caelum-r4) | N, S, W | on the map | |
| 9 | Outer Ward (umbrus-caelum-r7) | N, S | on the map | |
| 10 | Whispering Archway (umbrus-caelum-r10) | N, S | on the map | |
| 11 | Chamber of Repose (umbrus-caelum-r12) | N, E, S, W, U, D | on the map | up and north from the tower reaches it |

The hall-side trace found 24 links (rooms 4 to 11 and their neighbours Nyxvald Tower, The Umbral Gateway, Umbrus Libraria and The Harrowing Hall). 22 already have a published link with the same direction and the same two titles. The 2 that differ are the moves into and out of the renamed tower room (Eclipse Tower U to Darkmoor Ascent, Darkmoor Ascent D to Eclipse Tower), which this proposal adds. The tower-side trace found 7 links: 2 match the old names exactly (Common Room D to Tower Gateway, Tower Gateway U to Common Room), and the other 5 are the new-name moves this proposal adds (or, for the trail's west exit and Darkmoor Ascent's down exit, leaves leading to the old rooms).

### Old names (kept as they are, no change)

| Room | Id | Exits | State |
|---|---|---|---|
| Tower Gateway | az17899 (Storm Keep) | E (door), U | kept; trail W leads here, E back to the trail |
| Common Room of Eclipse Tower | az17898 (Storm Keep) | D, U | kept; U leads to Darkmoor Ascent, D to Tower Gateway |
| Chamber of Rest | az17887 (Storm Keep) | S, W, D | kept; the orb hall of the old keep |

The old arrivals (to 2026-01-31: "Common Room of Eclipse Tower" 12 not sure, "Tower Gateway" 3 not sure) are placed by title as before.

### Rooms added and links made (counts only)

| Id | Title | Walked records | Exits |
|---|---|---|---|
| eclipse-tower-r1 | Eclipse Tower Gateway | 1 | E to A Trail in the Forest (az11086, candidate, door, taken from the old Tower Gateway because no walk left through E), U to eclipse-tower-r2 (confirmed, 7 walks) |
| eclipse-tower-r2 | Eclipse Tower | 1 | U to Darkmoor Ascent (confirmed, 5 walks), D to eclipse-tower-r1 (confirmed, 1 walk) |

The area "Eclipse Tower" is 2 rooms and 4 links (before the typed exits). The dry run printed these two lines:

- left alone (leads elsewhere already): A Trail in the Forest W, a walk went to the new Eclipse Tower Gateway. The trail's west exit keeps leading to the old Tower Gateway.
- left alone (leads elsewhere already): Darkmoor Ascent D, a walk went to the new Eclipse Tower. Its down exit keeps leading to the old Common Room.

Both leave routes unchanged: the old and the new rooms are the same place, so the steps are the same (`w`, `u`, `u`). The new rooms place a player who stands in them, and a route from them goes on to the trail (E) and up to the hall (U, U).

## Typed exits (counts from the owner's logs)

The owner confirmed both passages exist. The map has no field for who may use them, so a route offers them to every character (MAPID-20). The owner chose to publish them.

| From | Command (full word, the game accepts `enter o`, `enter mir`) | To | Sightings | Days | First day |
|---|---|---|---|---|---|
| Eclipse Tower (eclipse-tower-r2) | `enter orb` | Chamber of Rest (az17887) | 9 | 3 | 2026-05-04 |
| Eclipse Tower (eclipse-tower-r2) | `enter mirror` | Chamber of Repose (umbrus-caelum-r12) | 5 | 2 | 2026-06-01 |
| Chamber of Rest (az17887) | `enter orb` | Eclipse Tower (eclipse-tower-r2) | 3 | 2 | 2026-06-01 |
| Common Room of Eclipse Tower (az17898, old name) | `enter orb` | Chamber of Rest (az17887) | 3 | 3 | 2025-12-31 |

All four meet the threshold (at least 3 sightings on at least 2 days, MAPID-11). Not published: `enter mir` from A Trail in the Forest to the gateway (1), `enter mir` from the Common Room to Darkmoor Ascent (1), `enter o` from the tower with a trailing space (1): below the threshold. There is no `enter mirror` from the old Common Room: the only sightings are 1.

The reviewed list is `typed-links.json` in this folder.

## How it joins

```mermaid
flowchart TD
  T["A Trail in the Forest (az11086)"]
  OG["Tower Gateway, old name (az17899)"]
  OC["Common Room of Eclipse Tower, old name (az17898)"]
  NG["Eclipse Tower Gateway, NEW eclipse-tower-r1"]
  NT["Eclipse Tower, NEW eclipse-tower-r2"]
  DA["Darkmoor Ascent (umbrus-caelum-r6)"]
  UC["Umbrus Caelum up to Outer Ward, Whispering Archway"]
  CR["Chamber of Repose (umbrus-caelum-r12)"]
  CRest["Chamber of Rest (az17887), old keep"]
  T -->|"W"| OG
  OG -->|"U"| OC
  OC -->|"U"| DA
  NG -->|"E, candidate"| T
  NG -->|"U"| NT
  NT -->|"D"| NG
  NT -->|"U"| DA
  DA -->|"U, then N x5"| UC
  UC -->|"N"| CR
  NT -.->|"enter mirror"| CR
  NT -.->|"enter orb"| CRest
  CRest -.->|"enter orb"| NT
  OC -.->|"enter orb"| CRest
```

## Commands (all outputs private; nothing under wwwroot)

Built on versionId `abcb8abc9b3b30de`. `<private>` is the owner's private working folder.

1. Region trace (read only, the owner's go of 2026-12-23): `pnpm --filter @shatteredarchive/copilot-server run audit:region-trace --logs <game-server log folder> --out <private>/world/eclipse-tower-layer.json --method path --title "Eclipse Tower" --title "Eclipse Tower Gateway" --title "Common Room of Eclipse Tower" --title "Tower Gateway"` → 33 moves between 8 rooms (6 of the region). A second trace of the hall side (Darkmoor Ascent to Chamber of Repose) gave 78 moves between 15 rooms and is only a check.
2. Add the area: `node services/shattered-maps-core/scripts/add-area.mjs --published <audited folder> --walked <private>/world/eclipse-tower-layer.json --title "Eclipse Tower Gateway" --area-id eclipse-tower --area-name "Eclipse Tower" --exact --separate "Eclipse Tower Gateway" --separate "Eclipse Tower" --out <private>/world/eclipse-tower-map.json`
3. Add the typed exits: `node services/shattered-maps-core/scripts/add-typed-links.mjs --in <private>/world/eclipse-tower-map.json --links typed-links.json --prefix eclipse-tower-t --out <private>/world/eclipse-tower-map-typed.json`
4. Phase 4 then runs `publish-audited.mjs --in <private>/world/eclipse-tower-map-typed.json --out <audited folder> --date 2026-12-DD` after copying the folder to `audited-before-eclipse-tower`.

## What this changes for the owner

- Both the new and the old titles place the player. The "Not on the map yet" stretch at the tower base ends.
- The map page shows the old rooms in Storm Keep and the two new rooms in a small area "Eclipse Tower" beside Umbrus Caelum. A person looking at the page sees the same place twice, once per name.
- A route from the trail to the hall is unchanged. Routes may now use `enter mirror` as the shortcut from the tower, and `enter orb` back to the old keep.

## Gaps, named

- The trail's west exit and Darkmoor Ascent's down exit still lead to the old rooms (an exit slot holds one link).
- The new gateway's east exit is a candidate (no walk left through it in the logs): it is taken from the old gateway.
- Whether the orb and the mirror are open to every character is not known to the map.
- Chamber of Rest has a down exit with no known target. Not in this plan.
