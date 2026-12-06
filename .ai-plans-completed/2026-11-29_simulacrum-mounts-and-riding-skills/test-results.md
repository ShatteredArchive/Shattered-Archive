# Test results: Simulacrum mounts and riding skills

## Baseline (2026-11-29, merc-mud main @ 1524d9c, clean tree)

`gmcp-compose-check` 15 PASS · `command-stack-check` 0 failures · `node --test scripts/*.test.mjs` 35/35 · `rom --mp-test`,
`--skills-test`, `--state-test` pass · build: 12 compiler or make warnings, all in files this work did not write.

## Phase 1 — Riding: state, ride, dismount, movement, GMCP (2026-11-29)

Commands: `node scripts/mount-check/run.mjs` (also `--coverage`, `--format`) · `node scripts/gmcp-compose-check/run.mjs` ·
`node scripts/command-stack-check/run.mjs` · `node --test scripts/*.test.mjs`
Results: build OK, 12 warnings (unchanged) · `--mount-test`, `--mp-test`, `--skills-test`, `--state-test` pass · harness 0 failures (run
four times) · older checks as at baseline · format OK · coverage `mount.c` 98.55% of lines (the two not run report a failing self-test).
Tests added: `mount.c` self-test; `scripts/mount-check/test_mount.c`.
Edge cases covered: E1, E3, E5, E11 (self-test); E2 (both); E4, E6, E7, E8 (harness); E10 partly (long `ride` argument).
Two harness mistakes found and fixed while writing it: a test character without a title crashed `look`; a check after `flee` depended on
the random room.
Classifiers proposed / added: none. API: none. Screenshots: none.
Docs: `merc-mud/2.4/doc/README.md` (Mounts, with the W1 diagram), `2.4/src/.annotated`, `scripts/.annotated`. No player-visible help yet:
it ships with the stable (Phase 3).

Documentation impact (`check-doc-impact` on `merc-mud`): these stock reference texts name a touched file.
- `2.4/doc/database-world.md`: checked, still accurate: describes the area format and boot loading, which are unchanged (one new flag letter).
- `2.4/doc/game-loop.md`: checked, still accurate: the loop and update order are unchanged.
- `2.4/doc/headers.md`: checked, still accurate: describes headers by purpose; the new `mount.h` is covered by the Mounts section.
- `2.4/doc/magic.md`: checked, still accurate: spell dispatch is unchanged; `fly` has one more refusal, listed under Mounts.
- `2.4/doc/networking.md`: checked, still accurate: no connection or protocol change.
- `2.4/doc/player-commands.md`: checked, still accurate: command parsing and movement are unchanged apart from what Mounts describes.
- `2.4/doc/source-overview.md`: checked, still accurate: the existing files keep their roles; `mount.c` is described under Mounts.
- `.ai-rules.md`: checked, still accurate: ENG-1 and ENG-5 describe exactly what was done (Makefile `O_FILES`, a socket-free self-test).
- `2.4/doc/combat-skills.md`: checked, still accurate: it describes the stock round, damage and skill functions, which behave as before;
  `charge` lives in `mount.c` and is described with the mounted refusals under Mounts.
- `2.4/doc/character-objects.md`: checked, still accurate: the functions it names behave as described; the ride link is under Mounts.
- `2.4-builder/doc/room-builder.md`: checked, still accurate: unrelated to the builder's room code.

## Phase 2 — Skills, charge and mounted rules (2026-11-29)

Commands: as Phase 1. Results: build OK, 12 warnings (unchanged) · all four self-tests pass · harness 0 failures (eight clean runs in all)
· older checks as at baseline · format OK · coverage `mount.c` 99.16% of 238 lines (the two not run report a failing self-test); the
branch arms left untaken are self-test failure arms, an unseen target, a script moving the rider mid-ride and a non-weapon in the weapon
slot.
Tests added: harness `phase2` (every refusal and outcome of `charge`, next-room charge, mounted `trip`/`dirt`, `kick` still working, thrown
by bash and by trip); self-test (skill table, class levels, throw).
Edge cases covered: E9, E10 (harness); E4, E7, E8 extended.
Harness mistakes found and fixed while writing it: expected the mounted refusal without the `trip` skill; attacked a player with a player
(blocked by the game); expected an attack in a room that ships as safe.
Classifiers proposed / added: none. API: none. Screenshots: none.
Docs: `merc-mud/2.4/doc/README.md` (skills, charge, W2 diagram). Player help ships with Phase 3.

## Phase 3 — The stable (2026-11-29)

Owner asked before the live area files were touched; chose Fire Field (A3). `area.lst` and `firefield.are` copied aside to `rollback/`.
Commands: as Phase 1. Results: build OK, 12 warnings (unchanged) · all four self-tests pass · harness 0 failures, **30 runs of 30** ·
`gmcp-compose-check` 15 PASS · `command-stack-check` 0 failures · script tests 38/38 · format OK · coverage `mount.c` 99.16% of 238 lines ·
boot messages: only two exit warnings that were there before, none naming the new files (E17).
Tests added: harness `phase3` on the shipped area files (both exits, safe room, two rideable horses, spear and lance, help entries, ride
out and charge); a landed charge always does damage.
Edge cases covered: E6, E17.
Found while repeating the harness: a real fault in `charge` damage (A4), a runner that hid a failing run (A5), and test assumptions (the
engine's `bool` is one byte, the field is dark at some hours, a maxed skill still misses 1 time in 100).
Classifiers proposed / added: none. API: none. Screenshots: none.
Docs: in-game `help ride`, `help dismount`, `help charge` (`stable.are`) · `2.4/doc/README.md` · `2.4/area/.annotated`.

## Phase 4 — Test characters (2026-11-29)

Commands: `node --test scripts/*.test.mjs`. Results: 38/38.
Tests added: `skillsFor` by class and level; a player file given the skills twice is unchanged; the level 8 warrior's area.
Docs: the script's header comment, `scripts/.annotated`. No end-user effect: a developer script.
- `2.4-builder/doc/are-format-reference.md`: checked, still accurate: it only quotes an area header as an example; no format change (one new act flag letter, not listed there).

## Phase 5 — Deploy and smoke test (2026-11-29)

Owner approved the rebuild. No connections before each restart (two: the second to deploy A6). Old image kept as
`merc-mud-mercmud24:pre-mounts`. Commands: `docker compose up -d --build` · the warriors set up with the test-character script's own
`ensure`/`verify` (the other six untouched; their files copied aside first) · `node scripts/mount-check/live.mjs`.
Results: server ready, only the two old exit warnings, no errors in its log · `Zzapwarlo` (level 8, Fire Field) and `Zzapwarhi` verified in
game · live check **19/19**: help, stable, lance, charge refused on foot, mount, `is_riding` true, `dirt` refused, ride out, link dropped
and back still riding (E11), charge into the next room, dismount mid-fight, `is_riding` false, charge refused, relog on foot.
After A6: harness `phase_tick` (fails without the fix, passes with it) · ten repeats 10/10 · format OK · older checks unchanged.
Live-check failures on the way, all the script's: the character logs in resting; `charge` lag delays the next command; leftover world
state from the earlier run.
Noticed, not changed (stock engine, outside this work): reconnecting to a link-dead character frees the reloaded copy, which takes one
light from its room, so that room is dark at night until it is left and re-entered.
Edge cases covered: E11 (live), E18 (harness). Classifiers proposed / added: none.
Docs: `2.4/doc/README.md` (the go-home exemption).

## Phase 6 — Live autopilot run on the phone (2026-11-29)

Session on `emulator-5554` only: `EXPO_PUBLIC_AUTOPILOT_WORLD=sandbox session.mjs up --planned-phase` (every origin loopback or emulator
alias; E13), no sign-in, `down --reset` afterwards. The connect dialog's pre-filled real game host was replaced and read back before
connecting (E14). Game traffic went through `playwright/command-log-proxy.mjs`, which records nothing before the in-world prompt; the saved
log (`phone-commands.log`) was checked for the saved passwords: none (E16).
Character `Zzapwarlo` (invented), lance wielded, mounted by hand; Fire Field; attack rows `charge` = only riding, `kick` = only walking
(default cleric buff rows and `bash` removed).

| State | Autopilot sent in the fight | `charge` | `kick` |
|---|---|---|---|
| mounted (`is_riding=true`) | `kill cin`, `charge` | 1 | 0 |
| after typing `dismount` (`is_riding=false`) | `kill dra`, then `kick` every 3 s until it died | 0 | 6 |

Also seen: still `is_riding=true` after the app was relaunched and reconnected (E11). No literal `{name}` reached the game (E12).
Dismounted while the run was between laps, not in the middle of a fight: the creatures near the start were already dead. The decision made
mid-fight is covered by the engine tests (the flag is read at each send).
Screenshots (looked at): `phase-06_rows.png`, `phase-06_run.png`, `showcase_01_phone-live.png`.
Noticed, not changed:
- After each Simulacrum fight the app waited the full 20 s on its `look` ("no reply to look yet"), mounted and on foot alike. It is client
  behaviour against this server, outside this work.
- The first launch of the Autopilot page showed the emulator's damaged-bundle error; the documented `iptables` fix was applied and removed
  again afterwards.

## Phase 7 — Live autopilot run on the web, final checks (2026-11-29)

**Web run.** Origins printed first: every host resolves to this machine. Sign-in with the one local test account through the real flow
(sign-in page, hub login form, consent); the account already had the `trusted` tier, so no grant was needed. Access code used once and
never printed. Headless browser through `playwright/web-host.mjs`: non-local requests refused (0 happened), catalog requests answered with
the Simulacrum's (3), sends logged only after the in-world prompt. `web-commands.log` checked for passwords and account names: none.

First attempt found A8 (the character walked past each creature; timings: the creature's line arrived 1 ms after the move was reported and
about 600 ms before the next step). DSL order in the November logs: text first in 1909 of 2040 moves, data first in 131.

After the two fixes: both containers rebuilt (owner's choice "Both").

| State | Autopilot sent | `charge` | `kick` |
|---|---|---|---|
| mounted | `kill imp`, `charge` (twice) | 2 | 0 |
| after `dismount`, typed during that fight | `kick`, then `kill dra`, `kick` ... | 0 | 7 |

The second `charge` went out while the typed `dismount` was still queued behind charge lag, with the flag still true; the first send after
the flag turned false was `kick` (1.4 s later). So the switch happens mid-fight, which the phone run did not show.
Screenshots (looked at, no password on screen): `phase-07_rows.png`, `phase-07_run.png`, `showcase_02_web-live.png`.

**Web checks after A8.** game-client tests 4602/4602 (the new test fails without the fix) · typecheck OK · lint 0 errors · build OK ·
`check:local-only` OK. Coverage: the added line runs in the new tests.

**Noticed, not changed** (existing behaviour, outside this work):
- The web terminal echoes whatever is typed, a password at the game's password prompt included, as a `> ...` line. It was not found in the
  game server's log (0 lines).

## Final state (2026-11-29)

merc-mud: `mount-check` (4 self-tests + harness) 0 failures · format OK · `gmcp-compose-check` 16 PASS · `command-stack-check` 0 failures ·
script tests 38/38 · build warnings 12 (as at baseline) · coverage `mount.c` 99.16% of lines · `live.mjs` **19/19** on the final server
(after one restart while idle, to reset the world) · doc-impact 0 unresolved.
Files: new `2.4/src/mount.c`, `mount.h`, `2.4/area/stable.are`, `scripts/mount-check/`; changed `2.4/src/` (Makefile, act_move, comm, const,
db, fight, gmcp_compose, handler, interp.c/h, magic, merc.h, tables, update), `2.4/area/` (area.lst, firefield.are), `2.4/doc/README.md`,
`scripts/` (gmcp-compose-check, test characters), indexes.
ShatteredArchive: `autoleveling-engine.ts` and its steps test, `features/autoleveling/.annotated`, `docs/game/autopilot.md`,
`docs/standards/c.md` (new).
Doc-impact on the web change:
- `docs/game-client.md`: checked, still accurate: does not describe the autopilot's step order.
- `docs/game/emergency-stop.md`: checked, still accurate: stop behaviour unchanged.
- `docs/standards/edge-cases/automation-run-loops.md`: checked, still accurate: no classifier describes this code.
- `docs/superpowers/specs/2026-09-14-custom-hud-layout-design.md`: checked, still accurate: unrelated layout design.
Documentation sweep: Simulacrum riding (developer: `merc-mud/2.4/doc/README.md` with both diagrams; players: in-game `help ride`,
`help charge`); autopilot (developer: `docs/game/autopilot.md`).

**Incremental screenshots (progress, git-ignored):** phase-06_rows.png, phase-06_run.png, phase-07_rows.png, phase-07_run.png.
**Final showcase screenshots (shipped with the PR):** showcase_01_phone-live.png, showcase_02_web-live.png.

Left running or in place: the rebuilt `merc-mud2.4` and `game-client` containers; the old game image `merc-mud-mercmud24:pre-mounts`; the
two area files copied aside in `rollback/`; the warrior test characters (level 8 now in Fire Field).

## Edge-case catalog (2026-11-29)

Proposed and approved by the owner, added: RUNLOOP-11 (an automation assumes which of two messages about one event is handled first),
proven by the engine steps test and the `gmcp-compose-check` order case. Declined: none.
