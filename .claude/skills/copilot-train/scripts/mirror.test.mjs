/* global URL, structuredClone */
// Phase 55 (plan A67): the Arkane mirror and The Lesser Impact, checked offline on a small made-up map.
// No DSL data is read: the real audited map and the room capture are the owner's private files; the shapes are the same.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import zlib from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { checkParts, opposite } from './lib/areaKit.mjs';
import { applyRecipe, BuilderError, createClient } from './lib/builder.mjs';
import { checkMirror, exportMirror, loadContinent, mirrorFileName, MIRROR_START, planMirror, roundTrip, SPARE, withNumbers } from './lib/mirror.mjs';
import { CONTINENT, makeMirrorRecipes, ROAD_ROOM, TASKMASTER_AREA, TASKMASTER_ROOM, taskmasterParts } from '../course/areas/arkane-mirror.mjs';
import { LESSER, makeLesserImpact, plainDescription, readCapture, TITLES } from '../course/areas/lesserimpact.mjs';

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..', '..', '..');
const core = await import(pathToFileURL(path.join(REPO, 'services', 'shattered-maps-core', 'dist', 'index.js')).href);
const merc = await import(pathToFileURL(path.join(REPO, 'services', 'merc-area', 'dist', 'index.js')).href);

let linkCount = 0;
const room = (id, title, exits = {}) => ({ id, title, sector: 'field', description: `${title} lies here.`, exits, sources: [] });
/** Two-way link between two rooms (ids), as the audited map writes them. */
function link(links, from, dir, to, back) {
  const make = (a, d, b) => ({ id: `l${(linkCount += 1)}`, from: a, dir: d, to: b, state: 'confirmed', confidence: 0.95, offPage: false, traversals: 1, reverse: true });
  const out = make(from, dir, to);
  links.push(out);
  const ret = back ? make(to, back, from) : null;
  if (ret) links.push(ret);
  return [out, ret];
}

/** Three areas: Verminasia (the Taskmaster's room and one more), Southlands (the road room and one more), and a third to hold a one-way exit. */
function madeUpMap() {
  const links = [];
  const v1 = room(TASKMASTER_ROOM, 'Room of Holy Ceremony');
  const v2 = room('az11172', 'Verminasia Hall');
  const s1 = room(ROAD_ROOM, 'Low Mountain Paths');
  const s2 = room('az11778', 'Low Mountain Paths');
  const t1 = room('az20001', 'Quiet Glade');
  const set = (r, dir, l) => { r.exits[dir] = l.id; };
  const [a, b] = link(links, v1.id, 'S', v2.id, 'N'); set(v1, 'S', a); set(v2, 'N', b);
  const [c, d] = link(links, s1.id, 'E', s2.id, 'W'); set(s1, 'E', c); set(s2, 'W', d);
  // Verminasia hall east to the Southlands road room (across areas, both ways), and a ONE-WAY exit from the glade to the hall.
  const [e, f] = link(links, v2.id, 'E', s2.id, 'S'); set(v2, 'E', e); set(s2, 'S', f);
  const [g] = link(links, t1.id, 'N', v1.id, null); set(t1, 'N', g);
  const [h] = link(links, v2.id, 'W', v1.id, null); set(v2, 'W', h);
  const area = (id, name, rooms) => ({ id, name, placement: null, subzones: [{ id: `${id}-z`, name, kind: 'consistent', rooms }] });
  return {
    version: 1, generatedAt: '2026-12-11', links,
    continents: [{ id: CONTINENT, name: 'Arkane', areas: [area(TASKMASTER_AREA, 'Verminasia', [v1, v2]), area('az-a190', 'Southlands of Arkania', [s1, s2]), area('az-a199', 'Quiet Glade', [t1])] }],
  };
}

const capture = Object.fromEntries(TITLES.map((title, i) => [title, { name: title, sector: i % 3, description: `${title}, as captured.` }]));

function built() {
  const map = madeUpMap();
  const plan = planMirror(map);
  const files = exportMirror(core, map, plan);
  const { recipes, quest } = makeMirrorRecipes(plan, files);
  return { map, plan, files, recipes, quest };
}

test('planMirror: whole hundreds with spare numbers, deterministic, every room once, none below the start', () => {
  const map = madeUpMap();
  const plan = planMirror(map);
  assert.deepEqual(plan, planMirror(structuredClone(map)));
  assert.equal(plan.first, MIRROR_START);
  assert.deepEqual(plan.areas.map((a) => [a.id, a.min, a.max]), [[TASKMASTER_AREA, 21000, 21099], ['az-a190', 21100, 21199], ['az-a199', 21200, 21299]]);
  for (const a of plan.areas) assert.equal((a.max - a.min + 1) % 100, 0);
  assert.equal(new Set(Object.values(plan.table)).size, 5);
  assert.deepEqual(Object.keys(plan.table).sort(), ['az11171', 'az11172', 'az11777', 'az11778', 'az20001']);
  assert.equal(plan.table[TASKMASTER_ROOM], 21000);
  assert.equal(plan.areas[0].firstFree, 21002);
  assert.ok(SPARE >= 3, 'the Taskmaster needs three numbers of his own');
});

test('planMirror: an area with 91 rooms or more takes a second hundred, a taken range is skipped, and a plan that does not fit throws', () => {
  const rooms = Array.from({ length: 91 }, (_, i) => room(`r${String(i).padStart(3, '0')}`, `Room ${i}`));
  const big = { version: 1, links: [], continents: [{ id: CONTINENT, name: 'Arkane', areas: [{ id: 'az-a1', name: 'Big', placement: null, subzones: [{ id: 'z', name: 'Big', kind: 'consistent', rooms }] }] }] };
  assert.equal(planMirror(big).areas[0].max, 21199);
  assert.deepEqual(planMirror(big, { taken: [{ min: 20500, max: 21049, file: 'x.are' }] }).areas[0].min, 21050);
  assert.throws(() => planMirror(big, { ceiling: 21100 }), /does not fit/);
});

test('mirrorFileName: letters, digits and underscores only, unique, no trailing underscore', () => {
  const used = new Set();
  const names = ['Verminasia', 'Verminasia', "Kender Forest, the", 'Verminasian Ampitheater (old)', '!!!'];
  const files = names.map((n) => mirrorFileName(n, used));
  assert.equal(new Set(files).size, files.length);
  for (const f of files) assert.match(f, /^arkane_[a-z0-9]+(_[a-z0-9]+)*\.are$/);
  assert.equal(files[0], 'arkane_verminasia.are');
  assert.equal(files[1], 'arkane_verminasia_2.are');
  assert.equal(files[4], 'arkane_area.are');
});

test('loadContinent: pages of one continent become one map, a link on two pages is kept once, other continents are ignored', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mirror-'));
  const map = madeUpMap();
  const [area1, area2, area3] = map.continents[0].areas;
  const shared = map.links[0];
  const page = (areas, links) => zlib.gzipSync(JSON.stringify({ version: 1, generatedAt: '2026-11-27', continents: [{ id: CONTINENT, name: 'Arkane', areas }], links }));
  fs.writeFileSync(path.join(dir, 'az-a185.json.gz'), page([area1], [shared, map.links[1]]));
  fs.writeFileSync(path.join(dir, 'az-a190.json.gz'), page([area2], [shared, map.links[2]]));
  fs.writeFileSync(path.join(dir, 'az-a999.json.gz'), page([area3], []));
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({
    continents: [{ id: CONTINENT, name: 'Arkane' }, { id: 'az-c999', name: 'Elsewhere' }],
    areas: [{ id: 'az-a185', continentId: CONTINENT, file: 'az-a185.json.gz' }, { id: 'az-a190', continentId: CONTINENT, file: 'az-a190.json.gz' }, { id: 'az-a999', continentId: 'az-c999', file: 'az-a999.json.gz' }],
  }));
  const loaded = loadContinent(dir, CONTINENT);
  assert.deepEqual(loaded.continents[0].areas.map((a) => a.id), ['az-a185', 'az-a190']);
  assert.deepEqual(loaded.links.map((l) => l.id), [map.links[0].id, map.links[1].id, map.links[2].id]);
  assert.throws(() => loadContinent(dir, 'az-c000'), /no continent az-c000/);
});

test('exportMirror: a cross-area exit carries the neighbour\'s Simulacrum number and a one-way exit stays one-way', () => {
  const { plan, files } = built();
  const south = files.find((f) => f.id === 'az-a190');
  const hall = files.find((f) => f.id === TASKMASTER_AREA).area.sections.find((s) => s.kind === 'rooms').rooms.find((r) => r.vnum === plan.table.az11172);
  assert.deepEqual(hall.exits.map((e) => [e.door, e.toVnum]), [[0, plan.table.az11171], [1, plan.table.az11778], [3, plan.table.az11171]]);
  const road = south.area.sections.find((s) => s.kind === 'rooms').rooms.find((r) => r.vnum === plan.table.az11778);
  assert.ok(road.exits.some((e) => e.door === 2 && e.toVnum === plan.table.az11172), 'the south exit leads back across the area border');
  const glade = files.find((f) => f.id === 'az-a199').area.sections.find((s) => s.kind === 'rooms').rooms[0];
  assert.deepEqual(glade.exits.map((e) => [e.door, e.toVnum]), [[0, plan.table.az11171]]);
  assert.deepEqual(checkMirror(plan, files), []);
});

test('withNumbers: the DSL\'s own numbers never survive, and a room outside the table loses its number', () => {
  const map = madeUpMap();
  map.continents[0].areas[0].subzones[0].rooms[0].vnum = 9999;
  const out = withNumbers(map, { az11172: 21001 });
  const rooms = out.continents[0].areas[0].subzones[0].rooms;
  assert.equal(rooms[0].vnum, undefined);
  assert.equal(rooms[1].vnum, 21001);
  assert.equal(map.continents[0].areas[0].subzones[0].rooms[0].vnum, 9999, 'the input map is not touched');
});

test('checkMirror: names a room outside its range, a number used twice, an exit to nowhere and an overlap with a range the Builder holds', () => {
  const { plan, files } = built();
  const broken = structuredClone(files);
  const rooms = broken[0].area.sections.find((s) => s.kind === 'rooms').rooms;
  rooms[1].vnum = rooms[0].vnum;
  broken[2].area.sections.find((s) => s.kind === 'rooms').rooms[0].vnum = 5;
  rooms[0].exits.push({ door: 5, toVnum: 31999, description: '', keyword: '', locks: 0, key: 0 });
  const problems = checkMirror(plan, broken, { taken: [{ file: 'plains.are', min: 21150, max: 21160 }] });
  assert.ok(problems.some((p) => /room 5 of .* is outside 21200-21299/.test(p)));
  assert.ok(problems.some((p) => /used by .* and/.test(p)));
  assert.ok(problems.some((p) => /leads to 31999/.test(p)));
  assert.ok(problems.some((p) => /overlaps the Builder's plains\.are/.test(p)));
});

test('the recipes: every one passes checkParts (one-way exits allowed), the merc-area round trip, and no DSL id reaches an area file (ED1)', () => {
  const { recipes } = built();
  assert.equal(recipes.length, 3);
  for (const r of recipes) {
    assert.equal(r.oneWay, true);
    assert.deepEqual(checkParts({ min: r.min, max: r.max }, r.parts, { outside: r.outside, oneWay: true }), []);
    const trip = roundTrip(merc, r);
    assert.deepEqual(trip.problems, []);
    assert.doesNotMatch(trip.text, /az-?[a-z]?\d/i, 'a DSL room or area id in an area file would mix the worlds');
    assert.doesNotMatch(trip.text, /Arkane|Kender/, 'only the area names the audited map holds appear');
  }
  // the made-up Verminasia hall has a one-way exit to the ceremony room, which is why the mirror recipes must carry oneWay
  const v = recipes[0];
  assert.match(checkParts({ min: v.min, max: v.max }, v.parts, { outside: v.outside }).join(), /has no way back/);
});

test('checkParts: a one-way exit is a problem unless the recipe says one-way, and an exit to nowhere always is', () => {
  const exit = (toVnum) => ({ door: 0, toVnum, keyword: '', locks: 0, key: -1 });
  const rooms = [
    { vnum: 1, name: 'A', description: 'a\n', exits: [exit(2)] },
    { vnum: 2, name: 'B', description: 'b\n', exits: [] },
  ];
  assert.match(checkParts({ min: 1, max: 9 }, { rooms }).join(), /room 1 exit 0 to 2 has no way back/);
  assert.deepEqual(checkParts({ min: 1, max: 9 }, { rooms }, { oneWay: true }), []);
  const lost = [{ vnum: 1, name: 'A', description: 'a\n', exits: [exit(77)] }];
  assert.match(checkParts({ min: 1, max: 9 }, { rooms: lost }, { oneWay: true }).join(), /room 1 exit 0 leads to 77, which is not in the area/);
  assert.deepEqual(checkParts({ min: 1, max: 9 }, { rooms: lost }, { oneWay: true, outside: [77] }), []);
  assert.equal(opposite(0), 2);
});

test('the Taskmaster: stands in the Room of Holy Ceremony, answers "quest" in the DSL\'s words, loads the sceptre in the target room and comes home', () => {
  const { plan, recipes, quest } = built();
  const v = recipes.find((r) => r.file === plan.areas[0].file);
  assert.equal(v.parts.mobiles[0].vnum, quest.taskmaster);
  assert.deepEqual(v.parts.resets.map((r) => [r.command, r.arg1, r.arg3]), [['M', quest.taskmaster, plan.table[TASKMASTER_ROOM]]]);
  const ask = v.parts.scripts.find((s) => s.trigger === 'speech');
  assert.equal(ask.phrase, 'quest');
  for (const line of ['say Thank you, brave $n!', "say Vile thieves have stolen the King's sceptre from the royal treasury!", 'say My court wizardess, with her magic mirror, has pinpointed its location.', 'say Look in the general vicinity of The Lesser Impact for In the Shadow of the Moonshard!', 'say May the gods go with you!']) {
    assert.ok(ask.body.split('\n').includes(line), line);
  }
  const body = ask.body.trim().split('\n');
  assert.deepEqual(body.slice(-3), [`goto ${LESSER.shadow}`, `oload ${quest.sceptre}`, `goto ${plan.table[TASKMASTER_ROOM]}`]);
  const hand = v.parts.scripts.find((s) => s.trigger === 'give');
  assert.equal(hand.phrase, 'sceptre');
  assert.match(hand.body, /Congratulations on completing the quest!/);
  assert.match(hand.body, new RegExp(`oload ${quest.purse}`));
  assert.ok(v.parts.objects.map((o) => o.vnum).includes(quest.sceptre));
  for (const n of [quest.taskmaster, quest.sceptre, quest.purse]) assert.ok(n >= v.min && n <= v.max, `${n} is in the Verminasia range`);
  assert.equal(taskmasterParts(quest, 1, 2).scripts.length, 2);
});

test('the way in: the road room gets a west exit to Beneath the Tempest, in no other room, and nothing else reaches The Lesser Impact (ED2)', () => {
  const { plan, recipes } = built();
  const reaching = [];
  for (const r of recipes) for (const rm of r.parts.rooms) for (const e of rm.exits) if (e.toVnum >= 20200 && e.toVnum <= 20299) reaching.push([rm.vnum, e.door, e.toVnum]);
  assert.deepEqual(reaching, [[plan.table[ROAD_ROOM], 3, LESSER.beneath]]);
  for (const r of recipes) assert.ok(r.min >= 21000 && r.max <= 32767, 'the mirror never takes the Lesser Impact range');
});

test('makeMirrorRecipes: refuses a road room that already has a west exit, and a mirror without the Taskmaster\'s room', () => {
  const { plan, files } = built();
  const clash = structuredClone(files);
  const road = clash.find((f) => f.id === 'az-a190').area.sections.find((s) => s.kind === 'rooms').rooms.find((r) => r.vnum === plan.table[ROAD_ROOM]);
  road.exits.push({ door: 3, toVnum: plan.table.az11778, description: '', keyword: '', locks: 0, key: 0 });
  assert.throws(() => makeMirrorRecipes(plan, clash), /already has a west exit/);
  assert.throws(() => makeMirrorRecipes(plan, files.filter((f) => f.id !== TASKMASTER_AREA)), /no area az-a185/);
  const cut = { ...plan, table: { ...plan.table } };
  delete cut.table[TASKMASTER_ROOM];
  assert.throws(() => makeMirrorRecipes(cut, files), /not in the mirror/);
});

test('roundTrip: a script with an unknown trigger is a problem, and a recipe whose build throws shows the error', () => {
  const { recipes } = built();
  const bad = { ...recipes[0], build: (base) => { const s = recipes[0].build(base); s.push({ kind: 'scripts', scripts: [{ mobVnum: 1, trigger: 'nonsense', phrase: 'x', body: 'say hi\n' }] }); return s; } };
  assert.match(roundTrip(merc, bad).problems.join(), /unknown (mob )?trigger|nonsense|not defined/i);
  const broken = { ...recipes[0], build: () => { throw new Error('boom'); } };
  assert.throws(() => roundTrip(merc, broken), /boom/);
});

test('The Lesser Impact: seventeen rooms in 20200 to 20299, every exit pairs, the only way out is the east door of Beneath the Tempest', () => {
  const recipe = makeLesserImpact(capture, 21777);
  const rooms = recipe.parts.rooms;
  assert.equal(rooms.length, 17);
  assert.deepEqual(checkParts({ min: recipe.min, max: recipe.max }, recipe.parts, { outside: recipe.outside }), []);
  assert.deepEqual(roundTrip(merc, recipe).problems, []);
  const out = [];
  for (const r of rooms) for (const e of r.exits) if (e.toVnum < 20200 || e.toVnum > 20299) out.push([r.vnum, e.door, e.toVnum]);
  assert.deepEqual(out, [[LESSER.beneath, 1, 21777]]);
  assert.equal(rooms.find((r) => r.vnum === LESSER.shadow).name, 'In the Shadow of the Moonshard');
  assert.equal(rooms.filter((r) => r.name === 'Amidst the Ruin').length, 9, 'a 3 by 3 grid with one title');
  assert.equal(rooms.filter((r) => r.name === 'Skirting the Devastation').length, 3);
  assert.ok(rooms.find((r) => r.vnum === LESSER.within).roomFlags > 0, 'Within the Moonshard is indoors');
  // every grid room is reachable from the way in
  const seen = new Set([LESSER.beneath]);
  const queue = [LESSER.beneath];
  while (queue.length > 0) {
    const next = queue.shift();
    const here = rooms.find((r) => r.vnum === next);
    for (const e of here.exits) {
      if (e.toVnum < 20200 || e.toVnum > 20299 || seen.has(e.toVnum)) continue;
      seen.add(e.toVnum);
      queue.push(e.toVnum);
    }
  }
  assert.equal(seen.size, 17);
});

test('The Lesser Impact file says what it is in its header, and keeps the return-exit check on (its own exits all pair)', () => {
  const recipe = makeLesserImpact(capture, 21777);
  assert.match(roundTrip(merc, recipe).text, /Navigation training: withheld ground truth/);
  assert.equal(recipe.oneWay, false);
});

test('plainDescription: colour codes and carriage returns go, the capture\'s doubled line breaks fold, paragraphs stay, a tilde cannot reach a Merc string', () => {
  const raw = '  \u001b[0;31mFirst line of text\r\n\nsecond line.\u001b[0m \r\n\n\r\n\nNext ~ paragraph.\n\n';
  assert.equal(plainDescription(raw), 'First line of text\nsecond line.\n\nNext - paragraph.');
  assert.equal(plainDescription(undefined), '');
});

test('readCapture: takes the first variant of each of the seven rooms, maps sectors, and names the missing title', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'capture-'));
  const file = path.join(dir, 'rooms.json');
  const row = (title, sector) => ({ Name: title, Sector: sector, Variants: [{ RawDescription: `\u001b[0mText of ${title}\n` }, { RawDescription: 'other' }] });
  fs.writeFileSync(file, JSON.stringify(TITLES.map((t, i) => row(t, ['desert', 'mountain', 'inside'][i % 3]))));
  const read = readCapture(file);
  assert.deepEqual(Object.keys(read), TITLES);
  assert.equal(read['Beneath the Tempest'].description, 'Text of Beneath the Tempest');
  assert.deepEqual([read['Beneath the Tempest'].sector, read['Skirting the Devastation'].sector, read['Approaching the Devastation'].sector], [10, 5, 0]);
  fs.writeFileSync(file, JSON.stringify(TITLES.slice(1).map((t) => row(t, 'inside'))));
  assert.throws(() => readCapture(file), /no room titled "Beneath the Tempest"/);
});

test('prepare (the whole build, nothing sent): reads the folder, plans, exports, round-trips every file and returns no problems', async () => {
  const { prepare } = await import('./build-mirror.mjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prepare-'));
  const map = madeUpMap();
  const areas = map.continents[0].areas;
  for (const area of areas) {
    const ids = new Set(area.subzones.flatMap((z) => z.rooms.map((r) => r.id)));
    const links = map.links.filter((l) => ids.has(l.from));
    fs.writeFileSync(path.join(dir, `${area.id}.json.gz`), zlib.gzipSync(JSON.stringify({ version: 1, continents: [{ id: CONTINENT, name: 'Arkane', areas: [area] }], links })));
  }
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ continents: [{ id: CONTINENT, name: 'Arkane' }], areas: areas.map((a) => ({ id: a.id, continentId: CONTINENT, file: `${a.id}.json.gz` })) }));
  const rooms = path.join(dir, 'rooms.json');
  fs.writeFileSync(rooms, JSON.stringify(TITLES.map((t) => ({ Name: t, Sector: 'inside', Variants: [{ RawDescription: `${t} text` }] }))));
  const built = await prepare({ taken: [{ file: 'plains.are', min: 300, max: 399 }], audited: dir, capture: rooms });
  assert.deepEqual(built.problems, []);
  assert.equal(built.recipes.length, 4);
  assert.equal(built.recipes.at(-1).file, 'lesserimpact.are');
  assert.deepEqual(built.plan.areas.map((a) => a.file), ['arkane_verminasia.are', 'arkane_southlands_of_arkania.are', 'arkane_quiet_glade.are']);
  assert.equal(built.quest.taskmaster, built.plan.areas[0].firstFree);
  assert.ok(built.warnings.length > 0, 'cross-area exits are reported as warnings the Builder resolves by area');
  const clash = await prepare({ taken: [{ file: 'plains.are', min: 21000, max: 21050 }], audited: dir, capture: rooms });
  assert.equal(clash.plan.areas[0].min, 21051, 'a range the Builder holds is skipped, never overlapped');
  assert.deepEqual(clash.problems, []);
});

// ---- the gateway: a ferryman in Fire Field's tower moves a character into the mirror (the mirror is not joined to the training world) ----

function fireField() {
  return [
    { kind: 'area', fileName: 'firefield.are', name: 'Fire Field', credits: 'x', minVnum: 20000, maxVnum: 20099 },
    { kind: 'mobiles', mobiles: [] },
    { kind: 'objects', objects: [] },
    { kind: 'rooms', rooms: [{ vnum: 20003, name: '{REmberwatch Tower{x', description: 'a\n', areaNumber: 0, roomFlags: 0, sectorType: 1, exits: [], extraDescrs: [] }] },
    { kind: 'resets', resets: [] },
    { kind: 'shops', shops: [] },
    { kind: 'specials', specials: [] },
    { kind: 'scripts', scripts: [] },
  ];
}

test('addGateway: the tower gets one one-way exit up to the ceremony room, a second run changes nothing, a moved target is updated, the first try\'s ferryman is removed', async () => {
  const { addGateway, FERRYMAN } = await import('./lib/gateway.mjs');
  const before = fireField();
  const { sections, changed } = addGateway(before, { towerVnum: 20003, ceremonyVnum: 23020 });
  assert.equal(changed, true);
  assert.deepEqual(before, fireField(), 'the input is not touched');
  const tower = sections.find((s) => s.kind === 'rooms').rooms[0];
  assert.deepEqual(tower.exits.map((e) => [e.door, e.toVnum]), [[4, 23020]]);
  assert.equal(addGateway(sections, { towerVnum: 20003, ceremonyVnum: 23020 }).changed, false);
  const moved = addGateway(sections, { towerVnum: 20003, ceremonyVnum: 23099 });
  assert.deepEqual([moved.changed, moved.sections[3].rooms[0].exits.length, moved.sections[3].rooms[0].exits[0].toVnum], [true, 1, 23099]);

  const withFerryman = fireField();
  withFerryman[1].mobiles.push({ vnum: FERRYMAN });
  withFerryman[4].resets.push({ command: 'M', arg1: FERRYMAN, arg3: 20003 }, { command: 'M', arg1: 20050, arg3: 20003 });
  withFerryman[7].scripts.push({ mobVnum: FERRYMAN, trigger: 'speech', phrase: 'taskmaster', body: 'say x\n' });
  const cleaned = addGateway(withFerryman, { towerVnum: 20003, ceremonyVnum: 23020 }).sections;
  assert.deepEqual(cleaned[1].mobiles, []);
  assert.deepEqual(cleaned[4].resets.map((r) => r.arg1), [20050], 'only the ferryman\'s reset goes');
  assert.deepEqual(cleaned[7].scripts, []);

  assert.throws(() => addGateway(before, { towerVnum: 20004, ceremonyVnum: 1 }), /not Emberwatch Tower/);
  assert.throws(() => addGateway(before, { towerVnum: 20003, ceremonyVnum: undefined }), /no Simulacrum number/);
  assert.throws(() => addGateway([], { towerVnum: 20003, ceremonyVnum: 1 }), /lacks a rooms section/);
  assert.deepEqual(merc.validateRefs(merc.parseAreaFile(merc.emitAreaFile({ sections }))).errors, []);
});

// ---- the Builder client: the real preview shape, pacing and 429s (found when the first live write saved nothing and then hit the edge limit) ----

/** A one-area fake Builder whose preview answers with the REAL diff shape. `diff` is what a preview says; `limit` answers 429 that many times first. */
function realShapeBuilder(diff, { limit = 0 } = {}) {
  const calls = [];
  let throttled = 0;
  const fetchImpl = async (url, init) => {
    const pathName = new URL(url).pathname;
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push(`${init.method} ${pathName}`);
    const reply = (status, json, headers = {}) => ({ ok: status < 400, status, headers: { get: (k) => headers[k.toLowerCase()] ?? null }, text: async () => JSON.stringify(json) });
    if (throttled < limit) { throttled += 1; return reply(429, {}, { 'retry-after': '2' }); }
    if (init.method === 'GET' && pathName === '/api/areas') return reply(200, { areas: [{ file: 'x.are' }] });
    if (init.method === 'GET') return reply(200, { area: { sections: [{ kind: 'area', name: 'X' }] }, baseHash: 'h' });
    if (pathName.endsWith('/preview')) return reply(200, { text: 'x', diff, refs: { warnings: [] } });
    if (init.method === 'PUT') return reply(200, { hash: body.baseHash });
    return reply(404, {});
  };
  return { calls, fetchImpl };
}
const tiny = { file: 'x.are', name: 'X', credits: 'c', min: 1, max: 9, outside: [], parts: { rooms: [{ vnum: 1, name: 'A', description: 'a\n', exits: [] }] }, build: (base) => [base] };
const dev = 'https://build.shatteredarchive.dev';

test('applyRecipe reads the Builder\'s real preview: a changed diff is saved, an identical one is not, an unknown answer counts as a change', async () => {
  const changed = realShapeBuilder({ identical: false, start: 3, removed: ['old'], added: ['new', 'newer'] });
  const report = await applyRecipe(createClient({ base: dev, token: 'k', fetchImpl: changed.fetchImpl }), tiny, { write: true });
  assert.ok(changed.calls.includes('PUT /api/areas/x.are'), 'the change was saved');
  assert.equal(report.steps.find((s) => s.step === 'preview').changedLines, 3);
  const same = realShapeBuilder({ identical: true, start: 0, removed: [], added: [] });
  await applyRecipe(createClient({ base: dev, token: 'k', fetchImpl: same.fetchImpl }), tiny, { write: true });
  assert.ok(!same.calls.some((c) => c.startsWith('PUT')), 'nothing to save');
  const odd = realShapeBuilder('what');
  await applyRecipe(createClient({ base: dev, token: 'k', fetchImpl: odd.fetchImpl }), tiny, { write: true });
  assert.ok(odd.calls.some((c) => c.startsWith('PUT')), 'an answer nobody knows is never read as nothing to save');
});

test('the client waits the Retry-After of a 429 and tries again, gives up after its retries, and spaces requests by gapMs', async () => {
  const slept = [];
  const sleep = async (ms) => { slept.push(ms); };
  const once = realShapeBuilder({ identical: true }, { limit: 1 });
  assert.deepEqual(await createClient({ base: dev, token: 'k', fetchImpl: once.fetchImpl, sleep }).listAreas(), [{ file: 'x.are' }]);
  assert.deepEqual(slept, [2000]);
  assert.equal(once.calls.length, 2);

  slept.length = 0;
  const never = realShapeBuilder({ identical: true }, { limit: 99 });
  await assert.rejects(createClient({ base: dev, token: 'k', fetchImpl: never.fetchImpl, sleep, retries: 2 }).listAreas(), (e) => e instanceof BuilderError && e.status === 429);
  assert.equal(never.calls.length, 3, 'the first try and two retries');

  slept.length = 0;
  const paced = realShapeBuilder({ identical: true });
  const spaced = createClient({ base: dev, token: 'k', fetchImpl: paced.fetchImpl, sleep, gapMs: 250 });
  await spaced.listAreas();
  await spaced.getArea('x.are');
  assert.deepEqual(slept, [250, 250]);
});
