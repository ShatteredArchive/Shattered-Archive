# C standards

Created 2026-11-29 by `/tech-plan` for work item `2026-11-29_simulacrum-mounts-and-riding-skills`. Applies to the `merc-mud` engine
(`merc-mud/2.4/src`). Only formatting and lint, naming and layout, and testing are decided; the rest gets asked when a plan needs it.
Repo-wide rules stay in `.github/copilot-instructions.md`; `merc-mud/.ai-rules.md` holds the engine's own constraints.

## Formatting and lint
Enforced by `merc-mud/.clang-format` (LLVM base, 4 spaces, Allman braces, 120 columns, includes not sorted) and `gcc -Wall` through
`2.4/src/Makefile`. Format only the files a change touches: `pnpm run format` rewrites every source file.

## Naming and layout
- A new feature goes in its own module (`2.4/src/<feature>.c` with `<feature>.h`), as `gmcp.c`, `mob_prog.c`, `alias.c` and
  `area_reload.c` do, with small calls into it from the stock files. The new `.o` is added to `O_FILES` in the Makefile.
- Player commands keep the engine's `do_<command>` name and are registered in `interp.c`; skill numbers are `gsn_<skill>`.

## Testing
Both of these, for a new feature:
- A socket-free self-test in the server, `rom --<feature>-test`, that boots the world (working directory `2.4/area`), asserts behaviour and
  exits with the result, like `--mp-test`, `--skills-test` and `--state-test`.
- A harness check, `scripts/<feature>-check/run.mjs` with `test_<feature>.c`, that builds the server in a Docker image from a copy of the
  source and area files (no player files), links the test against the game objects and asserts, like `scripts/gmcp-compose-check`.
- Neither runs against the live `2.4/player` or `2.4/area` directories.
