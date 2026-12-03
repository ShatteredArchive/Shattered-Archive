# Kotlin standards

Created 2026-11-28 by `/tech-plan` for work item `2026-11-28_discord-calendar-and-game-status-alerts`. Only the categories that plan needed are
decided here (naming and layout, errors, testing). Repo-wide rules stay in `.github/copilot-instructions.md`. Applies to
`C:\Projects\shatteredarchive-mobile\dsl-client` (local Expo modules under `modules/`).

## Naming and layout
Follow the existing local module (`modules/system-ui/`): `modules/<kebab-name>/` with `expo-module.config.json`, a TypeScript wrapper
`index.ts`, and `android/src/main/java/dev/shatteredarchive/<name>/<Name>Module.kt`. The wrapper uses `requireOptionalNativeModule` and is
safe to call where the native module does not exist.

## Errors
Decided 2026-11-28. A failed native call is caught, logged with `Log.w` and a fixed message, and **reported to JavaScript** as a failure the
caller can show. A user-facing setting is never left silently misconfigured. The app is never crashed.

## Testing
Decided 2026-11-28 (owner's words: "Jest wrapper + emulator, and kotlin unit tests - this way the jest wrapper acts as the cross platform
definition and specific kotlin / swift code act as the mechanical gate test").
- The Jest tests of the TypeScript wrapper define the cross-platform contract.
- Each platform's native code has its own unit tests (Kotlin; Swift when iOS code exists) as the mechanical gate for that contract.
- Behaviour that depends on the device is also proven on the emulator.
