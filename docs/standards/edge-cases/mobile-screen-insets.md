---
topic: "React Native screens and modals that draw their own header or footer and meet the system bars"
prefix: INSET
applies-when: "fixed width or maxWidth on text, system font size, React Native Modal, full-screen page, header action, Save or Done button at a screen edge, status bar, display cutout, navigation bar, edge-to-edge, keyboard, safe area, shatteredarchive-mobile screens"
---

### INSET-01 A header or footer action drawn at a screen edge sits under the system bars and cannot be tapped
- Applies when: a React Native `Modal`, page or panel draws a control (Save, Done, Close, a footer bar) at the top, bottom or side of the screen without using the safe-area insets or a safe-area container.
- Edge case: with edge-to-edge on (Expo SDK 58, React Native 0.88) the app draws under the status bar, the display cutout and the navigation bar. A control placed in the first or last row of such a screen is covered by the system UI on some Android devices, or lies under the keyboard, so it is visible or half visible but cannot be tapped. A `Modal` does not inherit the screen's insets, and `presentationStyle="pageSheet"` only changes iOS.
- Required behaviour: every edge control sits inside the safe area (insets from `react-native-safe-area-context`, read inside the Modal's own tree), is above the keyboard when the keyboard is up, and works in portrait and landscape; a primary action is not placed in a corner the system UI can cover.
- Verify: a component test with the insets mocked to a tall top inset, a cutout and a bottom inset asserts the control's container applies them and the control is not inside the header row; an Android emulator capture with the keyboard open and closed, in both orientations, with the control tapped and its effect seen.
- Origin: 2026-09-12_autoleveling-mobile-port (the Save button of the alias, trigger and timer editor)

### INSET-02 A vertical control rail on a screen edge overflows short screens and competes with system edge gestures
- Applies when: a column of controls, a drawer handle or a dock is placed along the left or right edge of an app screen.
- Edge case: in landscape or with the keyboard up the column is taller than the space, so the last controls cannot be reached; and a swipe that starts at the edge is Android's back gesture, so swipe-to-open leaves the screen instead.
- Required behaviour: the rail scrolls when it does not fit, respects the side insets, and opens by tap and press-and-hold (with an accessibility action for the hold), never by an edge swipe.
- Verify: a component test at a short height asserts the rail is scrollable and every item is rendered; an emulator capture in landscape with the keyboard open and gesture navigation on, with the last item tapped.
- Origin: 2026-11-26_mobile-crafting-helper-port-and-hud-docks

### INSET-03 A fixed width sized for text at 100% font size wraps or clips at a larger system font size
- Applies when: a React Native style gives text, or the column holding it, a fixed `width` or `maxWidth` (a time column, a badge, a tag, a label slot), often to keep rows equal for a shared measurement.
- Edge case: React Native scales text by the system font size (Android Settings > Font size, iOS Dynamic Type), but not a width in dp. A width measured for the text at 100% is too narrow at 115% or more: the last characters wrap onto a new line or are cut off.
- Required behaviour: the width follows the system font scale (`useWindowDimensions().fontScale`, never below the 100% width), the same for every row where rows must agree; text that must stay on one line uses `numberOfLines={1}`.
- Verify: a component test with `useWindowDimensions` mocked to a font scale of 1.15 or more asserts the scaled width and the single line (React Native's jest setup reports fontScale 2 unless mocked); a device check at a larger system font size.
- Origin: 2026-11-29_chat-composer-lock-and-language (the Chat timestamp wrapped its last digit at 115%)
