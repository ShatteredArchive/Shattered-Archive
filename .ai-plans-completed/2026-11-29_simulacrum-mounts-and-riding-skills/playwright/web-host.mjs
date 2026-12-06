// A headless browser that stays up for the web run; the step scripts attach to it over its debugging port.
//
//   node web-host.mjs <profile dir> <log file>
//
// What it does for every page: refuses any request that is not for this machine's dev stack; answers the autopilot catalog requests with
// the Simulacrum's catalog (the web client has no setting for that; the phone app does); and records the lines the page sends to the game
// once the game shows an in-world prompt, so the access code, name and password never reach the log.
import fs from 'node:fs';

const { chromium } = await import('file:///C:/Projects/Shattered-AI/tools/browser-test/node_modules/playwright/index.mjs');

const [profile, logFile] = process.argv.slice(2);
if (!profile || !logFile) throw new Error('usage: node web-host.mjs <profile dir> <log file>');
fs.writeFileSync(logFile, '');
const note = (kind, text) => fs.appendFileSync(logFile, `${new Date().toISOString().slice(11, 23)} ${kind} ${text}\n`);

const LOCAL = /^(localhost|127\.0\.0\.1|([a-z0-9-]+\.)*shatteredarchive\.dev)$/i;
const CATALOG = /\/api\/web\/maps\/autoleveling\/(.*)$/;

const context = await chromium.launchPersistentContext(profile, {
  headless: true,
  viewport: { width: 1440, height: 1000 },
  args: ['--remote-debugging-port=9333'],
});

await context.route('**/*', async (route) => {
  const url = new URL(route.request().url());
  if (!['http:', 'https:'].includes(url.protocol)) return route.continue();
  if (!LOCAL.test(url.hostname)) {
    note('BLOCKED', url.hostname);
    return route.abort();
  }
  const catalog = CATALOG.exec(url.pathname);
  if (catalog) {
    const answer = await fetch(`http://localhost:5000/maps/autoleveling/sandbox/${catalog[1]}`);
    note('CATALOG', `${catalog[1]} ${answer.status}`);
    return route.fulfill({ status: answer.status, contentType: 'application/json', body: Buffer.from(await answer.arrayBuffer()) });
  }
  return route.continue();
});

let inWorld = false;
let riding = null;
const watch = (page) => {
  page.on('websocket', (ws) => {
    note('SOCKET', new URL(ws.url()).host);
    ws.on('framereceived', ({ payload }) => {
      const text = String(payload);
      const flag = [...text.matchAll(/is_riding\\*"?\s*:\s*(true|false)/g)].pop()?.[1];
      if (flag !== undefined && flag !== riding) {
        riding = flag;
        note('FLAG', `is_riding=${flag}`);
      }
      if (/\d+hp \d+m \d+mv/.test(text)) inWorld = true;
    });
    ws.on('framesent', ({ payload }) => {
      if (inWorld) note('SENT', String(payload).replace(/\s+/g, ' ').slice(0, 160));
    });
    ws.on('close', () => {
      inWorld = false;
      note('SOCKET', 'closed');
    });
  });
};
context.on('page', watch);
context.pages().forEach(watch);
note('HOST', 'ready');
setInterval(() => {}, 60_000); // stays up until it is stopped
