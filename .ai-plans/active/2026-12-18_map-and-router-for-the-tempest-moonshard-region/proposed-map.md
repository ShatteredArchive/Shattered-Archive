# Proposed map: the Tempest and Moonshard region

Item: item.md · Plan: tech-plan.md Phase 5 (amendments A6 to A10) · Date: 2026-12-18 · Status: **for the owner's second review (gate 5.5), nothing published**

Built from the owner's existing game logs by the path tracer (it counts a room for each successful move and reads the room text printed after each move,
so a run of look-alike rooms is as many rooms as moves, a refused move is not a move, and only walked paths are followed: a gate or a portal breaks the walk),
then added to a copy of the audited map with `add-area.mjs --exact` and `add-typed-links.mjs`. Room titles and counts only; no descriptions, names or log
lines. A number on an arrow is how often that move was seen.

## What changed since the first proposal

- The areas are larger: 33 rooms in the approach (the first proposal had 21), 21 inside the Tempest (it had 3), 3 in the Moonshard.
- **Beneath the Tempest is a published room, not a new one.** It has the exits and the neighbours of the published room az11777 (Low Mountain Paths: north to Southern
  Foothills, east to Low Mountain Paths, south-west to A Wide Roadway), now with a west exit to the Tempest. The map keeps the room and gives it the new title and text
  ("Beneath the Tempest"), so the Southern Foothills, Low Mountain Paths and Wide Roadway neighbours stay as published and need no guess about which look-alike they are.
- The Wyrmgate of Secrets is in the approach, with the 7 rooms of Amidst the Ruin around it that the logs walk to it. **Those 8 rooms are not joined to the rest of the approach**: the logs do not show the way between them and the main walk (the first proposal joined them through look-alike rooms, which the finer room count no longer does).
- **Followed moves are read** (A9, A10): most of the walking in the Tempest was done by following a group leader, so no move was typed. The path tracer now takes a followed move as a step, with the exit read from the lines of the players leaving, and rooms with an **altar** are anchors: the altars are fixed places in the maze.
- The way into the Tempest is a typed exit from that room. The owner says: a flying player stays inside and can be thrown to random rooms, anyone else falls to the ground.

## How the areas connect

```mermaid
flowchart LR
  trail["A Trail Near the Ocean<br/>(published az8803)"]
  beneath["Beneath the Tempest<br/>(published az11777, renewed)"]
  nb["Southern Foothills, Low Mountain Paths,<br/>A Wide Roadway (published, unchanged)"]
  approach["The Tempest Approach<br/>NEW, 33 rooms"]
  interior["Inside the Tempest<br/>NEW, 21 rooms, an air maze"]
  moon["Within the Moonshard<br/>NEW, 3 rooms"]

  nb <--> beneath
  beneath -->|"W, 38 sightings"| approach
  approach <-->|"W, E, 42 sightings"| trail
  beneath ==>|"enter tempest, 3 sightings on 3 days"| interior
  approach ==>|"enter crack, 7 sightings on 5 days"| moon
  moon ==>|"enter crack, 5 sightings on 3 days"| approach
```

Solid arrows are compass moves. Thick arrows are exits by a typed command. The room `a3` of the approach is the one Beneath the Tempest leads west into. The altars are fixed rooms inside the Tempest (below).

## The Tempest Approach (33 rooms: Skirting the Devastation ×5, Approaching the Devastation ×1, Amidst the Ruin ×22, In the Shadow of the Moonshard ×2, The Wyrmgate of Secrets ×1, Before the Moonshard ×1, A Ruinous Ravine ×1)

```mermaid
flowchart TB
  ar1["ar1 Skirting the Devastation"]
  ar2["ar2 Skirting the Devastation"]
  ar3["ar3 Skirting the Devastation"]
  ar4["ar4 Skirting the Devastation"]
  ar5["ar5 Skirting the Devastation"]
  ar6["ar6 Approaching the Devastation"]
  ar7["ar7 Amidst the Ruin"]
  ar8["ar8 Amidst the Ruin"]
  ar9["ar9 Amidst the Ruin"]
  ar10["ar10 Amidst the Ruin"]
  ar11["ar11 Amidst the Ruin"]
  ar12["ar12 Amidst the Ruin"]
  ar13["ar13 Amidst the Ruin"]
  ar14["ar14 Amidst the Ruin"]
  ar15["ar15 Amidst the Ruin"]
  ar16["ar16 Amidst the Ruin"]
  ar17["ar17 Amidst the Ruin"]
  ar18["ar18 Amidst the Ruin"]
  ar19["ar19 Amidst the Ruin"]
  ar20["ar20 Amidst the Ruin"]
  ar21["ar21 In the Shadow of the Moonshard"]
  ar22["ar22 In the Shadow of the Moonshard"]
  ar23["ar23 The Wyrmgate of Secrets"]
  ar24["ar24 Amidst the Ruin"]
  ar25["ar25 Amidst the Ruin"]
  ar26["ar26 Amidst the Ruin"]
  ar27["ar27 Before the Moonshard"]
  ar28["ar28 Amidst the Ruin"]
  ar29["ar29 A Ruinous Ravine"]
  ar30["ar30 Amidst the Ruin"]
  ar31["ar31 Amidst the Ruin"]
  ar32["ar32 Amidst the Ruin"]
  ar33["ar33 Amidst the Ruin"]
  ar1 <-->|"E 8 / W 19"| ar3
  ar1 <-->|"NW 6 / SE 3"| ar2
  ar2 <-->|"N 12 / S 5"| ar6
  ar4 -->|"SE 2"| ar1
  ar6 <-->|"N 12 / S 7"| ar7
  ar7 <-->|"E 4 / W 3"| ar10
  ar7 <-->|"W 6 / E 1"| ar9
  ar8 -->|"W 1"| ar11
  ar9 <-->|"N 5 / S 2"| ar12
  ar10 <-->|"N 4 / S 3"| ar13
  ar11 -->|"N 1"| ar14
  ar12 <-->|"N 6 / S 2"| ar15
  ar12 -->|"E 2"| ar16
  ar13 <-->|"N 3 / S 3"| ar17
  ar14 -->|"N 2"| ar18
  ar15 -->|"W 5"| ar20
  ar16 -->|"E 1"| ar13
  ar17 <-->|"N 1 / S 1"| ar21
  ar17 <-->|"E 5 / W 4"| ar22
  ar18 -->|"N 1"| ar23
  ar18 -->|"E 1"| ar24
  ar19 <-->|"E 1 / W 3"| ar24
  ar19 -->|"S 1"| ar14
  ar20 <-->|"N 3 / S 4"| ar25
  ar21 <-->|"E 31 / W 16"| ar27
  ar21 <-->|"W 15 / E 6"| ar26
  ar22 <-->|"N 4 / S 4"| ar27
  ar24 <-->|"E 3 / W 2"| ar28
  ar25 -->|"N 1"| ar30
  ar25 -->|"E 1"| ar31
  ar25 <-->|"W 7 / E 33"| ar29
  ar26 <-->|"N 1 / S 2"| ar32
  ar30 <-->|"E 2 / W 1"| ar33
  ar31 -->|"E 1"| ar26
  ar32 <-->|"W 1 / E 4"| ar33
  ar33 -->|"S 2"| ar31
```

Every move the logs show agreed with one place: there is no room whose way on is disputed, so no link is marked as a conflict.

## Inside the Tempest (21 rooms: 19 air rooms, Nearing the Eye, The Eye of the Storm)

The air rooms have nine or ten exits each and look alike; the **altars are the fixed places**: seasonal altars of Spring, Summer, Fall and Winter, and element altars (Air and Water seen) float in rooms of the maze. Rooms with an altar are anchors, so the walks of different days
lay against each other. `i8` is where `enter tempest` is taken to lead: it is the room the walk from the entrance was seen to land in before the way west to the Summer altar (a flier is thrown to random rooms, so the entry is not one fixed room). It is a candidate until a play session confirms it.

**The way to the Storm Huntress** (seen on 2026-07-31, 08-01 and 08-02, each time with a raid group following a leader): from the Summer altar room `i10` east, east (the Fall altar room `i14`, "two east to fall"), then northwest, up, southeast, northwest, up into Nearing the Eye
(`i20`), then northwest into The Eye of the Storm (`i21`, the arena, a goal location). Spring is one room south of Summer (north from Spring reaches Summer); the Winter altar is reached by a move down and the logs do not show the path between Winter and Fall (a group member asked for
it and no one answered). The graph below is every move the logs show inside the Tempest; a dotted line is a move seen once.

```mermaid
flowchart TB
  ir1["ir1 Inside the Tempest"]
  ir2["ir2 Inside the Tempest"]
  ir3["ir3 Inside the Tempest"]
  ir4["ir4 Inside the Tempest"]
  ir5["ir5 Inside the Tempest"]
  ir6["ir6 Inside the Tempest"]
  ir7["ir7 Inside the Tempest"]
  ir8["ir8 Inside the Tempest"]
  ir9["ir9 Inside the Tempest"]
  ir10["ir10 Inside the Tempest"]
  ir11["ir11 Inside the Tempest"]
  ir12["ir12 Inside the Tempest"]
  ir13["ir13 Inside the Tempest"]
  ir14["ir14 Inside the Tempest"]
  ir15["ir15 Inside the Tempest"]
  ir16["ir16 Inside the Tempest"]
  ir17["ir17 Inside the Tempest"]
  ir18["ir18 Inside the Tempest"]
  ir19["ir19 Inside the Tempest"]
  ir20["ir20 Nearing the Eye"]
  ir21["ir21 The Eye of the Storm"]
  ir2 -->|"E 1"| ir3
  ir4 -->|"S 1"| ir19
  ir5 -->|"NW 2"| ir9
  ir6 -->|"N 1"| ir3
  ir7 -->|"U 2"| ir18
  ir8 -->|"W 1"| ir17
  ir9 -->|"U 2"| ir20
  ir10 <-->|"E 2 / W 2"| ir12
  ir11 -->|"NW 1"| ir4
  ir12 <-->|"N 1 / S 4"| ir16
  ir12 -->|"E 2"| ir14
  ir13 -->|"NW 1"| ir12
  ir14 -->|"NW 2"| ir7
  ir16 -->|"N 2"| ir15
  ir16 <-->|"E 2 / W 1"| ir19
  ir16 -->|"D 1"| ir1
  ir17 -->|"W 1"| ir11
  ir18 -->|"SE 2"| ir5
  ir20 -->|"NW 4"| ir21
```

The graph is a maze: most exits lead to rooms the logs did not walk (173 exits). The chain `i10 - i12 - i14 - i7 - i18 - i5 - i9 - i20 - i21` is the one the route tool uses to reach the Huntress once it stands in an altar room.

## Within the Moonshard (3 rooms)

```mermaid
flowchart TB
  mr1["mr1 Within the Moonshard"]
  mr2["mr2 Within the Moonshard"]
  mr3["mr3 The Heart of the Shard"]
  mr1 <-->|"S 35 / N 33"| mr2
  mr1 <-->|"U 33 / D 24"| mr3
```

`m2` (the room with only a north exit) is the one `enter crack` leads into.

## Typed links added (3, all candidates)

| Id | From | Command | To | Sightings | Days | Note |
|----|------|---------|----|-----------|------|------|
| tempest-t1 | Before the Moonshard (ar27) | enter crack | Within the Moonshard (m2) | 7 | 5 | the room with only a north exit is the entry (inferred) |
| tempest-t2 | Within the Moonshard (m2) | enter crack | Before the Moonshard (ar27) | 5 | 3 | the way back |
| tempest-t3 | Beneath the Tempest (az11777) | enter tempest | Inside the Tempest (i8) | 3 | 3 | thin: seen only as `enter temp` and `enter stor`. A flier lands in a random room of the maze, anyone else falls to the ground |

## Left out or unresolved

- **Stop titles:** a dark room (the title is "darkness", the real room is unknown) and Sanctum of the Adherent with Acheron Antechamber (the owner: leave out).
- **Unplaced fragments:** walks inside Amidst the Ruin and the Tempest that share fewer than two rooms with the main picture (8 and 2 rooms) are evidence the owner can use in the play session; they are not added.
- **Typed in a hurry:** moves typed several at a time print their texts after the last command, so the walk is broken there (16% of the steps in the logs). A long corridor of look-alike rooms walked only that way is therefore a minimum.
- **A second Nearing the Eye and Eye of the Storm** (walked on 2026-08-01 by a leader whose exits were not printed): they are not joined to the rest and are not added; the room counts above are the joined ones.
- **Winter and Spring altars** are in the maze but the rooms around them are not joined to the chain above; the Phase 9 play session can confirm them.

## For the owner to decide (gate 5.5)

1. Whether the room counts look right (approach 33, interior 21, Moonshard 3); the first proposal was smaller.
2. The area names: "The Tempest Approach", "Inside the Tempest", "Within the Moonshard"; and whether the 8 Wyrmgate rooms stay in the approach unjoined, or wait until the way to them is walked.
3. That az11777 is retitled "Beneath the Tempest" with its new text and gains the west exit.
4. Whether to keep `enter tempest` as a low-confidence candidate until confirmed in game.
