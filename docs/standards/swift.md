# Swift standards

Created 2026-11-28 by `/tech-plan` for work item `2026-11-28_mobile-repo-public-readiness`. The owner chose to mirror the decisions in
`kotlin.md`. Only the categories that plan needed are decided here (naming and layout, errors, testing). Repo-wide rules stay in
`.github/copilot-instructions.md`. Applies to `C:\Projects\shatteredarchive-mobile\dsl-client` (local Expo modules under `modules/`).

## Naming and layout
Local Expo module under `modules/<kebab-name>/` with `expo-module.config.json`, a TypeScript wrapper `index.ts`, and
`ios/<Name>Module.swift`. The wrapper uses `requireOptionalNativeModule` and is safe to call where the native module does not exist.

## Errors
A failed native call is caught, logged with a fixed message, and **reported to JavaScript** as a failure the caller can show. A
user-facing setting is never left silently misconfigured. The app is never crashed.

## Testing
- The Jest tests of the TypeScript wrapper define the cross-platform contract.
- The Swift code has its own unit tests as the mechanical gate for that contract.
- Behaviour that depends on the device is also proven on a simulator or device.
