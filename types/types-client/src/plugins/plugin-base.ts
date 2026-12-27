// types\types-client\src\plugins\plugin-base.ts
export type PluginId = string;

export type PluginLanguage = 'javascript' | 'typescript' | 'python' | 'lua';

export type PluginEventName = string;

export type PluginFieldType = 'string' | 'number' | 'boolean' | 'select' | 'textarea' | 'routes';

export interface PluginConfigFieldBase {
  key: string;
  label: string;
  description?: string;
  type: PluginFieldType;
}

export interface PluginConfigFieldNumber extends PluginConfigFieldBase {
  type: 'number';
  placeholder?: string;
  min?: number;
  max?: number;
  step?: number;
  optional?: boolean; // if true, blank => undefined
}

export interface PluginConfigFieldString extends PluginConfigFieldBase {
  type: 'string';
  placeholder?: string;
  optional?: boolean;
}

export interface PluginConfigFieldTextarea extends PluginConfigFieldBase {
  type: 'textarea';
  placeholder?: string;
  optional?: boolean;
}

export interface PluginConfigFieldBoolean extends PluginConfigFieldBase {
  type: 'boolean';
}

export interface PluginConfigFieldSelect extends PluginConfigFieldBase {
  type: 'select';
  options: Array<{ label: string; value: string }>;
  optional?: boolean;
}

/** One default route (an ordered list of game commands) the user may override. */
export interface PluginRouteEntry {
  /** Stable id: the key under which an override is stored. */
  id: string;
  /** The id of the {@link PluginRouteGroup} this route is listed under. */
  group: string;
  label: string;
  /** The built-in commands, in the order they are sent. May be empty (an intentionally empty route). */
  default: string[];
}

export interface PluginRouteGroup {
  id: string;
  label: string;
}

/**
 * Editable defaults. The stored value is a JSON string of `{ [routeId]: string[] }` holding only the routes the user changed;
 * a route absent from it follows the plugin's default, and removing its entry is "reset to default".
 */
export interface PluginConfigFieldRoutes extends PluginConfigFieldBase {
  type: 'routes';
  groups: PluginRouteGroup[];
  routes: PluginRouteEntry[];
  /** Config key whose value names the group to show first (e.g. a home location). */
  focusGroupFrom?: string;
}

export type PluginConfigField =
  | PluginConfigFieldRoutes
  | PluginConfigFieldNumber
  | PluginConfigFieldString
  | PluginConfigFieldTextarea
  | PluginConfigFieldBoolean
  | PluginConfigFieldSelect;

export interface PluginConfigAction {
  /** Stable identifier used to invoke the action. */
  key: string;
  /** Button label shown in the configure modal. */
  label: string;
  /** Optional tooltip / hint text rendered below the button. */
  description?: string;
}

export interface PluginConfigSchema {
  /** Default values merged into userConfig when missing. */
  defaults?: Record<string, unknown>;

  /** Fields used by the base UI to render a config editor. */
  fields: PluginConfigField[];

  /**
   * Optional action buttons rendered in the configure modal.
   * The plugin registers handlers via api.registerAction() in onEnable.
   */
  actions?: PluginConfigAction[];
}

export interface PluginManifest {
  id: PluginId;
  name: string;
  version: string;
  author?: string;
  description?: string;
  supportsExport?: boolean;
  /** Freeform tags shown as badges in the plugin list. Supported: 'wip' */
  tags?: string[];
}

export interface PluginBundledScript {
  kind: 'trigger' | 'alias' | 'timer';
  name: string;
  enabledByDefault: boolean;
  language: PluginLanguage;

  // trigger
  eventName?: string;
  matchText?: string;

  // alias
  alias?: string;

  // timer
  intervalMs?: number;

  source: string;
}

export interface PluginAssets {
  css?: string;
  scripts?: PluginBundledScript[];
}

export interface PluginExportInfo {
  format: 'shattered-archive-plugin-v1';
  pluginId: PluginId;
  name: string;
  version: string;
  description?: string;
  payload: Record<string, unknown>;
}

export interface PluginEvent {
  name: PluginEventName;
  payload?: unknown;
}

/**
 * API exposed to plugin code at runtime.
 * Base system provides default behaviors so plugin authors don't have to.
 */
export interface PluginRuntimeApi {
  connectionId: string;
  pluginId: PluginId;

  // compat with your scripting style
  sendCommand: (cmd: string) => void;
  log: (...args: unknown[]) => void;
  error: (...args: unknown[]) => void;

  // event helper (browser events)
  onEvent: (eventName: string, handler: (payload: unknown) => void) => () => void;

  // http helper
  httpGetJson: (
    url: string,
    options?: {
      method?: 'GET' | 'POST';
      headers?: Record<string, string>;
      body?: unknown;
    },
  ) => Promise<unknown>;

  // config (host-provided)
  getConfig: () => Record<string, unknown>;
  setConfig: (next: Record<string, unknown>) => void;
  updateConfig: (patch: Record<string, unknown>) => void;

  /**
   * Write DSL-colored text directly to the terminal.
   * DSL color codes (e.g. {r, {B, {x) are converted to ANSI before rendering.
   * The output bypasses the omit-line suppression check.
   */
  writeTerminal: (dslText: string) => void;

  /**
   * Register a named action handler callable from the configure modal.
   * Call this inside onEnable. The handler receives the plugin's current
   * runtime config at the time of invocation.
   */
  registerAction: (key: string, handler: () => void) => void;

  /**
   * Register line-suppression rules for this plugin.
   * When a matching line arrives on the given event (default: shatteredarchive:raw-data),
   * its default terminal output is suppressed so the plugin can write a colored replacement.
   * Call with an empty array to clear all rules for this plugin.
   *
   * Each rule is either a substring match or a regex match:
   *   { matchText: string }  — case-insensitive substring match (default)
   *   { pattern: string }    — regex match (flags default to 'i')
   */
  /** " (N)" to append when printing your own copy of a damage line that a player trigger would have rewritten, else "". */
  damageSuffix?: (line: string) => string;

  registerOmitRules: (
    rules: Array<
      // replaces: the plugin hides the line only to print its own copy, so it does not count as squelched
      | { matchText: string; eventName?: string; caseInsensitive?: boolean; replaces?: boolean }
      | { pattern: string; flags?: string; eventName?: string; replaces?: boolean }
    >,
  ) => void;

  /**
   * Publish (or clear, with null) this plugin's content into a named HUD
   * widget slot in the compact layout. Structured data only — the host
   * component owns all rendering and styling, so a plugin cannot inject
   * markup or break layout. The last publisher to a slot wins; clearing
   * only takes effect if this plugin is the slot's current occupant.
   */
  setHudWidget?: (slotId: HudSlotId, content: HudWidgetContent | null) => void;
}

/**
 * Self-contained plugin module (NO React).
 * Base UI uses configSchema to render configuration.
 */
export interface IPluginModule {
  manifest: PluginManifest;

  assets?: PluginAssets;

  /** Optional schema so base UI can render configuration for this plugin */
  configSchema?: PluginConfigSchema;

  /** Called when plugin is enabled */
  onEnable?: (api: PluginRuntimeApi) => void | (() => void);

  /** Called when plugin is disabled */
  onDisable?: (api: PluginRuntimeApi) => void;

  /**
   * Called when the player types the emergency stop. A plugin that runs a job of its own ends it here: clear its timers and
   * waiting state, send nothing, and change no saved setting. Return true when it stopped something.
   * Defensive reactions leave this out and keep running.
   */
  onEmergencyStop?: (api: PluginRuntimeApi) => boolean | void;

  /** Called for each routed event (optional “bus” pattern) */
  onEvent?: (api: PluginRuntimeApi, evt: PluginEvent) => void;

  /**
   * Called when the user submits a command that no user-script alias matched.
   * Return true to consume the command (prevents it from being sent to the game).
   * Return false/undefined to pass through.
   */
  onAlias?: (api: PluginRuntimeApi, input: string) => boolean | undefined;

  /** Optional export */
  exportPlugin?: () => PluginExportInfo;
}

/**
 * Stored install record (per connection) inside your game-client.
 */
export interface InstalledPluginRecord {
  id: PluginId;
  enabled: boolean;
  installedAt: number;
  userConfig: Record<string, unknown>;
}

/**
 * Named regions the compact HUD layout reserves for other features to fill
 * (see docs/superpowers/specs/2026-09-14-custom-hud-layout-design.md §4.6).
 * Deliberately narrow: plain text only, no markup — the host layout owns
 * all rendering.
 */
export type HudSlotId = 'hud.bottomStrip' | 'hud.rightColumn';

export interface HudWidgetContent {
  label?: string;
  value: string;
  variant?: 'default' | 'warning' | 'critical';
}
