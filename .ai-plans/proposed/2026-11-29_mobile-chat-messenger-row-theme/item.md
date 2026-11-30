---
type: proposal
title: Mobile Chat messenger-style row theme
slug: 2026-11-29_mobile-chat-messenger-row-theme
created: 2026-11-29
state: proposed
data-classification: internal
---

# Mobile Chat messenger-style row theme

## Problem or opportunity

The mobile Chat tab draws each message as a terminal-style row: the channel badge, then the game's line as sent, then the time in a right
column. While designing spoken-language labels (`2026-11-29_chat-composer-lock-and-language`, amendment A3), the owner sketched a
messenger-style layout and saw it as a good choice for a theme beside today's terminal style.

## Proposed work

A selectable chat row theme, in the owner's words "a great choice for a theme":

- **Messenger style:** the speaker's name as a header line in the channel's colour, with the spoken-language tag and the time to its right
  on that header line, and the message text below it.
- Illustrative (from the owner's mockup; names are placeholders):

```text
<character-a>                          [Elvish]  12:31
Greetings, citizens of Algoron.

<character-b>                                    12:32
Good afternoon.
```

- The spoken-language tag follows the rule decided for the chat item: a subtle filled tag, static (no chevron, no outline, flat neutral fill),
  read as "in <language>", never styled like the composer's "<language> ▾" selector; untagged speech (Common, unknown languages) has none.
- **Terminal style** (today's rows) stays available; which one is the default is open.
- Chosen in the Chat settings sheet, with the live preview of sample rows that the chat item adds, so a player sees the theme before keeping
  it.

## Who benefits

- Players who prefer a messenger look, with the speaker and the message easier to tell apart at a glance.
- Players on wide screens (tablets, DeX), where the header line has room for the language tag and the time side by side.
- Veteran players keep the terminal style they know.

## Constraints and known unknowns

- The row must split the game's line into speaker, verb phrase and message. The chat probe already reports these positions
  (`dsl-client/features/chat/chat-probe.ts` `speakerStart`, `verbStart`, `messageStart`), but lines it cannot split (system or untagged lines)
  need a fallback that shows the line as sent.
- Taller rows touch scrolling, following new lines and the per-view scroll places; the fixed-column wrapping (`wrapSegments`) changes.
- The game's colours inside the message must be kept, and nothing the game sent may be lost: the stored line, copying and the Play terminal
  keep the original text.
- Your own lines ("You say ...") and directed say ("(to <target>)") need a header form.
- Which theme is the default for a userbase that has played for over 20 years.
- Mobile only for now, like the chat redesign; whether the web client wants the same is open.

## Related

- `2026-11-29_chat-composer-lock-and-language` (active): amendment A3 (the "Spoken language" setting, the tag rule, the settings preview this
  theme would use).
- `.ai-plans-completed/2026-11-28_responsive-channel-chat-redesign` (the current row design).
- `2026-11-28_mobile-chat-tab-reorder` (proposed): another Chat-tab follow-up.
