import type { PluginRuntimeApi } from '@shatteredarchive/types-client';

// Real capture shapes (ANSI stripped), Docker game-server logs, 2026-12-18.
const CALL = (n: string, text = 'rescue') => `${n} tells the group '${text}'\r\n`;
const RESCUED_BY = (n: string) => `${n} rescues you!\r\n`;
const PROMPT = '<1645/1645hp 962/1240m 406/406mv>\r\n';
const SHADOW_WHOIS = (n: string) => `[51  Human Arm] [ Shadow ] ${n} Caine, Acolyte of Shadow\r\n`;
const OTHER_WHOIS = (n: string) => `[51  Human Sam] [ Bloodlust ] ${n} Vale, Initiate of Bloodlust\r\n`;
const NOT_FOUND = 'No one of that name is playing.\r\n';
/** What the game prints for `gr`: a header naming the leader, one row per member (the leader included), then the prompt. */
const GR = (leader: string, members: string[]) =>
  `${leader}'s group:\r\n` +
  [leader, ...members].map((n) => `[51 Arm] ${n.padEnd(16)} 100% hp  83% mana 100% mv\r\n`).join('') +
  PROMPT;

/**
 * peopleDb and groupRoster are module-level singletons (peopleDb also persists to localStorage), so every
 * test gets a fresh module graph and an empty storage (same convention as auto-group.plugin.test.ts).
 * `autoGr`: when set, the fake game answers each `gr` at once with Archal's group holding these members.
 */
function setup(config: Record<string, unknown> = {}, autoGr: string[] | null = null) {
  jest.resetModules();
  if (typeof window !== 'undefined') window.localStorage.clear();
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { createAutoRescuePlugin } = require('./auto-rescue.plugin') as typeof import('./auto-rescue.plugin');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const db = require('./peopleDb') as typeof import('./peopleDb');

  const plugin = createAutoRescuePlugin();
  // One try by default here, so a test that lets time pass is not also testing the retry; the retry describe sets more.
  const cfg: Record<string, unknown> = { ...plugin.configSchema!.defaults, rescueAttempts: 1, ...config };

  const handlers = new Set<(payload: unknown) => void>();
  const closeHandlers = new Set<(payload: unknown) => void>();
  const vitalsHandlers = new Set<(payload: unknown) => void>();
  const emit = (rawText: unknown) => handlers.forEach((h) => h(rawText === null ? null : { rawText }));
  const drop = () => closeHandlers.forEach((h) => h({}));
  /** A GMCP `game:char-data` packet, as the game sends it (snake_case fields). */
  const vitals = (hp: number, max_hp = 1645) => vitalsHandlers.forEach((h) => h({ hp, max_hp, mana: 389, max_mana: 1240 }));
  const sendCommand = jest.fn((cmd: string) => {
    if (autoGr && cmd === 'gr') emit(GR('Archal', autoGr));
  });
  const writeTerminal = jest.fn();

  const api = {
    connectionId: 'test',
    pluginId: 'auto-rescue',
    getConfig: () => ({ ...cfg }),
    sendCommand,
    writeTerminal,
    onEvent: (name: string, handler: (payload: unknown) => void) => {
      if (name === 'game:remote-server:close') {
        closeHandlers.add(handler);
        return () => closeHandlers.delete(handler);
      }
      if (name === 'game:char-data') {
        vitalsHandlers.add(handler);
        return () => vitalsHandlers.delete(handler);
      }
      if (name !== 'shatteredarchive:raw-data') return () => undefined;
      handlers.add(handler);
      return () => handlers.delete(handler);
    },
  } as unknown as PluginRuntimeApi;

  const cleanup = plugin.onEnable!(api) as () => void;
  const sent = () => sendCommand.mock.calls.map((c) => c[0] as string);
  /** Remember a player's clan the way a whois does. */
  const know = (name: string, org: string) =>
    db.setPerson(name, { name, org, orgType: org ? 'clan' : '', affiliationCheckedAt: Date.now() });

  return {
    plugin,
    cfg,
    db,
    emit,
    drop,
    vitals,
    sendCommand,
    sent,
    writeTerminal,
    cleanup,
    handlers,
    closeHandlers,
    vitalsHandlers,
    know,
  };
}

const said = (writeTerminal: jest.Mock) => writeTerminal.mock.calls.map((c) => String(c[0]));

describe('auto-rescue plugin', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  describe('group rules: a call, from a remembered Shadow player', () => {
    it('rescues the caller at once, with no whois, for "rescue" and for "rescue me"', () => {
      const { emit, sent, know, writeTerminal } = setup();
      know('Archal', 'Shadow');
      emit(CALL('Archal'));
      expect(sent()).toEqual(['rescue Archal']);
      expect(said(writeTerminal)[0]).toContain('Rescuing');
      expect(said(writeTerminal)[0]).toContain('group call');

      jest.advanceTimersByTime(5_000);
      emit(CALL('Archal', 'rescue me'));
      expect(sent()).toEqual(['rescue Archal', 'rescue Archal']);
    });

    it('does not rescue a remembered player from another clan, and says why', () => {
      const { emit, sent, know, writeTerminal } = setup();
      know('Ezrianne', 'Bloodlust');
      emit(CALL('Ezrianne'));
      expect(sent()).toEqual([]);
      expect(said(writeTerminal)[0]).toContain('Ezrianne');
      expect(said(writeTerminal)[0]).toContain('not rescued');
    });

    it('trusts a remembered clan however old it is (a rescue cannot wait for a whois)', () => {
      const { emit, sent, db } = setup();
      db.setPerson('Archal', { name: 'Archal', org: 'Shadow', affiliationCheckedAt: Date.now() - 400 * 24 * 3600 * 1000 });
      emit(CALL('Archal'));
      expect(sent()).toEqual(['rescue Archal']);
    });

    it('ignores tells that only mention rescue, and our own tells', () => {
      const { emit, sent, know } = setup();
      know('Archal', 'Shadow');
      emit(CALL('Archal', 'someone rescue soraea'));
      emit(CALL('Archal', 'rescue?'));
      emit("You tell the group 'rescue'\r\n");
      expect(sent()).toEqual([]);
    });

    it('sends one rescue for a doubled call, then another once the gap has passed', () => {
      const { emit, sent, know } = setup();
      know('Archal', 'Shadow');
      emit(CALL('Archal') + CALL('Archal'));
      expect(sent()).toEqual(['rescue Archal']);
      jest.advanceTimersByTime(2_500);
      emit(CALL('Archal'));
      expect(sent()).toEqual(['rescue Archal', 'rescue Archal']);
    });

    it('reacts inside a chunk with colour codes and a prompt', () => {
      const { emit, sent, know } = setup();
      know('Archal', 'Shadow');
      emit(`\x1b[0mA wolf bites you.\r\nArchal tells the group '\x1b[1;36mrescue me\x1b[0m'\r\n${PROMPT}`);
      expect(sent()).toEqual(['rescue Archal']);
    });

    it('does nothing for a call when "Rescue on a group call" is off', () => {
      const { emit, sent, know } = setup({ respondToCalls: false });
      know('Archal', 'Shadow');
      emit(CALL('Archal'));
      expect(sent()).toEqual([]);
    });

    it('honours edited call phrases', () => {
      const { emit, sent, know } = setup({ callPhrases: 'save me' });
      know('Archal', 'Shadow');
      emit(CALL('Archal', 'rescue'));
      emit(CALL('Archal', 'save me'));
      expect(sent()).toEqual(['rescue Archal']);
    });
  });

  describe('group rules: looking the caller up with whois', () => {
    it('sends one whois for an unknown caller, rescues when the reply says Shadow, and remembers the clan', () => {
      const { emit, sent, db } = setup();
      emit(CALL('Tiberius'));
      expect(sent()).toEqual(['whois Tiberius']);

      emit(SHADOW_WHOIS('Tiberius'));
      expect(sent()).toEqual(['whois Tiberius', 'rescue Tiberius']);
      expect(db.getPerson('Tiberius')).toMatchObject({ org: 'Shadow', level: 51 });
    });

    it('does not rescue when the whois says another clan', () => {
      const { emit, sent, writeTerminal } = setup();
      emit(CALL('Ezrianne'));
      emit(OTHER_WHOIS('Ezrianne'));
      expect(sent()).toEqual(['whois Ezrianne']);
      expect(said(writeTerminal).pop()).toContain('not rescued');
    });

    it('does not send a second whois or rescue while one is waiting for its reply', () => {
      const { emit, sent } = setup();
      emit(CALL('Tiberius'));
      emit(CALL('Tiberius', 'rescue me'));
      expect(sent()).toEqual(['whois Tiberius']);
    });

    it('does not rescue a player the whois cannot find', () => {
      const { emit, sent, writeTerminal } = setup();
      emit(CALL('Tiberius'));
      emit(NOT_FOUND);
      expect(sent()).toEqual(['whois Tiberius']);
      expect(said(writeTerminal).pop()).toContain('could not be looked up');
    });

    it('gives up after the timeout and skips by default', () => {
      const { emit, sent, writeTerminal } = setup();
      emit(CALL('Tiberius'));
      jest.advanceTimersByTime(2_600);
      expect(sent()).toEqual(['whois Tiberius']);
      expect(said(writeTerminal).pop()).toContain('could not be looked up');
    });

    it('rescues anyway on a timeout or a miss when "Rescue anyway" is set', () => {
      const a = setup({ unknownAction: 'rescue' });
      a.emit(CALL('Tiberius'));
      jest.advanceTimersByTime(2_600);
      expect(a.sent()).toEqual(['whois Tiberius', 'rescue Tiberius']);

      const b = setup({ unknownAction: 'rescue' });
      b.emit(CALL('Tiberius'));
      b.emit(NOT_FOUND);
      expect(b.sent()).toEqual(['whois Tiberius', 'rescue Tiberius']);
    });

    it('does not whois the same player again inside the cooldown, and treats them as unknown', () => {
      const { emit, sent, writeTerminal } = setup();
      emit(CALL('Tiberius'));
      jest.advanceTimersByTime(2_600); // timed out
      jest.advanceTimersByTime(5_000);
      emit(CALL('Tiberius'));
      expect(sent()).toEqual(['whois Tiberius']);
      expect(said(writeTerminal).pop()).toContain('affiliation unknown');

      jest.advanceTimersByTime(31_000);
      emit(CALL('Tiberius'));
      expect(sent()).toEqual(['whois Tiberius', 'whois Tiberius']);
    });

    it('with "Rescue anyway", rescues inside the whois cooldown too', () => {
      const { emit, sent } = setup({ unknownAction: 'rescue' });
      emit(CALL('Tiberius'));
      jest.advanceTimersByTime(2_600);
      jest.advanceTimersByTime(5_000);
      emit(CALL('Tiberius'));
      expect(sent()).toEqual(['whois Tiberius', 'rescue Tiberius', 'rescue Tiberius']);
    });

    it('matches the reply to the right player when two lookups are open', () => {
      const { emit, sent } = setup();
      emit(CALL('Tiberius'));
      emit(CALL('Ezrianne'));
      emit(OTHER_WHOIS('Ezrianne'));
      emit(SHADOW_WHOIS('Tiberius'));
      expect(sent()).toEqual(['whois Tiberius', 'whois Ezrianne', 'rescue Tiberius']);
    });

    it('ignores unrelated lines while a whois is open', () => {
      const { emit, sent } = setup();
      emit(CALL('Tiberius'));
      emit('A wolf bites you.\r\n' + PROMPT);
      expect(sent()).toEqual(['whois Tiberius']);
    });

    it('reads the rules again when the reply arrives, so an edit made meanwhile counts', () => {
      const { emit, sent, cfg } = setup();
      emit(CALL('Tiberius'));
      cfg.excludedUsers = 'Tiberius';
      emit(SHADOW_WHOIS('Tiberius'));
      expect(sent()).toEqual(['whois Tiberius']);
    });

    it('does not store an immortal in the People database', () => {
      const { emit, db } = setup();
      emit(CALL('Odin'));
      emit('[52  Human Arm] [ Shadow ] Odin Caine, Keeper of Shadow\r\n');
      expect(db.getPerson('Odin')?.affiliationCheckedAt).toBeUndefined();
    });
  });

  describe('allowed and excluded users', () => {
    it('rescues an always-rescue user of any clan with no whois, and never an excluded Shadow user', () => {
      const { emit, sent, know } = setup({ allowedUsers: 'Archal', excludedUsers: 'Kevyn' });
      know('Kevyn', 'Shadow');
      emit(CALL('Archal'));
      emit(CALL('Kevyn'));
      expect(sent()).toEqual(['rescue Archal']);
    });

    it('with the clan list empty, rescues only allowed users and never sends a whois', () => {
      const { emit, sent } = setup({ allowedAffiliations: '', allowedUsers: 'Archal' });
      emit(CALL('Tiberius'));
      emit(CALL('Archal'));
      expect(sent()).toEqual(['rescue Archal']);
    });
  });

  describe('rescue back', () => {
    it('rescues a Shadow player who rescued us, and ignores an NPC, "Someone" and a rescue of another', () => {
      const { emit, sent, know } = setup({}, ['Kabal']);
      know('Kabal', 'Shadow');
      emit('A raven rescues you!\r\nYan Luo rescues you!\r\nSomeone rescues you!\r\nKabal rescues Archal!\r\n');
      expect(sent()).toEqual([]);
      emit(RESCUED_BY('Kabal'));
      expect(sent()).toEqual(['gr', 'rescue Kabal']);
    });

    it('does not rescue back a player from another clan', () => {
      const { emit, sent, know } = setup({}, ['Amex']);
      know('Amex', 'Bloodlust');
      emit(RESCUED_BY('Amex'));
      expect(sent()).toEqual([]);
    });

    it('waits the cooldown before rescuing the same player back again (no endless ping-pong)', () => {
      const { emit, sent, know } = setup({ rescueBackCooldownSeconds: 10 }, ['Kabal']);
      know('Kabal', 'Shadow');
      emit(RESCUED_BY('Kabal'));
      jest.advanceTimersByTime(5_000);
      emit(RESCUED_BY('Kabal'));
      expect(sent()).toEqual(['gr', 'rescue Kabal']);
      jest.advanceTimersByTime(6_000);
      emit(RESCUED_BY('Kabal'));
      expect(sent()).toEqual(['gr', 'rescue Kabal', 'rescue Kabal']); // the list is still fresh: no second gr
    });

    it('falls back to the default cooldown when the setting is not a number', () => {
      const { emit, sent, know } = setup({ rescueBackCooldownSeconds: 'soon' }, ['Kabal']);
      know('Kabal', 'Shadow');
      emit(RESCUED_BY('Kabal'));
      jest.advanceTimersByTime(5_000);
      emit(RESCUED_BY('Kabal'));
      expect(sent()).toEqual(['gr', 'rescue Kabal']);
    });

    it('does nothing when "Rescue back" is off', () => {
      const { emit, sent, know } = setup({ rescueBack: false }, ['Kabal']);
      know('Kabal', 'Shadow');
      emit(RESCUED_BY('Kabal'));
      expect(sent()).toEqual([]);
    });

    it('does not react to our own "You rescue ..." line', () => {
      const { emit, sent } = setup();
      emit('You rescue Khexisth!\r\n');
      expect(sent()).toEqual([]);
    });
  });

  describe('one specific player', () => {
    it('rescues only that player (case-insensitive) on a call, with no whois and whatever their clan', () => {
      const { emit, sent, know } = setup({ mode: 'target', targetName: 'archal' });
      know('Archal', 'Bloodlust');
      know('Tiberius', 'Shadow');
      emit(CALL('Tiberius'));
      emit(CALL('Archal'));
      expect(sent()).toEqual(['rescue Archal']);
    });

    it('also rescues the target back (when they are in the group), and nobody else', () => {
      const { emit, sent } = setup({ mode: 'target', targetName: 'Archal' }, ['Kabal']);
      emit(RESCUED_BY('Kabal'));
      emit(RESCUED_BY('Archal'));
      expect(sent()).toEqual(['gr', 'rescue Archal']);
    });

    it('says so, and sends nothing, when no player is named', () => {
      const { emit, sent, writeTerminal } = setup({ mode: 'target', targetName: '  ' });
      emit(CALL('Archal'));
      expect(sent()).toEqual([]);
      expect(said(writeTerminal)[0]).toContain('no name is set');
    });
  });

  describe('our own health (GMCP char_data)', () => {
    it('does not rescue below the threshold (30% by default), and says what our health is', () => {
      const { emit, vitals, sent, know, writeTerminal } = setup();
      know('Archal', 'Shadow');
      vitals(400); // 24%
      emit(CALL('Archal'));
      expect(sent()).toEqual([]);
      expect(said(writeTerminal)[0]).toContain('your health is 24%, below 30%');
    });

    it('rescues at the threshold and above it', () => {
      const { emit, vitals, sent, know } = setup();
      know('Archal', 'Shadow');
      vitals(494); // 30%
      emit(CALL('Archal'));
      expect(sent()).toEqual(['rescue Archal']);
    });

    it('uses the threshold from the config, read at the time of the call', () => {
      const { emit, vitals, sent, know, cfg } = setup({ minHpPercent: 50 });
      know('Archal', 'Shadow');
      vitals(700); // 42%
      emit(CALL('Archal'));
      expect(sent()).toEqual([]);

      cfg.minHpPercent = 40;
      jest.advanceTimersByTime(3_000);
      emit(CALL('Archal'));
      expect(sent()).toEqual(['rescue Archal']);
    });

    it('rescues at any health when the threshold is 0', () => {
      const { emit, vitals, sent, know } = setup({ minHpPercent: 0 });
      know('Archal', 'Shadow');
      vitals(10);
      emit(CALL('Archal'));
      expect(sent()).toEqual(['rescue Archal']);
    });

    it('falls back to the default threshold when the setting is not a number', () => {
      const { emit, vitals, sent, know } = setup({ minHpPercent: 'low' });
      know('Archal', 'Shadow');
      vitals(100);
      emit(CALL('Archal'));
      expect(sent()).toEqual([]);
    });

    it('treats negative health as dying', () => {
      const { emit, vitals, sent, know } = setup();
      know('Archal', 'Shadow');
      vitals(-12);
      emit(CALL('Archal'));
      expect(sent()).toEqual([]);
    });

    it('goes ahead while no vitals have arrived yet', () => {
      const { emit, sent, know } = setup();
      know('Archal', 'Shadow');
      emit(CALL('Archal'));
      expect(sent()).toEqual(['rescue Archal']);
    });

    it('follows our health up again: rescues once we have recovered', () => {
      const { emit, vitals, sent, know } = setup();
      know('Archal', 'Shadow');
      vitals(100);
      emit(CALL('Archal'));
      expect(sent()).toEqual([]);
      vitals(1600);
      emit(CALL('Archal'));
      expect(sent()).toEqual(['rescue Archal']);
    });

    it('keeps the last good reading when a packet has no usable hit points', () => {
      const { emit, vitalsHandlers, vitals, sent, know } = setup();
      know('Archal', 'Shadow');
      vitals(100);
      for (const bad of [null, undefined, 'x', {}, { hp: 5 }, { hp: 'a', max_hp: 10 }, { hp: 5, max_hp: 0 }]) {
        vitalsHandlers.forEach((h) => h(bad));
      }
      emit(CALL('Archal'));
      expect(sent()).toEqual([]);
    });

    it('checks health again when a whois reply arrives, not only when the call did', () => {
      const { emit, vitals, sent } = setup();
      emit(CALL('Tiberius'));
      vitals(100);
      emit(SHADOW_WHOIS('Tiberius'));
      expect(sent()).toEqual(['whois Tiberius']);
    });

    it('forgets the reading when the connection drops', () => {
      const { emit, drop, vitals, sent, know } = setup();
      know('Archal', 'Shadow');
      vitals(100);
      drop();
      emit(CALL('Archal'));
      expect(sent()).toEqual(['rescue Archal']);
    });
  });

  describe('being in our group', () => {
    it('does not ask `gr` for a caller: a group tell is from a member', () => {
      const { emit, sent, know } = setup();
      know('Archal', 'Shadow');
      emit(CALL('Archal'));
      expect(sent()).toEqual(['rescue Archal']);
    });

    it('rescues back a group member from a list that is already known, with no `gr`', () => {
      const { emit, sent, know } = setup();
      know('Kabal', 'Shadow');
      emit(GR('Archal', ['Kabal']));
      emit(RESCUED_BY('Kabal'));
      expect(sent()).toEqual(['rescue Kabal']);
    });

    it('does not rescue back a Shadow player the list does not have, and says so', () => {
      const { emit, sent, know, writeTerminal } = setup();
      know('Kabal', 'Shadow');
      emit(GR('Archal', ['Tiberius']));
      emit(RESCUED_BY('Kabal'));
      expect(sent()).toEqual([]);
      expect(said(writeTerminal).pop()).toContain('not in your group');
    });

    it('holds the rescue until `gr` is read, and sends one `gr` for two waiting players', () => {
      const { emit, sent, know } = setup();
      know('Kabal', 'Shadow');
      know('Amex', 'Shadow');
      emit(RESCUED_BY('Kabal') + RESCUED_BY('Amex'));
      expect(sent()).toEqual(['gr']);

      emit(GR('Archal', ['Kabal', 'Amex']));
      expect(sent()).toEqual(['gr', 'rescue Kabal', 'rescue Amex']);
    });

    it('rescues only the waiting player the reply lists', () => {
      const { emit, sent, know } = setup();
      know('Kabal', 'Shadow');
      know('Amex', 'Shadow');
      emit(RESCUED_BY('Kabal') + RESCUED_BY('Amex'));
      emit(GR('Archal', ['Amex']));
      expect(sent()).toEqual(['gr', 'rescue Amex']);
    });

    it('does not rescue when the `gr` reply never comes, and says it could not read the list', () => {
      const { emit, sent, know, writeTerminal } = setup();
      know('Kabal', 'Shadow');
      emit(RESCUED_BY('Kabal'));
      jest.advanceTimersByTime(2_600);
      expect(sent()).toEqual(['gr']);
      expect(said(writeTerminal).pop()).toContain('could not read your group list');

      emit(GR('Archal', ['Kabal'])); // a late reply must not rescue after the give-up
      expect(sent()).toEqual(['gr']);
    });

    it('keeps waiting through an unrelated join, and rescues when the list that has them arrives', () => {
      const { emit, sent, know } = setup();
      know('Kabal', 'Shadow');
      emit(RESCUED_BY('Kabal'));
      emit('Ithelim joins your group.\r\n');
      expect(sent()).toEqual(['gr']);
      emit(GR('Archal', ['Kabal']));
      expect(sent()).toEqual(['gr', 'rescue Kabal']);
    });

    it('takes a join line into account: the player who just joined is in the group', () => {
      const { emit, sent, know } = setup();
      know('Kabal', 'Shadow');
      emit(GR('Archal', []));
      emit("Kabal joins Archal's group.\r\n");
      emit(RESCUED_BY('Kabal'));
      expect(sent()).toEqual(['rescue Kabal']);
    });

    it('reads the list again once it is older than the trust time', () => {
      const { emit, sent, know } = setup({ groupListMaxAgeSeconds: 60 }, ['Kabal']);
      know('Kabal', 'Shadow');
      emit(RESCUED_BY('Kabal'));
      jest.advanceTimersByTime(30_000);
      emit(RESCUED_BY('Kabal'));
      expect(sent()).toEqual(['gr', 'rescue Kabal', 'rescue Kabal']); // still fresh

      jest.advanceTimersByTime(40_000);
      emit(RESCUED_BY('Kabal'));
      expect(sent()).toEqual(['gr', 'rescue Kabal', 'rescue Kabal', 'gr', 'rescue Kabal']);
    });

    it('forgets the list when the connection drops', () => {
      const { emit, drop, sent, know } = setup();
      know('Kabal', 'Shadow');
      emit(GR('Archal', ['Kabal']));
      drop();
      emit(RESCUED_BY('Kabal'));
      expect(sent()).toEqual(['gr']);
    });

    it('rescues without any group check when "Only rescue players in my group" is off', () => {
      const { emit, sent, know } = setup({ requireGroup: false });
      know('Kabal', 'Shadow');
      emit(RESCUED_BY('Kabal'));
      expect(sent()).toEqual(['rescue Kabal']);
    });

    it('checks health again after the `gr` reply, not only when the rescue was wanted', () => {
      const { emit, vitals, sent, know } = setup();
      know('Kabal', 'Shadow');
      emit(RESCUED_BY('Kabal'));
      vitals(100);
      emit(GR('Archal', ['Kabal']));
      expect(sent()).toEqual(['gr']);
    });

    it('does not answer a pending rescue after the plugin is disabled', () => {
      const { emit, cleanup, sent, know } = setup();
      know('Kabal', 'Shadow');
      emit(RESCUED_BY('Kabal'));
      cleanup();
      emit(GR('Archal', ['Kabal']));
      jest.advanceTimersByTime(5_000);
      expect(sent()).toEqual(['gr']);
    });
  });

  describe('a rescue can fail: wait for "You rescue <name>!" and try again', () => {
    const YOU_RESCUE = (n: string) => `You rescue ${n}!\r\n`;

    it('does not retry once the success line arrives, and says it worked', () => {
      const { emit, sent, know, writeTerminal } = setup({ rescueAttempts: 3 });
      know('Archal', 'Shadow');
      emit(CALL('Archal'));
      emit(YOU_RESCUE('Archal'));
      jest.advanceTimersByTime(20_000);
      expect(sent()).toEqual(['rescue Archal']);
      expect(said(writeTerminal).pop()).toContain('Rescued');
    });

    it('sends again after the wait when the success line never comes, up to the number of tries, then gives up', () => {
      const { emit, sent, know, writeTerminal } = setup({ rescueAttempts: 3, rescueRetrySeconds: 3 });
      know('Archal', 'Shadow');
      emit(CALL('Archal'));
      jest.advanceTimersByTime(2_900);
      expect(sent()).toEqual(['rescue Archal']);
      jest.advanceTimersByTime(200);
      expect(sent()).toEqual(['rescue Archal', 'rescue Archal']);
      expect(said(writeTerminal).pop()).toContain('again (try 2 of 3)');

      jest.advanceTimersByTime(3_000);
      expect(sent()).toEqual(['rescue Archal', 'rescue Archal', 'rescue Archal']);
      jest.advanceTimersByTime(3_000);
      expect(sent()).toHaveLength(3);
      expect(said(writeTerminal).pop()).toContain('giving up');
    });

    it('stops retrying once a later try succeeds, and says which try it was', () => {
      const { emit, sent, know, writeTerminal } = setup({ rescueAttempts: 3 });
      know('Archal', 'Shadow');
      emit(CALL('Archal'));
      jest.advanceTimersByTime(3_100);
      emit(YOU_RESCUE('Archal'));
      jest.advanceTimersByTime(20_000);
      expect(sent()).toEqual(['rescue Archal', 'rescue Archal']);
      expect(said(writeTerminal).pop()).toContain('Rescued {W' + 'Archal{x on try 2');
    });

    it('with one try, never sends again', () => {
      const { emit, sent, know } = setup({ rescueAttempts: 1 });
      know('Archal', 'Shadow');
      emit(CALL('Archal'));
      jest.advanceTimersByTime(20_000);
      expect(sent()).toEqual(['rescue Archal']);
    });

    it('waits the configured time before a retry', () => {
      const { emit, sent, know } = setup({ rescueAttempts: 2, rescueRetrySeconds: 8 });
      know('Archal', 'Shadow');
      emit(CALL('Archal'));
      jest.advanceTimersByTime(7_900);
      expect(sent()).toEqual(['rescue Archal']);
      jest.advanceTimersByTime(200);
      expect(sent()).toEqual(['rescue Archal', 'rescue Archal']);
    });

    it('does not retry when we have become too hurt meanwhile, and says so', () => {
      const { emit, vitals, sent, know, writeTerminal } = setup({ rescueAttempts: 3 });
      know('Archal', 'Shadow');
      vitals(1600);
      emit(CALL('Archal'));
      vitals(200);
      jest.advanceTimersByTime(3_100);
      expect(sent()).toEqual(['rescue Archal']);
      expect(said(writeTerminal).pop()).toContain('your health is 12%');
    });

    it('does not retry for a player who has left our group meanwhile', () => {
      const { emit, sent, know, writeTerminal } = setup({ rescueAttempts: 3 });
      know('Kabal', 'Shadow');
      emit(GR('Archal', ['Kabal']));
      emit(RESCUED_BY('Kabal'));
      emit(GR('Archal', [])); // a fresh list without Kabal
      jest.advanceTimersByTime(3_100);
      expect(sent()).toEqual(['rescue Kabal']);
      expect(said(writeTerminal).pop()).toContain('not in your group');
    });

    it('a new call from the same player starts the rescue again at once, with a fresh count', () => {
      const { emit, sent, know } = setup({ rescueAttempts: 2 });
      know('Archal', 'Shadow');
      emit(CALL('Archal'));
      jest.advanceTimersByTime(2_100);
      emit(CALL('Archal')); // the call gap has passed, the first send is still unconfirmed
      expect(sent()).toEqual(['rescue Archal', 'rescue Archal']);
      jest.advanceTimersByTime(2_900); // the first timer was replaced: no retry from it
      expect(sent()).toHaveLength(2);
      jest.advanceTimersByTime(300); // the second send's own retry
      expect(sent()).toHaveLength(3);
    });

    it('ignores a "You rescue" for someone we were not rescuing, and one we rescued by hand', () => {
      const { emit, sent, know, writeTerminal } = setup({ rescueAttempts: 2 });
      know('Archal', 'Shadow');
      emit(CALL('Archal'));
      emit(YOU_RESCUE('Khexisth'));
      expect(said(writeTerminal).filter((l) => l.includes('Rescued'))).toEqual([]);
      jest.advanceTimersByTime(3_100);
      expect(sent()).toEqual(['rescue Archal', 'rescue Archal']);

      emit(YOU_RESCUE('Tiberius')); // not ours at all
      expect(sent()).toHaveLength(2);
    });

    it('matches the success line to the right player when two are waiting', () => {
      const { emit, sent, know } = setup({ rescueAttempts: 2 });
      know('Archal', 'Shadow');
      know('Tiberius', 'Shadow');
      emit(CALL('Archal') + CALL('Tiberius'));
      emit(YOU_RESCUE('Tiberius'));
      jest.advanceTimersByTime(3_100);
      expect(sent()).toEqual(['rescue Archal', 'rescue Tiberius', 'rescue Archal']);
    });

    it('falls back to the default tries when the setting is not a number', () => {
      const { emit, sent, know } = setup({ rescueAttempts: 'many', rescueRetrySeconds: 'soon' });
      know('Archal', 'Shadow');
      emit(CALL('Archal'));
      jest.advanceTimersByTime(30_000);
      expect(sent()).toHaveLength(3);
    });

    it('stops retrying when the connection drops', () => {
      const { emit, drop, sent, know } = setup({ rescueAttempts: 3 });
      know('Archal', 'Shadow');
      emit(CALL('Archal'));
      drop();
      jest.advanceTimersByTime(20_000);
      expect(sent()).toEqual(['rescue Archal']);
    });

    it('stops retrying when the plugin is disabled', () => {
      const { emit, cleanup, sent, know } = setup({ rescueAttempts: 3 });
      know('Archal', 'Shadow');
      emit(CALL('Archal'));
      cleanup();
      jest.advanceTimersByTime(20_000);
      expect(sent()).toEqual(['rescue Archal']);
    });

    it('a retry that finds the group list too old asks `gr` and finishes the retry from the reply', () => {
      const { emit, sent, know } = setup(
        { rescueAttempts: 2, rescueRetrySeconds: 8, groupListMaxAgeSeconds: 5 },
        ['Kabal'],
      );
      know('Kabal', 'Shadow');
      emit(RESCUED_BY('Kabal')); // gr, then rescue
      expect(sent()).toEqual(['gr', 'rescue Kabal']);
      jest.advanceTimersByTime(8_100); // the retry is due and the list is now older than 5s
      expect(sent()).toEqual(['gr', 'rescue Kabal', 'gr', 'rescue Kabal']);
    });
  });

  describe('quiet, bad input, and teardown', () => {
    it('prints nothing when announce is off, but still rescues', () => {
      const { emit, sent, know, writeTerminal } = setup({ announce: false });
      know('Archal', 'Shadow');
      emit(CALL('Archal'));
      expect(sent()).toEqual(['rescue Archal']);
      expect(writeTerminal).not.toHaveBeenCalled();
    });

    it('survives empty and malformed payloads', () => {
      const { emit, sent } = setup();
      expect(() => {
        emit('');
        emit(null);
        emit(undefined);
      }).not.toThrow();
      expect(sent()).toEqual([]);
    });

    it('a dropped connection forgets an open whois, so its timeout rescues no one after a reconnect', () => {
      const { emit, drop, sent } = setup({ unknownAction: 'rescue' });
      emit(CALL('Tiberius'));
      drop();
      jest.advanceTimersByTime(10_000);
      expect(sent()).toEqual(['whois Tiberius']);
    });

    it('stops listening once disabled', () => {
      const { emit, sent, know, cleanup, handlers, closeHandlers, vitalsHandlers } = setup();
      know('Archal', 'Shadow');
      cleanup();
      expect(handlers.size).toBe(0);
      expect(closeHandlers.size).toBe(0);
      expect(vitalsHandlers.size).toBe(0);
      emit(CALL('Archal'));
      expect(sent()).toEqual([]);
    });
  });

  describe('manifest', () => {
    it('defaults to Shadow only, with group rules, and every field has a default', () => {
      const { plugin } = setup();
      const defaults = plugin.configSchema!.defaults as Record<string, unknown>;
      expect(plugin.manifest.id).toBe('auto-rescue');
      expect(defaults).toMatchObject({
        mode: 'rules',
        allowedAffiliations: 'Shadow',
        unknownAction: 'skip',
        minHpPercent: 30,
        requireGroup: true,
      });
      for (const field of plugin.configSchema!.fields) expect(defaults).toHaveProperty(field.key);
    });
  });
});
