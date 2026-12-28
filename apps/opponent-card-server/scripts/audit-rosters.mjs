// Compares a People plugin export with the downloaded rosters (fetch-rosters.mjs) and writes Roster-Audit.md beside them.
//
//   node audit-rosters.mjs <Player-Data folder> <people export .json>     (build the package first)
//
// The output names real players. Only counts are printed.

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { className, raceName } from '../dist/assess/names.js';
import { storedOrg } from '../dist/assess/roster.js';

const RECENT_DAYS = 30;
const [playerDir, peopleFile] = process.argv.slice(2);
if (!playerDir || !peopleFile) {
  console.error('usage: node audit-rosters.mjs <Player-Data folder> <people export .json>');
  process.exit(2);
}
const read = async (file) => JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/, ''));
const roster = await read(path.join(playerDir, 'rosters.json'));
const players = await read(peopleFile);

const flat = (value) => String(value ?? '').toLowerCase().replace(/[^a-z]/g, '');
const orgKey = flat;
// the rosters are named by page: write them as the export does
for (const member of roster) member.org = storedOrg(member);
const listed = new Set(roster.map((member) => orgKey(member.org)));

const byName = new Map();
for (const member of roster) byName.set(member.name.toLowerCase(), [...(byName.get(member.name.toLowerCase()) ?? []), member]);
const exported = new Set(players.map((player) => player.name.toLowerCase()));

const unknown = [];
const differs = [];
for (const player of players) {
  const found = byName.get(player.name.toLowerCase());
  if (!found) {
    if (listed.has(orgKey(player.org))) unknown.push(player);
    continue;
  }
  const member = found.find((m) => orgKey(m.org) === orgKey(player.org)) ?? found[0];
  const changes = [
    orgKey(member.org) !== orgKey(player.org) && `affiliation ${player.org ?? '?'} is now ${member.org}`,
    flat(raceName(player.race)) !== flat(member.race) && `race ${raceName(player.race) ?? '?'} / ${member.race}`,
    flat(className(player.class)) !== flat(member.class) && `class ${className(player.class) ?? '?'} / ${member.class}`,
    member.level > (player.level ?? 0) && `level ${player.level ?? '?'} is now ${member.level}`,
  ].filter(Boolean);
  if (changes.length > 0) differs.push({ name: player.name, changes });
}

const same = (a, b) => flat(raceName(a.race)) === flat(b.race) && flat(className(a.class)) === flat(b.class) && orgKey(a.org) === orgKey(b.org);
const since = Date.now() - RECENT_DAYS * 86_400_000;
const missing = [...byName.values()].flat().filter((m) => !exported.has(m.name.toLowerCase()) && m.level === 51 && Date.parse(m.lastLogin) >= since);
/** A stored title: not on any roster, and exactly one missing member fits it. */
const likely = (player) => {
  const fits = missing.filter((member) => same(player, member));
  return fits.length === 1 ? fits[0].name : fits.length > 1 ? `one of ${fits.map((m) => m.name).join(', ')}` : '';
};

const table = (head, rows) => (rows.length === 0 ? ['None.'] : [head, head.replace(/[^|]+/g, ' --- '), ...rows]);
const lines = [
  '# Roster audit',
  '',
  `${players.length} exported players against ${roster.length} roster entries. Loners, renegades and clans without a roster cannot be checked.`,
  '',
  `## Not on any roster (${unknown.length}): a title read as a name, or someone who left`,
  '',
  ...table('| Stored name | Level | Race and class | Affiliation | Probably |', unknown.sort((a, b) => a.name.localeCompare(b.name)).map(
    (p) => `| ${p.name} | ${p.level ?? '?'} | ${raceName(p.race) ?? '?'} ${className(p.class) ?? '?'} | ${p.org} | ${likely(p)} |`,
  )),
  '',
  `## Differs from the roster (${differs.length})`,
  '',
  ...table('| Name | Differences |', differs.sort((a, b) => a.name.localeCompare(b.name)).map((d) => `| ${d.name} | ${d.changes.join('; ')} |`)),
  '',
  `## Level 51, logged in within ${RECENT_DAYS} days, missing from the export (${missing.length})`,
  '',
  ...table('| Name | Race and class | Affiliation | Sex | Last login |', missing.sort((a, b) => a.name.localeCompare(b.name)).map(
    (m) => `| ${m.name} | ${m.race} ${m.class} | ${m.org} | ${m.sex} | ${m.lastLogin.split(' ')[0]} |`,
  )),
  '',
];
await writeFile(path.join(playerDir, 'Roster-Audit.md'), lines.join('\n'));
console.log({
  players: players.length,
  confirmed: players.filter((p) => byName.has(p.name.toLowerCase())).length,
  notOnRoster: unknown.length,
  withAProbableName: unknown.filter((p) => likely(p)).length,
  differ: differs.length,
  missingRecent51: missing.length,
  sexes: roster.reduce((all, m) => ({ ...all, [m.sex || '?']: (all[m.sex || '?'] ?? 0) + 1 }), {}),
});
