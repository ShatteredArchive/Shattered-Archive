# Evidence: the tower base in the owner's play logs

Date: 2026-12-23 · Plan: tech-plan.md Phase 2 · Data class: counts and room titles only (no log line, no description, no character name).

## How it was run

- Replay target: `dsl-mud.org:4000` (the DSL's own target; the Simulacrum, the second DSL port and the docker host are not counted). 88 `.jsonl` day files under the game-server log folder.
- Map: the local audited map, versionId `abcb8abc9b3b30de` (395 areas, 24,441 rooms).
- Title report: `replay-locator.mjs --titles "eclipse,repose,umbral,tower gateway"`; per-area: `--per-area --areas az-a276,umbrus-caelum,az-a182 --variants --trail`.
- Typed exits: `audit:typed-exits` over the same folder; the counts file stays in the private folder, only the rows below were taken from it.

Total: 15,363 arrivals, 645 of them off the map.

## Title table (all days)

| Title | Arrivals | Off map | Sure | Not sure | Exit lists seen |
|---|---|---|---|---|---|
| Eclipse Tower | 268 | 268 | 0 | 0 | D,U: 268 |
| Eclipse Tower Gateway | 246 | 246 | 0 | 0 | E,U: 246 |
| Chamber of Repose | 40 | 0 | 40 | 0 | D,E,N,S,U,W |
| Common Room of Eclipse Tower | 14 | 0 | 0 | 14 | D |
| Tower Gateway | 5 | 0 | 2 | 3 | U: 3 · E,U: 2 |
| The Umbral Gateway | 1 | 0 | 1 | 0 | S |

Each title has one exit list, so no hidden exit shows as a second list (E15).

## Periods

| Period | Titles seen | Note |
|---|---|---|
| to 2026-01-31 | "Common Room of Eclipse Tower" (D, 12 not sure), "Tower Gateway" (U, 3 not sure) | no off-map stretch |
| 2026-02-01 to 2026-06-30 | "Eclipse Tower" 267 and "Eclipse Tower Gateway" 246, all off the map; old titles 2 each | the rooms read under their new titles |
| from 2026-07-01 (13 files) | 17 arrivals, one of them off-map "Eclipse Tower" with a trailing space | |

The game appears to have renamed these rooms between January and February 2026.

## Off-map stretches that held a matching title

264 stretches; none ended unended (a day change closes a stretch with no ender; none did).

| Stretch length (arrivals) | Stretches |
|---|---|
| 1 | 18 |
| 2 | 243 |
| 3 | 2 |
| 4 | 1 |

| Room the stretch ended on | Stretches | Sure |
|---|---|---|
| Chamber of Rest | 174 | all |
| A Trail in the Forest | 77 | all |
| Chamber of Repose | 6 | all |
| Darkmoor Ascent | 6 | all |
| Room of Holy Ceremony | 1 | all |

The position is found again at the first published room after the tower base.

## Before figures (C3), per area

| Area | Arrivals | Sure | Wrong / checked sure |
|---|---|---|---|
| all play | 14,718 | 75.4% | 42 / 2,885 (1.5%) |
| Storm Keep (az-a276) | 1,333 | 98.3% | 0 / 92 |
| Verminasia Forest (az-a182) | 1,125 | 93.7% | 1 / 360 (0.3%) |
| Umbrus Caelum | 140 | 96.4% | 0 / 86 |

## Typed exits (C4, C6)

Threshold (MAPID-11): at least 3 sightings on at least 2 days.

| Command as typed | From | To | Sightings | Days | First day | Meets threshold |
|---|---|---|---|---|---|---|
| `enter orb` (8 of 9 typed as `enter o`) | Eclipse Tower | Chamber of Rest | 9 | 3 | 2026-05-04 | yes |
| `enter mir` | Eclipse Tower | Chamber of Repose | 5 | 2 | 2026-06-01 | yes |
| `enter o` | Chamber of Rest | Eclipse Tower | 3 | 2 | 2026-06-01 | yes |
| `enter o` | Common Room of Eclipse Tower | Chamber of Rest | 3 | 3 | 2025-12-31 | yes |
| `enter mir` | A Trail in the Forest | Eclipse Tower Gateway | 1 | 1 | 2026-06-01 | no |
| `enter mir` | Common Room of Eclipse Tower | Darkmoor Ascent | 1 | 1 | 2025-12-31 | no |
| `enter o` | Eclipse Tower (trailing space) | Chamber of Rest | 1 | 1 | 2026-09-20 | no |

Notes: the two `enter mir` rows with one sighting each fall below the threshold; their from and to titles are not the hall step and are not examined further. Nothing is published from these counts by default (MAPID-20: the schema has no membership field, so a typed link into a clan hall is not published); the decision is Phase 3.4.

## Finding F1

**F1 is Finding A.** Both tower-base titles, "Eclipse Tower" (268) and "Eclipse Tower Gateway" (246), have `offMap` equal to `arrivals` (0 sure, 0 not sure), and every one of the 264 stretches ends at a published room, always sure (Chamber of Rest 174, A Trail in the Forest 77, Chamber of Repose 6, Darkmoor Ascent 6, Room of Holy Ceremony 1). The locator is never wrong here: it has no room to name. It returns "not on the map" for the whole stretch and recovers at the first published room.

Cause as the data shows it: the published map holds the same two rooms under the older titles ("Tower Gateway" and "Common Room of Eclipse Tower", both in Storm Keep), and no room titled "Eclipse Tower" or "Eclipse Tower Gateway". Phases 3 to 6 go ahead.

Open for the owner at Phase 3: whether the two old rooms are renamed (renewed) to the new titles or the new titles are added as new rooms, and whether the old "Common Room of Eclipse Tower" (exit D only) is a separate upper room. The mapping of what the owner calls "breaks" onto the red dot sitting on the last found room (documented design) is out of scope here.

## After the one-room publish: the same replay on the same logs (2026-12-23, Phase 4.3)

Run with the owner's go (separate from the Phase 2 go). Counts and room titles only.

- Command: `replay-locator.mjs --logs <game-server log folder> --map <map folder> --titles "eclipse,repose,umbral,tower gateway"`, and `--per-area --areas az-a276,umbrus-caelum,az-a182 --variants --trail`; target `dsl-mud.org:4000`.
- **Corpus note.** This run read **448 day files** (108,512 arrivals); the Phase 2 figures above came from 88 day files (15,363 arrivals), so the two are not comparable. To compare like for like, the **old map** (`audited-before-eclipse-tower`, versionId `abcb8abc9b3b30de`) and the **new map** (versionId `87aa46956459e474`) were both replayed over the same 448 files.

| Measure (448 day files) | Old map | New map |
|---|---|---|
| Arrivals off the map (all titles) | 9,136 | 6,552 (−2,584) |
| "Eclipse Tower": arrivals / off the map / sure | 1,530 / 1,530 / 0 | 1,530 / 0 / 1,530 |
| "Eclipse Tower Gateway": arrivals / off the map / sure | 1,054 / 1,054 / 0 | 1,054 / 0 / 1,054 |
| "Common Room of Eclipse Tower" (older title): off the map / sure / not sure | 0 / 0 / 96 | 0 / 0 / 96 |
| "Tower Gateway" (older title): off the map / sure / not sure | 0 / 46 / 16 | 0 / 46 / 16 |
| Stretches off the map that held a tower title | 1,532 | 0 |
| All play: sure share, wrong / checked sure | 78.5%, 164 / 42,722 (0.4%) | 79.0%, 164 / 43,033 (0.4%) |
| Storm Keep (az-a276): arrivals, sure, wrong / checked | 4,504, 99.2%, 0 / 916 | 7,088, 99.5%, 0 / 1,125 |
| Verminasia Forest (az-a182): sure, wrong / checked | 97.3%, 9 / 6,189 | 97.3%, 9 / 6,253 |
| Umbrus Caelum: sure, wrong / checked | 99.4%, 0 / 2,619 | 99.4%, 0 / 2,657 |

Reading: the 2,584 tower arrivals (1,530 + 1,054) are now on the map and sure, with no new wrong answer anywhere (the wrong counts are identical before and after); the older titles place the player exactly as before. The "not sure" rows of the two older titles are the same 96 and 16 as before: a room under its older title with the newest text is a changed view of a known room.
