# CSS standards

Created 2026-12-01 by `/tech-plan` for work item `2026-11-18_csharp-items-simulator-and-comparison`. Only the categories that plan needed are decided
here (naming and layout); the rest are undecided and get asked when a plan needs them. Applies to the plain stylesheets of the DSL website
(`C:\Projects\DSL\Server\Server.Web.Public\wwwroot\css`). The game client's SCSS modules follow `scss.md`.

## Naming and layout
- Rules go in `site.css`, next to the related ones, using the existing class prefixes (`filter-`, `cc-`). A new page gets its own prefix, not its
  own file.
- The edge-case catalog (`edge-cases/theming-dark-mode.md`) applies to every new surface.
