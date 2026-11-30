# Scope: Responsive channel-based chat redesign

Item: item.md · Type: proposal · Scoped against: Shattered-Archive `release/dev` @ a2d812d; ShatteredArchive-Mobile-Apps `main` @ 206e63f
· Date: 2026-11-28
Data classification of this work: Personal (rules: docs/standards/data-classification.md, DRAFT: owner to confirm)

Scope decision (the owner, 2026-11-28): **mobile client only, for now.** The web game client (`apps/game-client`) is out of scope. All
code evidence below is in the mobile repository `ShatteredArchive-Mobile-Apps/dsl-client/` (paths are relative to it unless they start
with `Shattered-Archive/`).

## What the work is

Redesign the mobile app's Chat screen as a channel-based messenger: a channel tab strip or sidebar that adapts to phone portrait,
phone landscape, tablet and DeX-sized windows; per-channel history with swipe navigation; and a dedicated composer that sends to a chosen
channel without the player typing the channel command, never rewriting or redirecting their text. Channel identity uses DSL's ANSI
colors; IC messages show the server-reported spoken language; the composer shows and can change the character's speaking language
(GMCP-reported, with on-demand `speak` discovery and gagging of the GUI-initiated `speak` output).

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| Chat screen | Today one `FlatList` of every captured line with a channel badge per row, a jump-to-bottom button, a clear button and a settings gear. No tabs, no channel filter, no composer. The redesign replaces its layout | change | `app/(tabs)/chat.tsx` (503 lines), `FlatList` at :369, `ChatRow` at :92 |
| Channel badge colors | 21 hard-coded hex colors and 4-5 letter labels per channel (e.g. OOC `#888888`, clan gossip `#e0943a`), not taken from the ANSI palette the item asks for | change | `app/(tabs)/chat.tsx:24-48` |
| Channel classifier | Gives each line one of 21 subtypes; already allows a "(to Name)" / "(Language)" tag between speaker and quote. The source for channel tabs and for any language-marker parsing | change (language metadata), reuse (channels) | `features/chat/chat-classifier.ts:2-5`, `:54`, `:49-89` |
| Chat feed | In-memory store, newest 500 messages, raw line kept, subtype per message; the one entry point for chat lines. Per-channel scroll positions, unread counts and channel discovery would read it | change | `features/chat/chat-store.ts:14-43` |
| Chat ingestion | The script engine classifies every incoming line and appends it (unclassified lines dropped only when Strict Chat Format is on). Lines the player sends from the Play prompt arrive the same way when the game echoes them | reuse | `features/scripts/script-engine.ts:139-143` |
| Chat settings | `chat:settings` in AsyncStorage, two booleans today (`strictChatFormat`, `unreadDot`). Channel visibility, pinning and hiding would be new settings here or beside it | change | `features/chat/chat-settings-storage.ts:11-27`, `:47` |
| Chat settings sheet | Bottom-sheet opened from the Chat gear; where new channel options would appear | change | `components/chat/ChatSettingsSheet.tsx` (103 lines) |
| Unread state | One boolean drives the dot on the Chat bottom tab; per-channel unread counts would extend or sit beside it | change | `features/chat/chat-unread-store.ts` (65 lines), `app/(tabs)/_layout.tsx:113`, `:166` |
| Sending to the game | `sendUserInput` (player input: aliases and triggers apply) and `sendProgrammatic` (sent raw, no alias or trigger sees it). Which one the composer and the language selector use is a decision | reuse | `features/connection/connection-manager.ts:324`, `:374`; `features/connection/outbound-queue.ts:12-15` |
| GMCP handling | `char_data` is routed to plugins and dispatched as `game:char-data`. The mobile app reads only vitals from it; it does not read a language field | change | `features/scripts/script-engine.ts:227-241`; `features/hud/vitals-store.ts:5-26` |
| Line suppression | Plugins register global regex omit rules; there is no request-bound, one-shot gag of the kind the item asks for around a GUI-initiated `speak` | change | `features/scripts/plugin-host.ts:13-67` |
| Gestures and animation | `react-native-gesture-handler` ~3.3.0 and `react-native-reanimated` 4.7.1 are already dependencies (swipe between channels) | reuse | `package.json:56-57` |
| Tablet and orientation | App allows rotation and supports tablets | config (reuse) | `app.json:6`, `:11` |
| Developer docs | Mobile route and component reference mentions the Chat screen and settings sheet; the web repo's chat-pane doc has a web/mobile comparison table | change | `../docs/reference/mobile.md:13`, `:55-58`, `:76-77`; `Shattered-Archive/docs/game/chat-panes.md:110-125` |

## Stakeholders

- **Players using the mobile app** (phone, tablet, DeX): the Chat screen changes from one badged list to channel tabs and a composer.
  Social and roleplay players are affected most: cross-channel or IC/OOC mis-sends are the main risk the item names.
- **The owner**: decides the open points below, and owns DSL server behavior (channel commands, GMCP language field, `speak` output).
- **Web client developers**: the web Chat panel is unchanged, so web and mobile chat diverge further. `docs/game/chat-panes.md` keeps a
  web/mobile comparison that would need updating.
- **Mobile release**: the work ships in a new app build (Play Store, App Store); `docs/playstore/release-prep.md` exists in the mobile repo.
- **Documentation**: developer doc for the mobile Chat screen exists (`docs/reference/mobile.md`). No end-user (player) documentation of
  the mobile Chat screen was found; whether in-app help or onboarding text is expected is open (the item prefers a clear placeholder and
  normal onboarding over prefix detection).

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| Incoming chat lines (speaker character names, tells, clan and group traffic) | Personal | Read, store in memory (newest 500) | Possibly stored per channel, and possibly persisted if history, scroll positions or unread state survive a restart (item leaves persistence open) |
| Outgoing chat messages typed in the composer | Personal | Send to the game server | New path: today players send only from the Play prompt |
| Drafts and their destination channel | Personal | Store (memory; persistence open) | New |
| Tell recipient | Personal (a character name) | Send; possibly store as recent recipients | New |
| Channel visibility, pinned and hidden channels | Internal | Store (AsyncStorage, `chat:settings` or a new key) | New settings |
| Character's speaking language (GMCP) | Personal (tied to a character) | Read | New read on mobile |
| Known languages per character (from `speak`) | Personal (tied to a character) | Store, per character | New; the item asks for per-character caching, never shared across characters |
| GUI-initiated `speak` command echo and response | Personal (gameplay output) | Suppress from display | New request-bound suppression |

## Inputs for sizing

Not sized: that is for a human.

- Repositories touched: 1 for code (ShatteredArchive-Mobile-Apps); 1 for docs only (Shattered-Archive, `docs/game/chat-panes.md`).
- Existing mobile chat source files: 6 in `features/chat/` (654 lines with the sheet), plus `app/(tabs)/chat.tsx` (503 lines) and the tab
  layout. Found with `ls features/chat components/chat` and `wc -l`.
- Existing tests in the area: 8 files, 101 `it(`/`test(` cases (`features/chat/__tests__/` 6 files, 75 cases;
  `components/__tests__/ChatScreen-test.tsx` 13; `ChatSettingsSheet-test.tsx` 13). Counted with `grep -c "it(\|test("`.
- Channel subtypes the classifier knows: 21 (`features/chat/chat-classifier.ts:2-5`); hard-coded badge colors: 21 (`chat.tsx:24-45`).
- New UI that does not exist today: channel tab strip, channel sidebar, All-vs-channel filter, composer with destination chip, Tell
  recipient field, language selector with loading, pending and error states, channel list for inactive channels, swipe navigation.
- Layouts named in the item: 4 (phone portrait, phone landscape, tablet, DeX/desktop window), each with a fallback.
- New storage: at least 1 (channel visibility); up to 4 more if history, drafts, scroll and language caches persist.
- New GMCP field read on mobile: 1 (`language`; the web client reads it from `char_data` at `Shattered-Archive/apps/game-client/src/hooks/useCharData.ts:107`).
- New server commands issued by the app: `speak` and `speak <language>`, and one send command per channel.
- Native or deploy artifacts: none found; no new native dependency appears needed for gestures (already installed). A new app build is.
- Unknowns below: 12.

## Dependencies and order

- **DSL facts first** (owner or captures): the canonical send command for each channel, the Tell syntax, which outgoing channels use
  the speaking language, the GMCP `language` field on the mobile connection, the bare `speak` response format and the language argument
  names. The `archive_ask` game lookup was unavailable this session (MCP server not connected), so none of these were checked.
- **Active item `2026-11-20_chat-unread-dots-word-wrap-and-bell-cleanup`** added the mobile Chat-tab dot and `chat-unread-store.ts`; it is
  still in `active/`. Per-channel unread counts here build on or replace that store, so that item should land first.
- **Proposed item `2026-11-26_mobile-keyboard-smooth-follow-play-and-library`** changes how the Play input follows the keyboard. The Chat
  composer needs the same keyboard behavior; doing that item first, or sharing its approach, avoids two different keyboard treatments.
- Nothing outside the two repositories blocks the layout, tabs or composer; the language features depend on the DSL facts above.

## Risks and unknowns

1. **Channel send commands** are not recorded in the mobile app (it only classifies incoming lines). A wrong command sends a message
   to the wrong channel, which is the item's central risk.
2. **Own-message echo**: whether every channel echoes the player's own message in a form the classifier recognizes (`You gossip '…'`
   etc. at `chat-classifier.ts:60-89`) decides whether "first outgoing message reveals the channel" and "did the send succeed" work.
3. **Rejected sends**: the game's response when a channel is unavailable to the character, and how to attach it to the composer's send,
   is unknown. The item requires that the composer never imply delivery.
4. **GMCP language on mobile**: the mobile app ignores it today; whether the same `char_data.language` arrives on the mobile connection,
   and when it updates after `speak`, login, reconnect and character switch, is unverified.
5. **Language marker format** in incoming lines: the classifier tolerates a "(Language)" tag (`chat-classifier.ts:54`), but its exact
   position per channel and the format of speech the listener cannot understand were not checked against real output.
6. **`speak` output**: the response format, and whether it can be attributed to a GUI request reliably enough to hide it, is unknown.
   The existing omit rules are global regexes (`plugin-host.ts:13-67`); a request-bound gag is new.
7. **Alias, trigger and `;` interaction**: through `sendUserInput` a player's aliases could rewrite the channel command and a `;` splits
   the message into two commands; through `sendProgrammatic` aliases never see it but a message holding `;` is refused. See the send-path
   recommendation under Decisions.
8. **ANSI colors**: the item asks for DSL's ANSI 16-color identities (OOC light cyan, clan gossip bright red); the mobile badges use other
   colors today (`chat.tsx:24-45`). Where the per-channel ANSI color comes from is unknown.
9. **Tablet and DeX**: `supportsTablet` is on, but no tablet or DeX layout test exists, and DeX window resizing was not checked.
10. **Acrylic blur**: whether a blur is affordable on low-end Android, and the reduced-transparency setting on each platform, is unknown.
11. **Persistence**: storing chat history, drafts, tell recipients or language lists on the device would store Personal data that is
    held only in memory today. That moves data into persistent storage and needs the owner's decision (see below).
12. **End-user documentation**: none found for the mobile Chat screen; whether players get in-app help for the new composer is open.

A wrong assumption about items 1, 2 or 7 sends messages to the wrong place or in the wrong form; items 4-6 affect only the language
features.

## Out of scope

- The web game client (`apps/game-client`): owner's decision, 2026-11-28. Its Chat panel, settings and classifier are unchanged.
- The native Play prompt: its command syntax and abbreviations stay as they are (the item requires this).
- A full DSL abbreviation parser, automatic prefix correction, and slash-command overrides (the item marks these optional).
- Translating or revealing speech the character cannot understand.
- The class-mechanics tracker (removed from `.ai-plans/proposed/` on 2026-11-28; it was never part of this item).

## Decisions for the human

1. **First release contents.** (a) Layout, tabs, swipe, composer and literal text only, with language features later: fewer DSL
   unknowns block it. (b) Everything in the item, including the language selector, discovery and `speak` gagging: blocked until the
   DSL facts in risks 4-6 are known.
2. **Channel colors.** (a) Switch the badges and tabs to the ANSI-derived colors the item describes: changes what current players see
   for every channel. (b) Keep today's badge colors: contradicts the item's ANSI requirement.
3. **Persistence of chat data.** (a) Memory only, as today: nothing Personal is newly stored on the device; history, drafts and scroll
   are lost on restart. (b) Persist some (which ones): adds Personal data to device storage, to be classified and cleared on sign-out or
   character switch.
4. **Composer send path.** (a) Like player input (`sendUserInput`): the player's aliases and triggers apply. (b) Raw (`sendProgrammatic`):
   predictable, but aliases the player relies on are skipped.

### Answers (the owner, 2026-11-28)

1. **First release: core first, language later.** Layout, channel tabs, swipe navigation, composer and literal text are the first
   release. Incoming language labels, the outgoing language selector, `speak` discovery and the `speak` gag are a later release, after
   the DSL facts in risks 4-6 are known. Risks 4-6 then do not block the first release.
2. **Channel colors: switch to the ANSI-derived colors** for tabs, badges and the destination chip. Existing players see every channel's
   color change. Where each channel's ANSI color comes from is still risk 8.
3. **Persistence: memory only, as today.** No chat history, drafts, scroll positions, recipients or language lists are stored on the
   device, so no Personal data is newly persisted; all of it is lost on restart. Channel visibility settings (Internal) may still persist.
4. **Send path: raw, with a chat-specific allowance for `;`** (confirmed by the owner, 2026-11-28, after the use cases and
   recommendation below). Composer messages bypass aliases, triggers, the `;` split and the repeat and `~` prefixes; a `;` inside a
   message is allowed; line breaks stay refused. Whether DSL treats `;` specially remains part of risk 1.

### Send path: use cases and recommendation (confirmed)

What the code does today (`features/connection/connection-manager.ts:318-379`):

- `sendUserInput` splits the line on `;` into separate commands, applies the repeat and `~` clear-stack prefixes
  (`preprocessCommand`), and offers each piece to the player's aliases and plugins before sending (`:324-344`).
- `sendProgrammatic` sends one line exactly as given, with no alias or trigger, on the same paced queue. It **refuses** (returns false,
  sends nothing) a line that holds `;` or a line break (`:368-379`).
- Both end in `sendToSocket`, which fires `shatteredarchive:command-sent` (`:352-366`), so trackers see either kind.

Use cases:

- **Like Play input** suits a player who has built aliases or plugins around channel commands (for example an alias that adds a
  signature, or a remapped channel word) and expects the composer to behave like typing at the prompt. The cost: a message with a `;`
  becomes two commands (the second sent as a game command), a message starting with a repeat or `~` prefix is treated as one, and an alias
  named like the channel command can rewrite or redirect the message. That breaks the item's rules that text is never silently changed or
  redirected.
- **Raw** suits the item's core promise: the message reaches the channel exactly as typed, whatever aliases the player has. The cost: those
  aliases never see composer messages (the Play prompt still has them), and a message holding `;` is refused today, which the composer would
  have to report rather than drop silently.

Recommendation: **raw, with a chat-specific allowance for `;`.** Send composer messages through the programmatic path, so no alias,
trigger, split or prefix touches them, but allow `;` inside a chat message (still refusing line breaks, or handling a multi-line paste as
an explicit choice), because a semicolon is ordinary message text. Whether that is a variant of `sendProgrammatic` or a separate send, and
whether DSL itself treats `;` specially, belong to the tech plan and the DSL facts (risk 1). If the owner prefers plain raw without the
allowance, the composer must show a clear error for a message with `;` instead of sending nothing.
