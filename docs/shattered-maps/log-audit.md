# The log audit and the description history

Brings the published map's rooms up to what the DSL game last showed of them, and keeps the older descriptions to look at on this machine only.

## Workflow

How data gets into the published map:

```mermaid
flowchart LR
  P["published layer, slices merged"] --> Q["doors from the community database"]
  Q --> R["an area added from the log walk"]
  R --> A["log audit: pnpm audit:rooms"]
  A --> S["apply-audit: newest entry wins, hold list"]
  S --> D["publish-audited into a staged folder"]
  S -->|"local only"| H["description history files"]
  D -->|"owner"| L["local audited folder"]
  L -->|"owner"| PR["wwwroot, then the production deploy"]
```

## Running it

```text
pnpm --filter @shatteredarchive/copilot-server run audit:rooms --logs <game-server log folder> --map <audited folder> --out <audit.json> [--restart]
node services/shattered-maps-core/scripts/apply-audit.mjs --in <map.json> --audit <audit.json> --out <new map.json> \
  --history <history folder> --report <report.json> [--hold <room ids>]
node services/shattered-maps-core/scripts/publish-audited.mjs --in <new map.json> --out <folder> --date YYYY-MM-DD
```

`<map.json>` is the map as one file (the input of `publish-audited.mjs`). The audit saves after every day and skips done days on the next run. About
400 days of logs take a few minutes.

## What counts as a room's text

- Only the DSL's own connection (`dsl-mud.org:4000`) in the `.jsonl` logs, played back as the locator replay plays them.
- Only a view whose title and exits line were both printed, of a room the locator is **sure** of; or the only room of its title whose text is still
  the published one (so a new exit can be learned); or a renamed room, matched by its whole long description.
- A view whose long text is exactly another room's is ignored: the locator is wrong now and then.

## What changes

The newest title and description win, and the title a room had is kept as an older title of the same room (`altTitles`, see `schema.md`), so the game
printing the old one again still places the player; an exit the game showed that the map lacks is added with an unknown target; nothing is removed. A text holding
a name of the test-character matrix (or of a `--names` file) is left alone and counted. **Read the report before publishing**: a newest text can be a
night, weather or event variant. List such rooms in a `--hold` file (one id per line, `#` for comments) and apply again: they keep their text.

## The history (local only)

`<history folder>/<areaId>.json.gz` maps a room id to its distinct descriptions with the first and last day seen (the published text first when the
logs never showed it). The local site serves it at `GET /api/world-map/history/{roomId}` from `WORLD_MAP_HISTORY_DIR`; the world map page shows
**Earlier descriptions** in the description popup and the game client shows a **History** tab. None of this is in a production build:

| Piece | How it is kept out |
|---|---|
| `Controllers/Copilot/WorldMapHistory*.cs` | the web project compiles them only with `CopilotLocal=true` |
| `wwwroot/js/maps/local/` | removed from the production output by the csproj |
| `apps/game-client/src/features/mapHistory/` | behind the build constant `__MAP_HISTORY_LOCAL__` (`MAP_HISTORY_LOCAL`, experimental compose only) |

`Server/scripts/verify-prod-output.mjs` and `scripts/check-local-only.mjs` fail if any of it gets into a production build. The history holds game
text seen in play: it stays in the private data folder and is never committed.

## Tests

`services/shattered-maps-core/src/verify/roomAudit.test.ts`, `scripts/apply-audit.test.mjs`, `apps/copilot-server/src/world/auditCli.test.ts`,
`features/mapHistory/MapHistory.test.tsx`; in the site repository `WorldMapHistoryTests.cs` and `worldmap2-page-parts.test.mjs`.
