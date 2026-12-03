# Scope: Discord bot with calendar event and game status notifications for the web and mobile clients

Item: item.md · Type: proposal · Scoped against: ShatteredArchive release/dev @ a2d812d (with uncommitted changes), DSL main @ 9407cfab,
shatteredarchive-mobile main @ 206e63f · Date: 2026-11-28
Data classification of this work: restricted (rules: docs/standards/data-classification.md, DRAFT: owner to confirm)

## What the work is

Three discrete services (a game connection listener, a Google Calendar integration and a Discord bot), none strictly dependent on
another, so each can be used on its own. Users of the web game client and the Android app opt in to push notifications for events that are
starting and for chosen Discord @-mentions such as `@game-status`. Creating Discord events comes later. The listener sits idle at the
game's first prompt. Owner decisions of 2026-11-28 are at the end.

## What already exists

- **Android push is partly built.** The mobile app registers a Firebase token with the C# site when the user is signed in
  (`shatteredarchive-mobile/dsl-client/features/push/push-token-registration.ts`). The site stores it
  (`DSL/Server/Server.Web.Public/Controllers/PushController.cs`) and sends owner or admin announcements to every registered device
  (`Controllers/AnnouncementsController.cs`, `Services/Push/FirebasePushSender.cs`, admin page `Views/Admin/Announcements.cshtml`).
  There are no per-user choices: every registration receives every announcement.
- **No iOS push.** The registration returns early off Android, and `dsl-client/plugins/withoutPushEntitlement.js` strips the entitlement
  because free signing cannot provision it. `expo-notifications` is present and used for local notifications.
- **No web push.** `apps/game-client/index.html` has no web manifest, and a search of `apps`, `services`, `sdks`, `utils`, `types` and
  `deploy` for service worker, `PushManager` and VAPID terms found no implementation.
- **Web sign-in is optional** and goes to the C# site (`apps/game-client/src/features/auth/gameSso.ts`, `siteApi.ts`).
- **A telnet client exists** (`services/services-server/src/telnet-client-service.ts`), used by the browser relay
  (`apps/game-server/src/index.ts`). It has no connect timeout, no TCP keepalive and no reconnect, and the relay opens one game
  connection per browser socket. Nothing guards "only one".
- No Discord, Google Calendar or game uptime code was found in this repo or in DSL.

## Checked outside the code (2026-11-28)

| Check | Result |
|---|---|
| Public calendar feed of the linked calendar | Readable without credentials (`…/public/basic.ics`). 653 entries, 37 recurring series (2 with no past end), 73 changed single occurrences, 26 all-day entries, calendar timezone America/Chicago, no organizer or attendee fields. Event text was counted, not read. |
| Discord invite | Valid, for the server "DSL Community". **It expires on 2026-12-28.** The server has Discord's community and announcement-channel features. The invite lands in an ordinary text channel. |
| Local relay logs (469 measured connections to the game) | Before the first client input the only repeated line is the color question. No further text arrived in the waits over a minute that were inspected, including two of about 20 minutes with no disconnect recorded. No MSSP (server status protocol) appears in the logs. This covers only the first prompt, and no known game restart or shutdown. |
| Game rules on idle or logged-out connections | Not found through `archive_ask`. The owner states that sitting idle at the color prompt is fine (decision 4). |
| Discord message text | Reading it needs the Message Content privileged intent, except for messages that mention the bot, its own messages and direct messages ([Discord docs](https://docs.discord.com/developers/gateway/you-might-not-need-a-privileged-intent)). A role mention is not listed as an exception. |
| Discord channel following | An announcement channel can be followed into another server by someone with Manage Webhooks in the **receiving** server ([Follow FAQ](https://support.discord.com/hc/en-us/articles/360028384531-Channel-Following-FAQ)). |

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| New: Discord bot service | Read @-mentions; later create events | new | none exists |
| New: Google Calendar service | Read upcoming events, expand recurrences | new | none exists |
| New: game listener service | One logged-out connection, broadcasts and uptime | new | none exists |
| Notification delivery and preferences (in the C# site) | Hold opt-ins, schedule reminders, send to devices and browsers | change | `DSL/.../AnnouncementsController.cs`, `FirebasePushSender.cs` |
| `DSL` C# site (`Server.Web.Public`, `Server.Datastore`) | Accounts, device tokens, current sender | change | `PushController.cs`, `Server.Datastore/Models/DeviceTokenModel.cs` |
| `apps/game-client` | Opt-in settings, browser subscription, service worker | new, change | `index.html`, `src/features/auth/` |
| `shatteredarchive-mobile/dsl-client` | Opt-in settings, Android channels (iOS waits) | change | `features/push/`, `app/_layout.tsx` |
| `services/services-server` | Telnet client the listener could reuse | change or reuse | `telnet-client-service.ts` |
| `deploy/` | New containers, secrets, env, nginx | new, config | `docker-compose.yml`, 16 Dockerfiles under `deploy/` |
| `deploy/privacy.html` | Push is described as administrator announcements only | change | `deploy/privacy.html:507-518` |

## Stakeholders

- **Players** on the web client and the mobile app: opt in, receive, and need to be able to turn each source off.
- **Community Discord administrators**: adding a bot, granting event permissions, and agreeing that messages are relayed outside Discord.
- **Discord members whose messages are relayed**: their words and possibly names leave the server.
- **Calendar owner**: the feed is public today; making it private would stop reminders.
- **DSL (game) staff**: their server carries the standing connection.
- **Owner / operations**: bot token, push keys, production deploys (the C# site among them), and the Firebase project.
- **Documentation**: developer docs for each new service (`docs/<service>/` does not exist for them), player help for the opt-ins, the
  privacy page, and the announcements admin page's readers.

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| Calendar event titles, times, descriptions | Public (descriptions unread; may hold names) | Read, Store, Send | New: copied into notifications |
| Discord message text, author names, mentions | Personal | Read, Send, possibly Store or Log | New: leaves a member-gated server |
| Notification choices per account or device | Personal | Write, Store | New storage |
| Android push tokens | Restricted | Write, Store, Send | Existing storage; **new purpose** |
| Browser push subscriptions | Restricted | Write, Store, Send | New |
| Discord bot token, web push private key, Firebase service-account key | Restricted | Read | New secrets, except the Firebase key |
| Account identity (sign-in) | Personal | Read | Existing; linked to new choices |
| Game text seen by the listener | Personal if it holds character names | Read, possibly Log | New automated collection |
| Uptime history | Internal | Write, Store | New |

## Inputs for sizing

Not sized: that is for a human.

- Repositories touched: 3 (ShatteredArchive, DSL, shatteredarchive-mobile).
- Discrete services requested: 3, none existing. Delivery and preferences is a further responsibility that none of the three names.
- Client surfaces: web game client and Android. iOS is a later item.
- Existing push pieces: 2 token endpoints, 2 announcement endpoints, 1 sender, 1 admin page, 1 Android registration module.
- Missing push pieces: web push, per-user choices, scheduled sends.
- Notification sources: calendar reminders, Discord mentions, and game listener broadcasts and state.
- New secrets: at least bot token and web push key.
- Tests in the area: no C# test references the push classes (a search over `DSL` for
  `register-token|FirebasePushSender|IPushSender|PushToken|SendPush|FirebaseAdmin|PushNotification|ChannelId` found 5 files, none a
  test); `dsl-client/features/push/` has none; `telnet-client-service.ts` and `apps/game-server` have none.
- Adding a workspace project requires updating the `package.json` COPY lines in the Dockerfiles (CLAUDE.md).
- External parties who must agree: Discord server administrators.
- Open unknowns listed below: 7.

## Dependencies and order

- Discord reading depends on a server administrator adding the bot and on the Message Content intent.
- Event creation depends on a permission not held today, and is explicitly later.
- Any notification depends on a delivery path with stored opt-ins.
- Web push depends on HTTPS and a service worker on the game client's origin.
- The recorded invite link needs replacing before 2026-12-28 if it is relied on.
- The three services must not require each other. They feed the C# site, which is where joining logic lives; each must still run without it.

## Risks and unknowns

Unknowns:

1. Who approves adding the bot to the community server. (That adding needs Manage Server was seen only in a community post, not confirmed in
   official docs.)
2. The permission needed to create scheduled events, not checked this session.
3. What the text of an immortal broadcast and of a copyover looks like to a connection at the color prompt: no captured sample yet. The
   owner states both are received.
4. Whether the production C# site has the Firebase key and whether announcements work there.
5. Account deletion: the privacy page says push registrations are removed, but no code deleting them on account deletion was found.
6. Whether `apps/web-client` is meant by "web game client" in any part; this scope assumes `apps/game-client`.
7. Which browsers and installed-app modes must receive web push.

Risks and classification flags:

- **Purpose change for stored push tokens**: the privacy page promises announcements from administrators.
- **Personal data widened**: relayed Discord messages reach people who may not be members of the server.
- **New Restricted data**: bot token and web push key, held only in the secret store; never logged.
- **Logging**: existing services log message payloads in full (`apps/game-server/src/index.ts`, `sendToClient`); the same habit in a bot
  or listener would store Discord and game text.
- **Two listeners**: this machine runs a dev replica of the stack. A listener enabled in both dev and production, or overlapping during a
  redeploy, would be two connections.
- **Calendar recurrence and timezones**: wrong expansion of series, changed occurrences or daylight saving would send reminders at the
  wrong time.
- **Pass-through noise**: a repeated or mistaken mention is forwarded as sent, to everyone who listens.
- **Telling messages apart**: until real samples are captured, broadcast and copyover detection cannot be tested against real text.

## Out of scope

- iOS notifications (a later item).
- Writing to the Google Calendar.
- Creating Discord events (a later step, though the bot should not rule it out).
- Posting to Discord, chat bridging between the game and Discord, or bot commands.
- Logging the listener into the game, or automating a character.
- Replacing the existing administrator announcements.

## Decisions for the human

Decided by the owner on 2026-11-28:

1. **Delivery lives in the C# site.** Replaced the same day by decision 6.
2. **A bot in the community server** reads the mentions. This is also the route to creating events later.
3. **Android and web first.** iOS is a later item.
4. **The listener sits idle at the first prompt, `Do you want color? (Y/N)`.** The owner states this is fine, and that immortal broadcasts
   and copyovers are picked up there.

5. **Opting in does not require an account.** Anonymous per-device registration is allowed and needs its own abuse controls. This changes
   existing behavior: the registration endpoint requires sign-in and keys rows by account and device (`PushController.cs`), the app
   registers only while signed in, and the privacy page describes the token as tied to an account. Owner and admin announcements go to every
   stored registration today, so whether they reach anonymous ones has to be settled in the plan.

Decided during planning, 2026-11-28:

6. **Delivery and scheduled sends run in a new Node service** in `ShatteredArchive`, with its own database and the push endpoints
   (`delivery-host-evaluation.md`). The site keeps the announcements admin page, which forwards to it. Where "Affected areas", "Data
   touched" and "Inputs for sizing" above put delivery in the C# site, this decision applies.
7. **Hybrid sending.** Firebase topics for generic announcements and mention relays, per-token batches for reminders. Dead tokens are found
   with checks batched up to 500 per request, and failed deliveries are measured.
8. **Upstream retry:** backoff with jitter, each wait clamped at 10 minutes, giving up after 3 days.
9. **Service-to-service calls use signed assertions** (the existing Ed25519 scheme).
10. **Anonymous endpoints** are limited by nginx per-IP limits plus validation and caps in the service.
11. **Firebase is optional.** The project is source available, so builds and services degrade gracefully without Google services: Firebase is
    loaded lazily and only when configured, checked at build time on Android (later iOS) and at run time on web, with written guidance. This
    reaches the app's existing analytics, crash reporting and performance monitoring, not only push: today
    `dsl-client/android/app/build.gradle:5-7` applies the Firebase plugins unconditionally and `google-services.json` is git-ignored.
