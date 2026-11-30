---
type: proposal
title: Responsive channel-based chat redesign
slug: 2026-11-28_responsive-channel-chat-redesign
created: 2026-11-28
state: completed
data-classification: personal
---

# Responsive channel-based chat redesign

## Problem or opportunity

Shattered Archive's chat tab could provide a more complete messaging experience for Dark and Shattered Lands (DSL). DSL has numerous communication channels, including OOC (OC), Gossip, C Gossip (clan gossip), Shout, Yell, Say, Tell and Radio. Exposing every channel at once can consume valuable screen space on a phone, particularly when many channels have no traffic. Players should be able to read individual channels and send messages without having to return to the regular MUD command prompt or remember each channel's command syntax.

The chat interface should work on portrait and landscape phones, tablets and desktop-style environments such as Samsung DeX. It should feel like a modern messaging application while retaining DSL's established channel identities and accommodating veteran players' habits. In particular, the interface must avoid accidental IC/OOC communication and must not silently modify the player's message.

## Proposed work

### Responsive layout

Provide a channel selector, scrollable conversation history and dedicated outgoing message composer. Adapt their arrangement to the available window width and height rather than relying solely on device type or orientation.

- **Phone, portrait:** A horizontally scrollable row of channel tabs at the top, the selected channel's history in the middle and the message composer at the bottom. Keep the selected tab visible as the user navigates.
- **Phone, landscape:** Reuse the same chat experience with a compact, potentially collapsible channel sidebar where space permits. Preserve usable message history when the software keyboard opens; a horizontal tab strip may be preferable in very short windows. Avoid wasting vertical space on large headers or excessive message spacing.
- **Tablet:** A persistent vertical channel sidebar on the left and the selected conversation on the right, with the composer below the conversation. A narrow tablet window or split-screen view should fall back to the compact layout as appropriate.
- **Samsung DeX / desktop-style windows:** Reuse the tablet layout in sufficiently large windows, adapting when the window is resized. Support ordinary mouse and keyboard interaction as well as touch. A separate DeX-specific interface should not be necessary.

Illustrative arrangements only (not final visual specifications):

```text
Phone portrait                    Tablet / wide window
+-------------------------+       +-----------------------------------------+
| All | OOC | Gossip | +  |       | Channels   | Gossip                     |
+-------------------------+       | All        |                            |
|                         |       | OOC        | Scrollable message history |
| Scrollable message      |       | Gossip     |                            |
| history                 |       | C Gossip   |                            |
|                         |       | + Channels |                            |
+-------------------------+       |            +----------------------------+
| [OOC v] Message... [>]  |       |            | [Gossip v] Message... [>]  |
+-------------------------+       +-----------------------------------------+
```

### Channel discovery and visibility

Avoid filling the main channel navigation with channels that have never been used or received traffic. Instead, progressively reveal channels when relevant.

- Provide access to an aggregate All Channels view and to individual channel histories.
- Automatically make a channel available in the main navigation after its first incoming or outgoing message, including messages sent from the regular game prompt where detectable.
- Keep inactive but available channels discoverable through a channel selector or an explicit channel list. A player must be able to initiate a conversation on a channel before receiving any traffic on it.
- Do not automatically select a newly discovered channel, reorder the visible tabs on every message or remove a channel merely because it has been quiet for a while.
- Consider optional pinned channels, manual hiding, unread counts and an inactive-channel section on larger screens. Hiding a channel should not inherently delete its history. The exact persistence and reopening rules remain to be scoped.

### Channel navigation and gestures

- Allow tapping a channel tab or sidebar entry to change the displayed history.
- On touch devices, support horizontal swipes in the message history to switch between adjacent channels. Swiping left advances to the next channel; swiping right goes to the previous one.
- Vertical swipes continue to scroll the current message history. Horizontal swipes on the tab strip scroll the strip itself, not the conversation.
- Keep the selected tab synchronized with swipe navigation. Use a stable channel order, including when new channels appear. Stop at the ends rather than wrapping around by default.
- Do not interfere with operating-system edge gestures, text selection, links, copying or other ordinary chat interactions. Swiping is supplemental; visible navigation remains available.
- Consider retaining independent scroll positions and unread indicators for each channel so switching does not lose the player's place. Do not force a player reading older messages back to the newest message when traffic arrives.

### Outgoing message composer

Provide a dedicated text input and send control. The client supplies the appropriate DSL channel command; the player supplies the message body.

Use a single-selection channel dropdown styled as a compact chip, with a visible channel name and downward chevron. This is preferable to a removable chip with an X because the player sends to one destination at a time and removing that destination has no defined purpose. The destination should remain visible while the player is typing, rather than appearing only in placeholder text.

Proposed reading/sending behavior:

- Selecting an individual channel normally sets the outgoing destination to that channel.
- Allow the player to explicitly select a different outgoing channel without changing the channel history being viewed. For example, a player reading OOC could send a message to C Gossip.
- All Channels is a viewing filter, not an outgoing destination. Retain a valid sending destination when entering this view, or require the user to choose one if none is set.
- Make a mismatch between the viewed and outgoing channels obvious through the composer label and visual treatment; consider an additional text indication where warranted.
- The dropdown must offer available but inactive channels, not just the currently visible tabs.
- Incoming messages must never change the outgoing destination or interrupt a draft.
- Changing tabs or swiping while a message is unfinished must not silently redirect that message. Preserve its original destination or retain the draft with its channel. An explicit destination change is a separate user action. The exact draft interaction remains to be scoped.
- After sending, retain the chosen destination unless the user changes it or selects another tab with no outstanding draft.

Use a destination-aware placeholder such as `Message OOC (no command needed)`, `Message Gossip (no command needed)` or `Message C Gossip (no command needed)`. Derive the channel name from the actual outgoing destination, not the selected reading tab. In narrow layouts, fall back to `Message (no command needed)` while retaining the visible destination chip. The placeholder disappears when typing; the chip remains visible. Provide a persistent accessible name for the input independently of the placeholder. For Tell, retain a separate recipient field.

Tell requires a recipient in addition to a channel; the recipient-selection experience and any direct-message or reply behavior need separate consideration within this proposal. Other channels may have character-specific availability or game-specific restrictions.

### Preserve literal message content

The dedicated chat composer is a message field, not a second MUD command prompt. Veteran players may habitually type a channel command even when the outgoing channel is already selected. DSL also accepts abbreviated commands: for example, `cg` or `ct` may be used for clan gossip.

Do not silently remove, reinterpret or redirect ordinary message text based on leading words or abbreviations. Many command names and aliases can also be legitimate message content.

| Selected destination | Text entered | Intended treatment |
| --- | --- | --- |
| OOC | `Hello everyone` | Send `Hello everyone` to OOC. |
| OOC | `ooc Hello everyone` | Preserve `ooc Hello everyone` as the message body. |
| OOC | `OOC rules have changed.` | Preserve the entire sentence. |
| C Gossip | `CG has been inactive lately.` | Preserve `CG` as part of the message. |
| C Gossip | `CT isn't working for me.` | Preserve `CT` as part of the message. |
| Say | `Say what you want.` | Preserve the entire sentence. |
| OOC | `cg Ready for battle` | Do not silently redirect to C Gossip. |

A clear placeholder and normal onboarding/help text are preferable to an aggressive prefix detector or repetitive correction prompts. The existing game command prompt should continue to support native DSL command syntax and abbreviation behavior unchanged.

An optional explicit slash-command override, such as `/cg Hello`, could support keyboard-driven sending without ambiguity from ordinary leading words. This is a possible enhancement, not a settled requirement. If adopted, its interaction with literal slash-prefixed text, recipient handling, the destination chip and drafts must be defined. It should not require replicating the entire DSL abbreviation parser.

### ANSI colors and acrylic-style visual treatment

Use DSL's existing ANSI 16-color palette as the basis for channel identities. OOC is light cyan and clan gossip is bright red, for example. Avoid inventing unrelated channel colors. Other channel mappings should be obtained from the existing client and actual game output.

- Use recognizable ANSI-derived colors for channel labels, selection indicators and the outgoing destination chip, where contrast permits.
- Give selected tabs and destination chips subtle backgrounds tinted with their corresponding channel color. Consider an acrylic-style translucent surface rather than fully saturated fills.
- A subtle channel-colored background in the selected message history is also desirable for evaluation. It should reinforce channel identity while preserving the legibility of long conversations and existing ANSI-formatted text.
- Keep the underlying surface neutral and dark for the initial concept. A starting point for visual evaluation is approximately 10-15% channel tint on selected tabs and chips and 6-8% in the conversation area. These values are suggestions, not requirements; the existing theme and actual palette should determine final colors.
- Preserve in-band ANSI formatting in messages rather than recoloring all text indiscriminately. The aggregate view should make each message's channel identifiable without relying solely on color.
- The composer chip should reflect the outgoing channel, even when the history is tinted for a different channel.
- Use readable text, explicit labels and selection indicators in addition to color. Target at least 4.5:1 contrast for normal interface text and accommodate custom palettes where practical.
- Evaluate actual background blur versus a simple translucent tint. Provide a readable solid-color fallback when transparency or blur is unavailable, undesirable or too expensive on mobile devices. Respect applicable accessibility and reduced-transparency preferences where supported.

### In-character spoken language indicators

DSL can identify the language spoken in an IC communication through a server-supplied marker such as `(Elvish)`. Preserve this information in the redesigned chat interface rather than treating all IC messages as linguistically equivalent.

- Present the reported language as compact, noninteractive message metadata adjacent to the speaker's name, preferably before the message body. A neutral secondary text label or subtle tag is preferred; a parenthetical inline label is a suitable compact alternative for landscape phones and dense views.
- Keep channel identity and spoken language visually distinct. Continue using ANSI-derived channel colors for channel identity; use readable neutral language labels rather than assigning a new color palette to languages. Do not use flags, icons or color alone to identify fictional languages.
- Preserve a language indicator for each message where the server provides one, including in the All Channels view. Do not assume that a character continues speaking the same language across successive messages. DSL does not send a language identifier for Common (as confirmed by the proposer). Leave Common messages unlabelled; do not synthesize a Common tag. More generally, omit the indicator whenever no explicit language marker is present.
- Parse language metadata only from recognized positions in the server's communication format. Do not interpret arbitrary parenthetical text inside a player's message as a language marker. Preserve the original output or a faithful fallback when parsing fails, and retain the message text, ANSI formatting and any server-provided unintelligible or partially understood speech exactly as received. Do not translate, reconstruct or reveal speech the character cannot understand.
- Ensure that the language label is legible (target at least 4.5:1 contrast for normal text), available to screen readers as part of the message's reading order, and does not resemble an actionable selector. Support wrapping and accessible text scaling on narrow screens. Preserve the language information when copying a complete message or exporting a transcript, where those capabilities are supported.

Illustrative presentation (channel names and timestamps may also appear where appropriate):

```text
<character-a>   [Elvish]             10:41
Have you spoken with the Speaker?

<character-b>   [Elvish]             10:42
Not since yesterday.

<character-c>                        10:43
Good morning to you both.
```

The brackets represent a static visual label, not an interactive chip. The last example illustrates ordinary unmarked speech, such as Common. The examples are illustrative, not verified server transcripts. Character names are placeholders.

### Outgoing spoken-language selector (GMCP)

DSL reports the player's current speaking language through GMCP, as confirmed by the proposer. Surface this server-reported state in the composer for outgoing channels to which the speaking language actually applies.

- Display a persistent, neutral language dropdown near the ANSI-colored outgoing channel selector, preferably in a compact row above the message field. Label it with the GMCP-confirmed language (e.g. `Elvish` or `Common`) and a downward chevron. Keep it visible while typing; do not put the only language indication in placeholder text. Give it an accessible name such as `Character speaking language`. Adapt the arrangement to short or wide layouts without reducing usable input width excessively.
- Show `Common` when GMCP explicitly reports Common. Unlike incoming messages, this is prospective status that helps prevent an unintended language choice. Do not add Common tags to incoming messages.
- Base visibility on the outgoing destination, not the selected reading tab. Hide the status for OOC and any other channels that do not use the character's speaking language. Verify the exact channel applicability rather than assuming every IC channel uses it.
- Update the selector when GMCP reports a language change, including while a draft is open. Do not change the draft text or outgoing destination. Make a language change during composition apparent without stealing focus; consider a restrained accessibility announcement. The language used by the server at send time is authoritative.
- If current language is unavailable or stale after login, reconnect or character switch, do not retain or fabricate a confirmed value. For applicable channels, consider a neutral `Speaking language unknown` state until fresh data arrives.
- Allow a player to change their speaking language through the dropdown. This changes the character's global speaking language, not a preference local to the current channel. Explain that distinction in the menu. Use server-confirmed state rather than optimistic selection.
- Keep the selector visually distinct from the ANSI-colored outgoing channel dropdown, legible at accessible text sizes, and exposed to screen readers with a meaningful label. No new language color scheme is needed.

Illustrative composer (not final visual specifications):

```text
[Gossip v]                      [Elvish v]
Message Gossip (no command needed)   [Send]

[Gossip v]                      [Common v]
Message Gossip (no command needed)   [Send]

[OOC v]
Message OOC (no command needed)      [Send]
```

### On-demand language discovery and changes

Common is available to every DSL character, as confirmed by the proposer. GMCP supplies the current speaking language. The client therefore does not need to issue `speak` automatically upon connection or merely to open the dropdown.

- Initially offer Common, the current GMCP-confirmed language, and previously observed or retrieved languages belonging to the same character. Retain observed languages when GMCP reports a switch so the character can switch back without fetching the full list.
- Include a clearly labelled `Show all available languages` action that issues bare `speak` on demand, parses the returned language list and updates the selector. Provide loading, retry and refresh behavior. A cached full list can use `Refresh languages` instead.
- Cache available languages per character (and server where applicable); never share another character's list. Persistence across sessions is desirable but subject to scoping. Cached entries may become stale; provide refresh and handle rejected selections without losing the draft.
- Selecting a different language issues the appropriate `speak <language>` command. Selecting the already-confirmed language sends nothing. Confirm actual command tokens against DSL; display names need not equal command arguments.
- Show a pending state such as `Switching to Common...` while waiting for GMCP confirmation. Prevent submission to language-sensitive channels while the language change is unresolved. Keep the draft and outgoing destination intact; do not automatically send the draft on confirmation.
- On confirmed success, update the selector. On rejection or timeout, provide actionable feedback, retain the last reliable state or mark it unknown if necessary, and allow recovery without silently sending in an unintended language. Handle late GMCP updates and disconnects safely.
- Manual language changes through the ordinary terminal update the same global state. Hide the selector on OOC and other channels unaffected by speaking language, including when the user is reading an IC tab but sending OOC.

### Terminal output for GUI-initiated language commands

Routine commands generated by the graphical language selector should not clutter normal game output. Gag only the command echo and positively identified routine response associated with a GUI-initiated `speak` or language-change request, if the existing parser can reliably isolate them. Parse the response and process GMCP normally before suppressing its visual output.

- Keep manually entered `speak` commands and their responses visible as usual. Do not install an unconditional global gag for language-related output.
- Preserve unrelated chat, combat messages, prompts and errors. If response attribution is uncertain, fail open and display the output rather than risk suppressing gameplay information.
- Surface loading, confirmed changes and failures in the chat interface. Keep game errors visible and retain diagnostic information according to existing logging and privacy conventions.
- Bound any temporary response suppression to the relevant request, with cleanup on completion, timeout, disconnect and character switch. Avoid conflicting simultaneous requests; verify response ordering and boundaries during scoping.

## Who benefits

- Phone players, who need convenient access to channels without sacrificing message history or typing space.
- Tablet and DeX users, who can benefit from persistent channel navigation and larger conversation areas.
- Social and roleplay-oriented DSL players, who frequently move between IC, OOC, clan, local and private communication.
- New players, who can communicate without memorizing native MUD channel commands.
- Veteran players, who can continue using the existing command prompt while gaining a dedicated messaging interface that preserves their intended text.

## Constraints and known unknowns

- **Scope decision (the owner, 2026-11-28): mobile client only, for now.** The web game client is out of scope; see `scope.md`.

- Preserve existing game output, chat parsing and command-prompt behavior. The redesign should reuse the client's existing communication mechanisms where practical; it is not a replacement for the MUD terminal.
- Never silently change a draft's destination or strip legitimate text. Accidental cross-channel sending, particularly between IC and OOC or private and public channels, is a significant usability concern.
- Confirm the complete DSL channel inventory, canonical sending commands, aliases, inbound parsing coverage, channel availability and special recipient requirements against existing behavior. The examples in this proposal are not a comprehensive command registry.
- Determine whether reading and sending destinations should be independently selectable on all views or only in certain contexts, and how the interface should communicate a mismatch. The hybrid behavior above is the current proposal.
- Determine exact responsive breakpoints, sidebar widths, keyboard-resize behavior, portrait tablet treatment and landscape-phone fallbacks through scoping and visual testing.
- Determine whether channel visibility, pinned channels, unread state, history, scroll positions and drafts persist across sessions or characters. Consider privacy and character isolation, especially for tells and clan traffic.
- Determine the precise handling of disabled or unavailable channels, failed sends, outgoing echoes, duplicate messages and reconnects. The composer must not imply successful delivery when the game has rejected a message.
- Evaluate whether slash-command overrides are needed at all. Do not treat them, automatic prefix correction or a complete alias registry as mandatory scope.
- Validate actual ANSI colors, contrast, selection states, custom palettes, acrylic/tint performance and fallback behavior. The proposed tint percentages are illustrative.
- Validate gesture conflicts, accessible navigation, keyboard focus and mouse behavior on the supported platforms.
- Verify actual DSL language markers, their placement and channel coverage, existing parsing support and the format of speech the listener cannot understand. Verify the GMCP field, update timing, reconnect/character-switch behavior and which outgoing channels respect the speaking language. The outgoing interactive selector and on-demand language discovery are part of the proposed work. Verify the bare `speak` response format, canonical language command arguments, cache invalidation, GMCP confirmation timing, pending/error handling and safe attribution of GUI-initiated responses for terminal gagging.
- Optional enhancements such as per-channel drafts, pinned channels, grouped private conversations and advanced keyboard shortcuts should be agreed during scoping rather than assumed to be initial release requirements.
- Not known: which client this targets first. The draft describes phones, tablets and DeX; the web client runs in a mobile browser,
  and the mobile app (`shatteredarchive-mobile`) has its own Chat screen (one list with a channel badge per row, not tabs) and its own
  copies of the chat store and classifier. Whether the redesign covers the web client, the mobile app or both, and in what order, is open.
- The web Chat panel today has an All tab and one tab per channel subtype, shown once a channel has a message (unless Show Hidden Chat
  Panes is on), and only when Strict Chat Format and chat panes are enabled; with Strict Chat Format off (the default) messages have no
  channel. It has no composer. How the proposed progressive reveal, channel list and composer relate to these existing settings is open.
- The client already reads a `language` field from GMCP `char_data` and shows a language chip in the HUD when it is not Common. Whether
  that field is the speaking-language source this proposal needs, and how the composer selector relates to the existing chip, is open.
- An active item (`2026-11-20_chat-unread-dots-word-wrap-and-bell-cleanup`) is changing the same Chat panel (unread dots on channel
  tabs, BEL cleanup). The order of the two pieces of work, and whether the unread counts proposed here extend that dot, is open.
- No implementation approach, sizing, phase plan or final acceptance criteria are established by this proposal. Those belong in the subsequent work-item stages.

## Related

- How a chat line reaches the panes today (web and mobile): `docs/game/chat-panes.md`.
- Web client chat: `apps/game-client/src/components/ChatPane.tsx`, `apps/game-client/src/hooks/useChatPane.ts`,
  `apps/game-client/src/features/chat/` (`chat-store.ts`, `strict-chat-classifier.ts` with its channel subtypes and the note on which
  channels carry a language, `chat-settings-store.ts`, `chat-unread-store.ts`, `chat-display-text.ts`, `dsl-to-ansi.ts`).
- Speaking language today: `apps/game-client/src/hooks/useCharData.ts` (GMCP `language`, HUD chip hidden for Common),
  `apps/game-client/src/features/simulacrumAdmin/dslGmcpSchema.ts` (the `language` field DSL sends).
- Overlapping work items:
  - `.ai-plans/active/2026-11-20_chat-unread-dots-word-wrap-and-bell-cleanup` (active): unread dots on the same channel tabs, BEL cleanup.
  - `.ai-plans/proposed/2026-11-26_mobile-keyboard-smooth-follow-play-and-library` (proposed): keyboard following on the Play and Library
    tabs; this proposal's keyboard-resize behavior for the Chat composer is related.
  - `.ai-plans/proposed/2026-11-20_play-area-word-boundary-wrapping` (proposed): play-area wrapping, split out of the active chat item;
    related only through the shared output display.
- Interface guidance for language metadata and composer status: [Apple HIG: Design principles](https://developer.apple.com/design/human-interface-guidelines/design-principles), [Apple HIG: Text fields](https://developer.apple.com/design/human-interface-guidelines/text-fields), [Apple HIG: Labels](https://developer.apple.com/design/human-interface-guidelines/labels), [Apple HIG: Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility), and [WCAG 2.2](https://www.w3.org/TR/WCAG22/) (use of color and minimum contrast).
- Source draft: `chat-tab-proposal.md` (repository root, untracked), 2026-11-28. GitHub issues and PRs were not checked.
