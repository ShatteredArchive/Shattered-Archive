/**
 * Auditing mode (A69 Phase 71, docs/copilot/auditing.md): what Copilot did on the DSL is recorded OFFLINE from the game-server logs, then the same
 * commands are replayed against the Simulacrum and the outcomes compared, so training noise never reaches the live service.
 */

export const AUDIT_VERDICTS = ['identical', 'different', 'refused', 'dsl-only'] as const;
/**
 * - `identical`: the Simulacrum showed the same room and the same lines that matter.
 * - `different`: it answered, but the room or the lines differ (`differences` says how).
 * - `refused`: the command was not run there: the Simulacrum's gate refused it, or it is one the replay never sends.
 * - `dsl-only`: the Simulacrum does not know the command (the engine's "Huh?"): an action that exists only on the DSL.
 */
export type AuditVerdict = (typeof AUDIT_VERDICTS)[number];

/** What a command led to: the room the player stood in afterwards (a title) and the lines the game printed, ANSI removed. */
export interface AuditOutcome {
  room?: string;
  lines: string[];
}

/** One recorded DSL action. Only the DSL is ever recorded: the world is a literal, so a Simulacrum log cannot be replayed onto itself. */
export interface AuditStep {
  index: number;
  at: number;
  world: 'dsl';
  command: string;
  /** The room title the player stood in when the command was sent, when known. */
  roomBefore?: string;
  expected: AuditOutcome;
}

/** The Simulacrum's answer to one replayed command, as the port reports it. */
export interface SimulacrumReply {
  /** Set when the Simulacrum's own gate refused the command (the reason is shown in the report). */
  refused?: string;
  /** Set when the engine did not know the command. The replay also recognises the engine's own "Huh?" line. */
  unknown?: boolean;
  room?: string;
  lines: string[];
}

/**
 * The one thing the replay needs from the Simulacrum: send a command and say what came back. The replay owns no connection; the caller supplies
 * the port (a test double, or the owner-run adapter), and a port can only be a Simulacrum one by construction of its caller.
 */
export interface SimulacrumPort {
  perform(command: string, step: AuditStep): Promise<SimulacrumReply>;
}

export interface AuditResult {
  step: AuditStep;
  verdict: AuditVerdict;
  /** How the outcome differs (verdict `different`); empty otherwise. */
  differences: string[];
  /** Why a command was refused (verdict `refused`). */
  reason?: string;
  /** What the Simulacrum showed, when it answered. */
  actual?: AuditOutcome;
}
