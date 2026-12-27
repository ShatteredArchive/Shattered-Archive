# TypeScript / TSX standards

Created 2026-10-31 by `/tech-plan` for work item `2026-10-17_plugin-config-save-freezes-defaults`. Only the categories that plan needed are
decided here; the rest (async and state, security-sensitive code, ...) are undecided and get asked when a plan needs them. Repo-wide rules
stay in `.github/copilot-instructions.md`. Applies to `ShatteredArchive` (`apps/`, `services/`, `sdks/`, `utils/`, `types/`);
`shatteredarchive-mobile` has its own conventions, noted at the end.

## Formatting and lint
Enforced by `eslint.config.mjs` (`pnpm lint`, `--max-warnings=300`) and `prettier` (`pnpm --filter <package> run format`, which WRITES files:
review it with `git diff`, do not run it over files you did not change). Do not restate or override rules the tools enforce.

## Naming and layout
- Modules under `features/<area>/` are camelCase files (`pluginHost.ts`, `pluginConfigPersist.ts`); a new pure helper gets its own module
  there rather than growing a large existing file or a component.
- Core plugins are `<kebab-name>.plugin.ts`. Tests are co-located next to the code.

## Types and nullability
- Dynamic config and storage payloads are `Record<string, unknown>`, narrowed from `unknown`. No new `any` (lint warns on it and the warning
  budget is capped); an `any` that already exists in a file is left alone unless the work is about it.
- Test files (`*.test.ts(x)`, `__tests__/`) may use `any` for mocks and fixtures: `eslint.config.mjs` turns `no-explicit-any` off for
  them (decided 2026-10-31 while clearing the lint baseline). Production code keeps the warning.

## Errors
- Storage reads and writes fail safe: `try`/`catch`, fall back to the previous value, never throw into the UI.
- A swallowed failure in new code logs a single `console.warn` with a fixed message and **no config values, keys' contents or user text**
  (`docs/standards/data-classification.md`).

Long-running upstream connections, decided 2026-11-28 (`2026-11-28_discord-calendar-and-game-status-alerts`):
- A service that loses an upstream connection or call retries in process with backoff and jitter. Each wait is clamped at 10 minutes (jitter
  applied) and the service gives up after 3 days of continuous failure. Only one attempt is in flight at a time. A success resets the window.
- The clock, the random source and the connect call are injected, so a test proves the waits, the clamp and the surrender without waiting.

## Async and state
Decided 2026-11-06 (`2026-11-05_copilot-ai-training-sibling-to-autopilot`).
- A hook that subscribes (`ListenEvent`, timers, sockets) returns the unsubscribe from its effect. Every `fetch` takes an `AbortSignal` and the
  effect aborts it on cleanup; a polling or tail loop takes a stop signal and ends on unmount or server shutdown.
- A test proves it: after unmount or shutdown no further request, timer tick or file read happens.
- Enforced by review and tests; no lint rule covers it.

## Security-sensitive code
Decided 2026-11-06 (`2026-11-05_copilot-ai-training-sibling-to-autopilot`).
- A new HTTP server validates every request with hand-written validators (no new validation dependency): body-size cap, unknown fields
  rejected, types and ranges checked, and string ids matched against a strict pattern before they touch a path or a store.
- A local-only server (Copilot) refuses to start unless its enable flag is set, listens only on its configured address, rejects a non-local
  `Origin`, and never logs game text, character names or request bodies (`docs/standards/data-classification.md`).
- Local-only client code is behind a build-time constant so the production bundle does not contain it; a script asserts that on the built output.

Service calls and anonymous endpoints, decided 2026-11-28 (`2026-11-28_discord-calendar-and-game-status-alerts`):
- One service proves itself to another with a signed Ed25519 assertion (`X-Service-Assertion`, as `services-server/src/auth-introspect-client.ts`
  signs and the auth server verifies). The receiver lists which service may call which route.
- An endpoint that needs no sign-in is limited per IP in nginx (`limit_req`) and also validates strictly and caps what it stores.

## Testing
- Tests are co-located `*.test.ts` / `*.test.tsx` (79 of 79 in `game-client`). Pure helpers get unit tests; components are rendered with
  Testing Library and asserted on observable output or the `onSave`-style callback payload (as `PluginConfigModal.test.tsx` does).
- Tests assert concrete behaviour and cover every added branch and error path (`.github/copilot-instructions.md`, "Tests and coverage").

## MUD Builder (`apps/mud-builder-client`, `apps/mud-builder-server`)
Decided 2026-12-24 for work item `2026-12-24_mud-builder-add-room-on-map-drag-snap-and-back-button` (owner's choice).
- **Naming and layout:** helper and store modules are kebab-case (`exit-edit.ts`, `model-ops.ts`, `snippet-store.ts`, `routes/snippets.ts`), React components are
  PascalCase files (`MapPage.tsx`, `RoomEditor.tsx`), and a feature's files sit under `features/<area>/` (client) or `routes/` plus a `*-store.ts` (server). Tests are
  co-located. This overrides the camelCase rule above for these two packages only.
- The Types, Errors, Async and state, Security-sensitive code (hand-written request validators, strict ids, body caps) and Testing decisions above apply.

## Shattered-Maps (`apps/shattered-maps-server`, `apps/shattered-maps-client`)
Decided 2026-12-25 for work item `2026-12-25_map-editor-host-with-server-and-permission-gated-writes` (owner's choices).
- **Naming and layout, server:** kebab-case modules (`role-store.ts`, `map-store.ts`, `routes/map.ts`), as `scrum-poker-server`, `mud-builder-server` and `simulacrum-server` do. Tests are co-located.
- **Naming and layout, Mapper:** new modules in `src/neutral/` match the folder: camelCase helpers (`serviceClient.ts`, `flags.ts`), PascalCase component files, one SCSS module per component.
- The Types, Errors, Async and state, Security-sensitive code and Testing decisions above apply to both packages.

## shatteredarchive-mobile
Kebab-case modules in `dsl-client/features/<area>/` (`plugin-config-storage.ts`); tests live in `__tests__/*-test.ts(x)` (46 of 46);
storage helpers in `plugin-config-storage.ts` also `try`/`catch` and fall back. The Types, Errors and Testing decisions above apply there too.

Formatting and lint: the app's own `lint` script and ESLint config are the rule.

Async and state (decided 2026-11-26, `2026-11-26_mobile-crafting-helper-port-and-hud-docks`): the "Async and state" decision above applies, plus one
requirement in the user's words: timers and loops of autopilot, crafting, user scripts and other plugins "need to continue running for the play
terminal while [it] isn't the active window. While the game is loaded and connected, once initiated, we want to maintain the running state regardless
of which screen the user is looking at."
- Run state and its timers belong to app-lifetime objects (the script engine, plugin host, autopilot controller), never to a screen or component. A
  component's unmount or loss of focus stops only what that component itself started for display.
- "Stop on cleanup" therefore means: on disable, disconnect, character change or an explicit stop. Not on navigation.
- Settings and data stores keep the load / get / save / subscribe shape (`features/autoleveling/autopilot-display-settings.ts`).
- A test proves both halves: the run continues after the screen unmounts, and nothing fires after disable or disconnect.

## Shattered-AI `qwen-cli`
Decided 2026-12-19 for work item `2026-12-19_leaner-archive-expert-answers` (owner's choices).
- **Formatting and lint:** prettier, with double quotes, semicolons, trailing commas and width 200 (the existing style). The project was formatted whole in one
  formatting-only step, so later changes show real differences. `tsc` must pass. No linter.
- **Naming and layout:** modules in `src/` with the test beside them. Benchmark and comparison outputs go in git-ignored folders (`tools/model-bench/runs/`
  is the pattern), never in tracked ones.
- **Testing:** `node:test` through `pnpm test`; every added branch asserts concrete behaviour with fakes for models and servers. In addition a live run against the
  local model, with the owner's go for GPU use.
