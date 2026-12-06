---
topic: "Themed UI (dark/light and custom themes): surfaces, native controls, states"
prefix: TH
applies-when: theme, dark mode, light mode, color scheme, SCSS themes, forms, modals, panels, lists, scrollbars, inputs
---

### TH-01 Native scrollbar stays in the default (light) style on a themed surface
- Applies when: a themed container can overflow: a form, modal, panel, list, table, dropdown or log view.
- Edge case: the surface is themed dark but its scrollbar track and thumb render light.
- Required behaviour: scrollbars follow the surface's theme (set `color-scheme` on the themed root, or `scrollbar-color` and the
  `::-webkit-scrollbar` rules where custom scrollbars are used) in every supported browser.
- Verify: screenshot of the themed surface with enough content to overflow and the scrollbar visible, in each theme.
- Origin: general; raised by the owner as the motivating example, 2026-10-31.

### TH-02 Native form controls render in the OS style instead of the theme
- Applies when: the work contains `input`, `select`, `textarea`, checkbox, radio, date/time or number inputs, `progress`, `details`.
- Edge case: checkboxes, date pickers, number spinners and the open `select` popup stay light on a dark surface (or the reverse).
- Required behaviour: native controls follow the theme (`color-scheme`), and custom-styled controls cover the same variants.
- Verify: screenshot with one of each control type present, including an open select popup.
- Origin: general.

### TH-03 Only the default state is themed
- Applies when: any interactive element is added or restyled.
- Edge case: hover, focus-visible, active, disabled, invalid/error and loading states keep the previous theme's colors or lose
  contrast.
- Required behaviour: every state is styled for every theme and text keeps WCAG AA contrast against its background.
- Verify: screenshot or computed-style test per state (a story/showcase page that forces each state is acceptable).
- Origin: general.

### TH-04 Placeholder, selection, caret and autofill colors ignore the theme
- Applies when: text inputs or selectable text are themed.
- Edge case: placeholder text, `::selection`, `caret-color` or the browser's autofill background are unreadable against the themed
  surface.
- Required behaviour: each is legible in every theme.
- Verify: screenshot with a focused empty input, selected text and a filled input; autofill is checked in a real browser or noted as
  unverified.
- Origin: general.

### TH-05 A live theme switch does not reach already-mounted UI
- Applies when: the app lets the theme change without a reload, or the work caches theme values (JS constants, canvas, inline styles,
  third-party widgets).
- Edge case: after switching theme, existing components keep the old colors until remounted or reloaded.
- Required behaviour: mounted surfaces update on switch, with no reload.
- Verify: test or Playwright script that switches the theme with the surface mounted and asserts a computed style or takes a
  before/after screenshot.
- Origin: general.

### TH-06 A new theme layer reuses a token name that an existing theme already sets
- Applies when: a theme system gains a new layer of variables (modals, menus, a second surface set) while earlier themes already define variables with similar names.
- Edge case: the new layer reads a variable an existing theme sets for something else (`--sa-accent` is set by Slate & Amber for the HUD shell), so adding the layer silently recolours that theme's new surfaces and the old theme no longer looks as signed off.
- Required behaviour: each layer has its own name prefix (`--sa-ui-*`); a new layer never reads a variable an existing theme sets for another purpose; existing themes keep their look until they choose to set the new layer.
- Verify: a computed-style snapshot of every existing theme's surfaces before and after the change is identical; a test lists the variable names each skin sets and fails when a name is shared across layers.
- Origin: 2026-12-04_four-new-themes-level-9-and-more

### TH-07 Replacing hard-coded colours with variables changes the unthemed look
- Applies when: literals in stylesheets (or style objects) are rewritten to variables, by hand or by a script, so that a theme can change them.
- Edge case: a literal is mapped to the wrong role, a fallback differs from the original, or a shorthand is split wrongly, so the Default theme changes while every test stays green.
- Required behaviour: every variable carries the original literal as its fallback; the rewrite is mechanical and reviewed per file; a snapshot of computed colours for every surface, taken before the rewrite, matches after it in each existing theme.
- Verify: the snapshot diff is empty for each surface and each existing theme; a script check fails when a fallback is not the original literal.
- Origin: 2026-12-04_four-new-themes-level-9-and-more

### TH-08 Overlays, tints and shadows tuned for a dark surface vanish or turn muddy on a light theme
- Applies when: a light or pastel theme is added to a UI that was built dark.
- Edge case: white-alpha hover and selection tints, black drop shadows, dim grey text and scrims are invisible or ugly on light surfaces; hover and active states then look identical to the resting state.
- Required behaviour: tints, shades and muted text are theme values too, and each interactive state (hover, focus-visible, active, disabled, selected) is distinguishable on the lightest theme.
- Verify: hover, focus and selected screenshots of one list, one button row and one menu on the lightest theme; a computed-style test that the hover colour differs from the resting colour.
- Origin: 2026-12-04_four-new-themes-level-9-and-more

### TH-09 A theme or token change is checked on the touched surfaces only
- Applies when: a theme, a palette, a token layer or a stylesheet that reads tokens changes, in any client (web or phone).
- Edge case: the surfaces the change was written for look right, while a surface nobody opened (an old modal, a wizard step, a status bar) keeps a literal colour or a token with the wrong role and is unreadable in the new theme; the first person to see it is a player.
- Required behaviour: every surface the client has is listed once (a script or a list kept beside the tokens), and each is compared against Default in each new theme (computed colours, or a screenshot where the colour is drawn in code); a surface that is no worse than Default passes, a surface that is worse is fixed or listed as an island with its reason (TH-11).
- Verify: the audit script runs over the full surface list for every theme and reports no surface worse than Default; the list is checked against the code (a new modal or screen that is not on it fails the check).
- Origin: 2026-12-04_four-new-themes-level-9-and-more

### TH-10 Text that follows the theme sits on a fill that does not (or the reverse)
- Applies when: some colours in a component come from the theme and others are fixed literals, including colours chosen in code (status bars, banners, badges, native chrome) and on the phone.
- Edge case: theme-following text over a fixed fill (or a fixed text colour over a themed fill) is readable in the theme it was built in and unreadable in another: a light theme's dark text on a fixed dark banner, a dark theme's light text on a fixed light one.
- Required behaviour: text and the fill it sits on come from the same source: both themed (a text token with its own surface token) or both fixed. A component that needs a fixed fill sets its own text colour too.
- Verify: a search for components that use a themed text colour next to a literal background (and the reverse) comes back empty or lists each with a reason; screenshots of each such component on the lightest and the darkest theme.
- Origin: 2026-12-04_four-new-themes-level-9-and-more

### TH-11 A deliberately fixed surface (an island) is tokenised, or left out without being listed
- Applies when: a window or screen has a fixed look on purpose (a map picture, a terminal, a preview of another product) inside a themed client.
- Edge case: a bulk rewrite to tokens turns the island's colours into theme colours, so it breaks its own picture (a dark map under dark-on-light text), or the island is skipped silently and later work cannot tell it from a missed surface.
- Required behaviour: an island is named in the surface list with its reason; its colours are fixed variables set on the island itself (not read from the theme) so its text and fill always match; the controls around it follow the theme.
- Verify: the surface list marks each island; a test or screenshot shows the island unchanged across themes and its frame following the theme.
- Origin: 2026-12-04_four-new-themes-level-9-and-more

### TH-12 A window that edits a theme is drawn in that theme
- Applies when: a screen lets the player change the colours of the client, and the screen itself reads those colours.
- Edge case: the player picks a dark page colour with dark text and the editor's own labels, fields and buttons become unreadable, so the edit cannot be corrected.
- Required behaviour: the editor draws with fixed chrome colours that no edit can change (the edited theme is shown only in the previews and, when applied, on the page behind it).
- Verify: a test that the editor's own colours are fixed inline, and a screenshot of the editor while a theme with unreadable colour pairs is being edited.
- Origin: 2026-12-04_four-new-themes-level-9-and-more
