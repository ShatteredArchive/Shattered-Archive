// Downloads the public clan and kingdom rosters into <Player-Data>/rosters.json, to audit the player export against.
//
//   node fetch-rosters.mjs <Player-Data folder>
//
// The output names real players: keep it in the private data folder. Only counts are printed.

import { stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

const SITE = 'https://www.dsl-mud.org/algoron/';
const CACHE_DAYS = 7;
const args = process.argv.slice(2);
const refresh = args.includes('--refresh');
const [playerDir] = args.filter((arg) => !arg.startsWith('--'));
if (!playerDir) {
  console.error('usage: node fetch-rosters.mjs <Player-Data folder> [--refresh]');
  process.exit(2);
}
const saved = await stat(path.join(playerDir, 'rosters.json')).catch(() => null);
if (!refresh && saved && Date.now() - saved.mtimeMs < CACHE_DAYS * 86_400_000) {
  console.log(`rosters.json is less than ${CACHE_DAYS} days old: not downloaded again (--refresh to force).`);
  process.exit(0);
}

const page = async (route) => {
  await new Promise((done) => setTimeout(done, 1000)); // one request a second: it is somebody's game site
  const response = await fetch(new URL(route, SITE), { headers: { 'user-agent': 'roster-audit' } });
  if (!response.ok) throw new Error(`${route} answered ${response.status}`);
  return response.text();
};
const links = (html, pattern) => [...new Set([...html.matchAll(pattern)].map((match) => match[1].replaceAll('&amp;', '&')))];
const text = (html) => html.replace(/<span class="roster-badge">.*?<\/span>/g, '').replace(/<[^>]*>?/g, '').replace(/&[#\w]+;/g, '').trim();

const orgs = [
  ...links(await page('kingdoms.asp'), /href="?(kingdoms\/\w+\.asp)/g),
  ...links(await page('clans1.asp'), /href="?(clans\/\w+\.asp)/g),
];
const members = [];
const without = [];
for (const org of orgs) {
  const [kind, file] = org.split('/');
  const roster = links(await page(org), /href="?(?:\w+\/)?(\w+_roster\.asp)/g)[0];
  if (!roster) {
    without.push(org);
    continue;
  }
  const html = await page(`${kind}/${roster}`);
  if (/roster\.asp\?[^"]*page=/i.test(html)) throw new Error(`${roster} has more pages than this script reads`);
  for (const row of html.match(/<tr data-search=[\s\S]*?<\/tr>/g) ?? []) {
    const cell = (label) => text(new RegExp(`data-label="${label}"[^>]*>([\\s\\S]*?)</td>`).exec(row)?.[1] ?? '');
    members.push({
      name: cell('Name').split(/\s+/)[0],
      race: cell('Race'),
      class: cell('Class'),
      sex: cell('Gender').replace(/^\W+/, ''),
      level: Number(cell('Level')),
      lastLogin: cell('Last Login'),
      org: file.replace(/\.asp$/, ''),
      orgType: kind === 'clans' ? 'clan' : 'kingdom',
    });
  }
}
await writeFile(path.join(playerDir, 'rosters.json'), `${JSON.stringify(members, null, 2)}\n`);
console.log({ orgs: orgs.length, withoutRoster: without, members: members.length, names: new Set(members.map((m) => m.name.toLowerCase())).size });
