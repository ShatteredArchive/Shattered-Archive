# Edge-case classifiers

A catalog of edge cases that have bitten, or will bite, any work touching a given feature or technology. `/tech-plan` applies it when
planning, `/implement-plan` proves each applicable classifier and adds the ones it discovers, `/pr-review` checks the diff against it.
The goal is that a mistake made once (a dark form whose scrollbar stayed light) is caught on every later piece of work.

One file per feature or technology, named for the topic (`theming-dark-mode.md`, `http-endpoints.md`, `react-forms.md`). A file holds
classifiers; a classifier is one edge case phrased so it can be checked against any new work in that area.

## File format

```
---
topic: <what this file covers>
prefix: <a readable word from the topic, up to 8 capital letters, unique across files>
applies-when: <keywords a skill matches against the work: technologies, UI kinds, data kinds, paths>
---
```

then one section per classifier:

```
### <PREFIX>-NN <the edge case in one line>
- Applies when: <the condition that makes it relevant to a piece of work>
- Edge case: <what goes wrong, concretely>
- Required behaviour: <what must be true instead>
- Verify: <test, API call or screenshot that proves it; say what must be visible or asserted>
- Origin: <work item slug, bug or PR that taught it; "general" for platform behaviour>
```

The front matter is YAML: put any value containing `: ` or starting with a quote, `[`, `{` or `#` in double quotes.

Rules: ids are never reused or renumbered (a retired classifier is marked `Retired:` with the reason and stays); one edge case per
classifier; phrase it by the **category of mistake**, not the one component it happened in; no Personal or Restricted values
(`docs/standards/data-classification.md`); a `Verify` line that only says "check manually" is not enough: name what to look at.

## Index

Skills read this table to choose files; keep it current whenever a file is added or its `applies-when` changes.

| File | Prefix | Applies when |
|---|---|---|
| [theming-dark-mode.md](theming-dark-mode.md) | TH | themed or dark/light UI: forms, modals, panels, lists, anything with colors that follow a theme |
| [persisted-settings-and-defaults.md](persisted-settings-and-defaults.md) | SETTINGS | saved settings or user config merged with defaults; localStorage / AsyncStorage / cloud-synced settings; settings import and migrations; rows rebuilt from named fields; editors over a stored list that does not keep the user's order; editable lists of rows |
| [expo-native-upgrade.md](expo-native-upgrade.md) | EXPO | Expo / React Native SDK upgrades; `expo prebuild` and committed `android/` / `ios/` folders; config plugins; native module changes; package pins and `minimumReleaseAge` |
| [local-only-features.md](local-only-features.md) | LOCAL | local-only / dev-docker-only features; build flags; compose profiles; nginx, csproj and Dockerfile files shared with production; adding a workspace project |
| [log-tailing.md](log-tailing.md) | LOGTAIL | following growing, rotated or gated jsonl logs (game-server logs, SOH gate, offset checkpoints) |
| [auto-approval-policy.md](auto-approval-policy.md) | AUTOAPPR | an agent proposing actions with approval, auto-approval, confidence thresholds, hard floors and escalation |
| [game-data-privacy.md](game-data-privacy.md) | PRIVNAME | game text (logs, chat, room text, whoisic) exported, summarised, scrubbed or committed; character names and codenames |
| [ansi-color-handling.md](ansi-color-handling.md) | ANSI | ANSI escape sequences, the BEL character and DSL `{X` colour codes: parsing, storing, converting, stripping |
| [cloud-synced-user-content.md](cloud-synced-user-content.md) | CLOUDSYNC | cloud sync, Save/Load to cloud, /api/user-content, UserRecord kinds, whole-collection PUT, personal overrides, web and mobile sharing stored data |
| [served-fallback-data.md](served-fallback-data.md) | FALLBACK | bundled offline snapshots served when an upstream call fails; web-server proxy; SHATTEREDARCHIVE_BASE |
| [world-map-identity.md](world-map-identity.md) | MAPID | building a room/area/world map from observations: identity, fixtures, transient contents, baselines, fog of war, peek, room search |
| [admin-tooling.md](admin-tooling.md) | ADMIN | admin or operator tools that issue privileged commands: command catalogs, destructive and bulk commands, confirmation, showing results |
| [shared-event-bus.md](shared-event-bus.md) | EVENTBUS | subscribing to events on the shared dispatcher (`ListenEvent`, `DispatchEvent`, `game:remote-server:*`): listener keys, replaced listeners, hot reload |
| [pointer-interaction.md](pointer-interaction.md) | POINTER | a surface that pans, zooms or drags (map, canvas, floating window) with clickable children: pointer capture, drag deltas, the wheel, drop points, text selected while dragging, redrawing it from different content, a drag on an item versus a pan, shortcut keys typed in a field, a transformed stage that keeps its first raster scale (soft text when zoomed) |
| [live-stream-views.md](live-stream-views.md) | LIVESTRM | views that capture a live stream (GMCP, socket output, tailed logs) in memory: buffers, caps, listeners |
| [work-item-folders.md](work-item-folders.md) | WORKITEM | moving, renaming, closing or signing off plans and work-item folders; closed-incomplete; marking a plan COMPLETE |
| [public-page-seo.md](public-page-seo.md) | SEO | public Razor views and search engines: titles, meta descriptions, generated page text, sitemaps, per-entity pages |
| [public-page-content.md](public-page-content.md) | PUBPAGE | wording, hints, tooltips, labels and links on public pages, and what of the Archive's own bookkeeping they show |
| [source-imports.md](source-imports.md) | SRCIMP | a server filling a stored copy from a mounted folder or another service's routes: import, load from source, replace, gunzip, manifests, withhold lists |
| [command-templates.md](command-templates.md) | CMDTPL | stored command templates with placeholders (`{name}`, `<potion>`) filled in when sent to the game: autopilot buff, fight, in-combat and initiation commands, aliases |
| [web-archive-crawl.md](web-archive-crawl.md) | WEBARCH | crawler, scraper, forum archive, snapshot of a login-protected website, Playwright session, session id in URLs, raw HTML snapshots, browsing archived third-party HTML, resume after interruption |
| [automation-run-loops.md](automation-run-loops.md) | RUNLOOP | long-running automation loops (autopilot engine): backstop timers, lap waits, retries and re-arming buffs, pause versus stop, command queue and lag, timers across a dropped connection, a stop-all control, any plugin or agent that sends game commands, typed-input commands, events and text that arrive separately, a new run mode, a fight someone else started |
| [connection-lifecycle.md](connection-lifecycle.md) | CONNLIFE | live connections (WebSocket, TCP): connect, drop, replace, reconnect, state gated on being connected or learned during a session |
| [mobile-screen-insets.md](mobile-screen-insets.md) | INSET | React Native modals and pages that draw a header or footer action at a screen edge: status bar, cutout, navigation bar, edge-to-edge, keyboard; a text input with results in landscape |
| [web-to-app-port.md](web-to-app-port.md) | PORT | porting a web-client feature to the mobile app: events and helper modules the web produces in plugins, the script runtime or other folders; web changes carried over as a patch |
| [test-environments.md](test-environments.md) | TESTENV | tests that drive a client (browser, emulator, device) against an environment: production defaults, dev settings, sign-in and cloud writes during a test, test accounts |
| [api-response-caching.md](api-response-caching.md) | APICACHE | a server-side or proxy response cache in front of per-request headers (CORS, Vary) or query parameters; public endpoints read cross-origin; server-rendered fragments cached in the browser |
| [unread-indicators.md](unread-indicators.md) | UNREAD | unread dots, counts and badges derived from a message list: chat panes, tab badges, last-seen markers, frozen or hidden views |
| [overlay-layout.md](overlay-layout.md) | OVERLAY | menus, popovers, dropdowns and panels inside a window or viewport that clips them; small window sizes |
| [push-notifications.md](push-notifications.md) | PUSH | push notification sends (FCM, web push), reminder schedulers, delivery metrics, quiet hours and local-time windows |
| [optional-services.md](optional-services.md) | OPTSVC | a third-party SDK, uncommitted key or config, or hosted address that a build from source may not have; defaults that point at hosted services |
| [repo-governance.md](repo-governance.md) | GOV | GitHub rulesets, required checks, CI branch filters, promotion branches, merge methods, approvals, publishing a repository |
| [privacy-compliance.md](privacy-compliance.md) | PRIVACY | privacy notices, store privacy forms, SDK data collection, permissions, consent, age gates and signals, app store submission |
| [staged-estimates.md](staged-estimates.md) | STAGED | estimates and calculators over more than one stage (a reclass, level bands): per-stage inputs, typed overrides, a missing stage choice |
| [react-component-tests.md](react-component-tests.md) | RTEST | React component tests under jest and jsdom: open or selected state asserted through CSS-module class names, shared `jest.mock` stubs whose spies a test cannot reach, a test that clicks a menu item and checks what it opened |
| [log-extraction-pipelines.md](log-extraction-pipelines.md) | LOGPIPE | log jobs with more than one stage (extract, parse, summarise, publish): a new line type or parser rule, extractors that filter lines, stub or cached extracts, Server.Jobs adhoc processors |
| [search-filters.md](search-filters.md) | FILTER | search filter forms: fields on the page against the server rules, minimum and maximum pairs, sort options, numeric binding, suggestion boxes and their limits |
| [dependency-remediation.md](dependency-remediation.md) | DEPS | Dependabot and security advisories, dependency upgrades, removing a library or feature, pnpm overrides and the lockfile, libraries that load WASM or model files at run time under a content security policy |
| [injected-markup.md](injected-markup.md) | MARKUP | markup injected into a React component with `dangerouslySetInnerHTML` (an svg drawing, rendered html) that renders again for other reasons: pan, zoom, drag, hover, selection marks set on injected elements |
| [client-session-recording.md](client-session-recording.md) | CLOGREC | a client recording its own session (game output and typed commands) on the player's device: hidden password echo (SOH), storage limits and quota, buffered writes, downloading or sharing a recording |
| [local-stored-assets.md](local-stored-assets.md) | LOCASSET | a window that lists, plays, downloads or deletes files the player stored in the browser (IndexedDB): uploaded sounds, settings or rules that refer to a stored file by id, decoded or cached copies of a stored file |
| [shared-workspace-packages.md](shared-workspace-packages.md) | WSPKG | a workspace package that nothing imported gaining its first browser and Node consumers: module format, Dockerfile build order, lockfile importers, jest mapping |
| [hidden-input-fields.md](hidden-input-fields.md) | HIDIN | a text field that masks a typed secret (the command input during a password prompt): echo, history, events, keep-input, dictation, the reveal eye, text left when the mask ends, the caret after a real press on the eye |
| [moved-projects.md](moved-projects.md) | MOVE | moving, renaming, archiving or consolidating a repository or folder; an app imported from a sibling repo; compose mounts, docs-hub roots and hook paths naming the old location; a running service rebuilt from a new source (container name, port, network, edge route, cutover, rollback) |
| [map-legend.md](map-legend.md) | LEGEND | a map legend or key filtered by the marks in the picture: a mark added to the shared renderer, a legend row naming a mark, keys that follow a redraw, marks a viewer adds over the picture |
| [game-text-state.md](game-text-state.md) | GAMETEXT | state kept from the game's text: inventory, equipment, ability listings, counters changed by messages between listings |
| [second-window.md](second-window.md) | POPOUT | a second browser window drawn by the same page: detached panels, pop-outs, portals into another document, picture-in-picture |
| [layout-hand-off-files.md](layout-hand-off-files.md) | HANDOFF | a JSON file handed from one package or app to another, each with its own hand-written reader: layout files between the Builder and the Mapper, export and import formats, a format defined in a doc and read in two places |
| [terminal-write-path.md](terminal-write-path.md) | TERMW | text rewritten between the game's output and xterm (wrapping, filtering): `shatteredarchive:write-terminal`, `xterm.write`, cursor column counted from text, escape sequences split across chunks |
| [service-permission-gates.md](service-permission-gates.md) | GATE | a server that lets anyone read and only some accounts write: role or tier checks on write routes, whole-document saves, cookie-authenticated browser clients, a map or layout edited by several people |
| [continuous-audio.md](continuous-audio.md) | AUDIO | sound that keeps playing: ambient loops, music, scheduled one-off sounds, Web Audio sources that stay alive, sound beside text to speech or dictation |
| [retiring-features.md](retiring-features.md) | RETIRE | removing or replacing an editor, page or route; deleting code that read a browser storage key users filled with their own work |

## How the skills use it

1. **Select.** From the work's affected areas and what it builds, pick every file whose `applies-when` matches (when unsure, include it).
2. **Apply.** Every classifier in a picked file whose *Applies when* is true becomes a row in the plan's edge-case table, with a test
   or verification. "Not applicable" is allowed only with a one-line reason in the plan.
3. **Propose, confirm, then add.** Any reusable edge case found while planning, implementing, reviewing or at the user's sign-off
   (something the user finds wrong while testing is the strongest source) is drafted as a classifier and shown to the user. It is
   written into the matching file (or a new file plus an index row) only after the user confirms it; the user may reword it first.
   Skills never add a classifier unasked.
