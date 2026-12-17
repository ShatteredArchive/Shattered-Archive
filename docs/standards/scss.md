# SCSS standards

Created 2026-11-06 by `/tech-plan` for work item `2026-11-05_copilot-ai-training-sibling-to-autopilot`. Only the categories that plan needed are
decided here (formatting and lint, naming and layout); the rest are undecided and get asked when a plan needs them. Repo-wide rules stay in
`.github/copilot-instructions.md`. Applies to `apps/*/src/styles/` in `ShatteredArchive` (31 files in `game-client`).

## Formatting and lint
Formatted by `prettier` (`pnpm --filter <package> run format` writes files: review with `git diff`, never run it over files you did not change).
No stylelint is configured and none is added.

## Naming and layout
- One CSS module per component: `styles/<ComponentName>.module.scss`, imported as `styles` in the component.
- Each module declares its own palette variables at the top (copy the set from `AutoLevelingWizard.module.scss`: `$bg`, `$bg-raised`, `$border`,
  `$text`, `$accent`, ...) and sets `color-scheme: dark` on the root surface. Colors are not hard-coded outside that variable block.
- A floating panel uses `position: fixed` with an explicit `z-index` comment saying what it must sit above or below.
- The edge-case catalog (`edge-cases/theming-dark-mode.md`) applies to every new surface.

## Colours that follow a theme
Decided 2026-12-04 for work item `2026-12-04_four-new-themes-level-9-and-more` (owner's choice). Most existing modules write hex values inline (only 7 of the 39 stylesheets in `src/styles` declare `$` variables), so the palette-variable rule above is the target for new code and the rule below governs recolouring.
- A colour that must follow a theme is written `var(--sa-ui-<token>, <the original literal>)`: the fallback is the value the colour had before, so the Default look is unchanged. Tokens live under the `--sa-ui-` prefix; the older `--sa-accent`, `--sa-accent-glow`, `--sa-panel-bg` and `--sa-panel-border` belong to the HUD shell skin and are never reused for it (edge-case TH-06).
- Theme values are set only inside `:root[data-hud-theme='<id>']` in the generated skin files under `src/styles/hud/themes/`; a component stylesheet never names a theme.
- Enforced by: `scripts/verify-scss-tokens.mjs` (the original literal must still be the fallback) and the computed-style snapshot comparison named in the plan.
