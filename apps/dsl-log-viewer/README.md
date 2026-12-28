# DSL log viewer

A browser app for reading a game log: paste or load it, play it back, see damage and defences tallied per round and per fight, and export it as plain text, BBCode, HTML or an image. Moved here from the separate DslLogViewer repository; it is a workspace project (`@shatteredarchive/dsl-log-viewer`).

- How it works, formats, defence tracking, deploy: [docs/dsl-log-viewer/app.md](../../docs/dsl-log-viewer/app.md)
- For players (what to click): [docs/dsl-log-viewer/user-guide.md](../../docs/dsl-log-viewer/user-guide.md)
- The record formats for agents: [docs/agent/dsl-log-viewer-log-formats.md](../../docs/agent/dsl-log-viewer-log-formats.md)

## Commands (from the repository root)

```
pnpm --filter @shatteredarchive/dsl-log-viewer dev            # Vite dev server on port 5900
pnpm --filter @shatteredarchive/dsl-log-viewer build          # tsc -b && vite build, output in dist/
pnpm --filter @shatteredarchive/dsl-log-viewer typecheck
pnpm --filter @shatteredarchive/dsl-log-viewer lint           # root eslint config, no warnings allowed
pnpm --filter @shatteredarchive/dsl-log-viewer test           # node:test, test/*.test.mjs
pnpm --filter @shatteredarchive/dsl-log-viewer test:coverage
pnpm --filter @shatteredarchive/dsl-log-viewer clean-jsonl -- "<raw>.jsonl" "<clean>.txt"
```

Port 5900 is also the port the container listens on and the port the edge container publishes on a machine that runs either compose stack; `vite.config.ts` does not set `strictPort`, so when 5900 is taken `dev` serves on the next free port and prints it.

## Tests and test data

Tests are Node's built-in runner (`node --test`). They import the parser, `services/combat-text/src/damageParser.ts`, directly. The log fixtures in `test/fixtures/` are invented: codenames and made-up fights, never real log text. Add a new fixture the same way, and check the folder with `node scripts/check-private-names.mjs` from the repository root before committing.

## Corpus scripts

`scripts/corpus-hp-rounds.mjs <corpus folder> <out.tsv>` and `scripts/corpus-hp-analyse.mjs <out.tsv> <by-verb.json>` reproduce the damage-tier measurements described in the developer doc. They need a folder of real game-server logs, which is private data and is never stored in this repository.
