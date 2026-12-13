/* global fetch */
/**
 * Tells the Copilot server which game-log folder to follow. The game-server writes the production game and the Simulacrum to two folders; Copilot follows
 * exactly one, and a training session needs the Simulacrum's: left on the production folder it reads the wrong logs and waits for suggestions that never
 * come (the hangs of the first training runs). The call is made from inside the game client's page, so it carries the page's own origin and trusts the
 * dev stack's certificate the way the client does. Server side: apps/copilot-server/src/logSource.ts, POST /log-source.
 */
export const COPILOT_BASE = 'https://copilot.shatteredarchive.dev';

/**
 * Sets the source (`sandbox` for the Simulacrum, `dsl` for the production game) and returns the server's answer `{ source, sandboxAvailable }`.
 * Throws, saying why, when the server refuses (the Simulacrum folder is not mounted) or answers something else, so a session never starts on the wrong logs.
 */
export async function setLogSource(page, source, base = COPILOT_BASE) {
  const result = await page.evaluate(
    async ({ base: url, source: wanted }) => {
      const res = await fetch(`${url}/log-source`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ source: wanted }) });
      let body = null;
      try {
        body = await res.json();
      } catch {
        /* an answer that is not JSON is reported below by its status */
      }
      return { status: res.status, body };
    },
    { base, source },
  );
  if (result.status !== 200 || result.body?.source !== source) {
    const why = typeof result.body?.error === 'string' ? `: ${result.body.error}` : '';
    throw new Error(`Copilot would not follow the ${source} logs (status ${result.status}${why})`);
  }
  return result.body;
}
