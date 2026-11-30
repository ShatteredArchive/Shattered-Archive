# Scope: Chat composer destination lock and spoken-language support

Item: item.md · Type: proposal · Scoped against: ShatteredArchive-Mobile-Apps `feature/responsive-channel-chat` @ d332842 (the code);
Shattered-Archive `feature/responsive-channel-chat` @ 23ef050 (the web client, read for reference) · Date: 2026-11-29
Data classification of this work: personal (rules: docs/standards/data-classification.md, DRAFT: the file still says "owner to confirm")
Platform: the mobile client (`dsl-client`), like the chat redesign; the web client is evidence only, not changed.

## What the work is

The next phase of the mobile Chat tab, in two parts. Part A adds a Locked/Unlocked toggle beside the destination chip: Locked sends the
whole message literally; Unlocked also recognises bare channel words (`cg hi`) and the existing `/` shortcuts, with an unknown `/word`
blocking Send. Part B, deferred from the chat redesign, shows the spoken language on incoming messages and adds a composer selector for the
character's speaking language (read from GMCP, changed with `speak`), including on-demand language lists and hiding the echo of the app's own
`speak` commands.

## Affected areas

All paths are in `ShatteredArchive-Mobile-Apps/dsl-client/` unless marked `SA:` (the web client, read only).

| Area | Role in the work | Kind | Evidence (path:line) |
|---|---|---|---|
| Composer | Lock control on the chip row, Unlocked parsing of bare and `/` words, blocking unknown `/word`, the language selector, the send checks while a language change is pending | change | `components/chat/ChatComposer.tsx:66` (`SHORTCUT_RE`), `:68` (`parseDraftShortcut`), `:137-141` (body, ambiguous, switchOnly), `:155` (today's "sent as typed" hint), `:176` (send) |
| Shortcut registry | The words Unlocked mode recognises; `ct` dropped; `gos` (named in the item) is not an exact shortcut today | change | `features/chat/chat-channels.ts:138` (`GAME_ALIASES` cg, ct), `:142-157` (badge, id, target id and verb of every target become shortcuts), `:163` (`matchShortcut`) |
| Send path | Builds `<verb> [recipient] <message>` and sends through `sendChatLine`; Tell is the only target with a recipient | reuse, possibly change | `features/chat/chat-send.ts:18` (`buildChatCommand`), `:33`; `features/connection/connection-manager.ts:387` (`sendChatLine`); `chat-channels.ts:82` (Tell's `needsRecipient`) |
| View store | Destination, the All view's own destination (F32), draft; the lock state and the draft-specific override would live beside them | change | `features/chat/chat-view-store.ts` (`selectView`, `setDestination`, `allDestination`) |
| Chat settings | Where a remembered lock mode would be stored (`chat:settings`) | change (if the mode is remembered) | `features/chat/chat-settings-storage.ts` (fields as of the chat redesign: strict, unread dot, hidden, pinned, sidebarCollapsed, showTimestamps) |
| Classifier and probe | Already allow a "(Language)" tag between speaker and quote; the probe gives speaker and verb positions a label would be read from | change (read the tag out) | `features/chat/chat-classifier.ts:61` ("(to Name)" / "(Language)" tag), `:49-50` (your own tagged lines, F18); `features/chat/chat-probe.ts:7-8` (`speakerStart`/`speakerEnd`) |
| Message rows | Where an incoming language label would be drawn, next to the speaker | change | `app/(tabs)/chat.tsx:104` (`ChatRow`), `:125` (`parseAnsi(stripChatDisplayText(...))`) |
| GMCP `char_data` | The mobile app reads only vitals from it; no `language` field is read anywhere in `dsl-client` | change (new reader) | `features/hud/vitals-store.ts:37,55` (`game:char-data`); search `language` across `features components hooks app utils`: no chat or GMCP hit |
| Character identity | Needed to keep a language list per character; the connected character's name comes from the login event | reuse | `features/autoleveling/character-login.ts:22` (`game:character-login`), `:41` (`getCharacterLogin`) |
| Line hiding (gag) | Hiding the echo and reply of a `speak` the app sent; plugins and triggers can already omit lines | reuse, possibly change | `features/scripts/script-engine.ts:161-172` (omit rules), `features/connection/line-routing.ts:22` |
| Web client (reference) | Reads GMCP `language` and shows a HUD chip when not Common; the schema lists the values DSL sends | evidence only | `SA: apps/game-client/src/hooks/useCharData.ts:107,159-160`; `SA: apps/game-client/src/features/simulacrumAdmin/dslGmcpSchema.ts:107-112` |
| Docs and Help | Developer doc and player help of the Chat tab | change | `docs/features/chat.md` (in the mobile repo); `app/(tabs)/explore.tsx:44` (Help "Chat" section) |

## Stakeholders

- **Players** using the mobile Chat tab: the lock changes what a plain message can do (Unlocked), and the language label and selector are new.
- **Roleplayers** in particular: the spoken language is in-character information; a wrong or stale language sends speech in the wrong tongue.
- **The owner**: decides the open behaviour questions below and does the device sign-off, as for the chat redesign.
- **The maintainer** (the source of Part A's feedback): the bare-word and lock behaviour follows their request; the contract still needs
  their agreement (item.md, Constraints).
- **The game (DSL)**: the exact language markers, the `speak` command's output, which channels carry a language and the GMCP field are the
  game's; this work depends on them but does not change the game.
- **Docs**: the developer doc (`docs/features/chat.md`) and the player Help screen both exist and need updating; the end-user audience is players.

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| Chat lines (speaker names, messages) | Personal (character names) | Read (already) | A language label is read out of lines already held in memory; no new storage |
| The character's current speaking language (GMCP `char_data.language`) | Internal (game state) | Read | New: the mobile app starts reading this field |
| Languages known to a character (from `speak`) | Internal, but linked to a character | Read, possibly Store | New: a per-character list; if remembered across sessions it is stored on the device keyed by the character |
| Character name (from the login event) | Personal | Read, possibly Store | Read already (autoleveling); new use as the key of a stored language list |
| `speak <language>` commands | Internal | Send | New outgoing command from the app, besides chat lines |
| Lock mode | Internal (a preference) | Store (if remembered) | New field in `chat:settings` |

## Inputs for sizing

Not sized: that is for a human. Counted facts:
- Repositories changed: 1 (`ShatteredArchive-Mobile-Apps`); 1 more read only (Shattered-Archive web client, for reference).
- Feature areas changed: 2 (composer and shortcuts for Part A; rows, GMCP, speak and gagging for Part B).
- Channels in the registry: 22; send targets: 24; only Tell takes a recipient (`chat-channels.ts:79-102`).
- Shortcut words today: every target's badge, channel id, target id and verb, plus `cg` and `ct` (`chat-channels.ts:149-157`). Of these, at
  least 15 are ordinary English words a sentence may start with: say, tell, yell, shout, gossip, clan, king, ask, answer, whisper, pray,
  radio, newbie, quest, grats (and auction). Under Unlocked bare-word matching each would turn such a sentence into a channel command.
- Exact shortcut words named by the item but missing today: 1 (`gos`; today `gos` works only as a `/` prefix).
- Shortcut words to remove: 1 (`ct`).
- GMCP language values in the web client's schema: 10, with 3 known spelling differences from the game's own words
  (`SA: dslGmcpSchema.ts:110-112`).
- New stored settings or caches: up to 2 (lock mode; the per-character language list), depending on the decisions below.
- New outgoing commands: 1 kind (`speak`, bare and with a language).
- Existing tests in the area: 18 chat or channel test files under `features/chat/__tests__` and `components/__tests__`, 5 related hook test
  files (`ls ... | grep -ciE "chat|channel|keyboard"`).
- Developer doc: 1 (`docs/features/chat.md`); end-user help: 1 section (`app/(tabs)/explore.tsx` "Chat").
- Deploy surface: none (no server, Docker, port, migration or secret); ships in the app build.
- Unknowns below: 9.

## Dependencies and order

- The chat redesign (completed, signed off 2026-11-29) is the base: composer, chip, shortcuts, destinations. It is pushed on the mobile branch
  `feature/responsive-channel-chat`; this work builds on that branch or on whatever it is merged into.
- Part B's selector needs facts from the game first: the `speak` output format, the language-tag positions in lines, which channels use the
  speaking language, and how GMCP `language` behaves on reconnect and character switch. The game-rules lookup (`archive_ask`) was offline
  during this scoping, so none of these could be checked.
- Part A does not depend on Part B. Part B's selector shares the composer row with the lock, so their layout is designed together.
- A device: like the chat redesign, the UI checks need the phone (the emulator did not boot, completed item A5).

## Risks and unknowns

1. **Bare words that are English words.** At least 15 shortcut words are ordinary words; in Unlocked mode "ask her later" would go to
   Ask/Answer. Which bare words are recognised (all shortcuts, or a short allowlist like `cg`, `gos`, `ooc`) is not decided.
2. **Language markers.** Where the game puts "(Language)" in each channel's line, what speech the listener cannot understand looks like, and
   whether the marker can collide with a player's own parenthesised text, are not verified (no game data read this session).
3. **GMCP language vocabulary.** The schema allows `Common` and `common` and notes the game's words (`elven`, `dwarven`, `giant`) differ
   from the display names (`SA: dslGmcpSchema.ts:110-112`); the names `speak` accepts and lists are unknown.
4. **Which channels use the speaking language.** Needed to show or hide the selector per destination; not verified (OOC and others presumably
   not).
5. **`speak` replies and gagging.** The reply text, its timing and whether it can be told apart from a `speak` the player typed are unknown;
   hiding the wrong line would hide something the player needed to see.
6. **Reconnect and character switch.** Whether GMCP resends `language` promptly, and how a pending change behaves across a disconnect.
7. **Directed Say.** The item mentions "directed-Say" recipients; the registry has no Say recipient (`chat-channels.ts:80`), so whether the
   game has one and how it is written is unknown.
8. **Mid-draft lock changes.** What toggling the lock does to a draft whose meaning changes (e.g. `cg hi` going from Clan Gossip to OOC) is an
   open design point in the item.
9. **Personal data at rest.** A remembered per-character language list stores a character-linked list on the device keyed by the character's
   name, a Personal value not stored by the chat feature today. Keeping it in memory only (like the rest of the chat state) avoids that.

## Out of scope

- The web client: unchanged; read only as evidence.
- Changing the game, its languages or its GMCP fields.
- A general command prompt in the composer: no non-chat command (e.g. `recall`) runs from it, in either mode (item.md).
- Tab reordering (its own proposal, `2026-11-28_mobile-chat-tab-reorder`).
- Automatic retrieval of a character's clan, kingdom or community memberships (item.md: related future work).
- Translating messages between languages.

## Decisions for the human

1. **Bare words in Unlocked mode.** (a) Every existing shortcut word, so `say hi`, `ask ...` and `quest ...` switch channels: fewest rules,
   most prose captured. (b) A short allowlist of abbreviations players actually type (`cg`, `gos`, `ooc`, ...): little prose captured, a list
   to keep. (c) Badges and abbreviations only, no full English channel names: in between.
2. **Lock default and memory.** (a) Locked by default, the choice remembered on the device (the item's recommendation): new players are safe,
   one stored preference. (b) Locked at every app start: nothing stored, the player unlocks each session.
3. **Language list memory.** (a) In memory only, per character, refetched with `speak` after a restart: no Personal data stored. (b) Stored on
   the device per character: fewer `speak` calls, a character-keyed list at rest (risk 9).
4. **Order of the parts.** (a) Part A first, then Part B: the lock and parsing land without waiting on game facts. (b) Part B first: language
   labels give players visible value early, while the game facts are checked. (c) Together, phase by phase in one plan.

### Answers (owner, 2026-11-29)

1. Bare words in Unlocked mode: **(a) every existing shortcut word**. Sentences starting with a channel word (say, ask, quest, ...) switch
   channels in Unlocked mode; Locked mode is the way to send them literally. The live chip preview is the guard (risk 1 accepted).
2. Lock: ~~(a) Locked by default~~ changed by the owner the same day: **Unlocked by default, the choice remembered on the device** (a new
   `chat:settings` field). New players start with channel words recognised; locking is the way to send everything literally.
3. Language list: **(b) stored on the phone per character**. This stores a character-linked list at rest (risk 9 accepted). For the plan: key
   it so the character's name itself need not be stored where avoidable (e.g. a one-way hash of the name), clear it with the other chat data
   where the app offers that, and never send it off the device.
4. Order: **(a) Part A (lock and parsing) first, then Part B (language)**, which waits on the game facts (risks 2-7).
5. The habitual typist (chip on Gossip, types `gos hello`): **leave it**. Locked mode sends exactly what is typed (`gossip gos hello`); no
   hint and no stripping. Unlocked mode, now the default, sends `gossip hello`. The Help text says Locked is fully literal.
6. One lock mode for all tabs, All included: no per-tab default and no per-tab memory. The mode describes how the player types, not a
   channel; a lock that changed on its own when swiping would be a hidden mode (HIG consistency and user control). With Unlocked as the
   default, `gos Hello` on All and on the Gossip tab both send `gossip Hello`, so All needs no special treatment.
7. Shortcut hints follow the lock: bare display words in Unlocked mode, the same hints dimmed with one "Shortcuts work when unlocked" line in
   Locked mode (item.md, "Shortcut hints"). Adds the picker, the channel list and the chip's hint to the affected areas
   (`components/chat/DestinationPicker.tsx:71,75`, `components/chat/ChannelListSheet.tsx:65,80`, `components/chat/ChatComposer.tsx:154,201`).
8. Clan and kingdom membership from GMCP `login_data` (`is_clan`, `clan`, `is_kingdom`, `kingdom`) joins this item (item.md, "Channels the
   character can use"). New affected area: reading `login_data` (`features/scripts/script-engine.ts:247` dispatches `game:character-login`;
   `features/autoleveling/character-login.ts` keeps only name and level, and only once the autopilot is set up). New unknown: Community
   (Shalonesti, Thaxanos) is not in `login_data`. New data: the clan and kingdom names (Internal, game state, linked to the character;
   memory only unless decided otherwise). Shares the in-game state with the bug fix for chatting at the main menu (separate item).
9. The bug "the Chat composer sends at the main menu" is folded into this item (item.md, "Bug"). Affected: the send checks
   (`components/chat/ChatComposer.tsx:84,144`, `features/connection/connection-manager.ts:387-391`) and an always-on in-game state from
   `login_data` (today only tracked once the autopilot is set up, `features/autoleveling/character-login.ts`). New unknown: whether the game
   signals a return to the main menu without a disconnect. New risk: at the menu a chat line is read as menu input. It is a fix to shipped
   work, so the plan should put it first, before Part A.
10. Unknown resolved (owner, 2026-11-29): the return to the main menu. `quit menu` or `quit master <password>` makes the game print "Alas, all
   good things must come to an end." then "[Push Enter to Continue]"; the app clears the in-game state on that line. In-game starts with
   GMCP `login_data` and ends on that line or on a disconnect. Whether other paths reach the menu (for example death or being kicked) is still
   unknown. Data: the `quit master` command carries the character's password (Restricted): the plan must not log, store or echo it anywhere
   the app keeps text.
11. Facts from the owner (2026-11-29): no GMCP event exists for quitting to the main menu, so the game's line is the only signal (answer 10).
    Two real `login_data` samples (names replaced, in item.md) show the Community name as a clan value (`"shalonesti"`) for one character and
    as a kingdom value (`"Shalonesti"`) for another, case differing. Unknown narrowed: whether the Shalonesti/Thaxanos channels follow the
    kingdom, the clan, or either. The samples also confirm `login_data` is followed at once by `affect_data`.
12. Answered (owner, 2026-11-29): Shalonesti is granted by the Shalonesti kingdom or the shalonesti clan; Thaxanos by the Thaxanos kingdom or
    the Wargar clan (either is enough, case-insensitive; table in item.md). The open Community unknown is closed. The clan and kingdom
    names are game organisations (Internal), not Personal.
