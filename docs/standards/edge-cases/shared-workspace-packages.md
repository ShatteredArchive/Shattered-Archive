---
topic: "A workspace package that nothing imported before gains its first real consumers (browser and Node)"
prefix: WSPKG
applies-when: "utils-global, a pnpm workspace package gaining a dependency edge, module format (type module versus CommonJS), Dockerfile build order, pnpm-lock.yaml importers, jest moduleNameMapper for workspace packages, moving code into a shared package"
---

### WSPKG-01 A package nothing imported gets its first browser and Node consumers, and its format, build order or lockfile do not fit
- Applies when: code moves into a workspace package that has no importers (or only one kind), and a Vite browser build and a Node ESM service both import it; or when a package gains a dependency edge from another package.
- Edge case: the package compiles to CommonJS, so a Node ES module loses its named re-exports and the browser build does not convert it; a Dockerfile that builds a consumer does not build the package first, so the consumer's build cannot find its output; the lockfile has no entry for the new edge, so a frozen install fails; the jest server project has no mapper for the package, so tests need a build that nobody ran.
- Required behaviour: the package's module format matches every consumer (as the other `*-core` packages do); every Dockerfile that builds a consumer builds the package before it; `pnpm install --frozen-lockfile` passes after the lockfile is refreshed; tests resolve the package to its source in every jest project that imports it.
- Verify: build the package, then each consumer's build command in the Dockerfile's order; a Vite build that bundles a real import from the package (the output holds the code); `pnpm install --frozen-lockfile` and `node scripts/check-workspace-manifests.mjs` pass; a test in each consumer imports it without a prior build.
- Origin: 2026-12-15_client-side-session-logger-in-settings
