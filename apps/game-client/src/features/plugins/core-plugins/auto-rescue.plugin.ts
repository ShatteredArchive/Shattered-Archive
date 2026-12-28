// apps/game-client/src/features/plugins/core-plugins/auto-rescue.plugin.ts
//
// The emergency rescuer. Sends `rescue <name>` for a player the moment one of two things happens:
//   - they call it in the group: "Archal tells the group 'rescue'" (or 'rescue me'), and
//   - they rescued you: "Kabal rescues you!" (rescue them back).
// Those are the rules Archal gave for the second rescuer.
//
// Who is rescued is the same question Auto Group asks about followers, answered the same way: an
// excluded user never, an allowed user always, otherwise their clan or kingdom must be on the allowed
// list (default: Shadow). The affiliation comes from the shared People database; a player nobody has
// looked up yet is looked up once with `whois`. A rescue is urgent, so a remembered affiliation is
// used however old it is, and a whois that gets no reply (or an unknown name) means "skip" unless the
// config says to rescue anyway.
//
// "Specific person" mode skips all of that: it rescues the one named player when they call or rescue
// you, with no whois and no affiliation check, and ignores everyone else.
//
// Two gates apply to every rescue, last, after the decision above (and after any whois): our own health
// (read from the GMCP char_data vitals, game:char-data; below the threshold we are too hurt to take the blows, so nobody is rescued) and
// membership of our group. A group tell proves its speaker is in the group, so a call needs no check;
// "X rescues you!" does not, so the shared group roster (groupRoster.ts, also fed by Auto Group) is
// asked, and when it has nothing recent the plugin sends `gr` and waits for the reply.
//
// Like Auto Group, the plugin sends its own whois through api.sendCommand (which does not pass through
// onAlias), so it reads the reply itself. Parsing and decisions are in auto-rescue-logic.ts.

import type { IPluginModule, PluginRuntimeApi } from '@shatteredarchive/types-client';
import { getPerson, setPerson } from './peopleDb';
import { cleanLines, isWhoisNotFound, lookupAffiliation } from './auto-group-logic';
import {
  DEFAULT_CALL_PHRASES,
  decideRescue,
  isCall,
  parseGroupTell,
  hpPercentFromCharData,
  parseRescuedBy,
  parseYouRescue,
  readCallPhrases,
  readMode,
  readRescueRules,
  type RescueDecision,
} from './auto-rescue-logic';
import { clearRoster, createGroupReader, isGrouped, onRosterChange } from './groupRoster';
import { parseWhoLine, whoLineMentionsName, type WhoLine } from './who-line';

const RAW_DATA = 'shatteredarchive:raw-data';

/** Short on purpose: the player being rescued is in trouble now. A whois with no answer means "unknown". */
const WHOIS_TIMEOUT_MS = 2_500;
/** Never send a second whois for the same player inside this window. */
const WHOIS_COOLDOWN_MS = 30_000;
/** A doubled call ("rescue" twice in a row) must not send two rescues. */
const CALL_GAP_MS = 2_000;
const DEFAULT_BACK_COOLDOWN_S = 10;
/** Give up waiting for the `gr` reply after this long: the rescue is not sent. */
const GR_TIMEOUT_MS = 2_500;
/** In total, the first send included. */
const DEFAULT_ATTEMPTS = 3;
/** Rescue has lag of its own, so the success line is waited for this long before trying again. */
const DEFAULT_RETRY_S = 3;
const DEFAULT_MIN_HP_PERCENT = 30;
const DEFAULT_GROUP_MAX_AGE_S = 120;
/** The People plugin does not store immortals; neither does this one. */
const IMMORTAL_LEVEL = 52;

interface PendingWhois {
  name: string;
  /** Why the rescue was wanted, for the terminal line. */
  source: string;
  timer: ReturnType<typeof setTimeout>;
}

/** A rescue held back until our `gr` shows whether the player is in our group. */
interface PendingRoster {
  name: string;
  why: string;
  tries: number;
  timer: ReturnType<typeof setTimeout>;
}

/** A rescue sent and not yet confirmed by "You rescue <name>!". */
interface Attempt {
  name: string;
  why: string;
  /** How many times `rescue` has been sent for this one. */
  tries: number;
  timer: ReturnType<typeof setTimeout>;
}

function numberOr(value: unknown, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

export function createAutoRescuePlugin(): IPluginModule {
  function onEnable(api: PluginRuntimeApi): () => void {
    const lastRescue = new Map<string, number>();
    const lastWhois = new Map<string, number>();
    const pendingWhois = new Map<string, PendingWhois>();
    const pendingRoster = new Map<string, PendingRoster>();
    const attempts = new Map<string, Attempt>();
    const reader = createGroupReader();
    /** Our health from the last GMCP char_data, as a percent; null until one is seen. */
    let selfHpPercent: number | null = null;

    const announce = (text: string) => {
      if (api.getConfig().announce !== false) api.writeTerminal(`{D[auto-rescue]{x ${text}\n`);
    };

    const maxTries = () => Math.max(1, Math.floor(numberOr(api.getConfig().rescueAttempts, DEFAULT_ATTEMPTS)));

    /**
     * Send `rescue <name>` and wait for the game to say "You rescue <name>!". A rescue can fail, and the game
     * prints nothing we can rely on for that, so the only proof is the success line: without it by the retry
     * time, the rescue goes through the gates again (we may be too hurt by now) and is sent again, up to the
     * configured number of tries.
     */
    const send = (name: string, why: string, tries: number) => {
      const key = name.toLowerCase();
      clearTimeout(attempts.get(key)?.timer);
      lastRescue.set(key, Date.now());
      api.sendCommand(`rescue ${name}`);
      announce(
        tries === 1
          ? `Rescuing {W${name}{x: ${why}.`
          : `Rescuing {W${name}{x again (try ${tries} of ${maxTries()}).`,
      );
      const retryMs = Math.max(1, numberOr(api.getConfig().rescueRetrySeconds, DEFAULT_RETRY_S)) * 1000;
      attempts.set(key, { name, why, tries, timer: setTimeout(() => retry(key), retryMs) });
    };

    const retry = (key: string) => {
      const a = attempts.get(key);
      if (!a) return;
      attempts.delete(key);
      if (a.tries >= maxTries()) {
        announce(`{W${a.name}{x: no "You rescue" after ${a.tries} ${a.tries === 1 ? 'try' : 'tries'}, giving up.`);
        return;
      }
      rescue(a.name, a.why, a.tries + 1);
    };

    /** "You rescue <name>!": the rescue we were waiting for went through. */
    const confirm = (name: string) => {
      const key = name.toLowerCase();
      const a = attempts.get(key);
      if (!a) return; // a rescue the player typed, not ours
      clearTimeout(a.timer);
      attempts.delete(key);
      announce(`Rescued {W${a.name}{x${a.tries > 1 ? ` on try ${a.tries}` : ''}.`);
    };

    /**
     * The last step of every rescue, after the decision about WHO: our own health, then whether they are
     * in our group. Only here is `rescue` sent. `tries` is 1 for a new rescue, more for a retry.
     */
    const rescue = (name: string, why: string, tries = 1) => {
      const cfg = api.getConfig();

      const minHp = numberOr(cfg.minHpPercent, DEFAULT_MIN_HP_PERCENT);
      if (minHp > 0 && selfHpPercent !== null && selfHpPercent < minHp) {
        announce(`{W${name}{x not rescued (${why}): your health is ${selfHpPercent}%, below ${minHp}%.`);
        return;
      }

      if (cfg.requireGroup !== false) {
        const grouped = isGrouped(name, numberOr(cfg.groupListMaxAgeSeconds, DEFAULT_GROUP_MAX_AGE_S) * 1000);
        if (grouped === false) {
          announce(`{W${name}{x not rescued (${why}): not in your group.`);
          return;
        }
        if (grouped === undefined) {
          askForGroupList(name, why, tries);
          return;
        }
      }

      send(name, why, tries);
    };

    /** Nothing recent says whether they are grouped: send one `gr` and finish the rescue when it is read. */
    const askForGroupList = (name: string, why: string, tries: number) => {
      const key = name.toLowerCase();
      if (pendingRoster.has(key)) return;
      const entry: PendingRoster = {
        name,
        why,
        tries,
        timer: setTimeout(() => {
          pendingRoster.delete(key);
          announce(`{W${name}{x not rescued (${why}): could not read your group list.`);
        }, GR_TIMEOUT_MS),
      };
      const alreadyAsked = pendingRoster.size > 0;
      pendingRoster.set(key, entry);
      if (!alreadyAsked) api.sendCommand('gr');
    };

    // A list (or a join) was read, from our `gr` or from any other reader, such as Auto Group's.
    const offRoster = onRosterChange(() => {
      for (const [key, entry] of [...pendingRoster]) {
        const maxAge = numberOr(api.getConfig().groupListMaxAgeSeconds, DEFAULT_GROUP_MAX_AGE_S) * 1000;
        if (isGrouped(entry.name, maxAge) === undefined) continue; // still no answer: keep waiting
        clearTimeout(entry.timer);
        pendingRoster.delete(key);
        rescue(entry.name, entry.why, entry.tries);
      }
    });

    const apply = (name: string, source: string, decision: RescueDecision) => {
      if (decision.action === 'rescue') rescue(name, `${source}, ${decision.reason}`);
      else announce(`{W${name}{x not rescued (${source}): ${decision.reason}.`);
    };

    // ── whois ────────────────────────────────────────────────────────────

    const remember = (name: string, result: WhoLine) => {
      setPerson(name, {
        name: getPerson(name)?.name ?? name,
        level: result.level,
        race: result.race,
        class: result.class,
        org: result.org,
        orgType: result.orgType,
        affiliationCheckedAt: Date.now(),
      });
    };

    const settleWhois = (key: string, p: PendingWhois, result: WhoLine | null) => {
      clearTimeout(p.timer);
      pendingWhois.delete(key);
      const cfg = api.getConfig();

      if (!result) {
        // Nothing to go on. Excluded and allowed users never get here (they are decided before a whois).
        if (cfg.unknownAction === 'rescue') rescue(p.name, `${p.source}, affiliation unknown and "rescue anyway" is set`);
        else announce(`{W${p.name}{x not rescued (${p.source}): affiliation could not be looked up.`);
        return;
      }
      if (result.level < IMMORTAL_LEVEL) remember(p.name, result);
      // Rules are read again here: the user may have edited them while the whois was in flight.
      apply(p.name, p.source, decideRescue(p.name, readRescueRules(cfg), result.org));
    };

    // ── a call, or being rescued ─────────────────────────────────────────

    const handle = (name: string, source: 'group call' | 'rescued you') => {
      const key = name.toLowerCase();
      const now = Date.now();
      const cfg = api.getConfig();

      if (pendingWhois.has(key) || pendingRoster.has(key)) return;
      const back = Number(cfg.rescueBackCooldownSeconds);
      const gap = source === 'rescued you' ? (Number.isFinite(back) && back >= 0 ? back : DEFAULT_BACK_COOLDOWN_S) * 1000 : CALL_GAP_MS;
      const last = lastRescue.get(key);
      if (last !== undefined && now - last < gap) return;

      const { mode, target } = readMode(cfg);
      if (mode === 'target') {
        if (target === '') announce('Specific-person mode is on but no name is set.');
        else if (key === target) rescue(name, `${source}, your chosen target`);
        return;
      }

      const rules = readRescueRules(cfg);
      // maxAge 0: a remembered affiliation is trusted at any age, because a rescue cannot wait for a whois.
      const memory = lookupAffiliation(getPerson(name), now, 0);
      const first = decideRescue(name, rules, memory.known);
      if (first.action !== 'need-affiliation') {
        apply(name, source, first);
        return;
      }

      const lastLookup = lastWhois.get(key);
      if (lastLookup !== undefined && now - lastLookup < WHOIS_COOLDOWN_MS) {
        // Looked up a moment ago with no answer: do not ask again, treat it as unknown.
        if (cfg.unknownAction === 'rescue') rescue(name, `${source}, affiliation unknown and "rescue anyway" is set`);
        else announce(`{W${name}{x not rescued (${source}): affiliation unknown.`);
        return;
      }

      lastWhois.set(key, now);
      const entry: PendingWhois = {
        name,
        source,
        timer: setTimeout(() => settleWhois(key, entry, null), WHOIS_TIMEOUT_MS),
      };
      pendingWhois.set(key, entry);
      api.sendCommand(`whois ${name}`);
    };

    // ── the game's output ────────────────────────────────────────────────

    const off = api.onEvent(RAW_DATA, (payload: unknown) => {
      const p = payload as { rawText?: unknown; text?: unknown } | null;
      const chunk = String(p?.rawText ?? p?.text ?? '');
      if (!chunk) return;

      for (const line of cleanLines(chunk)) {
        const cfg = api.getConfig();

        // First, so a group tell is known to be from a member before we decide about it.
        reader.feed(line);

        const tell = parseGroupTell(line);
        if (tell) {
          if (cfg.respondToCalls !== false && isCall(tell.text, readCallPhrases(cfg.callPhrases))) {
            handle(tell.speaker, 'group call');
          }
          continue;
        }

        const rescuer = parseRescuedBy(line);
        if (rescuer) {
          if (cfg.rescueBack !== false) handle(rescuer, 'rescued you');
          continue;
        }

        const rescued = parseYouRescue(line);
        if (rescued !== null) {
          confirm(rescued);
          continue;
        }
        if (pendingWhois.size === 0) continue;

        if (isWhoisNotFound(line)) {
          // Replies come back in the order the whois commands went out: the oldest one is the miss.
          for (const [key, oldest] of pendingWhois) {
            settleWhois(key, oldest, null);
            break;
          }
          continue;
        }

        const whois = parseWhoLine(line);
        if (!whois) continue;
        for (const [key, entry] of pendingWhois) {
          if (whoLineMentionsName(whois.rest, entry.name)) {
            settleWhois(key, entry, whois);
            break;
          }
        }
      }
    });

    // Our health, from the GMCP vitals the game sends with every prompt.
    const offVitals = api.onEvent('game:char-data', (payload: unknown) => {
      const pct = hpPercentFromCharData(payload);
      if (pct !== null) selfHpPercent = pct;
    });

    const forgetInFlight = () => {
      for (const entry of pendingWhois.values()) clearTimeout(entry.timer);
      for (const entry of pendingRoster.values()) clearTimeout(entry.timer);
      for (const entry of attempts.values()) clearTimeout(entry.timer);
      pendingWhois.clear();
      pendingRoster.clear();
      attempts.clear();
      lastRescue.clear();
      lastWhois.clear();
      selfHpPercent = null;
      clearRoster();
    };

    // No reply to a command of the dropped session will come, and its timeout must not rescue anyone after a reconnect.
    const offClose = api.onEvent('game:remote-server:close', forgetInFlight);

    return () => {
      off();
      offVitals();
      offRoster();
      offClose();
      forgetInFlight();
    };
  }

  return {
    manifest: {
      id: 'auto-rescue',
      name: 'Auto Rescue',
      version: '0.1.0',
      description:
        'The emergency rescuer. Sends `rescue <name>` when a group member tells the group "rescue" (or "rescue me"), and rescues back anyone who rescues you. By default only players from the Shadow clan are rescued (looked up once with whois and remembered in the People database), only players in your group, and not when your own health is below 30%. Or pick one specific player to rescue and ignore everyone else.',
    },

    configSchema: {
      defaults: {
        mode: 'rules',
        targetName: '',
        respondToCalls: true,
        callPhrases: DEFAULT_CALL_PHRASES,
        rescueBack: true,
        rescueBackCooldownSeconds: DEFAULT_BACK_COOLDOWN_S,
        allowedAffiliations: 'Shadow',
        allowedUsers: '',
        excludedUsers: '',
        unknownAction: 'skip',
        rescueAttempts: DEFAULT_ATTEMPTS,
        rescueRetrySeconds: DEFAULT_RETRY_S,
        minHpPercent: DEFAULT_MIN_HP_PERCENT,
        requireGroup: true,
        groupListMaxAgeSeconds: DEFAULT_GROUP_MAX_AGE_S,
        announce: true,
      },
      fields: [
        {
          key: 'mode',
          type: 'select',
          label: 'Who to rescue',
          description:
            'Group rules: anyone allowed below, when they call or rescue you. One specific player: only the player named next, whatever their clan.',
          options: [
            { label: 'Group rules (allowed clans and users)', value: 'rules' },
            { label: 'One specific player', value: 'target' },
          ],
        },
        {
          key: 'targetName',
          type: 'string',
          label: 'Specific player',
          description:
            'Used only in "One specific player" mode. Rescued when they call "rescue" in the group or rescue you. No whois is sent.',
          placeholder: 'Archal',
          optional: true,
        },
        {
          key: 'respondToCalls',
          type: 'boolean',
          label: 'Rescue on a group call',
          description: 'Rescue the player who tells the group one of the call phrases below.',
        },
        {
          key: 'callPhrases',
          type: 'textarea',
          label: 'Call phrases',
          description:
            'The whole group tell must be one of these (case and a trailing . or ! ignored). One per line or comma separated. A tell that only mentions rescue, such as "someone rescue soraea", is not a call.',
        },
        {
          key: 'rescueBack',
          type: 'boolean',
          label: 'Rescue back',
          description: 'Rescue a player who just rescued you ("Kabal rescues you!"). NPCs and "Someone" are never rescued back.',
        },
        {
          key: 'rescueBackCooldownSeconds',
          type: 'number',
          label: 'Rescue-back cooldown (seconds)',
          description:
            'Do not rescue the same player back again within this long. Stops two rescuers rescuing each other forever.',
          min: 0,
          max: 600,
          step: 1,
        },
        {
          key: 'allowedAffiliations',
          type: 'textarea',
          label: 'Rescue these clans / kingdoms',
          description:
            'Group rules only. A player whose clan or kingdom is listed is rescued, e.g. Shadow. Leave empty to rescue only the allowed users below. A player not yet looked up costs one whois.',
        },
        {
          key: 'allowedUsers',
          type: 'textarea',
          label: 'Always rescue these users',
          description: 'Rescued whatever their clan, with no whois. One name per line or comma separated.',
        },
        {
          key: 'excludedUsers',
          type: 'textarea',
          label: 'Never rescue these users',
          description: 'Wins over everything else, including the lists above.',
        },
        {
          key: 'unknownAction',
          type: 'select',
          label: 'Clan could not be looked up',
          description: 'What to do when the whois gets no reply, or there is no player by that name.',
          options: [
            { label: 'Do not rescue', value: 'skip' },
            { label: 'Rescue anyway', value: 'rescue' },
          ],
        },
        {
          key: 'rescueAttempts',
          type: 'number',
          label: 'Rescue tries',
          description:
            'A rescue can fail. The plugin waits for "You rescue <name>!" and, without it, tries again, up to this many tries in all (1 = never retry). Before each retry it checks your health and the group again.',
          min: 1,
          max: 10,
          step: 1,
        },
        {
          key: 'rescueRetrySeconds',
          type: 'number',
          label: 'Wait before trying again (seconds)',
          description: 'How long to wait for "You rescue <name>!" before a retry. Rescue has lag of its own, so not too short.',
          min: 1,
          max: 30,
          step: 1,
        },
        {
          key: 'minHpPercent',
          type: 'number',
          label: 'Do not rescue below my health (%)',
          description:
            'Rescuing makes you the target, so below this share of your own hit points nobody is rescued. Read from the game\'s live vitals; if none have arrived yet the rescue goes ahead. 0 = rescue at any health.',
          min: 0,
          max: 100,
          step: 1,
        },
        {
          key: 'requireGroup',
          type: 'boolean',
          label: 'Only rescue players in my group',
          description:
            'A player who tells the group is in it. For anyone else (rescue back) your group list is checked, and read with `gr` when nothing recent is known. It is shared with Auto Group, so a list Auto Group read counts.',
        },
        {
          key: 'groupListMaxAgeSeconds',
          type: 'number',
          label: 'Trust the group list for (seconds)',
          description:
            'The game says nothing when someone leaves a group you do not lead, so a remembered group list is read again with `gr` after this long.',
          min: 5,
          max: 3600,
          step: 5,
        },
        {
          key: 'announce',
          type: 'boolean',
          label: 'Say what it did',
          description: 'Print a short line in the terminal for each call: rescued or not, and why.',
        },
      ],
    },

    onEnable,
  };
}
