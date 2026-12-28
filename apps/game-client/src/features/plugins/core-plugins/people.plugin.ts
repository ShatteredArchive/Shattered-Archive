// apps/game-client/src/features/plugins/core-plugins/people.plugin.ts
//
// Parses who-list and whois output to build a player database.
// The database is shared with the Highlighter plugin via peopleDb.ts.
//
// Aliases:
//   show info  <name>                      — look up by name prefix
//   show kinfo <name>                      — filter by kingdom
//   show cinfo <name>                      — filter by clan
//   show craft <name>                      — filter by craft
//   set status <name> [enemy|neutral|ally] — tag a player for annotation
//   set team <name> <tag>                  — assign a team label (use 'none' to clear)
//   delete person <name>                   — remove a wrong entry
//
// The passive scan is armed by the player's OWN input, not run on every
// line forever — same shape as world-time-and-identity.plugin.ts's
// score-sheet scan. `who` is a PREFIX shared by a whole real command family
// (confirmed against the live game-server log corpus: who, whoc, whok,
// whocraft, whois, whoisd, whoisic, whoic, whos, whosi, whov, whoami all
// actually used), so arming is a startsWith('who') check, not an exact
// match like `sc`/`score`. Unlike a score sheet (one contiguous block), a
// busy server's who-list reply can span several raw-data chunks, so this
// does NOT disarm on the first matching chunk — the window stays open for
// its full duration and closes only on the timeout.

import type { IPluginModule, PluginRuntimeApi } from '@shatteredarchive/types-client';
import { stripAnsi } from '../../autoleveling/autoleveling-text';
import { getPerson, setPerson, removePerson, noteHeard, wasHeard, findPeople, findByOrg, findByCraft, dbSize } from './peopleDb';
import { parseWhoLine } from './who-line';
import { heardNames, whoName } from './who-name';

// ── Known organizations ────────────────────────────────────────────────

const CLAN_LIST = new Set([
  'Black Robes',
  'Red Robes',
  'White Robes',
  'Bloodlust',
  'Shalonesti',
  'Justice',
  'Knighthood',
  'Shadow',
  'Slayers',
  'Wargar',
  'Chaos',
  'Loner',
  'Renegade',
  'Dragon',
  'Demon',
  'Angel',
  'Balanx',
]);

const KINGDOM_MAP: Record<string, string> = {
  Verminasia: 'VR',
  Thaxanos: 'THAX',
  Althainia: 'AL',
  Arkane: 'AR',
  'New Thalos': 'NT',
  Shalonesti: 'SH',
  Retired: 'Retired',
};

const KINGDOM_LIST = new Set([
  'AR',
  'VR',
  'SH',
  'AL',
  'NT',
  'THAX',
  'Abaddon',
  'Marauders',
  'Ganth',
  'Nordmaar',
  'Darkonin',
  'Gray Church',
  'Retired',
  ...Object.values(KINGDOM_MAP),
]);

const CRAFT_NAMES = new Set([
  'Spellcrafter',
  'Armorcrafter',
  'Tailor',
  'Weaponsmith (Blunt)',
  'Weaponsmith (Sharp)',
  'Smelter',
  'Tanner',
  'Miller',
  'Miner',
  'Hunter',
  'Lumberjack',
]);

// ── Who-list patterns ────────────────────────────────────────────────────
// Clan, kingdom and roster lines are read by the shared parser in who-line.ts (parseWhoLine).

// Name - Rank Craft  (who craft output)
const RE_CRAFT = new RegExp(
  `^([\\w']+)\\s+-\\s+([\\w\\s]+)\\s+(${[...CRAFT_NAMES].map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`,
);

function normalizeKingdom(org: string): string {
  return KINGDOM_MAP[org] ?? org;
}

// ── Gather a person from a who-list match ──────────────────────────────

function gatherPerson(
  orgType: 'clan' | 'kingdom',
  lvl: number,
  race: string,
  cls: string,
  org: string,
  rawName: string,
  debug: boolean,
  api: PluginRuntimeApi,
) {
  if (!Number.isFinite(lvl) || lvl >= 52) return; // skip immortals

  // Normalize BEFORE checking the list: KINGDOM_LIST holds the short codes (VR, NT...), while the
  // game also prints the long names (Verminasia, New Thalos) that normalizeKingdom maps to them.
  const normalizedOrg = orgType === 'kingdom' ? normalizeKingdom(org) : org;
  if (orgType === 'clan' && !CLAN_LIST.has(normalizedOrg)) return;
  if (orgType === 'kingdom' && !KINGDOM_LIST.has(normalizedOrg)) return;

  const { name, before } = whoName(rawName, wasHeard);
  if (!name || name.length < 2) return;
  dropTitleEntries(before, { level: lvl, race, class: cls }, debug, api);

  const existing = getPerson(name);
  const update = {
    name: existing?.name ?? name,
    level: lvl || existing?.level,
    race: race || existing?.race,
    class: cls || existing?.class,
    org: normalizedOrg,
    orgType,
  };

  if (debug) api.log(`people: ${orgType} ${name} (${normalizedOrg})`);
  setPerson(name, update);
}

/** An entry stored under a title before the name was known: same level, race and class, never heard itself. */
function dropTitleEntries(
  titles: string[],
  who: { level: number; race: string; class: string },
  debug: boolean,
  api: PluginRuntimeApi,
) {
  for (const title of titles) {
    const entry = getPerson(title);
    if (!entry || wasHeard(entry.name) || entry.level !== who.level || entry.race !== who.race || entry.class !== who.class) continue;
    removePerson(title);
    if (debug) api.log(`people: dropped ${title}, a title`);
  }
}

function gatherCraft(name: string, rank: string, craft: string, debug: boolean, api: PluginRuntimeApi) {
  const parsedName = whoName(name, wasHeard).name;
  if (!parsedName) return;
  if (debug) api.log(`people craft: ${parsedName} — ${rank} ${craft}`);
  setPerson(parsedName, {
    name: getPerson(parsedName)?.name ?? parsedName,
    craft: craft.trim(),
    craftRank: rank.trim(),
  });
}

function tryParseLine(line: string, debug: boolean, api: PluginRuntimeApi) {
  // Try craft first (different format — no brackets)
  const craft = line.match(RE_CRAFT);
  if (craft) {
    gatherCraft(craft[1], craft[2], craft[3], debug, api);
    return;
  }

  // Clan, kingdom and roster lines. A line with no clan or kingdom is not recorded.
  const who = parseWhoLine(line);
  if (who && who.orgType) {
    gatherPerson(who.orgType, who.level, who.race, who.class, who.org, who.rest, debug, api);
  }
}

// ── Plugin factory ─────────────────────────────────────────────────────

// One-shot-per-command window, mirroring level-progress.plugin.ts's `worth`
// fetch and world-time-and-identity.plugin.ts's score-sheet scan — armed
// only by the player's own who-family input, never a perpetual per-line
// scan. Longer than a single command's own render time so a busy server's
// multi-chunk reply has room to fully arrive; there's no natural
// "satisfied" signal to disarm early on (no fixed terminator line across
// every who* variant), so this closes on the timeout only.
const PEOPLE_ARM_MS = 5_000;
const WHO_COMMAND_RE = /^who/i;

export function createPeoplePlugin(): IPluginModule {
  let peopleArmed = false;
  let peopleTimerId: ReturnType<typeof setTimeout> | null = null;

  const disarmPeople = () => {
    peopleArmed = false;
    if (peopleTimerId !== null) {
      clearTimeout(peopleTimerId);
      peopleTimerId = null;
    }
  };

  function onEnable(api: PluginRuntimeApi): () => void {
    const cfg = api.getConfig();
    api.log(`People DB ready — ${dbSize()} people known.`);

    const off = api.onEvent('shatteredarchive:raw-data', (payload: any) => {
      const rawText = String(payload?.rawText ?? payload?.text ?? '');
      // names are learned all the time (a cheap check first); the who list only while armed
      if (!rawText || (!peopleArmed && !/OOC|Bloodbath|\(Arena\)/.test(rawText))) return;

      const plain = stripAnsi(rawText).replace(/\r/g, '');
      const debug = cfg.debug === true;

      for (const line of plain.split('\n')) {
        const t = line.trim();
        if (!t) continue;
        heardNames(t).forEach(noteHeard);
        if (peopleArmed) tryParseLine(t, debug, api);
      }
    });

    return () => {
      off();
      disarmPeople();
    };
  }

  function onAlias(api: PluginRuntimeApi, input: string): boolean | undefined {
    const t = input.trim();

    // Arms the passive scan above — never consumed, the real who/whoc/whok/
    // whocraft/whois/etc. command must still reach the server. Checked
    // first since none of the commands below start with "who".
    if (WHO_COMMAND_RE.test(t)) {
      peopleArmed = true;
      if (peopleTimerId !== null) clearTimeout(peopleTimerId);
      peopleTimerId = setTimeout(disarmPeople, PEOPLE_ARM_MS);
    }

    // set status <name> [enemy|neutral|ally]
    const statusMatch = t.match(/^set\s+status\s+(\S+)(?:\s+(enemy|neutral|ally))?\s*$/i);
    if (statusMatch) {
      const name = statusMatch[1].trim();
      const requested = statusMatch[2]?.toLowerCase() as 'enemy' | 'neutral' | 'ally' | undefined;
      const person = getPerson(name);
      if (!person) {
        api.writeTerminal(`{R"${name}" not found in People database.{x\n`);
      } else {
        const newStatus = requested ?? (person.status === 'enemy' ? 'neutral' : 'enemy');
        setPerson(person.name, { status: newStatus });
        api.writeTerminal(`Status of {W${person.name}{x set to ${newStatus}.\n`);
      }
      return true;
    }

    // set team <name> <tag>  (use 'none' to clear)
    const teamMatch = t.match(/^set\s+team\s+([\w']+)\s+(.+)$/i);
    if (teamMatch) {
      const name = teamMatch[1].trim();
      const tag = teamMatch[2].trim().toLowerCase() === 'none' ? undefined : teamMatch[2].trim();
      const person = getPerson(name);
      if (!person) {
        api.writeTerminal(`{R"${name}" not found in People database.{x\n`);
      } else {
        setPerson(person.name, { team: tag });
        api.writeTerminal(
          tag ? `{W${person.name}{x assigned to team ${tag}.\n` : `Team for {W${person.name}{x cleared.\n`,
        );
      }
      return true;
    }

    const forget = t.match(/^delete\s+person\s+([\w'-]+)$/i);
    if (forget) {
      api.writeTerminal(
        removePerson(forget[1])
          ? `{W${forget[1]}{x removed from People.\n`
          : `{R"${forget[1]}" not found in People database.{x\n`,
      );
      return true;
    }

    const m = t.match(/^show\s+(info|kinfo|cinfo|craft)\s+([\w'\s]+)$/i);
    if (!m) return false;

    const show = m[1].toLowerCase();
    const query = m[2].trim();

    const results =
      show === 'kinfo'
        ? findByOrg('kingdom', query)
        : show === 'cinfo'
          ? findByOrg('clan', query)
          : show === 'craft'
            ? findByCraft(query)
            : findPeople(query);

    if (results.length === 0) {
      api.writeTerminal(`{DNNo players found matching "${query}".{x\n`);
      return true;
    }

    for (const p of results.slice(0, 30)) {
      const lvl = String(p.level ?? '?').padStart(2);
      const race = (p.race ?? '').padEnd(6);
      const cls = (p.class ?? '').padEnd(3);
      const org = p.org ? `{C(${p.org}){x ` : '';
      const craft = show === 'craft' ? ` {D— ${p.craftRank ?? ''} ${p.craft ?? ''}{x`.trimEnd() : '';
      const date = p.lastSeen ? new Date(p.lastSeen).toLocaleDateString() : 'unknown';
      api.writeTerminal(`{W[${lvl} ${race} ${cls}]{x ${org}{W${p.name}{x${craft} {D: ${date}{x\n`);
    }

    api.writeTerminal(`\n{DPlayers found: ${results.length}{x\n`);
    return true;
  }

  return {
    manifest: {
      id: 'people',
      name: 'People',
      version: '0.1.0',
      description:
        'Tracks player info (level, race, class, org) from who-list output. Powers the Highlighter plugin. Reads the who list only in the few seconds after you run a who/whoc/whok/whocraft/whois command; it also learns real character names from OOC and arena lines, to tell custom titles from names.',
    },

    configSchema: {
      defaults: { debug: false },
      fields: [
        {
          key: 'debug',
          type: 'boolean',
          label: 'Debug logging',
          description: 'Log each player added or updated from the who list.',
        },
      ],
    },

    onEnable,
    onAlias,
  };
}
