# Tech plan: Calendar, Discord and game status notifications

Item: item.md · Scope: scope.md · Evaluation: delivery-host-evaluation.md · Planned against: release/dev @ a2d812d (with uncommitted
changes), DSL main @ 9407cfab, shatteredarchive-mobile main @ 206e63f · Date: 2026-11-28
Standards: docs/standards/typescript.md (extended), csharp.md, scss.md, kotlin.md (new)  ·  Data classification: restricted
Edge-case catalog: connection-lifecycle, local-only-features, persisted-settings-and-defaults, theming-dark-mode, test-environments,
game-data-privacy, automation-run-loops, admin-tooling, ansi-color-handling, mobile-screen-insets, overlay-layout, expo-native-upgrade,
live-stream-views, api-response-caching, web-to-app-port, push-notifications (new), optional-services (new)  ·  Classifiers added (user-approved): PUSH-01, PUSH-02,
PUSH-03, OPTSVC-01 (proposed and declined: two connection cases and three push cases, kept below as E rows)

## Goal

A player on the web client or the Android app can opt in, without an account, to push notifications for calendar events, chosen Discord
mentions, game up or down, and Shattered Archive availability notices, within their allowed hours. Three source services (calendar, Discord
bot, game listener) each run on their own, and a Node notification service delivers. With no Firebase configuration everything still builds
and runs, and push says it is unavailable and why.

## Out of scope

- Creating Discord events, writing to the Google Calendar, bot commands, chat bridging.
- iOS notifications.
- Firebase topics (the owner chose batched sends for everything).
- Auto-removing all-day notifications at the end of the day.
- The listener logging in or sending any byte to the game.
- Production deploys, DNS, certificates and the Discord server invitation of the bot (owner's steps, listed under Owner prerequisites).

## Behaviour decided (owner, 2026-11-28)

| Topic | Rule |
|---|---|
| Opt-in | No account needed. One registration per installation. |
| Sources | `availability` (on by default, Shattered Archive up, down or maintenance notices only), `calendar`, `mention:<key>`, `game-uptime`, `game-broadcast` (all opt-in) |
| Allowed hours | 08:00 up to 20:00 in the person's IANA timezone. Outside them a message is delivered silently, unless the source has "also outside 8am-8pm" on |
| Do Not Disturb | Per source "break through Do Not Disturb", Android only, needs the system permission |
| Reminders | Any number of lead times, each 1 to 10080 minutes. Presets 5, 30, 60 |
| All-day entries | Silent, at 08:00 `America/Chicago` on each day the entry covers, stays until swiped, next day replaces it |
| Game time | The game and calendar are Central time. Reminder text shows the person's local time and Central time |
| Repeats | Collapse keys on both platforms, with the same value as the notification tag |
| Sending | Batches of 500 tokens, dead tokens pruned, counts labelled "accepted" |
| Retry | Backoff with jitter, wait clamped at 10 minutes, give up after 3 days, stay up and report unhealthy |
| Source available | Firebase is optional everywhere. It is loaded lazily and only when configured; nothing defaults to the owner's hosted services |

## Contracts

Ports (register in `docs/ports.md`): notify 23000, calendar 24000, discord-bot 25000, game-listener 26000. Only notify is reachable through
the edge, at `https://notify.shatteredarchive.dev`.

Public notify routes (`Cache-Control: no-store`, body limit 64 KB, unknown fields rejected):

| Route | Request | Answer |
|---|---|---|
| `GET /api/sources` | - | `[{key,label,defaultOn,supportsLeads}]` (a source with no configured producer is not listed) |
| `GET /api/web-config` | - | public Firebase web config and VAPID public key, or 503 |
| `POST /api/devices` | `{platform:'web'\|'android',token,timezone,capabilities:{channels:string[],dndAccess:boolean}}` | 201 `{deviceId,deviceSecret}` |
| `GET /api/devices/:id` | header `x-device-secret` | `{timezone,sources}` |
| `PUT /api/devices/:id` | secret; `{token?,timezone?,capabilities?,sources?}` | 200 same shape as GET |
| `DELETE /api/devices/:id` | secret | 204 |
| `POST /api/push/register-token` | legacy `{deviceId,fcmToken,platform}` (a bearer header is ignored) | 200 `{deviceId,registeredAt}` |
| `DELETE /api/push/register-token/:deviceId` | legacy | 200, or 404; removes legacy rows only |

`sources` is `{ "<key>": {enabled, anyTime, bypassDnd, leads?: number[]} }` and holds only values that differ from the source's default.

Internal routes (never proxied by the edge; signed assertion with `aud`):

| Route | Caller | Request | Answer |
|---|---|---|---|
| notify `POST /internal/events` | discord-bot (`mention:*` only), game-listener (`game-*` only) | `{source,eventId,title,body,occurredAt,collapse?}` | 202 `{sent}`; 409-free: a repeated `eventId` answers `{sent:false}` |
| notify `POST /internal/announcements` | shattered-web | `{announcementId,message}` | `{recipientCount,acceptedCount,failedCount}` |
| notify `GET /internal/metrics` | shattered-web | - | runs of the last 90 days and totals by error code |
| calendar `GET /events?from&to` | notify | ISO instants, window up to 62 days | `{fetchedAt,stale,events:[{uid,start,end,title,allDay,startDate?,endDate?}]}` |
| listener `GET /status` | notify, or an operator | - | `{state,since,transitions[]}` |

Delivery values: channels `alerts-v1`, `quiet-v1`, `urgent-v1`. Channel choice: `urgent-v1` when `bypassDnd` and the device has access and
(inside hours or `anyTime`); else `alerts-v1` when inside hours or `anyTime`; else `quiet-v1`. Collapse key = base64url SHA-256 prefix of a
stable subject, at most 32 characters: reminders `(uid, instance start)`, all-day `(uid)`, mentions `(source)`, uptime `(game)`; an
announcement has none. TTL: reminder until the event starts, all-day until the Central day ends, mention 12 h, uptime 1 h, announcement 24 h.

A registration from an old app build (no capabilities) receives only `availability`, and only inside 08:00-20:00 Central, because it cannot
be silenced.

## Without Firebase (graceful degradation)

| Part | "Configured" means | Without it |
|---|---|---|
| Android build | `google-services.json` is present when Gradle and Metro run | Build succeeds and prints one line naming what is left out; no Google Gradle plugin is applied; the Firebase packages are not linked; push, analytics, crash reporting and performance reporting are off |
| iOS build (later) | `GoogleService-Info.plist` is present | Same rule through the same check; today iOS already uses stubs |
| Android run | Configured and Firebase can give a token | No Google Play services or a token error: the notifications card says unavailable and why; nothing crashes |
| Web build | `VITE_NOTIFY_API` is set | No menu item, no Firebase chunk requested |
| Web run | The server answers `/api/web-config` and the browser supports push | The window names the reason (not set up by this server, browser not supported, blocked) and what to do |
| notify service | A service-account key file is present | It starts, reports `delivery: not configured`, never loads `firebase-admin`, and answers 503 to registration and announcements; sources still run |
| C# site | `Notify__BaseUrl` is set | The announcements page says it is not configured |

There is no default notification address in either client: the owner's builds set `VITE_NOTIFY_API` and `EXPO_PUBLIC_NOTIFY_API`, a fork sets
its own or none. The guidance lives in `docs/notify/firebase-setup.md`: what each file or value is, where it goes, what works without it,
how to confirm which build you have, and that none of these files is committed.

## Owner prerequisites

| # | What | Needed by |
|---|---|---|
| P1 | Firebase service-account key file for notify (git-ignored `apps/notify-server/secrets/`), a Firebase web app config and a VAPID key | Phase 5 |
| P2 | Discord application, bot token, Message Content intent, an administrator of the community server adds the bot, the role id of `@game-status` | Phase 7 live check |
| P3 | Permission to open the standing connection to the game from a chosen host | Phase 8 live check |
| P4 | DNS and certificate for `notify.shatteredarchive.dev`, front proxy deploy, production stack deploy, legacy import run, C# deploy | After Phase 13 |

## Workflows (before and after)

### W1 — Android push registration        changed by: Phases 4, 9, 12
Before (`dsl-client/features/push/push-token-registration.ts:81` `initPushTokenRegistration`; `DSL/.../PushController.cs:24`)

```mermaid
sequenceDiagram
    participant App
    participant Site as C# site
    App->>App: signed in
    App->>Site: POST register-token with bearer
    Site->>Site: save row keyed by account and device
    App->>Site: DELETE register-token on sign out
```

After

```mermaid
sequenceDiagram
    participant App
    participant FCM
    participant Notify as notify service
    App->>App: CHANGED notifications turned on, or already signed in at upgrade
    App->>FCM: get token
    App->>Notify: NEW POST api/devices with timezone and capabilities
    Notify->>FCM: NEW dry run check of the token
    Notify-->>App: NEW device id and secret
    App->>Notify: NEW PUT preferences
    App->>Notify: CHANGED DELETE only when notifications are turned off
```

### W2 — Admin announcement        changed by: Phases 4, 9
Before (`DSL/.../AnnouncementsController.cs:50` `Send`)

```mermaid
flowchart TD
    A["Admin sends text"] --> B["Site scans device rows"]
    B --> C["Site sends one token at a time"]
    C --> D["Delete row only on Unregistered"]
    D --> E["Save audit with delivered and failed"]
```

After

```mermaid
flowchart TD
    A["Admin sends availability notice"] --> B["CHANGED: site signs and posts to notify"]
    B --> C["NEW: notify picks devices and channel by local hour"]
    C --> D["NEW: batches of 500"]
    D --> E["NEW: prune dead tokens and record the run"]
    E --> F["CHANGED: site saves audit with accepted and failed"]
```

### W3 — A source event reaches a person        new in Phases 4, 6, 7, 8 (no earlier workflow)

```mermaid
flowchart TD
    A["NEW: calendar tick, mention or uptime change"] --> B{"NEW: event key already recorded"}
    B -- "yes" --> Z["NEW: send nothing"]
    B -- "no" --> C["NEW: record the key"]
    C --> D["NEW: select opted-in devices"]
    D --> E{"NEW: inside allowed hours or any time"}
    E -- "yes" --> F["NEW: alerts or urgent channel"]
    E -- "no" --> G["NEW: quiet channel, silent"]
    F --> H["NEW: batch, send, prune, count"]
    G --> H
```

### W4 — Game listener connection        new in Phase 8 (no earlier workflow)

```mermaid
stateDiagram-v2
    [*] --> Disabled
    Disabled --> Connecting: NEW enabled and lock held
    Connecting --> Connected: NEW socket open
    Connecting --> Waiting: NEW attempt failed
    Connected --> Waiting: NEW socket lost
    Waiting --> Connecting: NEW backoff elapsed
    Waiting --> GivenUp: NEW 3 days without success
    GivenUp --> [*]: NEW process stopped by operator
```

### W5 — App start with Firebase        changed by: Phase 11
Before (`M/app/_layout.tsx:8,52,67`, static imports in `features/crash`, `analytics`, `diagnostics`, `push`)

```mermaid
flowchart TD
    A["Gradle applies Firebase plugins"] --> B{"google-services.json present"}
    B -- "no" --> C["Build fails"]
    B -- "yes" --> D["App imports Firebase modules at start"]
```

After

```mermaid
flowchart TD
    A{"NEW: build check for the config file"} -- "absent" --> B["NEW: no plugins, no native link, print what is off"]
    A -- "present" --> C["CHANGED: plugins applied and packages linked"]
    B --> D["NEW: app starts, Firebase loaders return nothing"]
    C --> E["NEW: Firebase modules loaded on first use"]
```

## Standards applied

- **TypeScript** (docs/standards/typescript.md): camelCase modules, `unknown` narrowing, fail-safe storage, abortable fetches and stop
  signals, the upstream retry rule, signed service calls, limited anonymous endpoints, no message bodies or tokens in logs, co-located tests.
- **SCSS** (scss.md): one module per component, palette block, `color-scheme: dark`.
- **C#** (csharp.md): client class beside the existing hub client, `BadRequest(new { error })`, xunit with hand-written fakes, async tests.
- **Kotlin** (kotlin.md): local Expo module shape, report failures to JavaScript, Jest contract tests plus Kotlin unit tests.
- **Mobile TypeScript**: kebab-case in `features/<area>/`, `__tests__/*-test.ts(x)`.
- Naming of new services follows the existing pattern `apps/<name>-server` with logic that is shared or pure in `services/<name>-core`.

## Edit map

Paths are in `ShatteredArchive` unless prefixed `DSL/`, `M/` (`shatteredarchive-mobile/dsl-client/`) or `AI/` (`Shattered-AI/`).
"Dockerfiles+jest" means: every `deploy/*.Dockerfile` manifest list, `pnpm-lock.yaml`, `jest.config.cjs:17` and `:36`.

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| `services/services-server/src/index.ts` | 1-6 | `export *` | export the two new modules | 1 |
| `services/services-server/src/service-assertion.ts` | new | - | key provision, sign with `aud`, verify, replay cache, caller guard | 1 |
| `services/services-server/src/retry-supervisor.ts` | new | - | backoff, jitter, clamp, surrender, fatal errors, single flight | 1 |
| `services/calendar-core/`, `apps/calendar-server/` | new | - | ICS parse and expansion; HTTP service | 2 |
| `services/notify-core/` | new | - | pure delivery rules | 3 |
| `apps/notify-server/` | new | - | store, API, sender, health check, metrics, import CLI | 4, 6, 9 |
| Dockerfiles+jest | - | `LOCAL_CONFIG_PACKAGES` | each new project | 2, 3, 4, 7, 8 |
| `docs/ports.md` | 23 | `# Scrum Poker` | register 23000, 24000, 25000, 26000 | 2, 4, 7, 8 |
| `deploy/docker-compose.yml` | 689-697 | `volumes:` `sa-service-pubkeys` | services, data volumes, `sa-notify-pubkeys` volume, networks | 2, 5, 7, 8 |
| `deploy/docker-compose.shattered-archive-experimental.yml` | 698, 866 | `scrum-poker-server:`, `volumes:` | same for the local stack (listener not enabled) | 2, 5, 7, 8 |
| `deploy/nginx/edge-subdomains.conf` | 58, 605 | `limit_req_zone`, `server_name scrum-poker` | notify zones and server block, `/internal/` 404 | 5 |
| `deploy/nginx/includes/tls-dev.conf` | 415 | `server_name scrum-poker` | HTTPS twin of the block | 5 |
| `deploy/scripts/add-hosts.ps1`, `add-hosts.sh` | 16, 26 | scrum-poker host line | add the notify host (the wildcard certificate already covers it, `setup-certs.ps1:24`) | 5 |
| `.gitignore` | end | - | notify, bot and listener secrets and data | 4, 7, 8 |
| `services/services-server/src/telnet-client-service.ts` | 37, 58, 112, 291 | `constructor`, `Connect`, `blockBuffer.push` | optional connect timeout, keepalive, no block retention | 8 |
| `types/types-server/src/mud-client-types/telnet-client.ts` (and `.d.ts:2`) | 3 | `interface TelnetClientProps` | the three optional properties | 8 |
| `apps/discord-bot-server/` | new | - | mention relay | 7 |
| `apps/game-listener-server/` | new | - | listener, uptime history, capture | 8 |
| `DSL/Server/Server.Web.Public/Controllers/AnnouncementsController.cs` | 33-103, 131 | `_pushSender`, `Send`, `List` | forward to notify; add metrics passthrough | 9 |
| `DSL/.../Services/Notify/NotifyClient.cs`, `Models/NotifyOptions.cs` | new | - | signed client with its own key pair | 9 |
| `DSL/.../Services/AuthHub/ServiceAssertion.cs` | 17 | `class ServiceAssertion` | optional `aud` in `Sign` | 9 |
| `DSL/.../Program.cs` | 154-162 | `FirebaseOptions`, `IFirebasePushSender` | register NotifyClient, remove push registrations | 9 |
| `DSL/.../Controllers/PushController.cs`, `Services/Push/FirebasePushSender.cs`, `Models/FirebaseOptions.cs` | all | - | remove after cutover | 9 |
| `DSL/.../Server.Web.Public.csproj`, `appsettings.json` | 60, 21 | `FirebaseAdmin`, `"Firebase"` | remove; add `Notify` section | 9 |
| `DSL/.../Views/Admin/Announcements.cshtml` | 12, 15, 26 | `every device`, `Delivered` | availability wording, "Accepted" | 9 |
| `DSL/Server/docker-compose.yml`, `docker-compose-prod.yml` | 105, 80 | `AuthHub__PublicKeyPublishPath` | `Notify__*` env and the notify key volume | 9 |
| `DSL/nginx/shattered_archive.site` | 783, 1123 | `DEV: scrum-poker`, `server_name shatteredarchive.com` | notify front block; `.com` `/api/push/` route to notify | 9 |
| `apps/game-client/package.json` | dependencies | - | `firebase` 13.4.0 | 10 |
| `apps/game-client/src/features/notifications/` | new | - | API client, store, push token, worker handlers | 10 |
| `apps/game-client/src/notify-sw.ts` | new | - | service worker entry | 10 |
| `apps/game-client/src/components/NotificationsWindow.tsx`, `NotificationsHelp.tsx`, `styles/NotificationsWindow.module.scss` | new | - | settings window and help | 10 |
| `apps/game-client/src/components/MainMenuBar.tsx` | 13, 112 | `onOpenAccount`, `Account…` | "Notifications…" menu item | 10 |
| `apps/game-client/src/pages/MainContainer.tsx` | 328, 405 | `onOpenAccount=`, `<AccountModal` | open and render the window | 10 |
| `apps/game-client/vite.config.ts` | 118-125 | `input:` | worker entry emitted as `/notify-sw.js` | 10 |
| `deploy/game-client.Dockerfile` | 47, 58 | `ARG VITE_SITE_API` | `VITE_NOTIFY_API` | 10 |
| `deploy/nginx/game-client.conf` | 14 | `location = /index.html` | `no-cache` for the worker file | 10 |
| `deploy/nginx/includes/security-headers-scripting.conf`, `-dev.conf` | 36, 19 | `Content-Security-Policy` | `connect-src` for notify and the two Firebase hosts | 10 |
| `M/firebase-availability.js`, `app.config.js` | new | - | the one build-time check; sets `extra.firebaseConfigured` | 11 |
| `M/react-native.config.js` | 4-13 | `const firebase` | also leave Android unlinked when not configured | 11 |
| `M/plugins/withAndroidGradleCustomizations.js`, `M/android/app/build.gradle`, plugin tests | 45-47, 175; 5-7 | `FIREBASE_APPLY_PLUGINS`, `apply plugin` | apply only when the file exists | 11 |
| `M/features/firebase/firebase-loaders.ts` | new | - | lazy loaders that return null when not configured | 11 |
| `M/features/crash/crashlytics.ts`, `analytics/analytics-tracking.tsx`, `diagnostics/timing-diagnostics-firebase.ts`, `push/push-token-registration.ts` | 3; 7; 1-2; 11 | `@react-native-firebase` | use the loaders, no static import | 11 |
| `M/app/_layout.tsx`, `M/app/(tabs)/settings.tsx` | 24; 632 | `recordError(`, `crash(getCrashlytics())` | tolerate absence; hide the crash test button | 11 |
| `M/modules/notification-channels/` | new | - | channels, DND access, show notification | 11 |
| `M/features/push/push-token-registration.ts`, `.ios.ts` | all | `initPushTokenRegistration` | register with notify, anonymous, migration | 12 |
| `M/features/push/notify-api.ts`, `notification-settings-storage.ts`, `foreground-messages.ts` | new | - | client, state, foreground display | 12 |
| `M/app/_layout.tsx` | 53, 67 | `initPushTokenRegistration` | start the foreground listener | 12 |
| `M/app/(tabs)/settings.tsx` | 226, 611 | `SettingsScreen`, `<AccountSection` | render the notifications card | 12 |
| `M/components/NotificationSettingsCard.tsx` | new | - | the card | 12 |
| `AI/tools/mobile-test/lib/origins.mjs`, `origins.test.mjs` | - | origin checks | require a local notify origin | 12 |
| `deploy/privacy.html` | 10, 359, 456, 507-518, 545, 695-702, 730 | `Push notifications` | new purpose, anonymous registration, sources, removal | 13 |
| `docs/notify/`, `docs/calendar/`, `docs/discord-bot/`, `docs/game-listener/`, `docs/game/notifications.md`, `M/../docs/features/notifications.md` | new | - | developer and player docs | each phase, 13 |
| `docs/agent/services-map.md`, `docs/game-client.md`, `docs/deploy.md` | - | - | add the services, or record "checked, no change" | 13 |
| `AI/doc/tooling.md` | - | - | checked, no change (no new AI tool) | 13 |
| `docs/docker.md`, `docs/game/user-account.md` | - | - | doc-impact hits: new services and volumes; the new menu item | 13 |
| `docs/auth-server.md`, `docs/agent/auth-service.md`, `docs/copilot/*.md`, `docs/scrum-poker.md`, `docs/shattered-maps/*.md`, other doc-impact hits | - | - | checked, no change expected: they name an edited file (edge, CSP, hosts, jest or a `game-client` build file) for another feature; confirm each in test-results.md | 13 |
| `docs/notify/firebase-setup.md`, repository `README.md` of both repos | new; - | - | setup and degradation guidance, link from the READMEs | 4, 10, 11, 13 |
| `scripts/check-optional-firebase.mjs` and its test | new | - | the main web bundle contains no Firebase code | 10 |

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by (phase, test) |
|---|---|---|---|---|
| E1 | - | Bad bot token, disallowed intent, bad Firebase key | Fatal: no retry, unhealthy with the reason | 1 supervisor test; 7 close-code test |
| E2 | - | Two listeners or two bots (dev and production, redeploy overlap) | Disabled unless enabled; lock file with heartbeat; a second instance never connects | 8 lock test; compose guard test |
| E3 | - | Push arrives while the app or tab is focused | Shown anyway | 12 foreground test and emulator shot; 10 worker test and shot |
| E4 | - | Channel settings are fixed after creation; Do Not Disturb access granted later | Versioned ids; `urgent-v1` created only once access is held | 11 Kotlin test; emulator check |
| E5 | - | A bad payload or a failed whole call makes tokens look dead | Delete on "not registered"; on invalid-argument only if another token of that batch was accepted; never on a call failure | 3 classification tests |
| E6 | - | Access revoked or never granted | Server gets `dndAccess:false`; setting shows why; falls back to the normal channel | 3, 11, 12 |
| E7 | - | FCM keeps at most four collapse keys for an offline device | Documented; uptime and mention keys are per subject, never per message | 3 key tests; docs |
| E8 | - | Web push `Topic` allows 32 base64url characters | Keys are generated inside that limit | 3 key test |
| E9 | - | An assertion is replayed, or sent to another receiver | Own key pair per caller and receiver, `aud` checked, nonce remembered for the window, route allowlist | 1 guard tests; 9 C# test |
| E10 | - | Recurring series with moved, excluded or cancelled occurrences, all-day, floating times | Expanded correctly inside the window, with an iteration cap | 2 fixture tests |
| E11 | - | Feed fails, is oversized, or goes stale | Last good snapshot kept and flagged; reminders stop after 24 h of staleness | 2, 6 |
| E12 | - | Old app registrations and imported rows | Availability only, inside Central 08:00-20:00; a new registration of the same token replaces the legacy row | 3, 4, 9 |
| E13 | - | The listener writes to the game | No code path calls `Send`; a fake server asserts zero bytes received | 8 |
| E14 | - | Connection flaps or a copyover drops it briefly | "Down" only after 3 failed attempts and 2 minutes; "up" only after an announced down; one of each | 8 |
| E15 | - | A service gives up after 3 days | Stays running, unhealthy, makes no further attempt | 1, 7, 8 |
| E16 | - | Long Discord message, emoji at the cut, code blocks, empty content with only an embed | Cut at 600 characters on a code point with an ellipsis; embed-only sends the title with a fixed line | 7 |
| E17 | - | `@everyone`, unlisted role, edit, delete, direct message, the bot itself | Not forwarded | 7 |
| E18 | - | An emulator resolves `notify.shatteredarchive.dev` to production | The test tool requires a loopback or `10.0.2.2` notify origin and refuses otherwise | 12 origins test |
| E19 | - | Junk tokens, floods, huge bodies, wrong secret, registry full | nginx limits; dry-run check; 64 KB cap; 401; device cap answers 429; secrets stored hashed | 4, 5 |
| E20 | - | The same token registers twice, or a token rotates | One row per token; rotation updates the row | 4 |
| E21 | - | Missing or unknown timezone | Rejected on register; a stored one that stops resolving falls back to Central and is counted | 3, 4 |
| E22 | - | An event is moved or cancelled after an earlier reminder | New start sends new reminders under the same collapse key; cancelled sends nothing | 6 |
| E23 | - | Someone opts in after a lead time has passed | No back-fill: only reminders due within the last 10 minutes are sent | 6 |
| E24 | - | All-day entry covering several days | One silent send per day at 08:00 Central, same collapse key | 6 |
| E25 | PUSH-01 | Run records and the admin page | "accepted", never "delivered" in labels, metrics and docs | 3, 4, 9 shot |
| E26 | PUSH-02 | Reminder ticks, repeated events, announcement retries, restarts | Key recorded before sending; announcements idempotent by `announcementId` | 4, 6 restart tests |
| E27 | PUSH-03 | Allowed hours, 08:00 Central, shown times | IANA zones only; both daylight saving days, a half-hour zone, across the date line | 3, 6 |
| E28 | CONNLIFE-01 | A replaced socket's late events | Each handler checks it still owns the current socket | 8 |
| E29 | CONNLIFE-02 | State learned on a connection (down announced, last line) | Per-connection state reset on each new socket; announced-down kept deliberately by the monitor | 8 |
| E30 | LOCAL-02 | Shared compose and nginx files | The listener enable flag is absent from local compose and set only by the owner in production; a test reads the files | 8 |
| E31 | LOCAL-03 | New workspace projects | Manifest lines and lockfile in the same phase; `node scripts/check-workspace-manifests.mjs` passes | 2, 3, 4, 7, 8 |
| E32 | LOCAL-05 | Machine addresses | Only dev-domain names, loopback and placeholders committed | all, review |
| E33 | SETTINGS-01 | Preferences saved with defaults merged | Only differences stored | 3, 4, 10, 12 |
| E34 | SETTINGS-02 | "Same as default" | Structural, lead lists compared as sets after sorting | 3 |
| E35 | SETTINGS-03 | A source key removed from preferences | Live state is defaults plus stored | 10, 12 |
| E36 | SETTINGS-04 | Preferences arrive by API, legacy route or import | One normalise function | 3, 4 |
| E37 | SETTINGS-05 | Legacy import, app upgrade migration | Idempotent, non-destructive, safe to run twice | 9, 12 |
| E38 | SETTINGS-06 | No lead times chosen versus never set | Empty list means none; absent means none configured yet and the UI seeds nothing | 3, 10, 12 |
| E39 | SETTINGS-07 | A preference row rebuilt on toggle | Spread the row, then change | 10, 12 |
| E40 | TH-01 | Scrolling source list | Dark scrollbar | 10 shot |
| E41 | TH-02 | Checkboxes and number input | Themed | 10 shot |
| E42 | TH-03 | Hover, focus, disabled | All styled, AA contrast | 10 shots |
| E43 | TH-04 | Custom time input | Placeholder, selection, caret legible | 10 shot |
| E44 | OVERLAY-01 | Window on a short viewport | Content scrolls; every control reachable | 10 shot at 800x500 |
| E45 | TESTENV-01 | Browser and emulator checks | Notify origin set, printed and refused unless local | 10, 12 |
| E46 | TESTENV-02 | Fixtures (ICS, Discord events, game lines, keys) | Synthetic only; keys generated in the test | 1, 2, 7, 8 |
| E47 | PRIVNAME-01 | Mentions, broadcasts and capture hold names | Never logged or committed; bodies not stored by notify | 4, 7, 8 log tests |
| E48 | RUNLOOP-02 | Long waits | Cancellable by stop and shutdown | 1, 8 |
| E49 | RUNLOOP-03 | Retries and bursts | Capped, spaced, one in flight; health check and send never overlap | 1, 4 |
| E50 | RUNLOOP-05 | Timers after a connection drops | Cleared with the connection | 8 |
| E51 | ADMIN-03 | Site reports an announcement | Shows notify's counts; unreachable is an error, not success | 9 |
| E52 | ANSI-01 | Capture of coloured text | Raw kept in capture; stripped copy used for matching and text | 8 |
| E53 | ANSI-02 | BEL in game text | Not removed in a way that breaks an OSC sequence | 8 |
| E54 | LIVESTRM-01 | Capture and transition history | Capped by size and age; closed on stop | 8 |
| E55 | APICACHE-01 | Per-device and per-origin answers | `no-store`; no proxy cache on the notify block | 4, 5 header checks |
| E56 | EXPO-01 | Native module added with committed `android/` | No `prebuild --clean` over hand edits; autolinking picks the module up | 11 |
| E57 | EXPO-06 | Upgrade install keeps the registration | Install over the old build, show the app ran and migrated | 12 |
| E58 | PORT-02 | Device id read from async storage | Load completes before any register or delete | 12 |
| E59 | PORT-04 | Preference types copied into the mobile repo | A shared JSON contract fixture tested on both sides | 3, 12 |
| E60 | OPTSVC-01 | Build without the Firebase config file | Build succeeds, app starts, no Firebase call or native link | 11 build and emulator launch; plugin and loader tests |
| E61 | OPTSVC-01 | Configured, but the device has no Play services or the token call fails | State `unavailable` with the reason; no crash, no retry loop | 12 card and registration tests |
| E62 | OPTSVC-01 | Web build or server not configured | No menu item, or the reason and next step; Firebase chunk never requested | 10 tests, bundle check, network log |
| E63 | OPTSVC-01 | notify without a key, or with an unreadable or invalid one | Starts; says which of the three; never logs file contents | 4 tests |
| E64 | OPTSVC-01 | A fork's build with nothing set | No request to any hosted service of the owner for notifications | 10, 12 tests |

Classifiers not applicable: CONNLIFE-03 (no per-connection store switched by UI). LOCAL-01, LOCAL-04 (no local-only build flag added).
TH-05 (the client has no live theme switch). RUNLOOP-01 (no layered fatal timer). RUNLOOP-04 (nothing runs in the app's background).
RUNLOOP-06, -08, -09, -10 (nothing sends game commands). RUNLOOP-07 (covered by E28 and E50; no late replies exist). ADMIN-01, ADMIN-02
(no command catalog; one send path). INSET-01, INSET-02 (a card inside an existing screen, no modal or edge rail). OVERLAY-02 (the window
uses the app's window layer, no body portal). EXPO-02, -03, -04, -05 (no upgrade, no new mobile dependency, no new route).
PORT-01, PORT-03 (no event bus or character identity involved).

## Verification toolbox

- Package build and tests: `pnpm --filter <package> build`, `pnpm --filter <package> test`, coverage `pnpm --filter <package> test --coverage`.
  There is no `typecheck` script: `build` (`tsc`) is the type check. `game-client` build is `vite build`; also run
  `pnpm exec tsc --noEmit -p apps/game-client`.
- `pnpm lint` · `node scripts/check-workspace-manifests.mjs` · `node scripts/check-doc-impact.mjs <item folder>` ·
  `node ../Shattered-AI/tools/gates/run.mjs --repo . --all`
- Docker: `docker compose -f deploy/docker-compose.shattered-archive-experimental.yml up -d --build notify-server calendar-server`
- API calls: `curl -k https://notify.shatteredarchive.dev/api/...` and `docker exec` for internal routes.
- C#: `dotnet build -c Release`, `dotnet test Server/Server.Dsl.Tests`, deploy with `Server/deploy-local.ps1`.
- Mobile: `pnpm --dir <M> test`, `pnpm --dir <M> lint`, `pnpm --dir <M> exec tsc --noEmit`; Kotlin
  `gradlew :notification-channels:testDebugUnitTest` in `<M>/android`; device work only by `docs/claude/emulator-testing.md`.
- Screenshots: Playwright (headed for web push, which headless Chromium does not grant) into the item folder's `screenshots/`.
- Pinned versions: `firebase-admin` 14.5.1, `firebase` 13.4.0, `discord.js` 14.28.1, `ical.js` 2.2.1; node image digest as in
  `deploy/scrum-poker-server.Dockerfile`. Storage is `node:sqlite` (no native build dependency).

## Phases

### [ ] Phase 1 — Shared service helpers
Goal:        Services can prove who they are to each other and retry upstreams by one rule.
Depends on:  nothing
Workflow:    none

Work
- [ ] 1.1 `services/services-server/src/service-assertion.ts`: `ensureKeyPair(dir, publishDir, name)`, `signAssertion(name, aud, key, now)` in the format of
      `auth-introspect-client.ts:51` plus `aud`, `createCallerGuard({callers:{name:{publicKeyPath,routes}}, aud, now})` with expiry window up to 60 s and nonce replay cache.
- [ ] 1.2 `services/services-server/src/retry-supervisor.ts`: injected clock, random, sleep and connect; delays 1 s doubling, each clamped to 600 s with
      full jitter between half and the whole delay; surrender after 259200 s of continuous failure; `FatalError` stops at once; `stop()` cancels a wait.
- [ ] 1.3 `index.ts:1-6`: export both.
- [ ] 1.4 Tests: `service-assertion.test.ts` (valid; wrong key, `aud`, route, expired, replayed, malformed; key reused on restart; E9, E46),
      `retry-supervisor.test.ts` (delay sequence and clamp, jitter bounds, surrender, reset on success, fatal, single flight, stop; E1, E15, E48, E49).
- [ ] 1.5 Docs and indexes: `services/services-server` index entries; `docs/notify/service-calls.md`.

Sign-off
- [ ] 1.S Exit gate verified and recorded in test-results.md: build · lint · services-server tests · coverage of new code · doc-impact 0 unresolved

State on exit: helpers exist and are unused.

### [ ] Phase 2 — Calendar service
Goal:        A running service answers upcoming event instances from the public calendar, with no knowledge of notifications.
Depends on:  Phase 1
Workflow:    none

Work
- [ ] 2.1 `services/calendar-core`: parse ICS with `ical.js`, expand to instances in a window (iteration cap 5000), apply changed, excluded and cancelled
      occurrences, resolve zones from `VTIMEZONE` with the feed zone for floating times, return all-day entries as dates.
- [ ] 2.2 `apps/calendar-server`: `CALENDAR_ICS_URL`, fetch every 5 minutes with `ETag`, 10 s timeout, 5 MB cap, keep last good snapshot, `stale` after
      1 h; `GET /health`, `GET /events` behind the caller guard (`CALENDAR_CALLERS`); package scripts, tsconfig, jest config.
- [ ] 2.3 Dockerfile `deploy/calendar-server.Dockerfile`, compose entries in both files, Dockerfiles+jest, `docs/ports.md`.
- [ ] 2.4 Tests: synthetic ICS fixtures for E10; service tests for 304, failure, oversize, stale, window validation, unsigned call (E11, E31, E46).
- [ ] 2.5 API check: signed `GET /events` for the next 30 days from inside the compose network: 200, `fetchedAt`, instances with ISO times; unsigned: 401.
- [ ] 2.6 Docs and indexes: `docs/calendar/calendar-feed.md`; folder indexes. End-user: no user-visible effect (internal API).

Sign-off
- [ ] 2.S Exit gate verified and recorded in test-results.md: build · lint · both packages' tests and coverage · manifests check · API check · doc-impact

State on exit: events are readable; nothing is sent.

### [ ] Phase 3 — Delivery rules (`services/notify-core`)
Goal:        Every delivery decision is a pure, tested function.
Depends on:  nothing
Workflow:    W3 (rules only)

Work
- [ ] 3.1 `sources.ts`, `preferences.ts`: source list and defaults, one `normalisePreferences`, difference-only storage, lead validation (1-10080, deduplicated).
- [ ] 3.2 `hours.ts`: local hour by IANA zone, inside 08:00-20:00, next 08:00 Central for a date, formatting of local and Central times.
- [ ] 3.3 `delivery.ts`: channel choice, legacy rule, collapse keys, TTL, message building per platform (Android `notification` with `channel_id`, `tag`,
      `collapse_key`; web `data` with `Topic` header), grouping into batches of at most 500 by platform, zone and channel.
- [ ] 3.4 `outcomes.ts`: classify send results into accepted, dead, transient, other; pruning rule.
- [ ] 3.5 Tests for E5, E6, E7, E8, E12, E21, E25, E27, E33, E34, E36, E38, E59 (a contract fixture `preferences.contract.json`).
- [ ] 3.6 Dockerfiles+jest; docs `docs/notify/delivery-rules.md`; indexes. End-user: no user-visible effect yet.

Sign-off
- [ ] 3.S Exit gate verified and recorded in test-results.md: build · lint · notify-core tests and coverage · manifests check · doc-impact

State on exit: rules exist; no service uses them.

### [ ] Phase 4 — Notification service
Goal:        Devices register and choose, events and announcements are sent in batches, dead tokens are pruned and counted.
Depends on:  Phases 1, 3
Workflow:    W1, W2, W3

Work
- [ ] 4.1 `apps/notify-server/src/store.ts`: `node:sqlite` tables for devices (token unique, secret hashed), preferences, sent keys, runs; 90-day retention.
- [ ] 4.2 `sender.ts`: interface over `firebase-admin` `sendEach` (and its dry run), one retry after 30 s for transient failures; unconfigured key means 503.
- [ ] 4.3 Public routes of Contracts, with strict validators, 64 KB limit, `no-store`, `NOTIFY_MAX_DEVICES` (default 20000), CORS from env; legacy routes.
- [ ] 4.4 Internal routes: events (source allowlist per caller, events older than 1 h refused), announcements, metrics.
- [ ] 4.5 `healthCheck.ts`: every 24 h dry-run all tokens in batches of 500, prune by the E5 rule and rows unrefreshed for 270 days, record a run; never
      concurrent with a send. CLI `pnpm --filter notify-server metrics` prints totals.
- [ ] 4.6 Package files, Dockerfiles+jest, `.gitignore`, `docs/ports.md`.
- [ ] 4.7 Tests with a fake sender and in-memory database: every route's success and error paths, E12, E19, E20, E26, E47 (log capture), E49, E55. Confirm
      `node:sqlite` loads under this Jest setup; if not, load it through `createRequire` and record the amendment.
- [ ] 4.8 Docs and indexes: `docs/notify/api.md`, `docs/notify/operations.md`. End-user: no user-visible effect yet.
- [ ] 4.9 `sender.ts` imports `firebase-admin` only when a readable key is configured; `/health` and `/api/web-config` report why not; tests with no,
      unreadable and invalid key and a check that the module is not loaded (E63). Start `docs/notify/firebase-setup.md`.

Sign-off
- [ ] 4.S Exit gate verified and recorded in test-results.md: build · lint · notify-server tests and coverage · manifests check · doc-impact

State on exit: the service runs in tests; it is not deployed.

### [ ] Phase 5 — Local deployment and the real Firebase check
Goal:        The service is reachable on the local stack and Firebase behaves as the pruning rule assumes.
Depends on:  Phase 4, owner prerequisite P1
Workflow:    none

Work
- [ ] 5.1 `deploy/notify-server.Dockerfile`; compose entries with data volume, secrets bind, key volumes, `sa-shared` alias `notify-server.shatteredarchive.dev`.
- [ ] 5.2 Edge: limit zones (registration 10 per minute per IP, other API 120 per minute), server block and TLS twin, `/internal/` answers 404; hosts scripts.
- [ ] 5.3 Tests: a config test that reads both nginx files and asserts the limits and the `/internal/` block (E19).
- [ ] 5.4 API check: `GET /api/sources` 200 with `no-store`; `GET /internal/metrics` through the edge 404; 11 rapid registrations hit the limit.
- [ ] 5.5 Live check: dry-run one real token and one made-up token; record the error code of each. A different behaviour from the pruning rule stops here
      for an amendment.
- [ ] 5.6 Docs and indexes: operations doc gains setup of the key, web config and volumes.

Sign-off
- [ ] 5.S Exit gate verified and recorded in test-results.md: image builds · health green · API and live checks · doc-impact

State on exit: registration works locally by hand; no client uses it.

### [ ] Phase 6 — Event reminders
Goal:        Opted-in devices get reminders and all-day notices at the right moments, once.
Depends on:  Phases 2, 4, 5
Workflow:    W3

Work
- [ ] 6.1 `apps/notify-server/src/reminders.ts`: 60 s tick; pull events every 5 minutes for the next 7 days plus today; due when `start - lead <= now < start - lead + 10 min`
      and `now < start`; all-day due at 08:00 Central of each covered day, silent; stop when the snapshot is older than 24 h.
- [ ] 6.2 Key `(uid, start, lead)` or `(uid, date)` recorded before sending; text with local and Central time per zone group.
- [ ] 6.3 Tests with a fake clock and calendar: E11, E22, E23, E24, E26 (restart between ticks), E27.
- [ ] 6.4 Live check: a synthetic feed served locally with an event 6 minutes out; one registered test token receives one 5-minute reminder.
- [ ] 6.5 Docs and indexes: `docs/notify/reminders.md`.

Sign-off
- [ ] 6.S Exit gate verified and recorded in test-results.md: build · lint · tests and coverage · live check · doc-impact

State on exit: reminders send to registrations made by hand.

### [ ] Phase 7 — Discord bot
Goal:        A configured role mention becomes one `mention:<key>` event.
Depends on:  Phases 1, 4 (live check: P2)
Workflow:    W3

Work
- [ ] 7.1 `apps/discord-bot-server`: `DISCORD_ENABLED`, token file, guild id, `DISCORD_MENTIONS` (`key:roleId[:channelId]`), intents Guilds, GuildMessages,
      MessageContent; forward on `messageCreate` only; `cleanContent` cut at 600 characters; optional `NOTIFY_URL` (without it, count only).
- [ ] 7.2 Supervisor around login and long outages; close codes 4004, 4013, 4014 are fatal; `GET /health`; no message text or names in logs.
- [ ] 7.3 Notify lists the mention sources from `NOTIFY_MENTION_KEYS`.
- [ ] 7.4 Dockerfile, compose entries (disabled by default), Dockerfiles+jest, `.gitignore`, `docs/ports.md`.
- [ ] 7.5 Tests with a fake client: E1, E15, E16, E17, E46, E47; runs without a notify address.
- [ ] 7.6 Live check (owner present, P2): a test mention in an owner-chosen channel arrives on a registered test device.
- [ ] 7.7 Docs and indexes: `docs/discord-bot/mention-relay.md`, including how to add the bot and the permissions it asks for (View Channel only).

Sign-off
- [ ] 7.S Exit gate verified and recorded in test-results.md: build · lint · tests and coverage · manifests check · live check or `deferred:` · doc-impact

State on exit: mentions flow when enabled; event creation does not exist.

### [ ] Phase 8 — Game listener
Goal:        One guarded connection sits at the first prompt, records uptime and text, and reports confirmed down and up.
Depends on:  Phases 1, 4 (live check: P3)
Workflow:    W3, W4

Work
- [ ] 8.1 `telnet-client-service.ts:37,58,291` and `telnet-client.ts:3`: optional `connectTimeoutMs`, `keepAliveMs`, `retainBlocks:false`; defaults unchanged.
- [ ] 8.2 `apps/game-listener-server`: `LISTENER_ENABLED` (default off), `GAME_HOST`, `GAME_PORT`; lock file with 30 s heartbeat, stale after 120 s; one
      socket, destroyed before the next attempt; never call `Send`; supervisor.
- [ ] 8.3 `monitor.ts`: down after 3 failed attempts and 2 minutes, up after the next line from the game; transitions kept 90 days; `GET /status`, `/health`.
- [ ] 8.4 `capture.ts`: lines after the color prompt to a capped, rotated, git-ignored file; broadcast patterns from `LISTENER_PATTERNS` (empty by
      default, so `game-broadcast` is not listed); uptime source `game-uptime`.
- [ ] 8.5 Dockerfile, compose entries without the enable flag, Dockerfiles+jest, `.gitignore`, `docs/ports.md`.
- [ ] 8.6 Tests against a fake TCP server: E2, E13, E14, E28, E29, E30, E48, E50, E52, E53, E54; `telnet-client-service.test.ts` for the new options and
      unchanged defaults.
- [ ] 8.7 Live check against the local merc-mud first; against the game only with the owner's go (P3): connected for 30 minutes, zero bytes sent.
- [ ] 8.8 Docs and indexes: `docs/game-listener/listener.md`, including how to turn captured text into patterns. `docs/game-server.md`: checked or updated.

Sign-off
- [ ] 8.S Exit gate verified and recorded in test-results.md: build · lint · services-server, game-server build, listener tests and coverage · live check or `deferred:` · doc-impact

State on exit: uptime events flow when enabled; broadcast notifications wait for patterns.

### [ ] Phase 9 — C# site hands announcements to notify
Goal:        The admin page announces through notify, and existing registrations can be moved.
Depends on:  Phases 4, 5
Workflow:    W1, W2

Work
- [ ] 9.1 `ServiceAssertion.cs:17`: optional `aud`. `NotifyClient.cs` and `NotifyOptions.cs`: own key pair, public half into the notify key volume.
- [ ] 9.2 `AnnouncementsController.cs:33-103`: replace the scan-and-send loop with the client (`announcementId` from text, sender and a 10 minute bucket);
      502 or 503 with no audit row on failure; add `GET api/announcements/metrics` for owner and admin.
- [ ] 9.3 `Program.cs:154-162`, csproj `:60`, `appsettings.json:21`: swap registrations; remove `PushController`, sender and Firebase options.
      `DeviceTokenModel` and its table stay.
- [ ] 9.4 `Announcements.cshtml:12,15,26`: availability wording, "Accepted".
- [ ] 9.5 Compose env and volumes in both DSL files; `shattered_archive.site` notify block and `.com` `/api/push/` route.
- [ ] 9.6 `apps/notify-server` CLI `import-legacy <db.sqlite>`: read-only on the source, token and platform only, skips existing tokens.
- [ ] 9.7 Tests: `NotifyClientTests.cs` and controller cases (success, unreachable, unconfigured, non-admin; E9, E51); import test with a synthetic database (E12, E37).
- [ ] 9.8 API check after `deploy-local.ps1`: announce as owner: 200 with counts; as a non-admin: 403; legacy register on the notify host: 200.
- [ ] 9.9 UI check: `/admin/announcements` shot `phase-09_announcements.png`.
- [ ] 9.10 Docs and indexes: DSL indexes; `docs/notify/operations.md` gains the cutover order (deploy notify, import, front route, deploy site).

Sign-off
- [ ] 9.S Exit gate verified and recorded in test-results.md: `dotnet build` · `dotnet test` · notify tests · deploy and API checks · shot · doc-impact

State on exit: local announcements go through notify; production unchanged until the owner cuts over.

### [ ] Phase 10 — Web client opt-in
Goal:        A web player turns notifications on, chooses sources and times, and receives them.
Depends on:  Phases 4, 5, 6
Workflow:    W3

Work
- [ ] 10.1 `features/notifications/`: `notifyApi.ts`, `config.ts` (the only `import.meta` reader; `VITE_NOTIFY_API`), `deviceStore.ts`, `webPush.ts`
      (lazy `firebase`, `isSupported`, permission), `swHandlers.ts`.
- [ ] 10.2 `notify-sw.ts` and `vite.config.ts:118-125`: emit `/notify-sw.js`; `push` shows with tag, `silent`, `renotify`; `notificationclick` focuses the client.
- [ ] 10.3 `NotificationsWindow.tsx` with `useWindowLayer` and `useResizableModal`: master switch, per source enable and "also outside 8am-8pm", presets and
      custom minutes, blocked, unsupported and server-unavailable states; no Do Not Disturb control on web (explained). `NotificationsHelp.tsx`.
- [ ] 10.4 `MainMenuBar.tsx:13,112`, `MainContainer.tsx:328,405`.
- [ ] 10.5 Dockerfile ARG, `game-client.conf:14`, CSP files.
- [ ] 10.6 Tests: handlers, store, API errors, window states and payloads (E3, E33, E35, E38, E39, E45); menu opens the window.
- [ ] 10.7 UI check (headed, containerized client, notify origin printed): window states, 800x500, a received notification with the tab focused; shots
      `phase-10_*.png`; console shows no policy violation (E40-E44).
- [ ] 10.8 Docs and indexes: `docs/game/notifications.md`, `docs/game-client.md`; component and feature indexes.
- [ ] 10.9 No default notify address: unset `VITE_NOTIFY_API` hides the menu item. `firebase` is imported only after `/api/web-config` answered.
      `scripts/check-optional-firebase.mjs` asserts the built main chunk holds no Firebase code. Tests and a network-log check (E62, E64);
      web section of `docs/notify/firebase-setup.md`.

Sign-off
- [ ] 10.S Exit gate verified and recorded in test-results.md: build · tsc · lint · game-client tests and coverage · UI checks · doc-impact

State on exit: web opt-in works locally.

### [ ] Phase 11 — Optional Firebase on Android, and the notification channels module
Goal:        The app builds and runs with or without Firebase, and can create channels, ask for Do Not Disturb access and show a notification.
Depends on:  nothing
Workflow:    W5

Work
- [ ] 11.1 `M/modules/notification-channels/`: `expo-module.config.json`, `index.ts`, `NotificationChannelsModule.kt`, `build.gradle`: `ensureChannels()`
      (`alerts-v1` high, `quiet-v1` low, `urgent-v1` high with bypass only when access is held), `hasDndAccess()`, `openDndAccessSettings()`,
      `areNotificationsEnabled()`, `show({tag,channelId,title,body})`; manifest entry for `ACCESS_NOTIFICATION_POLICY` through `withAndroidManifestEntries.js`.
- [ ] 11.2 Pure Kotlin decision code (which channels to create) separated from Android calls, with JUnit tests; failures returned to JavaScript.
- [ ] 11.3 Jest contract tests for the wrapper, including absence of the module; plugin test updated.
- [ ] 11.4 Docs and indexes: `M/../docs/native-customizations.md`, module indexes. End-user: no user-visible effect yet.
- [ ] 11.5 (do first) `firebase-availability.js` used by `app.config.js` and `react-native.config.js`; Gradle applies the three plugins only when
      `google-services.json` exists and logs one line when not (through `withAndroidGradleCustomizations.js`, no `prebuild --clean`).
- [ ] 11.6 `features/firebase/firebase-loaders.ts`; the four Firebase users and their two callers go through it; iOS stubs unchanged.
- [ ] 11.7 Tests: availability check both ways, loaders return null without loading the package, plugin output both ways, callers tolerate null (E60).
- [ ] 11.8 Build check twice from a scratch copy: without the file (build and emulator launch succeed, log shows no Firebase) and with it
      (analytics, crash reporting and performance still report as before). Android and "iOS later" sections of the setup guide; README links.

Sign-off
- [ ] 11.S Exit gate verified and recorded in test-results.md: jest · lint · tsc · Kotlin tests · builds with and without the config file (E4, E56, E60) · doc-impact

State on exit: the app builds either way; the channels module is linked and unused.

### [ ] Phase 12 — Android app opt-in and receipt
Goal:        An app user opts in without an account and sees notifications in every app state.
Depends on:  Phases 4, 5, 11
Workflow:    W1

Work
- [ ] 12.1 `features/push/notify-api.ts`, `notification-settings-storage.ts` (device id and secret in secure store, load before use), `EXPO_PUBLIC_NOTIFY_API`.
- [ ] 12.2 `push-token-registration.ts`: register when notifications are turned on, or once for a signed-in install at upgrade; send timezone and
      capabilities at each launch and on token refresh; sign-out no longer deletes; turning off deletes.
- [ ] 12.3 `foreground-messages.ts` with `onMessage` and the module's `show`; `_layout.tsx:53,67`.
- [ ] 12.4 `NotificationSettingsCard.tsx` in `settings.tsx:611`: sources, hours switch, Do Not Disturb switch with the permission path, lead times, help text.
- [ ] 12.5 `AI/tools/mobile-test/lib/origins.mjs`: the notify origin must be local, printed with the others.
- [ ] 12.6 Tests: registration paths, migration run twice, foreground show, card states, origins (E3, E6, E18, E35, E37, E39, E58, E59).
- [ ] 12.7 UI check on `emulator-5554` per `emulator-testing.md`: opt in; background, foreground and silent delivery; collapse replaces; urgent through
      Do Not Disturb; upgrade install (E57); shots `phase-12_*.png`.
- [ ] 12.8 Docs and indexes: `docs/features/notifications.md` in the mobile repo; indexes.
- [ ] 12.9 No default notify address; the card states not-configured, unavailable (with reason) or ready, and registration does nothing unless
      ready; tests (E61, E64).

Sign-off
- [ ] 12.S Exit gate verified and recorded in test-results.md: jest · lint · tsc · mobile-test tool tests · emulator checks · doc-impact

State on exit: both clients work against the local stack.

### [ ] Phase 13 — Privacy, documentation, full checks, showcase
Goal:        Everything is documented, the privacy page matches the behaviour and all touched packages are green together.
Depends on:  Phases 1-12
Workflow:    W1-W4 (documented)

Work
- [ ] 13.1 `deploy/privacy.html`: purposes, anonymous registration, what is stored, relayed Discord messages, retention, removal.
- [ ] 13.2 Feature docs gain the After diagrams of W1-W4; `docs/agent/services-map.md`, `docs/deploy.md` (P4 order); `AI/doc/tooling.md` checked.
- [ ] 13.3 Full run: build, lint, tests and coverage of every touched package; `dotnet test`; mobile jest; gates run; manifests check;
      a review of committed files for machine addresses (E32).
- [ ] 13.4 UI check: `showcase_01_web-settings.png`, `showcase_02_web-notification.png`, `showcase_03_android-settings.png`,
      `showcase_04_android-notification.png`, `showcase_05_admin-announcements.png`, `showcase_06_privacy.png`; no real names or tokens.
- [ ] 13.5 Docs and indexes: final doc-impact run.

Sign-off
- [ ] 13.S Exit gate verified and recorded in test-results.md: all of the above · doc-impact 0 unresolved · After diagrams match the build

State on exit: ready for review and the owner's testing; production steps P4 remain the owner's.

## Risks and rollback

- **Cutover order.** Removing the C# push endpoints before the front proxy routes `/api/push/` would lose registrations from old builds. Follow
  the order in Phase 9. Rollback: redeploy the previous site build; `device_tokens` is untouched.
- **Old installs and signed-out installs** receive only availability notices until updated; unimported registrations receive nothing.
- **Behaviour change:** signing out no longer removes the push registration.
- **Listener value depends on observation:** the owner states broadcasts and copyovers reach the color prompt; no sample exists yet.
- **Discord depends on others:** without the bot being added, Phase 7 ships disabled and its live check stays `deferred:`.
- **FCM offline limits:** only four collapse keys are held for an offline Android device.
- **A release built without the variables or the config file ships with notifications silently absent from the menu.** The build prints what is
  left out; the owner's release steps in the setup guide list both.
- **Dev and production share a Firebase project:** never import production rows into a local database.
- **Rollback:** each source service can be stopped alone; stopping notify stops all delivery and affects neither the site's pages nor the sources.

## Plan amendments

## Progress log

- 2026-11-28 plan written.
- 2026-11-28 owner added: source available, Firebase optional and lazy (W5, E60-E64, boxes 4.9, 10.9, 11.5-11.8, 12.9).

## Plan sign-off

- [ ] Every phase above is ticked (work, sign-off and heading boxes)
- [ ] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved
- [ ] The After diagrams are in the developer doc(s) (docs/{service}/...) and match the built behaviour
- [ ] Owner sign-off recorded: Signed off by the user on <yyyy-mm-dd>
