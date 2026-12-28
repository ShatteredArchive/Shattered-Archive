/**
 * Where the opponent card service is. The game-client Dockerfile is shared with production and carries only the build switch, so the
 * address is not a build variable: it is the dev vhost, which a developer can override for one browser.
 */
import { isAllowedApiBase, type ReadableStorage } from '../copilot/config';

export const DEV_API_BASE = 'https://opponent-card.shatteredarchive.dev';
export const API_BASE_STORAGE_KEY = 'opponent-card.api.base';

/** The override in storage if it is allowed, otherwise the dev vhost. Never throws (a blocked storage reads as "no override"). */
export function resolveApiBase(storage: ReadableStorage | undefined): string {
  try {
    const override = storage?.getItem(API_BASE_STORAGE_KEY);
    if (override !== null && override !== undefined && isAllowedApiBase(override)) return override;
  } catch {
    // storage blocked: fall through to the default
  }
  return DEV_API_BASE;
}
