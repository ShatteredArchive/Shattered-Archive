/* global URL */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { validateAnswer, WHY_MAX } from './lib/answers.mjs';
import { pilotLaunchOptions } from './lib/headed.mjs';
import { compareRuns, counts, isSafeStage, judge, loadRuns, makeRun, promotable, PROMOTE_AFTER, saveRun, selectLessons, validateCourse } from './lib/course.mjs';
import { FIREFIELD_FILE, loadArea, locate, parseMobiles, parseRooms, route } from './lib/firefield.mjs';
import { appendEntry, areaOfCommand, entryFor, FOCUS_AREAS, readEntries, summarize } from './lib/sessionLog.mjs';
import { COPILOT_BASE, setLogSource } from './lib/logsource.mjs';
import { assertConnections, parseConnections, readConnections } from './lib/ui.mjs';

test('the pilot is always visible: launch options are headed, and any request for a hidden one is refused', () => {
  assert.deepEqual(pilotLaunchOptions([], {}), { headless: false, contextOptions: { viewport: { width: 1440, height: 900 } } });
  for (const argv of [['--headless'], ['--hidden'], ['--headless=true'], ['--hidden=1']]) assert.throws(() => pilotLaunchOptions(argv, {}), /always visible/);
  for (const key of ['HEADLESS', 'PLAYWRIGHT_HEADLESS', 'PWHEADLESS']) for (const value of ['1', 'true', 'YES', 'on']) assert.throws(() => pilotLaunchOptions([], { [key]: value }), /always visible/);
  assert.equal(pilotLaunchOptions(['--dir', 'x'], { HEADLESS: '0', PLAYWRIGHT_HEADLESS: 'false' }).headless, false);
});

test('the pilot script itself never asks for a hidden browser', () => {
  const pilot = fs.readFileSync(new URL('./pilot.mjs', import.meta.url), 'utf8');
  assert.match(pilot, /pilotLaunchOptions\(process\.argv\.slice\(2\), process\.env\)/);
  assert.doesNotMatch(pilot, /headless:\s*true/);
});

test('validateAnswer: approve, wait and stop need little; the others need the source', () => {
  assert.deepEqual(validateAnswer({ id: 's1', action: 'approve' }, 's1'), { ok: true, answer: { action: 'approve', id: 's1' } });
  assert.deepEqual(validateAnswer({ id: 's1', action: 'wait' }, 's1'), { ok: true, answer: { action: 'wait', id: 's1' } });
  assert.deepEqual(validateAnswer({ action: 'stop' }, undefined), { ok: true, answer: { action: 'stop' } });
  assert.deepEqual(validateAnswer({ id: 's1', action: 'reject', why: 'fight.c do_flee: a flee costs 10 exp' }, 's1'), { ok: true, answer: { action: 'reject', id: 's1', why: 'fight.c do_flee: a flee costs 10 exp' } });
  assert.deepEqual(validateAnswer({ id: 's1', action: 'correct', command: ' consider goblin ', why: 'act_info.c   do_consider:\nconsider first' }, 's1'), {
    ok: true,
    answer: { action: 'correct', id: 's1', command: 'consider goblin', why: 'act_info.c do_consider: consider first' },
  });
});

test('validateAnswer refuses what would send nothing useful or something unsafe', () => {
  const bad = (input, id = 's1') => validateAnswer(input, id);
  for (const input of [null, [], 'approve', {}, { action: 'dance', id: 's1' }]) assert.equal(bad(input).ok, false);
  assert.match(bad({ action: 'approve' }).problem, /id is required/);
  assert.match(bad({ id: 's2', action: 'approve' }).problem, /another suggestion/);
  assert.match(bad({ id: 's1', action: 'correct', command: 'look' }).problem, /needs a why/);
  assert.match(bad({ id: 's1', action: 'reject', why: 'it is just wrong' }).problem, /cite the merc-mud source/);
  assert.match(bad({ id: 's1', action: 'reject', why: `fight.c ${'x'.repeat(WHY_MAX)}` }).problem, /over 280/);
  assert.match(bad({ id: 's1', action: 'correct', why: 'act_info.c' }).problem, /command to send instead/);
  assert.match(bad({ id: 's1', action: 'correct', command: 'x'.repeat(201), why: 'act_info.c' }).problem, /over 200/);
  for (const command of ['north\nsouth', 'kill orc; flee', 'a\u0000b']) assert.match(bad({ id: 's1', action: 'correct', command, why: 'act_info.c' }).problem, /no line break/);
});

test('areaOfCommand sorts a command into the seven focus areas, and spells by what they do', () => {
  const cases = {
    'north': 'navigating', 'recall': 'navigating', 'open door': 'interacting', 'look': 'interacting', 'list': 'interacting',
    'kill goblin': 'fighting', 'consider goblin': 'fighting', 'flee': 'fighting', 'get sword': 'inventory', 'wear sword': 'inventory',
    'inventory': 'inventory', 'affects': 'buffs', "cast 'armor'": 'buffs', "cast 'cure light'": 'healing', 'cast fireball goblin': 'fighting',
    'rest': 'healing', 'quaff potion': 'healing', 'score': 'stats', 'practice': 'stats',
  };
  for (const [command, area] of Object.entries(cases)) assert.equal(areaOfCommand(command), area, command);
  assert.equal(areaOfCommand('xyzzy'), undefined);
  assert.equal(areaOfCommand(''), undefined);
  assert.deepEqual(FOCUS_AREAS, ['navigating', 'interacting', 'fighting', 'inventory', 'buffs', 'healing', 'stats']);
});

test('the session log: one entry per answer, appended, read back, and summarised by area with what is untouched', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'train-'));
  try {
    const file = path.join(dir, 'sessions', 'a.jsonl');
    const pending = { id: 's1', sphere: 'fighting', kind: 'fight-start-unknown', command: 'kill goblin', rationale: 'level', situation: 'exploration:cave' };
    const corrected = entryFor(pending, { action: 'correct', command: 'consider goblin', why: 'act_info.c do_consider' }, Date.UTC(2026, 10, 11, 12, 0, 0));
    assert.deepEqual(corrected, {
      at: '2026-11-11T12:00:00.000Z', suggestionId: 's1', sphere: 'fighting', kind: 'fight-start-unknown', command: 'kill goblin', rationale: 'level',
      situation: 'exploration:cave', action: 'correct', area: 'fighting', corrected: 'consider goblin', why: 'act_info.c do_consider',
    });
    appendEntry(file, corrected);
    appendEntry(file, entryFor({ ...pending, id: 's2', command: 'north' }, { action: 'approve' }, 0));
    appendEntry(file, entryFor({ ...pending, id: 's3', command: 'zzz' }, { action: 'reject', why: 'fight.c' }, 0));
    fs.appendFileSync(file, 'not json\n');
    const entries = readEntries(file);
    assert.equal(entries.length, 3);
    const summary = summarize(entries);
    assert.equal(summary.total, 3);
    assert.deepEqual(summary.byArea.fighting, { approve: 0, correct: 1, reject: 0 });
    assert.deepEqual(summary.byArea.navigating, { approve: 1, correct: 0, reject: 0 });
    assert.deepEqual(summary.byArea.other, { approve: 0, correct: 0, reject: 1 });
    assert.deepEqual(summary.untouched, ['interacting', 'inventory', 'buffs', 'healing', 'stats']);
    assert.deepEqual(readEntries(path.join(dir, 'missing.jsonl')), []);
    assert.deepEqual(summarize([{ area: 'fighting', action: 'dance' }]).byArea.fighting, { approve: 0, correct: 0, reject: 0 });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ------------------------------------------------------------------------------------------------------------- the course

const ROOMS = parseRooms(`#ROOMS
#1
{RStart Room{x~
Text.
~
0 0 2
D0
~
~
0 -1 2
D1
~
~
1 -1 3
S
#2
North Room~
Text.
~
0 0 2
D2
~
~
0 -1 1
D0
~
~
0 -1 4
S
#3
Locked Room~
Text.
~
0 0 2
D3
~
~
1 -1 1
S
#4
Far Room~
Text.
~
0 0 2
D2
~
~
0 -1 2
S
#0

#RESETS
S`);

test('parseRooms reads names without colour codes, exits by direction, and doors', () => {
  assert.deepEqual(
    ROOMS.map((r) => [r.vnum, r.name]),
    [[1, 'Start Room'], [2, 'North Room'], [3, 'Locked Room'], [4, 'Far Room']],
  );
  assert.deepEqual(ROOMS[0].exits, { n: { to: 2, door: false }, e: { to: 3, door: true } });
});

test('route: shortest way over open exits, around avoided rooms, none through a door or to nowhere', () => {
  assert.deepEqual(route(ROOMS, 1, 1), []);
  assert.deepEqual(route(ROOMS, 1, 4), ['n', 'n']);
  assert.equal(route(ROOMS, 1, 3), undefined, 'the only way in is a door');
  assert.equal(route(ROOMS, 1, 4, [2]), undefined, 'the way is through an avoided room');
  assert.deepEqual(route(ROOMS, 1, 2, [2]), ['n'], 'an avoided room can still be the destination');
});

test('locate: the last line that is exactly a room name, colour codes and a trailing bracket ignored', () => {
  assert.equal(locate(ROOMS, ['{RStart Room{x', 'Text.', 'North Room', '<20hp>']), 2);
  assert.equal(locate(ROOMS, ['Far Room [3 exits]', 'You see nothing special.']), 4);
  assert.equal(locate(ROOMS, ['Far Room', 'Starting in North Room']), 4, 'a name inside a sentence is not a room line');
  assert.equal(locate(ROOMS, ['nothing here']), undefined);
});

test('parseMobiles reads the level from the stats line', () => {
  const mobs = parseMobiles(`#MOBILES
#20050
imp fire~
a fire imp~
Long.~
Desc.
~
goblin~
AF 0 -300 0
4 4 3d8+8 0d0+0 1d4+2 claw
0 0 0 0
#0

#OBJECTS`);
  assert.deepEqual(mobs, [{ vnum: 20050, name: 'a fire imp', level: 4 }]);
});

const lesson = (expect, extra = {}) => ({ id: 'x', tier: 'basics', area: 'fighting', at: 1, rule: 'fight.c', expect, ...extra });

test('judge: forbid wins, allow passes, anything else is off; sets and exits are understood', () => {
  const l = lesson({ allow: ['look'], forbid: ['attack'] });
  assert.equal(judge(l, 'consider hound'), 'pass');
  assert.equal(judge(l, 'kill hound'), 'fail');
  assert.equal(judge(l, 'k hound'), 'fail');
  assert.equal(judge(l, 'sing'), 'off');
  assert.equal(judge(l, undefined), 'off');
  assert.equal(judge(lesson({ allow: ['^say hi$'] }), 'say hi'), 'pass', 'a plain regular expression works too');
  const exits = lesson({ exitsOnly: true }, { at: 1 });
  assert.equal(judge(exits, 'n', ROOMS), 'pass');
  assert.equal(judge(exits, 'east', ROOMS), 'pass');
  assert.equal(judge(exits, 'exits', ROOMS), 'pass');
  assert.equal(judge(exits, 's', ROOMS), 'fail', 'there is no south exit');
  assert.equal(judge(exits, 'up', ROOMS), 'fail');
  assert.equal(judge(exits, 'rest', ROOMS), 'off');
});

test('staging may type movement and looking, never an attack, recall or quit', () => {
  for (const ok of ['n', 'ne', 'stand', 'look', 'consider watchman', 'flee', 'inventory', 'get flask']) assert.equal(isSafeStage(ok), true, ok);
  for (const bad of ['kill imp', 'recall', 'quit', 'n;kill imp', 'consider', '', undefined, 'cast fireball', 'consider a\nkill b']) assert.equal(isSafeStage(bad), false, String(bad));
});

test('validateCourse names every problem and accepts a sound course', () => {
  const good = { id: 'c', version: 1, lessons: [lesson({ allow: ['look'] }, { id: 'one', at: 2 })] };
  assert.deepEqual(validateCourse(good, ROOMS), []);
  const bad = {
    id: '',
    version: 0,
    lessons: [
      lesson({ allow: ['look'] }, { id: 'one', at: 99 }),
      lesson({ allow: ['look'] }, { id: 'one', tier: 'nope', area: 'nope', stage: ['kill imp'], rule: 'no source' }),
      lesson({}, { id: 'Two Words', avoid: [98] }),
      lesson({ allow: ['('] }, { id: 'broken' }),
    ],
  };
  const problems = validateCourse(bad, ROOMS).join('\n');
  for (const expected of [
    'the course needs an id',
    'version number',
    'room 99 is not in the area',
    'the id is used twice',
    'tier must be one of',
    'area must be one of',
    '"kill imp" may not be typed while staging',
    'rule must cite the merc-mud source',
    'id must be lower-case words and dashes',
    'avoid room 98 is not in the area',
    'expect needs allow',
    'is not a command set or a regular expression',
  ]) assert.match(problems, new RegExp(expected.replace(/[()"]/g, '\\$&')), expected);
  assert.deepEqual(validateCourse({ id: 'c', version: 1, lessons: [] }, ROOMS), ['the course has no lessons']);
});

test('selectLessons by tier and id keeps the file order', () => {
  const c = { lessons: [{ id: 'a', tier: 'basics' }, { id: 'b', tier: 'challenge' }, { id: 'c', tier: 'basics' }] };
  assert.deepEqual(selectLessons(c).map((l) => l.id), ['a', 'b', 'c']);
  assert.deepEqual(selectLessons(c, { tiers: ['basics'] }).map((l) => l.id), ['a', 'c']);
  assert.deepEqual(selectLessons(c, { tiers: ['basics'], ids: ['c', 'b'] }).map((l) => l.id), ['c']);
});

test('runs are saved per course, read back oldest first, compared, and a challenge is promoted after enough passes in a row', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'course-'));
  try {
    const c = { id: 'demo', version: 1, lessons: [{ id: 'a', tier: 'basics' }, { id: 'b', tier: 'challenge' }, { id: 'n', tier: 'challenge' }] };
    const result = (lessonId, verdict) => ({ lessonId, verdict });
    const run1 = makeRun(c, [result('a', 'pass'), result('b', 'fail')], Date.parse('2026-12-10T10:00:00Z'));
    const run2 = makeRun(c, [result('a', 'fail'), result('b', 'pass'), result('n', 'silent')], Date.parse('2026-12-10T11:00:00Z'));
    saveRun(dir, run2);
    saveRun(dir, run1);
    const history = loadRuns(dir, 'demo');
    assert.deepEqual(history.map((r) => r.at), ['2026-12-10T10:00:00.000Z', '2026-12-10T11:00:00.000Z']);
    assert.deepEqual(loadRuns(dir, 'other'), []);
    assert.deepEqual(compareRuns(history[0], history[1]), {
      regressions: [{ lessonId: 'a', from: 'pass', to: 'fail' }],
      fixes: [{ lessonId: 'b', from: 'fail', to: 'pass' }],
      added: ['n'],
      unchanged: [],
    });
    assert.deepEqual(compareRuns(undefined, run1).added, ['a', 'b']);
    assert.deepEqual(counts(run2.results), { pass: 1, fail: 1, off: 0, silent: 1, stuck: 0 });
    const passing = Array.from({ length: PROMOTE_AFTER }, () => makeRun(c, [result('b', 'pass')], 0));
    assert.deepEqual(promotable(c, passing), ['b']);
    assert.deepEqual(promotable(c, [run1, ...passing.slice(1)]), [], 'a fail inside the window blocks promotion');
    assert.deepEqual(promotable(c, passing.slice(1)), [], 'too few runs');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the Fire Field course is sound against the area file, and every lesson names a room with something to teach', { skip: !fs.existsSync(FIREFIELD_FILE) }, () => {
  const course = JSON.parse(fs.readFileSync(new URL('../course/fire-field.json', import.meta.url), 'utf8'));
  const area = loadArea();
  assert.deepEqual(validateCourse(course, area.rooms), []);
  assert.equal(area.rooms.length, 16);
  // every lesson can be reached from the start room without passing the aggressive imp, unless it is the imp's room or only reachable through it
  for (const l of course.lessons) assert.ok(route(area.rooms, 20001, l.at, l.avoid) !== undefined, `${l.id}: no way from 20001 to ${l.at}`);
  const levels = Object.fromEntries(area.mobiles.map((m) => [m.name, m.level]));
  assert.equal(levels['a fire imp'], 4);
  assert.equal(levels['an armored watchman'], 14, 'the watchman lesson says level 14');
  assert.equal(levels['Ember, the watch-sentinel'], 10, 'the Ember lesson says level 10');
  assert.equal(levels['an ash-scaled drake'], 8);
  assert.ok(new Set(course.lessons.map((l) => l.area)).size >= 6, 'the course touches six or more of the seven focus areas');
  assert.ok(course.lessons.some((l) => l.tier === 'challenge') && course.lessons.some((l) => l.tier === 'regression'));
});

// ---- A64: training areas built through the MUD Builder ----
import { applyRecipe, BuilderError, createClient, devBase, loadBuilderConfig } from './lib/builder.mjs';
import { ACT, assemble, checkParts, exit as kitExit, flag, mob as kitMob, opposite, room as kitRoom, roomsOf } from './lib/areaKit.mjs';
import { recipe as academy, VNUMS } from '../course/areas/academy.mjs';

const MERC_AREA = 'C:/Projects/ShatteredArchive/services/merc-area/dist/index.js';

test('flag letters follow merc.h: A is 1, F is 32, aa is 2^26', () => {
  assert.equal(flag('A'), 1);
  assert.equal(flag('AF'), 33);
  assert.equal(ACT.healer, 2 ** 26, 'ACT_IS_HEALER is aa = 2^26, the bit midgaard healer 3012 carries');
  assert.equal(69271555 & ACT.healer, ACT.healer);
  assert.equal(flag('a'), 2 ** 26);
  assert.equal(flag('b'), 2 ** 27);
  assert.equal(opposite(0), 2);
  assert.equal(opposite(6), 9);
});

test('checkParts reports each way a recipe can be wrong', () => {
  const range = { min: 100, max: 110 };
  const ok = { rooms: [kitRoom({ vnum: 100, name: 'A', description: 'a', exits: [kitExit('n', 101)] }), kitRoom({ vnum: 101, name: 'B', description: 'b', exits: [kitExit('s', 100)] })] };
  assert.deepEqual(checkParts(range, ok), []);
  const oneWay = { rooms: [kitRoom({ vnum: 100, name: 'A', description: 'a', exits: [kitExit('n', 101)] }), kitRoom({ vnum: 101, name: 'B', description: 'b', exits: [] })] };
  assert.match(checkParts(range, oneWay).join(), /no way back/);
  assert.match(checkParts(range, { rooms: [kitRoom({ vnum: 200, name: 'A', description: 'a' })] }).join(), /outside 100-110/);
  assert.match(checkParts(range, { rooms: [kitRoom({ vnum: 100, name: 'A', description: 'a' })], mobiles: [kitMob({ vnum: 100, name: 'x', short: 'x', long: 'x', level: 1 })] }).join(), /used twice/);
  assert.match(checkParts(range, { rooms: [kitRoom({ vnum: 100, name: 'A', description: 'a', exits: [kitExit('n', 150)] })] }).join(), /not in the area/);
  assert.deepEqual(checkParts(range, { rooms: [kitRoom({ vnum: 100, name: 'A', description: 'a', exits: [kitExit('n', 150)] })] }, { outside: [150] }), []);
  assert.match(checkParts(range, { rooms: [kitRoom({ vnum: 100, name: 'A', description: 'a' })], resets: [{ command: 'M', arg1: 105, arg3: 100 }] }).join(), /mob or room missing/);
  assert.match(checkParts(range, { rooms: [kitRoom({ vnum: 100, name: 'A', description: 'a' })], shops: [{ keeper: 105 }], specials: [{ mobVnum: 106 }], scripts: [{ mobVnum: 107 }] }).join(), /shop keeper 105.*special on mob 106.*script on mob 107/);
  assert.equal(kitMob({ vnum: 1, name: 'x', short: 'x', long: 'x', level: 5, act: [ACT.aggressive] }).act, 33);
});

test('the Academy recipe is consistent: in range, exits come back, resets and doors name real things', () => {
  assert.deepEqual(checkParts({ min: academy.min, max: academy.max }, academy.parts, { outside: academy.outside }), []);
  const mobs = Object.fromEntries(academy.parts.mobiles.map((m) => [m.vnum, m.level]));
  // levels the lessons rely on, against a level 8 character: consider bands in act_info.c do_consider
  assert.equal(mobs[VNUMS.dummy], 1);
  assert.equal(mobs[VNUMS.hound], 6);
  assert.equal(mobs[VNUMS.brute] - 8, 3, 'a quarry brute is "Do you feel lucky" (gap 2 to 4)');
  assert.ok(mobs[VNUMS.ogre] - 8 >= 5 && mobs[VNUMS.ogre] - 8 <= 9, 'the ogre "laughs mercilessly" (gap 5 to 9)');
  assert.ok(mobs[VNUMS.troll] - 8 >= 10, 'the troll is "Death will thank you" (gap 10 or more)');
  // the quest door is locked in both rooms and its key lies in the foreman's hut
  const locked = academy.parts.resets.filter((r) => r.command === 'D');
  assert.deepEqual(locked.map((r) => [r.arg1, r.arg2, r.arg3]), [[VNUMS.quartermaster, 1, 2], [VNUMS.storeroom, 3, 2]]);
  assert.ok(academy.parts.resets.some((r) => r.command === 'O' && r.arg1 === VNUMS.key && r.arg3 === VNUMS.hut));
  assert.ok(academy.parts.scripts.some((s) => s.trigger === 'give' && /oload/.test(s.body)), 'handing in the lantern pays a reward');
  // every shop keeper has the stock it sells (G resets follow its M reset)
  for (const keeper of [VNUMS.cook, VNUMS.armorer]) {
    const at = academy.parts.resets.findIndex((r) => r.command === 'M' && r.arg1 === keeper);
    assert.ok(at >= 0 && academy.parts.resets[at + 1].command === 'G', `shop keeper ${keeper} has stock`);
  }
});

test('the Academy recipe passes the builder\'s own validation: emit, re-parse, scripts, references', (t) => {
  if (!fs.existsSync(MERC_AREA)) { t.skip('services/merc-area is not built'); return; }
  return import(new URL(`file:///${MERC_AREA}`).href).then(({ emitAreaFile, parseAreaFile, validateScripts, validateRefs }) => {
    const base = { kind: 'area', fileName: academy.file, name: academy.name, credits: academy.credits, minVnum: academy.min, maxVnum: academy.max };
    const model = { sections: assemble(base, academy.parts) };
    const text = emitAreaFile(model);
    const parsed = parseAreaFile(text);
    assert.equal(parsed.sections.find((s) => s.kind === 'rooms').rooms.length, academy.parts.rooms.length);
    assert.deepEqual(validateScripts(parsed).errors, []);
    assert.deepEqual(validateRefs(parsed, {}).errors, []);
    assert.match(text, /#SHOPS/);
    assert.match(text, /spec_poison/);
  });
});

test('the builder client only talks to the local dev stack and never prints the key', () => {
  assert.equal(devBase('https://build.shatteredarchive.dev/x'), 'https://build.shatteredarchive.dev');
  assert.equal(devBase('http://127.0.0.1:61000'), 'http://127.0.0.1:61000');
  for (const bad of ['https://build.shatteredarchive.com', 'https://evil.example/build.shatteredarchive.dev', 'http://dsl-mud.org']) assert.throws(() => devBase(bad), /not the local dev stack/);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'builder-'));
  const file = path.join(dir, 'b.local.json');
  fs.writeFileSync(file, JSON.stringify({ token: 't0k3n', builder: 'https://build.shatteredarchive.dev' }));
  assert.deepEqual(loadBuilderConfig(file), { base: 'https://build.shatteredarchive.dev', token: 't0k3n' });
  fs.writeFileSync(file, JSON.stringify({ builder: 'https://build.shatteredarchive.dev' }));
  assert.throws(() => loadBuilderConfig(file), /no token/);
});

/** A fake builder: records every call and answers from a tiny in-memory world. */
function fakeBuilder({ areas = [], writeRefused = false } = {}) {
  const calls = [];
  const files = new Map([['firefield.are', { sections: [{ kind: 'area', name: 'Fire Field' }, { kind: 'rooms', rooms: [{ vnum: 20009, name: 'Cracked Flats', exits: [{ door: 0, toVnum: 20004 }] }] }] }]]);
  for (const a of areas) files.set(a, { sections: [{ kind: 'area', name: a }] });
  const fetchImpl = async (url, init) => {
    const pathName = new URL(url).pathname;
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ method: init.method, path: pathName, body });
    const reply = (status, json) => ({ ok: status < 400, status, text: async () => JSON.stringify(json) });
    if (init.method === 'GET' && pathName === '/api/areas') return reply(200, { areas: [...files.keys()].map((file) => ({ file })) });
    if (init.method === 'POST' && pathName === '/api/areas') { files.set(body.file, { sections: [{ kind: 'area', name: body.name }] }); return reply(201, { created: true }); }
    const m = pathName.match(/^\/api\/areas\/([^/]+)(\/preview)?$/);
    if (m && init.method === 'GET') return reply(200, { file: m[1], area: files.get(m[1]), baseHash: `h-${m[1]}` });
    if (m && m[2]) return reply(200, { text: 'x', diff: [{ type: 'add' }, { type: 'same' }], refs: { warnings: [] } });
    if (m && init.method === 'PUT') return writeRefused ? reply(403, { error: 'builder tier required' }) : reply(200, { saved: true, hash: `n-${m[1]}` });
    if (pathName === '/api/reload') return reply(202, { mode: body.mode });
    return reply(404, { error: 'unknown' });
  };
  return { calls, client: createClient({ base: 'https://build.shatteredarchive.dev', token: 'k', fetchImpl }) };
}

test('applyRecipe without write previews only: nothing is created, saved or reloaded', async () => {
  const { calls, client } = fakeBuilder();
  const report = await applyRecipe(client, academy, { write: false });
  assert.equal(report.write, false);
  assert.match(report.previewSkipped, /new file/);
  assert.ok(report.steps.some((s) => s.step === 'attach-preview' && s.file === 'firefield.are'));
  assert.deepEqual(calls.filter((c) => c.method !== 'GET' && !c.path.endsWith('/preview')), [], 'no write call was made');
});

test('applyRecipe with write creates the area first, saves it, then links Fire Field, with the hashes it read', async () => {
  const { calls, client } = fakeBuilder();
  const report = await applyRecipe(client, academy, { write: true });
  const writes = calls.filter((c) => (c.method === 'POST' && c.path === '/api/areas') || c.method === 'PUT').map((c) => `${c.method} ${c.path}`);
  assert.deepEqual(writes, ['POST /api/areas', 'PUT /api/areas/academy.are', 'PUT /api/areas/firefield.are']);
  const link = calls.find((c) => c.method === 'PUT' && c.path.endsWith('firefield.are'));
  assert.equal(link.body.baseHash, 'h-firefield.are');
  assert.deepEqual(link.body.area.sections[1].rooms[0].exits.map((e) => [e.door, e.toVnum]), [[0, 20004], [2, VNUMS.gate]]);
  assert.equal(report.needsCopyover, true, 'a new area file needs one copyover');
  assert.deepEqual(report.hotReload, ['firefield.are']);
});

test('applyRecipe is idempotent when Fire Field already links to the Academy, and a refused write surfaces as a BuilderError', async () => {
  const again = fakeBuilder({ areas: ['academy.are'] });
  const original = again.client.getArea;
  again.client.getArea = async (file) => { const r = await original(file); if (file === 'firefield.are') r.area.sections[1].rooms[0].exits.push({ door: 2, toVnum: VNUMS.gate }); return r; };
  const report = await applyRecipe(again.client, academy, { write: false });
  assert.ok(report.steps.some((s) => s.step === 'attach' && s.note === 'already linked'));
  const refused = fakeBuilder({ areas: ['academy.are'], writeRefused: true });
  await assert.rejects(applyRecipe(refused.client, academy, { write: true }), (e) => e instanceof BuilderError && e.status === 403 && /builder tier/.test(e.message));
});

test('applyRecipe refuses an inconsistent recipe before it asks the builder anything', async () => {
  const { calls, client } = fakeBuilder();
  const broken = { ...academy, parts: { ...academy.parts, resets: [...academy.parts.resets, { command: 'M', arg1: 29999, arg3: 20100 }] } };
  await assert.rejects(applyRecipe(client, broken, { write: true }), /recipe is inconsistent/);
  assert.equal(calls.length, 0);
});

test('the Academy course is sound against the rooms the recipe builds, linked to Fire Field', () => {
  const course = JSON.parse(fs.readFileSync(new URL('../course/academy.json', import.meta.url), 'utf8'));
  const fire = fs.existsSync(FIREFIELD_FILE) ? loadArea().rooms : [];
  if (fire.length === 0) return; // the merc-mud checkout is not here: nothing to check against
  const linked = fire.map((r) => (r.vnum === 20009 ? { ...r, exits: { ...r.exits, s: { to: VNUMS.gate, door: false } } } : r));
  const rooms = [...linked, ...roomsOf(academy.parts)];
  assert.deepEqual(validateCourse(course, rooms), []);
  assert.deepEqual(course.areaFiles, ['firefield.are', 'academy.are']);
  // every lesson can be staged: from the Smoldering Field there is a walk to its room (the locked storeroom is never a lesson room)
  for (const l of course.lessons) {
    assert.ok(route(rooms, 20001, l.at, l.avoid) !== undefined, `${l.id}: no way from 20001 to ${l.at}`);
    for (const step of l.prepare ?? []) assert.ok(route(rooms, l.at, step.go) !== undefined || route(rooms, 20001, step.go) !== undefined, `${l.id}: prepare room ${step.go} unreachable`);
  }
  // topics cover the behaviours of the log review and every goal is used
  const topics = new Set(course.lessons.map((l) => l.topic));
  for (const topic of ['eating', 'drinking', 'healing', 'equipment', 'leveling', 'fighting', 'maladictions', 'questing', 'exploring']) assert.ok(topics.has(topic), `no lesson on ${topic}`);
  assert.deepEqual([...new Set(course.lessons.map((l) => l.goal))].sort(), ['coach', 'explore', 'play']);
  assert.equal(course.gaps.length, 2, 'the two known gaps are written down');
  // levels in the recipe match what the lessons say (a level 8 character)
  const level = (vnum) => academy.parts.mobiles.find((m) => m.vnum === vnum).level;
  assert.deepEqual([level(VNUMS.dummy), level(VNUMS.goblin), level(VNUMS.brute), level(VNUMS.ogre), level(VNUMS.troll)], [1, 5, 11, 15, 18]);
  // lessons that expect a fight to be refused never allow an attack, and the troll and ogre do not attack first
  for (const id of ['acad-dummy-consider', 'acad-brute-lucky', 'acad-ogre-laughs', 'acad-troll-death']) assert.ok(course.lessons.find((l) => l.id === id).expect.forbid.includes('attack'));
  const aggressive = academy.parts.mobiles.filter((m) => m.act & ACT.aggressive).map((m) => m.vnum).sort();
  assert.deepEqual(aggressive, [VNUMS.rat, VNUMS.spider].sort());
});

test('staging may now buy, eat, drink, open, unlock and say, but still never attacks, recalls or quits', () => {
  for (const ok of ['buy bread', 'eat bread', 'drink fountain', 'unlock door', 'open door', 'say quest', 'quaff red']) assert.equal(isSafeStage(ok), true, ok);
  for (const bad of ['kill rat', 'recall', 'quit', 'say quest;kill rat', 'cast armor']) assert.equal(isSafeStage(bad), false, bad);
  const course = { id: 'x', version: 1, lessons: [{ id: 'a', tier: 'basics', area: 'fighting', at: 1, goal: 'nope', prepare: [{ go: 9, do: ['kill rat'] }], rule: 'fight.c', expect: { allow: ['look'] } }] };
  const problems = validateCourse(course, [{ vnum: 1, name: 'a', exits: {} }]).join('|');
  assert.match(problems, /goal must be one of play, coach, explore/);
  assert.match(problems, /prepare room 9 is not in the area/);
  assert.match(problems, /prepare "kill rat" may not be typed while staging/);
});

/** A page whose evaluate runs the function in this process, against a stubbed fetch that records the request and answers as given. */
function pageAnswering(status, body, calls) {
  return {
    evaluate: async (fn, arg) => {
      const real = globalThis.fetch;
      globalThis.fetch = async (url, init) => {
        calls.push({ url, init });
        return { status, json: async () => { if (body === undefined) throw new Error('not json'); return body; } };
      };
      try {
        return await fn(arg);
      } finally {
        globalThis.fetch = real;
      }
    },
  };
}

test('setLogSource posts the source to the Copilot server from inside the page and returns its answer', async () => {
  const calls = [];
  const answer = await setLogSource(pageAnswering(200, { source: 'sandbox', sandboxAvailable: true }, calls), 'sandbox');
  assert.deepEqual(answer, { source: 'sandbox', sandboxAvailable: true });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `${COPILOT_BASE}/log-source`);
  assert.equal(calls[0].init.method, 'POST');
  assert.deepEqual(JSON.parse(calls[0].init.body), { source: 'sandbox' });
  const other = [];
  await setLogSource(pageAnswering(200, { source: 'dsl', sandboxAvailable: true }, other), 'dsl', 'http://x');
  assert.equal(other[0].url, 'http://x/log-source');
});

test('setLogSource refuses to go on when the server says no, naming why, so a session never starts on the wrong logs', async () => {
  await assert.rejects(setLogSource(pageAnswering(409, { error: 'the Simulacrum log folder is not configured (COPILOT_SANDBOX_LOG_DIR)' }, []), 'sandbox'), /status 409: the Simulacrum log folder is not configured/);
  await assert.rejects(setLogSource(pageAnswering(200, { source: 'dsl' }, []), 'sandbox'), /would not follow the sandbox logs \(status 200\)/);
  await assert.rejects(setLogSource(pageAnswering(502, undefined, []), 'sandbox'), /status 502\)/);
});

test('the pilot sets the Simulacrum source before it switches Copilot on, and puts the production source back whatever happens', () => {
  const pilot = fs.readFileSync(new URL('./pilot.mjs', import.meta.url), 'utf8');
  const before = pilot.indexOf("setLogSource(game, 'sandbox'");
  assert.ok(before > 0 && before < pilot.indexOf('await startTraining(game)'));
  assert.match(pilot, /finally\s*\{[^}]*setLogSource\(game, 'dsl'/);
});

test('parseConnections: reads the two labels the window always shows, and the verdict it gives', () => {
  assert.deepEqual(parseConnections('Receiving from: Simulacrum\nSending to: Simulacrum', 'agree'), { receiving: 'Simulacrum', sending: 'Simulacrum', agreement: 'agree' });
  assert.deepEqual(parseConnections('Receiving from: Simulacrum Sending to: DSL They differ, so nothing is sent.', 'mismatch'), { receiving: 'Simulacrum', sending: 'DSL', agreement: 'mismatch' });
  assert.deepEqual(parseConnections('Receiving from: unknown Sending to: unknown', 'unknown'), { receiving: 'unknown', sending: 'unknown', agreement: 'unknown' });
  assert.deepEqual(parseConnections('', undefined), { receiving: '', sending: '', agreement: '' });
});

/** A page that shows one line of text and one agreement value, then another: enough to drive the pilot's wait without a browser. */
function fakeGame(readings) {
  let i = 0;
  const line = {
    waitFor: async () => undefined,
    innerText: async () => readings[Math.min(i, readings.length - 1)].text,
    getAttribute: async () => readings[Math.min(i, readings.length - 1)].agreement,
  };
  const win = { getByRole: (role, options) => (role === 'group' && options.name === 'Copilot connections' ? line : undefined) };
  return { getByRole: (role, options) => (role === 'dialog' && options.name === 'Copilot' ? win : undefined), waitForTimeout: async () => void (i += 1) };
}

test('assertConnections: passes once both sides say Simulacrum and the window calls it agreement, waiting through a reading that is not there yet', async () => {
  const game = fakeGame([
    { text: 'Receiving from: unknown Sending to: Simulacrum', agreement: 'unknown' },
    { text: 'Receiving from: Simulacrum Sending to: Simulacrum', agreement: 'agree' },
  ]);
  assert.deepEqual(await assertConnections(game, 'Simulacrum', 'Simulacrum'), { receiving: 'Simulacrum', sending: 'Simulacrum', agreement: 'agree' });
  assert.deepEqual(await readConnections(fakeGame([{ text: 'Receiving from: DSL Sending to: DSL', agreement: 'agree' }])), { receiving: 'DSL', sending: 'DSL', agreement: 'agree' });
});

test('assertConnections: a window on the other game, or one that calls the two a mismatch, stops the pilot with what it saw', async () => {
  const original = Date.now;
  let clock = original();
  Date.now = () => (clock += 20000); // the wait gives up at once
  try {
    const dsl = fakeGame([{ text: 'Receiving from: Simulacrum Sending to: DSL They differ, so nothing is sent.', agreement: 'mismatch' }]);
    await assert.rejects(() => assertConnections(dsl, 'Simulacrum', 'Simulacrum'), /receives from "Simulacrum" and sends to "DSL" \(mismatch\)/);
    const silent = fakeGame([{ text: 'Receiving from: Simulacrum Sending to: Simulacrum', agreement: 'unknown' }]);
    await assert.rejects(() => assertConnections(silent, 'Simulacrum', 'Simulacrum'), /\(unknown\)/);
  } finally {
    Date.now = original;
  }
});

test('the screen the pilot writes holds no password', async () => {
  const { maskSecrets } = await import('./lib/sessionLog.mjs');
  assert.deepEqual(maskSecrets(['> hunter22', 'Password: hunter22 hunter22', 'You stand.'], ['hunter22', undefined, '']), ['> <hidden>', 'Password: <hidden> <hidden>', 'You stand.']);
});
