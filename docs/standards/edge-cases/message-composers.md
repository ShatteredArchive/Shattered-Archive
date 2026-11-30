---
topic: "Message composers that send to a selectable destination: chat channels, recipients, drafts"
prefix: COMPOSE
applies-when: "message composer, chat input, send box, destination or channel picker, recipient field, draft, reply box, tabs or views that also set where a message goes"
---

# Message composers

### COMPOSE-01 The outgoing destination follows the view selection, so an unfinished message is silently redirected
- Applies when: a composer sends to a destination (channel, recipient, thread) and the screen also lets the user switch what they are reading (tabs, swipes, a list).
- Edge case: switching the view while a draft is open also changes where the draft goes, so a message started for one channel is sent to another (an in-character line to an out-of-character channel, a private reply to a public one). An incoming message that changes the selection does the same.
- Required behaviour: a draft keeps the destination it was started with until the user changes the destination explicitly; switching the view never moves an open draft; incoming messages never change the destination or the draft.
- Verify: a test types a draft for one destination, switches the view (tap and swipe), delivers an incoming message on another destination, sends, and asserts the command of the original destination.
- Origin: 2026-11-28_responsive-channel-chat-redesign

### COMPOSE-02 A secondary input labelled only by its placeholder is mistaken for the message field
- Applies when: a composer has a second text input next to the message (a recipient, a subject, a target) for some destinations.
- Edge case: the second field is as large as the message field and its only label is a placeholder, which disappears on typing; the user types the whole message into it ("<name> hello"), the real message field stays empty and the send fails or is refused.
- Required behaviour: only the message field looks like the main input; a secondary value lives in or beside the destination control with a label that stays visible (e.g. the chip reads "Tell ▾ <name>"), and an unset value is stated on that control.
- Verify: a render test with that destination selected asserts exactly one main text field and a persistent label (not only a placeholder) for the secondary value.
- Origin: 2026-11-28_responsive-channel-chat-redesign (user sign-off pass, finding F1)

### COMPOSE-03 A disabled send gives no reason
- Applies when: a send button is disabled while a destination, recipient, connection or other condition is missing.
- Edge case: the reason is only shown after a press, but a disabled button cannot be pressed, so a missing recipient, a missing destination and an empty message all look the same.
- Required behaviour: while send is disabled for any reason other than an empty message, a short hint under the field states that reason; it updates as the reason changes.
- Verify: one test per disabled reason asserts the hint text; the empty-message case shows none.
- Origin: 2026-11-28_responsive-channel-chat-redesign (user sign-off pass, finding F2)

### COMPOSE-04 Text chosen by a fixed window breakpoint is cut off in the real field
- Applies when: a placeholder or label has a long and a short form chosen by the window width.
- Edge case: the field is narrower than the window suggests (buttons, chips, padding, a larger font), so the long form is cut off ("Message Clan Gossip (no command need…") above the breakpoint.
- Required behaviour: choose the form by the field's measured width (or the text's measured width), or keep one form short enough everywhere.
- Verify: a test lays the field out narrower than the long text and asserts the short form; a wide field shows the long form.
- Origin: 2026-11-28_responsive-channel-chat-redesign (user sign-off pass, finding F10)

### COMPOSE-05 A message field lets the Android keyboard open its landscape full-screen editor
- Applies when: a text field that sends (chat, commands) is used on Android in landscape.
- Edge case: without `disableFullscreenUI` the keyboard (SwiftKey, Gboard on small screens) opens its full-screen extract editor over the app, hiding the app's field, Send and context; depending on the keyboard nothing sends at all.
- Required behaviour: send fields set `disableFullscreenUI`, so the field stays visible above the keyboard (lifted by the keyboard-overlap padding), and both Send and the keyboard's send key work in landscape.
- Verify: a test asserts the prop on the field and that the field's submit sends; a landscape device check with SwiftKey.
- Origin: 2026-11-28_responsive-channel-chat-redesign (user device pass, finding F34)

### COMPOSE-06 Leading-word command recognition redirects a message the user cannot see coming
- Applies when: a composer treats a message's first word as a channel or command (`cg hi`, `/gos hi`).
- Edge case: prose that starts with a recognised word goes somewhere else, and the user only learns after sending.
- Required behaviour: show the recognised target before Send (on the destination control, updated as the word is typed); offer a literal mode that sends text exactly as typed; block Send on an unrecognised command form (`/word`) instead of guessing.
- Verify: tests that a recognised first word changes the preview before sending, that literal mode sends the text unchanged, and that an unknown `/word` disables Send with a reason.
- Origin: 2026-11-29_chat-composer-lock-and-language
