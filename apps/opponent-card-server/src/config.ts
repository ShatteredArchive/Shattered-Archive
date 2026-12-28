// Everything the server is told by its environment. It refuses to start unless switched on: it must never run by accident.

export interface Config {
  port: number;
  listenHost: string;
  dataDir: string;
  /** The exported Player-Data folder, when assessments are wanted on cards. */
  playerDir?: string;
  roots: { text: string; jsonl: string; arena?: string };
  allowedOrigins: string[];
}

export class ConfigError extends Error {}

type Env = Record<string, string | undefined>;

function required(env: Env, name: string): string {
  const value = env[name]?.trim();
  if (!value) throw new ConfigError(`${name} is not set`);
  return value;
}

export function loadConfig(env: Env): Config {
  if (env.OPPONENT_CARD_ENABLED !== 'true') throw new ConfigError('OPPONENT_CARD_ENABLED is not "true"');
  const port = Number(env.OPPONENT_CARD_PORT ?? '65120');
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new ConfigError('OPPONENT_CARD_PORT is not a port');
  return {
    port,
    listenHost: env.OPPONENT_CARD_LISTEN_HOST?.trim() || '127.0.0.1',
    dataDir: required(env, 'OPPONENT_CARD_DATA_DIR'),
    playerDir: env.OPPONENT_CARD_PLAYER_DIR?.trim() || undefined,
    roots: {
      text: required(env, 'OPPONENT_CARD_TEXT_LOG_DIR'), jsonl: required(env, 'OPPONENT_CARD_JSONL_LOG_DIR'),
      arena: env.OPPONENT_CARD_ARENA_LOG_DIR?.trim() || undefined,
    },
    allowedOrigins: (env.OPPONENT_CARD_ALLOWED_ORIGINS ?? '')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
  };
}
