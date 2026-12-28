// Writes one folder per player from a People plugin export, with that player's opponent card where there is one. With a
// rosters.json in the output folder (fetch-rosters.mjs) the players are brought up to date from it, and everyone on a
// roster gets a folder. Build the package first.
//
//   node export-players.mjs <people export .json> <output folder> [<cards.json>]
//
// The output names real players: keep it out of public repositories. Only counts are printed, never a name.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { mergeRosters } from '../dist/assess/roster.js';
// the plugin's own list of titles, so there is one; Node reads the TypeScript as it is
import { TITLE_WORDS } from '../../game-client/src/features/plugins/core-plugins/who-name.ts';

const [peopleFile, outDir, cardsFile = 'C:/Projects/DSL/GameLogs/ShatteredArchive/Docker/opponent-card/cards.json'] =
  process.argv.slice(2);
if (!peopleFile || !outDir) {
  console.error('usage: node export-players.mjs <people export .json> <output folder> [<cards.json>]');
  process.exit(2);
}

/** A character name is letters, apostrophes and hyphens; anything else must not become a path. */
const SAFE_NAME = /^[A-Za-z][A-Za-z'-]{0,29}$/;
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

const readList = async (file) => {
  const value = JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/, ''));
  if (!Array.isArray(value)) throw new Error(`${file} does not hold a list`);
  return value;
};

const roster = await readList(path.join(outDir, 'rosters.json')).catch((error) => {
  if (error.code === 'ENOENT') return [];
  throw error;
});
const merged = mergeRosters(await readList(peopleFile), roster);
// a title the plugin once stored as a name: on no roster, so nothing says it is somebody
const people = merged.filter((person) => !(person.onRoster === false && TITLE_WORDS.has(person.name)));
const cards = new Map((await readList(cardsFile)).map((card) => [card.name.toLowerCase(), card]));

const date = (ms) => (Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : undefined);
const hp = (value) => (value === null || value === undefined ? undefined : String(value));
const rows = (pairs) =>
  pairs.filter(([, value]) => value !== undefined && value !== '').map(([label, value]) => `- ${label}: ${value}`);

function summary(person, card) {
  const lines = [
    `# ${person.name}`,
    '',
    ...rows([
      ['Level', person.level],
      ['Sex', person.sex],
      ['Race', person.race],
      ['Class', person.class],
      [person.orgType === 'kingdom' ? 'Kingdom' : person.orgType === 'clan' ? 'Clan' : 'Organisation', person.org],
      ['Craft', [person.craft, person.craftRank].filter(Boolean).join(', ')],
      ['Status', person.status],
      ['Team', person.team],
      ['Last seen', date(person.lastSeen)],
      ['Last login', person.lastLogin?.split(' ')[0]],
      ['Roster', person.source === 'roster' ? 'not in the People export' : person.onRoster === false ? 'not on any roster' : undefined],
    ]),
    '',
    '## Opponent card',
    '',
  ];
  if (!card) return [...lines, 'No fight data.', ''].join('\n');
  const base = card.base;
  return [
    ...lines,
    ...rows([
      ['Likely base HP', base ? `${base.likely} (likely band ${base.low} to ${base.high}, ${base.readings} readings)` : undefined],
      ['Defeats seen', card.fights],
      ['Damage to defeat, healing included', card.low === null ? undefined : [hp(card.low), hp(card.high) ?? '?'].join(' to ')],
      ['Most ever absorbed', card.absorbed?.most],
      ['Readings left out as likely images or decoys', card.base?.decoys],
      ['Card built', card.updatedAt?.slice(0, 10)],
    ]),
    '',
  ].join('\n');
}

const counts = { players: 0, withCard: 0, skipped: 0, fromRosterOnly: 0, notOnRoster: 0, titlesLeftOut: merged.length - people.length };
for (const person of people) {
  const name = typeof person?.name === 'string' ? person.name : '';
  if (!SAFE_NAME.test(name) || RESERVED.test(name)) {
    counts.skipped++;
    continue;
  }
  const dir = path.join(outDir, name);
  await mkdir(dir, { recursive: true });
  const card = cards.get(name.toLowerCase());
  await writeFile(path.join(dir, 'player.json'), `${JSON.stringify(person, null, 2)}\n`);
  if (card) await writeFile(path.join(dir, 'opponent-card.json'), `${JSON.stringify(card, null, 2)}\n`);
  await writeFile(path.join(dir, 'card.md'), summary(person, card));
  counts.players++;
  if (card) counts.withCard++;
  if (person.source === 'roster') counts.fromRosterOnly++;
  if (person.onRoster === false) counts.notOnRoster++;
}
console.log(counts);
