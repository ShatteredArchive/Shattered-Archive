# Copilot exploration: what to walk next, and how not to circle (Developer Notes)

The pure rules Copilot uses when it stands at the edge of something unmapped (see [discovery.md](../shattered-maps/discovery.md) for how it knows).
The code is `services/copilot-core/src/explore/`; nothing runs it yet (the runner and the submission are later phases of amendment A67 of the Copilot plan).
It has no dependency on the map package: the caller adapts its personal layer to a small graph.

## `frontier.ts`: one step at a time

`nextStep(graph, here, state, vitals, limits)` returns ONE of: `move` (a direction, why, the room with the unexplored exit and the whole path), `done` (every
reachable exit was walked or refused) or `stop` with a reason. The caller turns a `move` into an ordinary suggestion, so it goes through every gate
(approve, correct, reject, the hard floor, the fight gate); the explorer never sends anything and never fights.

```mermaid
flowchart TD
  S["nextStep"] --> F{"In a fight?"}
  F -->|"yes"| STOPF["stop: fight (the fight gate owns the next command)"]
  F -->|"no"| H{"Health below the floor?"}
  H -->|"yes"| STOPH["stop: low-hp"]
  H -->|"no"| C{"Step cap reached?"}
  C -->|"yes"| STOPC["stop: step-cap"]
  C -->|"no"| R{"This room entered more than maxVisits times?"}
  R -->|"yes"| STOPR["stop: revisit-cap, a loop the identities cannot tell apart"]
  R -->|"no"| B["Breadth-first over walked exits to the nearest room with an unexplored exit"]
  B -->|"here"| MU["move: unexplored (first exit in N E S W U D NE SE SW NW order)"]
  B -->|"elsewhere"| MB["move: backtrack (first move of the shortest path, ties by room id)"]
  B -->|"none"| DONE["done"]
```

Defaults: 150 steps, 4 visits to one room, health floor 50%. An exit the game refused ("Alas, you cannot go that way", a locked door) is never tried again.

## `breadcrumbs.ts`: telling look-alike rooms apart

When rooms repeat (a maze), the walker leaves a marker and reads it back with `look`. The ladder, in order: one rose, two, three (the spell makes one a cast, so
it needs mana: the cost of each cast plus a reserve), then 1 silver, 2 silver, 1 gold, 2 gold. A pile is named by its count, so the ladder tells apart at most
seven look-alike rooms; `nextMarker` says `ladder-used` and the explorer gives the region up and reports it. A rung the walker cannot pay for is skipped.
Every marker command is a drop, which is `spend-or-lose` under the hard floor: `needsOwner` is always true and a test holds each command to the classifier.

## Case 2: a path from the operator's logs (`world/logPath.ts`, Phase 61)

When the logs already show the area, Copilot starts from them, but a log is a hypothesis: it never counts as complete (ED8) and a room seen once is low confidence (ED9).
Pure, over the walked layer that `replay:world` builds for ONE world (the file never reads a log and never names a world):

- `findLogPath(layer, anchorTitle, targetTitle)`: a breadth-first route over the layer's links (a `conflict` link and an unknown target are not ways to follow).
  - `found`: the steps (`dir`, from and to room and title, `confidence`, `visits`, `repeatedTitle`), the exits on the path that no log followed (`unseen`: the rooms the logs never
    showed), how many rooms carry the target title (`targetRooms`; the nearest is taken, never guessed to be the only one), and the least confidence on the path.
  - `partial`: the target is not reachable from the anchor (or in no log: `targetSeen`). It lists up to five places the logs stop short at, nearest first, with the way to them:
    where the explorer above takes over.
  - `none`: the anchor title is in no room or in several (`anchor-unknown`, `anchor-ambiguous`): the caller must say which room it stands in.
- A step's confidence is the link's own, capped by `visitConfidence(visits)` of the room it leads to (1 visit 0.4, 2 visits 0.7, 3 or more 1). A title that repeats on the
  path (the maze "Amidst the Ruin") sets `repeatedTitle`: the log cannot tell those rooms apart.
- `startConfirmation`, `confirmStep`, `nextHypothesisStep`: the path is walked one step at a time. On arriving, the room is compared with the log by title, exits and the
  titles the `exit` command names (`exit-gone`, `exit-new`, `exit-target`, `title`). No difference confirms the step; any difference is a **finding** (a conflict to report), not
  an error, and the path stops being a guide there (`diverged`), which hands over to the explorer. All three are pure: the input is never changed.

## Tests

`src/world/logPath.test.ts` (17 cases, a walk of the Lesser Impact's way in replayed through the real `Replay` and `WorldMemory`: the found path and its confidences, the unseen exits, rooms
seen more often, a repeated title, the partial frontier, the unknown anchor, a conflict link, several target rooms, every kind of difference, a hand-built layer with a room lacking a baseline).

`src/explore/explore.test.ts` (18 cases: the frontier choice, dead ends, ties, loops and a walked exit to a room outside the graph, every stop rule and their
order, the ladder, the mana reserve, skipped rungs, the classifier check), 100% of statements and branches.
