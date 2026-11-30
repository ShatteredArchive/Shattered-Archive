---
type: proposal
title: Discord bot with calendar event and game status notifications for the web and mobile clients
slug: 2026-11-28_discord-calendar-and-game-status-alerts
created: 2026-11-28
state: proposed
data-classification: restricted
---

# Discord bot with calendar event and game status notifications for the web and mobile clients

## Problem or opportunity

The community has a Google Calendar of events and a Discord server where announcements are made (for example, when the game goes up or
down). Users of the web game client and the mobile clients have no way to opt in to being notified about either.

## Proposed work

1. **Discord bot and calendar.** A Discord bot that can read the community Google Calendar (<https://calendar.google.com/calendar/u/0?cid=cm5jMDh0cXJtdWYxYmZ0YWhuMDY3NWpwODBAZ3JvdXAuY2FsZW5kYXIuZ29vZ2xlLmNvbQ>), read only, and
   can help create events for the community Discord (<https://discord.gg/KV5hnsnvS>). By default we will not have permission to create
   events: that is a next step, after the parts below.
2. **Event start notifications.** Users of the web game client and the mobile clients can opt in to push notifications when events are
   starting. Default options: 5 minutes, 30 minutes, 1 hour, and a custom time.
3. **Discord @-mention notifications.** Listen to Discord @-mentions, for example `@game-status`, which announces when the game goes up or
   down. A user who listens to a mention gets a blind pass-through notification of the message, truncated if required for long messages.
4. **Logged-out game connection (to explore).** Keep a connection open to DSL, without logging in, to listen for game broadcasts and to
   monitor system uptime. It does not need the full game client behind it, only a light server connection and listener. It needs enough
   guards that connections are not leaked and multiple connections cannot happen.

## Who benefits

- Players using the web game client or the mobile clients.
- The community that runs and attends the events.

## Constraints and known unknowns

Constraints:

- The game connection listener, the Google integration and the Discord bot are discrete services. None strictly depends on another, so
  each can be used for other things on its own.
- The project is source available: with no Firebase (Google services) configuration, everything still builds and runs, push is shown as
  unavailable with guidance, and Firebase code loads only when it is configured (Android now, Swift later, and web).
- Calendar access is read only.
- Notifications are opt-in.
- Event creation comes later; permission for it is not held today.
- The game connection never logs in, is never leaked, and there is never more than one.

Data involved (why this is classed `restricted`): the bot token, push keys and device push registrations are Restricted, and none of their
values is recorded here. Notification opt-ins are tied to people, and relayed Discord messages may contain names (Personal).

Known unknowns:

- Can a bot be added to the community Discord, and who approves it? Reading mentions depends on this, separately from event creation.
- Which permissions are needed to create events, who grants them, and are created events based on calendar entries or entered by hand?
- Can the calendar be read without credentials from its owner?
- Which mentions can a user listen to: only `@game-status`, or any that are configured?
- Can a user pick more than one reminder time, and what are the limits of the custom time? ("30" in the request is read as 30 minutes.)
- Does opting in require a signed-in account?
- What can a connection that has not logged in actually see: are game broadcasts sent to it, and how long does DSL keep it open?
- Do DSL's rules allow a standing logged-out connection?
- How should uptime seen by the game connection relate to what `@game-status` announces?

## Related

- No overlapping item found in `.ai-plans/proposed/` or `.ai-plans/active/`.
- The owner confirmed on 2026-11-28 that the community calendar and Discord invite links may be recorded here.
