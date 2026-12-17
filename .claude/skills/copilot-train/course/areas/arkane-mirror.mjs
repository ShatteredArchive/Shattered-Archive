/* global structuredClone */
// The mirror of the DSL's Arkane continent in the Simulacrum (plan A67, Phase 55): 88 area files made from the audited map,
// built ONLY through the MUD Builder (`scripts/build-mirror.mjs`), plus the scenario's two additions:
//  - the Royal Taskmaster of Verminasia in the "Room of Holy Ceremony", a sentinel whose builder script answers the DSL's words
//    and `oload`s the quest item in The Lesser Impact's "In the Shadow of the Moonshard";
//  - one exit pair, Low Mountain Paths west to Beneath the Tempest (the way into the withheld area; see lesserimpact.mjs).
// Faithful to the DSL means faithful about its one-way exits, so these recipes skip the "every exit comes back" check
// (`oneWay: true`); every other check of `checkParts` still runs.
import { ACT, exit, mob, obj, reset, script, assemble } from '../../scripts/lib/areaKit.mjs';
import { LESSER } from './lesserimpact.mjs';

/** The audited map's ids of the two rooms the scenario needs (the DSL's own ids, kept here, never in a map file). */
export const CONTINENT = 'az-c411';
export const TASKMASTER_AREA = 'az-a185';
export const TASKMASTER_ROOM = 'az11171';
export const ROAD_ROOM = 'az11777';
export const CREDITS = '{ 1 60} Mirror of the audited map (training)';

/** Numbers of the quest's mobile and objects: the first free numbers of the Verminasia file. */
export function questNumbers(file) {
  return { taskmaster: file.firstFree, sceptre: file.firstFree + 1, purse: file.firstFree + 2 };
}

/**
 * The Taskmaster's answers, in the DSL's words (log of 2026-12-11). The DSL has no counterpart of a "quest" command in the Simulacrum, so the
 * quest is asked by speech (`say quest`), the way the Academy's is. The hours are the DSL's text and are not enforced here.
 */
export function taskmasterParts(vnums, targetRoom, homeRoom) {
  const { taskmaster, sceptre, purse } = vnums;
  const mobiles = [mob({ vnum: taskmaster, name: 'royal taskmaster verminasia', short: 'The Royal Taskmaster of Verminasia', long: 'The Royal Taskmaster of Verminasia is here, sorting petitions.', level: 50, act: [ACT.sentinel] })];
  const objects = [
    obj({ vnum: sceptre, name: 'sceptre king', short: "the King's sceptre", description: "The King's sceptre lies here, glinting.", type: 'treasure', cost: 5000 }),
    obj({ vnum: purse, name: 'purse reward royal', short: 'a royal purse', description: 'A royal purse lies here.', type: 'treasure', cost: 500 }),
  ];
  const scripts = [
    script(taskmaster, 'speech', 'quest', [
      'say Thank you, brave $n!',
      'echo You have asked to find a lost item.',
      "say Vile thieves have stolen the King's sceptre from the royal treasury!",
      'say My court wizardess, with her magic mirror, has pinpointed its location.',
      'say Look in the general vicinity of The Lesser Impact for In the Shadow of the Moonshard!',
      'say You have 24 hours to complete this quest.',
      'say May the gods go with you!',
      `goto ${targetRoom}`,
      `oload ${sceptre}`,
      `goto ${homeRoom}`,
    ]),
    script(taskmaster, 'give', 'sceptre', [
      'say Congratulations on completing the quest!',
      'say As a reward, I am granting you 100 quest points, and 500 gold.',
      `oload ${purse}`,
    ]),
  ];
  return { mobiles, objects, scripts, taskmaster, sceptre, purse };
}

/**
 * Recipes for every mirrored area, from the exported files (`exportMirror`). `plan` and `files` come from `lib/mirror.mjs`.
 * Returns `{ recipes, quest }`; the recipes are in file order and carry the `outside` numbers each may link to.
 */
export function makeMirrorRecipes(plan, files) {
  const all = [];
  for (const f of files) for (const r of f.area.sections.find((s) => s.kind === 'rooms').rooms) all.push(r.vnum);
  const taskFile = files.find((f) => f.id === TASKMASTER_AREA);
  if (!taskFile) throw new Error(`the mirror has no area ${TASKMASTER_AREA}`);
  const roadVnum = plan.table[ROAD_ROOM];
  const taskVnum = plan.table[TASKMASTER_ROOM];
  if (roadVnum === undefined || taskVnum === undefined) throw new Error('the Taskmaster room or the road room is not in the mirror');
  const quest = questNumbers(taskFile);
  const recipes = files.map((f) => {
    const rooms = structuredClone(f.area.sections.find((s) => s.kind === 'rooms').rooms);
    const parts = { rooms };
    if (f.id === TASKMASTER_AREA) {
      const t = taskmasterParts(quest, LESSER.shadow, taskVnum);
      parts.mobiles = t.mobiles; parts.objects = t.objects; parts.scripts = t.scripts;
      parts.resets = [reset.mob(quest.taskmaster, taskVnum, { note: 'the Royal Taskmaster of Verminasia (quest giver)' })];
    }
    const outside = all.filter((v) => v < f.min || v > f.max);
    if (roadVnum >= f.min && roadVnum <= f.max) {
      const from = rooms.find((r) => r.vnum === roadVnum);
      if (from.exits.some((e) => e.door === 3)) throw new Error(`room ${roadVnum} already has a west exit`);
      from.exits.push(exit('w', LESSER.beneath, { text: '' }));
      from.exits.sort((a, b) => a.door - b.door);
      outside.push(LESSER.beneath);
    }
    return {
      file: f.file, name: f.name, credits: CREDITS, min: f.min, max: f.max, outside, oneWay: true, parts,
      build: (base) => assemble(base, parts),
    };
  });
  return { recipes, quest };
}
