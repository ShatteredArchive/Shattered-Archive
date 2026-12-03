/**
 * Human-readable durations for the autopilot's kill-time and time-to-level readouts.
 * Picks the unit that reads best: seconds under 90 s, minutes under 90 min, hours beyond.
 */
export function formatDurationMs(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '—';
  const sec = ms / 1000;
  if (sec < 90) return `${Math.max(1, Math.round(sec))}s`;
  const min = sec / 60;
  if (min < 90) return `${min < 10 ? min.toFixed(1) : Math.round(min)} min`;
  const hours = min / 60;
  return `${hours < 10 ? hours.toFixed(1) : Math.round(hours)} h`;
}
