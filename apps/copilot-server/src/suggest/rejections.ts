import { normalizeCommand } from './commandText.js';

/** How long a rejected command stays unwanted in the same situation. */
export const DEFAULT_COOLDOWN_MS = 10 * 60_000;
/** Situations remembered; the oldest are forgotten first. */
const MAX_SITUATIONS = 200;

/**
 * What the player (or the AI trainer) just said no to, per situation. A rejected or corrected command is not offered again there until the cooldown
 * passes. Without this a model that was told no simply says it again with a new reason (seen live 2026-12-11: `open e` three times). Kept in memory
 * only: the ledger is the record, this is the short-term guard.
 */
export class Rejections {
  private readonly bySituation = new Map<string, Map<string, { command: string; at: number }>>();

  constructor(
    private readonly now: () => number,
    private readonly cooldownMs: number = DEFAULT_COOLDOWN_MS,
  ) {}

  note(situationKey: string, command: string): void {
    const known = this.bySituation.get(situationKey) ?? new Map<string, { command: string; at: number }>();
    known.set(normalizeCommand(command), { command: command.trim(), at: this.now() });
    this.bySituation.delete(situationKey);
    this.bySituation.set(situationKey, known);
    if (this.bySituation.size > MAX_SITUATIONS) this.bySituation.delete(this.bySituation.keys().next().value as string);
  }

  /** The commands still cooling in this situation, as they were first spelled. Expired ones are forgotten. */
  recent(situationKey: string): string[] {
    const known = this.bySituation.get(situationKey);
    if (known === undefined) return [];
    for (const [key, entry] of known) if (this.now() - entry.at >= this.cooldownMs) known.delete(key);
    return [...known.values()].map((e) => e.command);
  }
}
