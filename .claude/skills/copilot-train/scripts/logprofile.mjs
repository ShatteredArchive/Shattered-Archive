/* global console, process */
// What do people actually do in the game? Counts the commands typed in the game-server logs of the given days,
// so training scenarios come from real play (A64). Counts only: a command seen fewer than --min times is dropped,
// so a mistyped password or any other one-off string is never printed and no text is kept.
//   node logprofile.mjs --logs C:/Projects/DSL/GameLogs/ShatteredArchive/Docker/game-server/2026/12 --days 06,07,08,09,10 [--min 8]
import fs from 'node:fs';

const args = process.argv.slice(2);
const argument = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : fallback; };
const root = argument('logs');
const days = (argument('days') ?? '').split(',').filter(Boolean);
const min = Number(argument('min', '8'));
if (!root || days.length === 0) {
  console.error('usage: logprofile.mjs --logs <.../game-server/yyyy/mm> --days dd,dd [--min 8]');
  process.exit(2);
}

/** A command word grouped by what a player is doing, for the scenario catalogue. */
export const GROUPS = {
  moving: /^(n|e|s|w|u|d|ne|nw|se|sw|north|east|south|west|up|down|recall|enter|ride)$/,
  fighting: /^(k|kill|flee|charge|kick|trip|bash|backstab|bs|consider|con)$/,
  casting: /^(c|cast)$/,
  food_drink: /^(eat|drink|fill|buy)$/,
  gear: /^(get|wear|wield|rem|remove|put|sac|drop|eq|i|inv)$/,
  looking: /^(l|look|scan|exa|examine|where|exits)$/,
  stats: /^(sc|score|worth|st|train|practice|prac|affects|aff)$/,
  quest: /^(pq|quest)$/,
  resting: /^(rest|sleep|sl|sit|stand|wake)$/,
};

export function profile(root, days, min = 8) {
  const first = new Map();
  const spells = new Map();
  let total = 0;
  for (const day of days) {
    const file = `${root}/${day}/server-${root.slice(-7).replace('/', '-')}-${day}.log`;
    if (!fs.existsSync(file)) continue;
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
      const at = line.indexOf('game:client:input ');
      if (at < 0) continue;
      let payload;
      try { payload = JSON.parse(JSON.parse(line.slice(at + 18))); } catch { continue; }
      if (payload?.type !== 'data' || typeof payload.data !== 'string') continue;
      const command = payload.data.trim().toLowerCase();
      if (!command) continue;
      total += 1;
      const word = command.split(/\s+/)[0];
      first.set(word, (first.get(word) ?? 0) + 1);
      if (/^(c|cast)\s/.test(command)) {
        const spell = /^(?:c|cast)\s+'?([a-z ]+?)'?(?:\s+\S+)?$/.exec(command)?.[1];
        if (spell) spells.set(spell, (spells.get(spell) ?? 0) + 1);
      }
    }
  }
  const kept = (map) => [...map.entries()].filter(([, count]) => count >= min).sort((a, b) => b[1] - a[1]);
  const groups = Object.fromEntries(Object.keys(GROUPS).map((g) => [g, 0]));
  for (const [word, count] of first) for (const [group, re] of Object.entries(GROUPS)) if (re.test(word)) groups[group] += count;
  return { total, words: kept(first), spells: kept(spells), groups };
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  const result = profile(root, days, min);
  console.log(`inputs: ${result.total}`);
  console.log('by what the player is doing:', Object.entries(result.groups).map(([g, c]) => `${g} ${c}`).join(', '));
  console.log('commands:', result.words.slice(0, 60).map(([w, c]) => `${w}:${c}`).join(' '));
  console.log('spells:', result.spells.slice(0, 30).map(([w, c]) => `${w}:${c}`).join(' | '));
}
