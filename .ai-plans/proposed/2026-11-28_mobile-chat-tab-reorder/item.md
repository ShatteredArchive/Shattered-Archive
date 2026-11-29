---
type: proposal
title: Drag to reorder the mobile Chat tabs, remembered
slug: 2026-11-28_mobile-chat-tab-reorder
created: 2026-11-28
state: proposed
data-classification: internal
---

# Drag to reorder the mobile Chat tabs, remembered

## Problem or opportunity

The mobile Chat screen's channel tabs (and the sidebar on wide windows) appear in a fixed order, the web client's `KNOWN_CHAT_SUBTYPES` order
(say, group tell, tell, yell, shout, gossip, clan gossip, ...), not the order a player cares about. The user asked during the sign-off pass of
`2026-11-28_responsive-channel-chat-redesign` (finding F22): "I wonder if, for the next phase, chat tabs could be dragged, reordered, and
remembered? Or is that best left for another propose-work?" and chose a separate proposal. The web client's Chat panel can already drag its
channel pills and keep the order.

## Proposed work

Let the player drag the mobile Chat tabs (and the sidebar entries) into their own order, and remember that order.

## Who benefits

Mobile players who follow a few channels and want them first, without scrolling the tab strip.

## Constraints and known unknowns

- Not known: whether the order is per device or shared with the web client's saved pill order (`shatteredArchive.chatSettings.v1` on the web,
  `chat:settings` on mobile), and what happens to a channel that appears for the first time (end of the list, or its registry place).
- Not known: the gesture. The history already uses a horizontal swipe to change channels and the tabs scroll sideways; a long-press is already
  planned to open Pin/Hide on a tab (`2026-11-28_responsive-channel-chat-redesign`, finding F15). Drag must not conflict with these
  (`docs/standards/edge-cases/pointer-interaction.md`, POINTER-04, POINTER-05).
- The order should also apply to the swipe sequence and the channel list, or the difference must be deliberate.
- Accessibility: a reorder must be possible without dragging (screen readers, switch control).

## Related

- `2026-11-28_responsive-channel-chat-redesign` (active): the tab strip, sidebar, channel list, swipe and pin/hide this builds on;
  `signoff-findings.md` F22.
- Web client: `apps/game-client/src/components/ChatPane.tsx` (drag reorder of the pills), `apps/game-client/src/features/chat/chat-settings-store.ts`.
- Mobile: `dsl-client/components/chat/ChannelTabStrip.tsx`, `ChannelSidebar.tsx`, `dsl-client/features/chat/chat-view-store.ts`
  (`visibleChannels`), `chat-settings-storage.ts` (ShatteredArchive-Mobile-Apps repo).
