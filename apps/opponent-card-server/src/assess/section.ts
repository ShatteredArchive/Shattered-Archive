/** The card with the section under `heading` replaced where it stands, or added at the end. Null removes it. */
export function withSection(card: string, heading: string, body: string | null): string {
  const text = `${card.trimEnd()}\n`;
  const at = text.indexOf(`\n${heading}\n`);
  const next = at < 0 ? -1 : text.indexOf('\n## ', at + 1);
  const before = (at < 0 ? text : text.slice(0, at)).trimEnd();
  const after = next < 0 ? '' : text.slice(next).trim();
  return `${[before, body?.trimEnd(), after].filter(Boolean).join('\n\n')}\n`;
}
