# Room hints graded against the logs

Produced by `Server.Jobs -- --hint-grade` (DSL repo, 2026-12-12). Regenerating it replaces the tables but not the two sections that follow.

## How far to trust these numbers

- **Precision rests on little evidence.** 96% of what the alias offers was never typed in that room in the later logs, so "useful of tried" comes from 148 commands. Recall (216 useful things) is the steadier measure.
- **The later logs were typed by someone using the `hint` alias**, so commands the alias suggests had a better chance of being tried. This flatters recall somewhat.
- **Some "useful things" are not room features.** A look at a player or creature that returns no health line counts as a find. The "word is nowhere in the room text" share is therefore an upper bound.
- Rooms that share a title share history (as in production).

## Failure analysis (Phase 80)

Of 216 useful things in 203 rooms, the alias offers 66 (31%) and Copilot 36 (17%).

| Cause | Size | Proposed fix |
|---|---|---|
| Socials printed on every word and room (`bow`, `peer`, `point`, `pat`, `kiss`, `rub`, ...) | 1,323 of 3,883 alias lines (34%); 1 was tried, 0 useful | Stop printing them unless the logs show that room answering one |
| Guessed next verbs on words (`give`, `push`, `pull`, `open`) | 539 lines (14%); 0 tried | Same: only where history backs them |
| Copilot never reads the history findings the alias prints | 31 useful things (14%); history-backed commands were useful 98% of the times tried | Copilot's instant tier puts them first |
| Nouns that hardly ever do anything (`wall` 0 useful and 4 rejected, `doorway`, `window`, `staircase`, `desk`, `archway`) | about a third of noun lines; noun lines are rejected 50% of the time they are tried | Demote or drop a noun with no recorded success, judged on older logs |
| `open <exit>` for every listed exit | 526 lines; 15 useful of 33 tried | Keep: limiting it to doors history knows would lose 16 of the 24 doors found |
| Word is nowhere in the room text | 92 things (43%) | No word list can find these; only history and teaching can |
| Word typed too short to identify (`enter g`) | 28 (13%) | None worth building |
| Word in the room text but not in the word list | 16 (7%), one or two each | Add the few that recur |
| Word offered with the wrong verb (`enter pond`) | 11 (5%) | Offer `enter` and `look in` for water |
| Copilot's cap of six lines | 5 (2%) | Keep |

**Two defects found on the way (fixed whatever else is chosen):**
1. History matching takes a direction letter as the start of a noun: a logged `look s` (south) counts as a try of `statue`. Seen in 5 graded rooms.
2. The miner counts "I see no door here." and "It's already open." as commands that worked, so they are offered again as proven.

Simulated on the graded rooms (approximate; Phase 81 re-grades for real):

| List | Lines a room | Useful of tried | Useful things found | Doors found (of 106) |
|---|---|---|---|---|
| alias today | 19.1 | 68% | 66 | 24 |
| alias without the socials and guessed verbs | 10.0 | 69% | 66 | 24 |
| alias, `open` only for doors history knows | 16.5 | 75% | 66 | 8 |
| Copilot today | 5.2 | 68% | 36 | 21 |
| Copilot with history findings first | 5.3 | 77% | 53 | 17 |

Hints built from logs before 2026-11-01 (354 files, 489 rooms with history); graded against the logs from that day on (76 files).
Rooms with a description: 2353; of these, 203 had something tried in the later logs and are graded. 18 rooms with later tries have no description in the room list and are not graded.

A command is **useful** when the game showed or did something, **no effect** when it understood and nothing came of it ("It's already open."), **rejected** when there is no such thing there. **Never tried** means the later logs never typed it in that room, so nothing is known about it.

Left out as carried or summoned things, not room features (they worked in 8 or more rooms whose text never names them): mirror.

## The `hint` alias (everything it prints)

- Rooms: 203; empty list in 1 (0.5%). Commands offered: 3883 (19.1 a room).
- Of everything offered: useful 2.6%, no effect 0.4%, rejected 0.8%, never tried 96.2%.
- Of the offered commands that were tried: useful 68.2% (101/148), rejected 20.9%.
- Useful things found (recall): 30.6% (66/216); doors: 22.6% (24/106).
- Lists holding a useful command: 60 (29.6%); the first one is at position 5 (median).

| Source | Offered | Useful of tried | Rejected of tried | Never tried |
|---|---|---|---|---|
| social | 1323 | 0.0% (0/1) | 0.0% | 99.9% |
| noun | 995 | 40.9% (18/44) | 50.0% | 95.6% |
| finding | 762 | 100.0% (11/11) | 0.0% | 98.6% |
| door | 526 | 45.5% (15/33) | 24.2% | 93.7% |
| seen | 270 | 98.1% (51/52) | 1.9% | 80.7% |
| worked | 7 | 85.7% (6/7) | 0.0% | 0.0% |

| Sector | Offered | Useful of tried | Rejected of tried | Never tried |
|---|---|---|---|---|
| inside | 2627 | 63.7% (72/113) | 25.7% | 95.7% |
| forest | 358 | 50.0% (4/8) | 0.0% | 97.8% |
| city | 340 | 100.0% (12/12) | 0.0% | 96.5% |
| field | 124 | 100.0% (1/1) | 0.0% | 99.2% |
| desert | 102 | 100.0% (5/5) | 0.0% | 95.1% |
| mountain | 81 | 75.0% (3/4) | 25.0% | 95.1% |
| underwater | 69 | n/a (0/0) | n/a | 100.0% |
| ice | 59 | 100.0% (2/2) | 0.0% | 96.6% |
| air | 47 | 100.0% (1/1) | 0.0% | 97.9% |
| underground | 44 | 50.0% (1/2) | 50.0% | 95.5% |
| hills | 18 | n/a (0/0) | n/a | 100.0% |
| swim | 10 | n/a (0/0) | n/a | 100.0% |
| tundra | 4 | n/a (0/0) | n/a | 100.0% |

## Copilot's instant tier (first six)

- Rooms: 203; empty list in 2 (1.0%). Commands offered: 1047 (5.2 a room).
- Of everything offered: useful 5.2%, no effect 1.0%, rejected 1.4%, never tried 92.5%.
- Of the offered commands that were tried: useful 68.4% (54/79), rejected 19.0%.
- Useful things found (recall): 16.7% (36/216); doors: 19.8% (21/106).
- Lists holding a useful command: 43 (21.2%); the first one is at position 1 (median).

| Source | Offered | Useful of tried | Rejected of tried | Never tried |
|---|---|---|---|---|
| noun | 702 | 50.0% (14/28) | 35.7% | 96.0% |
| door | 266 | 47.4% (9/19) | 26.3% | 92.9% |
| worked | 79 | 96.9% (31/32) | 0.0% | 59.5% |

| Sector | Offered | Useful of tried | Rejected of tried | Never tried |
|---|---|---|---|---|
| inside | 608 | 64.9% (37/57) | 22.8% | 90.6% |
| city | 150 | 100.0% (9/9) | 0.0% | 94.0% |
| forest | 108 | 40.0% (2/5) | 0.0% | 95.4% |
| field | 39 | 100.0% (2/2) | 0.0% | 94.9% |
| desert | 32 | n/a (0/0) | n/a | 100.0% |
| ice | 23 | 100.0% (2/2) | 0.0% | 91.3% |
| mountain | 20 | 0.0% (0/1) | 100.0% | 95.0% |
| underwater | 20 | n/a (0/0) | n/a | 100.0% |
| underground | 19 | 50.0% (1/2) | 50.0% | 89.5% |
| hills | 12 | n/a (0/0) | n/a | 100.0% |
| air | 6 | 100.0% (1/1) | 0.0% | 83.3% |
| swim | 6 | n/a (0/0) | n/a | 100.0% |
| tundra | 4 | n/a (0/0) | n/a | 100.0% |

## Rooms where the alias wasted the most commands

- **Hall of Repast**: 4 rejected: look doorway, look door, look in cauldron, look bench
- **Hexarch Distillate**: 4 rejected: look desk, look cauldron, look wall, look shelf
- **Chamber of Repose**: 3 rejected: look doorway, look door, look chest
- **The Harrowing Hall**: 3 rejected: look altar, look wall, look pillar
- **A Holding Cell in Bloodshackle Fortress**: 2 rejected: look hole, look wall
- **Living Quarters**: 2 rejected: look staircase, look wall
- **A Dimly Lit Foyer**: 1 rejected: open south
- **A Long Bare Hallway**: 1 rejected: open <word>
- **A dressing room**: 1 rejected: look mirror
- **Acheron Antechamber**: 1 rejected: enter archway
- **Ancient Storage Room**: 1 rejected: open chest
- **Center of the Clockworks**: 1 rejected: open <word>

## Rooms with the most useful things the alias did not offer

- **Chamber of Repose**: 49 missed: blink <word>, drink <word>, enter gate, enter <word>, enter <word>, enter mir, enter o, enter p, enter <word>, give <word>
- **An Uneven, Hot Corridor**: 14 missed: give <word>, laugh <word>, look <word>, look in <word>, look in <word>, look in <word>, look <word>, look <word>, look <word>, look <word>
- **The Umbral Gateway**: 8 missed: enter <word>, enter <word>, enter <word>, enter <word>, enter <word>, look in <word>, look in <word>, look instru
- **The Ballroom**: 6 missed: look <word>, look <word>, look <word>, look in tab, look <word>, look <word>
- **AGL Betting Window**: 5 missed: drink <word>, look <word>, look <word>, look <word>, wink <word>
- **A Room of Mirrors**: 4 missed: enter <word>, look <word>, look in <word>, ponder
- **Aviary**: 3 missed: enter portal, look in porta, look port
- **A Road Leading to a City**: 2 missed: look note, look tur
- **A darkened niche**: 2 missed: open tre, thank <word>
- **Abaddon Vault**: 2 missed: give <word>, look in <word>
- **Chamber of Rest**: 2 missed: enter o, look <word>
- **Citadel of the Dark Celestial Temple**: 2 missed: look <word>, look <word>
- **Good Intentions**: 2 missed: give <word>, pat <word>
- **Guillotine Square**: 2 missed: enter gate, look in gate
- **Nightfall Courtyard**: 2 missed: look in <word>, look <word>

## What is missed, over all graded rooms

By verb: look 54, look in 27, enter 23, give 9, read 8, drink 5, pull 3, pat 3, thank 3, kneel 2, open 2, nod 2, point 2, shake 2.
By word: gate 4, p 3, kneel 2, pond 2, o 2, dra 2, sym 2, fling 1, hoard 1, note 1, tur 1, ponder 1, flinger 1, tre 1, l 1, portal 1, porta 1, port 1, mir 1, va 1, rose 1, el 1, wall 1, orb 1, tree 1.

## After the fixes (Phase 81, 2026-12-12)

The tables above are the baseline and are left as generated. Same split, same 203 rooms, 216 useful things and 106 doors. The fixes were built one at a time and
graded after each.

| Step | Alias lines | Alias useful of tried | Alias rejected | Alias found | Copilot lines | Copilot useful of tried | Copilot rejected | Copilot found |
|---|---|---|---|---|---|---|---|---|
| baseline | 19.1 | 68.2% | 20.9% | 66 (30.6%) | 5.2 | 68.4% | 19.0% | 36 (16.7%) |
| 1. two defects (direction letter as a prefix, "nothing came of it" counted as worked) | 19.2 | not changed | not changed | 66 | 5.2 | not changed | not changed | 36 |
| 2. unproven socials and verbs cut | 10.0 | 68.7% | | 66 | 5.2 | | | 36 |
| 3. words that rooms reject are dropped (`shelf`, `symbol`, `wall`, `window`) | 9.4 | 71.1% | 18.3% | 66 | 5.0 | | 17.7% | 36 |
| 4. Copilot offers the proven commands first | 9.4 | 71.1% (101/142) | 18.3% | 66 (30.6%) | 5.2 | 77.5% (86/111) | 12.6% | 54 (25.0%) |

Doors found: alias 24 before and after; Copilot 21 before, 18 after (proven commands take places in the cap of six). First useful line: alias 5th to 3rd, Copilot
to 2nd.

- Step 1 changes no score. It stays because both are wrong on their face.
- The first rule for dead words ("never did anything") caught only `window`. The rule that shipped is: rejected in at least 3 rooms and at least 3 times as often
  as it does anything. `desk` and `doorway`, named in the analysis above, do **not** meet it on the older logs and are still offered.
- By source, after: proven lines are useful 98% to 100% of the times tried; plain noun lines 46% (44% rejected) and door lines 47%. They are still the weak part.
- Most useful things are still not found: about 7 in 10. They are mostly words the room text never says.
