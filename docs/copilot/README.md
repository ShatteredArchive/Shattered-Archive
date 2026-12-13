# Copilot (Developer Notes)

Copilot is a **local-only** AI training companion that sits beside Autopilot in the game client. While the owner plays,
a local thin processor reads the game-server logs, local models suggest commands, and the owner approves, corrects (with a
short "why") or rejects them. Corrections and anything the local agent cannot understand become records that a Claude Code
teaching session turns into written artifacts (expert fixes, persona proposals, map corrections). The value of Copilot is
the data and artifacts it produces; the Copilot code itself never ships.

This page is the entry point; the pages next to it are listed under "Pages" below.

## The one rule: nothing Copilot reaches production

Copilot exists only in the dev docker stack (`deploy/docker-compose.shattered-archive-experimental.yml`, reachable on the LAN).
No Copilot code, route, vhost, fixture or data may appear in a production image, compose file or bundle. Three independent
gates enforce it, and two guard scripts prove it:

```mermaid
flowchart LR
  ENV["COPILOT_LOCAL in the process environment or a build ARG"] --> G1["Gate 1: vite define removes the client code"]
  EXP["Experimental compose and edge-copilot.conf only"] --> G2["Gate 2: service, nginx template and alias exist only in dev"]
  CS["CopilotLocal MSBuild property, passed only by deploy-local.ps1"] --> G3["Gate 3: C# types and candidate data"]
  G1 --> CHK["check-local-only, check-workspace-manifests, verify-prod-output"]
  G2 --> CHK
  G3 --> CHK
  CHK -->|"a marker or identifier is found in a production artifact"| FAIL["Phase fails"]
  CHK -->|"none found"| OK["Phase may close"]
  FILES[".env files in the build context"] -.->|"never read for the flag"| ENV
```

Status: all three gates and the guard scripts exist (gate 2: the `copilot-server` service, its nginx template, CSP override and alias,
see [server-api.md](server-api.md); gate 3: the `CopilotLocal` property of `Server.Web.Public.csproj`, proved by
`Server/scripts/verify-prod-output.mjs` in the DSL repo, which builds both shapes and scans them).

### Gate 1: the client build constant

- `apps/game-client/vite.config.ts` defines `__COPILOT_LOCAL__` from `process.env.COPILOT_LOCAL === 'true'`. It is read from the
  **process environment only**, never through `loadEnv`, because `apps/game-client/.env*` files are inside the Docker build
  context: a flag set there would silently ship in a production image.
- The constant is declared in `apps/game-client/src/copilot-local.d.ts`. Vite replaces it with a literal, so with it `false` the
  Copilot branch and everything imported only from it are dropped from the bundle. Every Copilot import in the client must sit behind
  `if (__COPILOT_LOCAL__)` (a dynamic `import()` inside it).
- `deploy/game-client.Dockerfile` has `ARG COPILOT_LOCAL` and `ENV COPILOT_LOCAL=$COPILOT_LOCAL` (empty unless passed). Only the
  experimental compose passes `COPILOT_LOCAL: "true"`; `deploy/docker-compose.yml` must not mention Copilot.
- `services/copilot-core` exports `COPILOT_BUNDLE_MARKER` (`sa-copilot-local-v1`). It is the string the guard looks for in a
  production `dist`, so it must exist only in that package.

### Guard scripts

| Command (from the repo root) | What it checks |
|---|---|
| `pnpm check:local-only` | the production compose files, production Dockerfiles and nginx files (`deploy/nginx` and `deploy/nginx/includes`, except the `edge-copilot*.conf` files) contain no `copilot` (apart from the allowed manifest lines and the two build switches); a built `apps/game-client/dist` (or each `--dist <dir>`) does not contain the bundle marker |
| `pnpm check:private-names` | no private test-character name appears in any file of this repository (needs the private matrix in the DSL repo, so it runs on the owner's machine) |
| `pnpm check:manifests` | every `deploy/*.Dockerfile` stage that runs a frozen `pnpm install` has the `package.json` of every workspace project in its build context before the install, or copies an ancestor folder in full |
| `pnpm test:guards` | the `node:test` suites of both scripts, including a real `vite build` of a tiny entry with the real `vite.config.ts` that proves a flag set only in `.env*` files does not enable Copilot |

Run `pnpm check:local-only` after a production build of the game client (`pnpm --filter @shatteredarchive/game-client build`
without `COPILOT_LOCAL`) to prove the dist is clean.

### Adding a workspace project

Adding or removing a workspace project means updating the `package.json` COPY lines in every `deploy/*.Dockerfile` stage that runs
`pnpm install`, or the next image build fails. A stage that copies `services` (or `apps`) in full already covers projects under it.
`pnpm check:manifests` lists exactly which stage lacks which line.

## Package map

| Path | Role | Status |
|---|---|---|
| `services/copilot-core` | pure logic shared by the client and the server: contracts, colour conversion, log parsing, the reducer, the action classifier, trust policy and confidence, the ledger records, privacy scrubbing, fight safety | built |
| `apps/copilot-server` | the local server (dev compose only, port 65100): health, decisions, tickets, the log tailer, `GET /state`, the character registry, and the model adapters, suggestion producer and correction path (local models only, see [models.md](models.md)), and the teaching side: audit bundles, findings, the owner's acceptance and the training counts ([teacher-loop.md](teacher-loop.md), persona proposals in [persona-feedback.md](persona-feedback.md)) | built; the live model runs are Phase 39 of the plan |
| `apps/game-client/src/features/copilot`, `apps/game-client/src/components/Copilot*.tsx` | the flag-gated client side: API client, settings, command gate, Autopilot link, the floating window with the on/off switch, the Training / AI agent focus row, suggestion review (approve, correct with a why, reject), auto-approval settings, Claude training mode, help ([client.md](client.md), [trust-and-approval.md](trust-and-approval.md), [claude-training.md](claude-training.md)) | built |
| `C:/Projects/Shattered-AI/tools/archive-mcp` (sibling repo) | the experts Copilot asks: the sphere map (`experts/spheres.json`, every expert in one of the four spheres, enforced by the lint) and the `interaction` expert (`archive_interaction`: what to try in a room, from the local `/api/agent/room-hints`); see `doc/copilot-spheres.md` there | sphere map and interaction expert exist |
| `apps/copilot-server/src/world` | the world memory: room views from the log become a candidate map layer (rooms, exits with evidence, what rooms usually hold) and the confidence of a movement suggestion ([world-memory.md](world-memory.md)) | built; candidates are served only by the local shape of the C# site |
| `apps/copilot-server/src/hints`, `suggest/hintFacts.ts`, `docs/userscripts/room-hints` | hints for what to try in a room from the fastest tier that knows: what the owner or Claude taught, the word list, the local model (off unless allowed), then a ticket for Claude; Copilot asks them for every situation ([hints.md](hints.md)) | built, live model runs still to do |
| `services/copilot-core/src/fight`, `apps/copilot-server/src/fight` | fight safety: never start a fight before the monster is looked up in the archive (else `consider`d), and follow a fight in progress by code, with the flee made without a model ([fight-safety.md](fight-safety.md)) | built |
| `services/shattered-maps-core` | the neutral world-map model: schema, identity and link evidence, room baseline, slices, export, SVG renderer, strict validator, publisher, locator, layout ([docs/shattered-maps/schema.md](../shattered-maps/schema.md)) | built, used by the C# site, the game window, the Mapper and the phone |
| `apps/shattered-maps-client` | the Mapper: the viewer and curation tool for the candidate layer, and the Builder export ([docs/shattered-maps/app.md](../shattered-maps/app.md)) | built, dev stack at `maps.shatteredarchive.dev` |
| `.claude/skills/copilot-teach`, `.claude/skills/copilot-train` | the two Claude sessions: teaching (audit the open tickets, write findings) and training (a visible Playwright pilot answers suggestions on the Simulacrum against the merc-mud source) | built; the first live training run is Phase 39 of the plan |

### `copilot-core` contracts

`services/copilot-core/src/contracts.ts` is the shared vocabulary:

- `SPHERES`: `world`, `fighting`, `interaction`, `things` (the knowledge spheres the training is organised by).
- `MODES`: `battle`, `exploration`, `questing`, `leveling`.
- `ACTION_KINDS`: what a command does as far as approval goes. `FLOOR_KINDS` (`spend-or-lose`, `speak`, `irreversible`, `pk`) is the
  hard floor: those are never run without the owner. `unknown` is what anything unrecognised becomes, and it always means "ask".
- `Suggestion`, `Decision`, `Lesson`, `EscalationTicket`: the records of the training loop. Characters appear only as codenames.
- `Confidence` is a finite number in [0, 1] or `null` ("no usable rating", treated as ask).

The package is pure: no file system, network, timer or clock (its `tsconfig.json` sets `types: []`), so the same code runs in the
browser and in Node.

## End to end

Who talks to whom from play to a published map. The server side of it (walk, suggestion, correction, ticket, bundle, finding, acceptance, counts, candidate map) is proved in one pass over real HTTP by `apps/copilot-server/src/bootstrap.endToEnd.test.ts`; the audited map to the C# API and the three surfaces is proved by the publisher, API and renderer tests listed in [docs/shattered-maps](../shattered-maps/). The focus row (Training by default) decides whether a suggestion ever runs without the
owner: in Training every suggestion waits, in AI agent only a rule the owner enabled, with 20 or more of the owner's answers in its
bucket, can run one, and never while the player's emergency stop holds (see [client.md](client.md) and
[trust-and-approval.md](trust-and-approval.md) for the order of those checks).

```mermaid
sequenceDiagram
  actor Owner
  participant Cl as game-client
  participant MUD as DSL MUD
  participant Srv as copilot-server and local agent
  participant Cld as Claude teacher session
  participant Mp as Shattered-Maps
  participant Bld as MUD Builder
  participant Sim as simulacrum
  participant Api as C# map API
  Owner->>Cl: plays
  Cl->>MUD: commands
  MUD-->>Srv: game logs, tailed
  Srv-->>Cl: suggested commands
  Owner->>Cl: approves or corrects with a why
  Cl->>Srv: decisions and notes
  Srv->>Srv: understand the correction or open a ticket
  Srv->>Srv: world memory builds the candidate map
  Owner->>Cld: starts a teaching session
  Cld->>Srv: scrubbed bundle
  Cld-->>Srv: findings and artifacts
  Cld->>Mp: audited map corrections
  Owner->>Mp: reviews candidates
  Mp->>Bld: export preview
  Owner->>Bld: commits the area
  Bld->>Sim: area loaded
  Mp->>Api: audited map file published with the C# data
  Api-->>Cl: map slices for the map window
```

## Pages

| Page | Holds |
|---|---|
| [client.md](client.md) | the window, the switch, the focus row, review, settings, the command gate |
| [trust-and-approval.md](trust-and-approval.md) | the order of the policy checks, the hard floor, earned confidence |
| [server-api.md](server-api.md) | the routes of `copilot-server` and the suggestion to command flow |
| [connection-labels.md](connection-labels.md) | which game every answer and send belongs to: the `world` fields, the window's "Receiving from / Sending to" line, the send block on a mismatch |
| [needs.md](needs.md) | hunger and thirst: the fixed steps the code proposes on the Simulacrum, and the checks on the model |
| [auditing.md](auditing.md) | auditing mode: record what happened on the DSL from offline logs, replay it on the Simulacrum, report the differences; the steps, the verdicts and the limits |
| [log-pipeline.md](log-pipeline.md), [characters.md](characters.md), [models.md](models.md) | log tailing and reduction, the character registry, the model adapters |
| [teacher-loop.md](teacher-loop.md), [persona-feedback.md](persona-feedback.md), [hints.md](hints.md) | tickets, findings and graduation, persona proposals, the hint tiers |
| [world-memory.md](world-memory.md), [fight-safety.md](fight-safety.md) | the candidate map and walked evidence, looking up before a fight |
| [claude-training.md](claude-training.md) | Claude as trainer on the Simulacrum, with its gates |

The map side is in [docs/shattered-maps](../shattered-maps/).

## Tests

- `pnpm --filter @shatteredarchive/copilot-core test`, `pnpm --filter @shatteredarchive/copilot-server test`, `pnpm --filter @shatteredarchive/shattered-maps-core test` and `pnpm --filter game-client test` (the Copilot files are under `features/copilot` and `components/Copilot*`).
- `pnpm test:guards` for the guard scripts, which also run the `copilot-train` helpers.
