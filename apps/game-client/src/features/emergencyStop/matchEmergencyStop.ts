// apps/game-client/src/features/emergencyStop/matchEmergencyStop.ts

/**
 * The lines to send when typed input starts with the emergency stop binding, or null when it does not.
 * The clear command goes once, then the rest of the line, split as the clear-stack key splits it.
 * Deliberately independent of the local-prefix setting.
 */
export function matchEmergencyStop(
  input: string,
  binding: string,
  clearCommand: string,
  splitChar: string,
): string[] | null {
  if (!binding || !input.startsWith(binding)) return null;

  const split = splitChar.trim().slice(0, 1);
  let rest = input.slice(binding.length); // not trimmed: blank segments are real sends
  if (split && rest.startsWith(split)) rest = rest.slice(split.length);

  if (!rest) return [clearCommand];
  return [clearCommand, ...(split ? rest.split(split) : [rest])];
}
