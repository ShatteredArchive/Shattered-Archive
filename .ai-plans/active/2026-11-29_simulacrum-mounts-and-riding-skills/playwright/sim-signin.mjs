// Signs in to the LOCAL simulacrum page with the one reusable local test account (docs/claude/emulator-testing.md rules 3 and 4),
// through the real flow: the page's sign-in link, the hub's login form and its consent screen. The password is read from the tool's
// git-ignored registry, typed into the hub's own form and never printed.
//
//   node sim-signin.mjs        prints the tier the account has on the simulacrum
import dns from 'node:dns/promises';
import fs from 'node:fs';

const REGISTRY = 'C:/Projects/Shattered-AI/tools/mobile-test/private/accounts.json';
export const SIM = 'https://simulacrum.shatteredarchive.dev/';
const HOSTS = ['simulacrum.shatteredarchive.dev', 'auth.shatteredarchive.dev', 'game-client.shatteredarchive.dev'];

/** Every host the run uses must be this machine: stop before anything is typed otherwise. */
export async function assertLocalOrigins(log = console.log) {
  for (const host of HOSTS) {
    const { address } = await dns.lookup(host);
    log(`origin ${host} -> ${address}`);
    if (address !== '127.0.0.1' && address !== '::1') throw new Error(`${host} does not resolve to this machine`);
  }
}

function account() {
  const raw = JSON.parse(fs.readFileSync(REGISTRY, 'utf8'));
  const list = Array.isArray(raw) ? raw : (raw.accounts ?? Object.values(raw));
  const found = list.find((a) => a.purpose === 'mobile-emulator');
  if (!found) throw new Error('the registry holds no mobile-emulator account');
  return found;
}

/** Signs the page's browser in and returns the tier the simulacrum reports for the account. */
export async function signIn(page) {
  const creds = account();
  await page.goto(SIM);
  const link = page.getByRole('link', { name: /Sign in with your Shattered Archive account/ });
  await link.waitFor({ timeout: 15000 });
  await link.click();
  await page.waitForURL(/auth\.shatteredarchive\.dev/, { timeout: 15000 });
  await page.locator('input[type=password]').first().waitFor({ timeout: 15000 });
  await page.locator('input:not([type=password])').first().fill(creds.username);
  await page.locator('input[type=password]').first().fill(creds.password);
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await page.getByRole('button', { name: /^Continue as / }).click({ timeout: 15000 });
  await page.waitForURL(/simulacrum\.shatteredarchive\.dev/, { timeout: 20000 });
  const status = page.locator('#status');
  await page.waitForFunction(() => /Signed in|Not signed in/.test(document.getElementById('status')?.textContent ?? ''), null, { timeout: 15000 });
  const text = await status.textContent();
  const tier = /\((\w+) tier\)/.exec(text ?? '')?.[1];
  if (!tier) throw new Error('sign-in did not complete');
  return tier;
}

if (process.argv[1]?.endsWith('sim-signin.mjs')) {
  const { withPage } = await import('file:///C:/Projects/Shattered-AI/tools/browser-test/lib/browser.mjs');
  await assertLocalOrigins();
  await withPage('about:blank'.replace('about:blank', SIM), async (page) => {
    console.log(`tier on the simulacrum: ${await signIn(page)}`);
  });
}
