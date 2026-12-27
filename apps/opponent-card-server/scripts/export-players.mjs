// Writes one folder per player from a People plugin export, with that player's opponent card where there is one.
//
//   node export-players.mjs <people export .json> <output folder> [<cards.json>]
//
// The output names real players: keep it out of public repositories. Only counts are printed, never a name.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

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

const people = await readList(peopleFile);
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
      ['Race', person.race],
      ['Class', person.class],
      [person.orgType === 'kingdom' ? 'Kingdom' : person.orgType === 'clan' ? 'Clan' : 'Organisation', person.org],
      ['Craft', [person.craft, person.craftRank].filter(Boolean).join(', ')],
      ['Status', person.status],
      ['Team', person.team],
      ['Last seen', date(person.lastSeen)],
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

const counts = { players: 0, withCard: 0, skipped: 0 };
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
}
console.log(counts);
