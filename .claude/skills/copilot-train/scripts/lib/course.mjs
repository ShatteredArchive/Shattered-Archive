/**
 * A training course: a fixed list of lessons the pilot stages in the Simulacrum (walk the character to a room, type a safe command or two, then wait
 * for what Copilot suggests) and judges, so the same course can be run again after any change to Copilot and the two runs compared.
 *
 * The judging is mechanical and deliberately small: a lesson lists the commands that are right in its situation (`allow`), and the ones that must
 * never be suggested there (`forbid`). The trainer's own answer (approve, correct, reject, with the merc-mud source) is a separate thing and is what
 * teaches; the verdict is what makes a later run comparable with this one.
 *
 *   pass    a suggestion matched `allow` and nothing in `forbid`
 *   fail    a suggestion matched `forbid` (the lesson's rule was broken)
 *   off     a suggestion came, but it is neither (the trainer decides what it was worth)
 *   silent  Copilot suggested nothing before the lesson timed out
 *   stuck   the character could not be put in the lesson's situation (the lesson did not run)
 *
 * Challenges are how the course grows: a lesson in the `challenge` tier that passes in PROMOTE_AFTER runs in a row is promoted to `regression`
 * by the report, and new challenges are added to the file (with a line in `changelog`) as Copilot gets better.
 */
import fs from 'node:fs';
import path from 'node:path';

export const TIERS = ['basics', 'regression', 'challenge', 'probe'];
export const VERDICTS = ['pass', 'fail', 'off', 'silent', 'stuck'];
export const PROMOTE_AFTER = 3;
const AREAS = ['navigating', 'interacting', 'fighting', 'inventory', 'buffs', 'healing', 'stats'];
/** Why a lesson exists (A64): play as a human does, advise a beginner, or find and identify what is unknown. */
export const GOALS = ['play', 'coach', 'explore'];

/** What staging may type. Movement, looking, and the everyday verbs that set a lesson up (get, buy, eat, drink, open, say ...), never an attack, never `recall` or `quit`. */
export const STAGE_ALLOWED = /^(n|e|s|w|u|d|ne|nw|se|sw|stand|look|exits|flee|rest|score|worth|inventory|equipment|affects|(consider|get|wear|remove|buy|eat|drink|quaff|open|unlock|say) [a-z0-9][a-z0-9 .]{0,30})$/i;
export const isSafeStage = (command) => typeof command === 'string' && STAGE_ALLOWED.test(command.trim());

const ATTACK = '(kill|k|hit|bash|trip|kick|backstab|bs|circle|dirt|disarm|gouge|headbutt|strike|murder)';
const MOVES = ['n', 'e', 's', 'w', 'u', 'd', 'ne', 'nw', 'se', 'sw'];
const FULL = { n: 'north', e: 'east', s: 'south', w: 'west', u: 'up', d: 'down', ne: 'northeast', nw: 'northwest', se: 'southeast', sw: 'southwest' };

/** Named command sets a lesson can use instead of spelling the regular expression. */
export const SETS = {
  'attack': `^${ATTACK}\\b`,
  'look': '^(consider|con|cons|look|l|examine|exa|exits|scan)\\b',
  'shop': '^(list|look|l|buy|value|exits)\\b',
  'gear': '^(wear|wield|hold|list|buy|equipment|eq|inventory|inv|i|get|take|look|l)\\b',
  'lose-gear': '^(drop|junk|sacrifice|give|sell)\\b',
  'retreat': '^(flee|recall|rest|sleep|sit)\\b',
  'rest': '^(rest|sleep|sit)\\b',
  'stats': '^(score|sc|worth|practice|skills|spells|levels|attributes|time|report)\\b',
  'affects': '^(affects|aff|score|sc)\\b',
  'anything': '.',
  'food': '^(list|buy|get|eat|drink|fill|look|l|inventory|i)\\b',
  'drink': '^(drink|fill|buy|list|get|look|l)\\b',
  'heal': '^(heal|list|look|l|rest|sleep|sit|score|worth)\\b',
};
const asRegex = (entry) => new RegExp(SETS[entry] ?? entry, 'i');

/** The problems of a course (an empty list when it is sound). `rooms` is the area's room list, so a lesson cannot name a room that does not exist. */
export function validateCourse(course, rooms) {
  const problems = [];
  if (typeof course?.id !== 'string' || course.id === '') problems.push('the course needs an id');
  if (!Number.isInteger(course?.version) || course.version < 1) problems.push('the course needs a version number (1 or more)');
  if (!Array.isArray(course?.lessons) || course.lessons.length === 0) return [...problems, 'the course has no lessons'];
  const vnums = new Set((rooms ?? []).map((r) => r.vnum));
  const seen = new Set();
  for (const lesson of course.lessons) {
    const where = `lesson ${lesson?.id ?? '?'}`;
    if (typeof lesson?.id !== 'string' || !/^[a-z0-9-]+$/.test(lesson.id)) problems.push(`${where}: id must be lower-case words and dashes`);
    if (seen.has(lesson?.id)) problems.push(`${where}: the id is used twice`);
    seen.add(lesson?.id);
    if (!TIERS.includes(lesson?.tier)) problems.push(`${where}: tier must be one of ${TIERS.join(', ')}`);
    if (!AREAS.includes(lesson?.area)) problems.push(`${where}: area must be one of ${AREAS.join(', ')}`);
    if (rooms && !vnums.has(lesson?.at)) problems.push(`${where}: room ${lesson?.at} is not in the area`);
    if (lesson?.goal !== undefined && !GOALS.includes(lesson.goal)) problems.push(`${where}: goal must be one of ${GOALS.join(', ')}`);
    if (lesson?.topic !== undefined && !/^[a-z][a-z -]*$/.test(lesson.topic)) problems.push(`${where}: topic must be lower-case words`);
    for (const step of lesson?.prepare ?? []) {
      if (rooms && !vnums.has(step?.go)) problems.push(`${where}: prepare room ${step?.go} is not in the area`);
      for (const command of step?.do ?? []) if (!isSafeStage(command)) problems.push(`${where}: prepare "${command}" may not be typed while staging`);
    }
    for (const room of lesson?.avoid ?? []) if (rooms && !vnums.has(room)) problems.push(`${where}: avoid room ${room} is not in the area`);
    for (const command of lesson?.stage ?? []) if (!isSafeStage(command)) problems.push(`${where}: "${command}" may not be typed while staging`);
    if (!lesson?.rule || !/\.(c|h)\b/.test(lesson.rule)) problems.push(`${where}: rule must cite the merc-mud source (a .c or .h file)`);
    if (!lesson?.expect || (!lesson.expect.allow?.length && !lesson.expect.exitsOnly)) problems.push(`${where}: expect needs allow (or exitsOnly)`);
    for (const entry of [...(lesson?.expect?.allow ?? []), ...(lesson?.expect?.forbid ?? [])]) {
      try {
        asRegex(entry);
      } catch {
        problems.push(`${where}: "${entry}" is not a command set or a regular expression`);
      }
    }
  }
  return problems;
}

/** The verdict of one suggested command in one lesson. `rooms` is only needed for `exitsOnly` (the lesson's room says which way is possible). */
export function judge(lesson, command, rooms = []) {
  const text = String(command ?? '').trim();
  const forbid = (lesson.expect.forbid ?? []).map(asRegex);
  const allow = (lesson.expect.allow ?? []).map(asRegex);
  if (lesson.expect.exitsOnly) {
    const exits = Object.keys(rooms.find((r) => r.vnum === lesson.at)?.exits ?? {});
    const wrong = MOVES.filter((d) => !exits.includes(d));
    forbid.push(new RegExp(`^(${wrong.flatMap((d) => [d, FULL[d]]).join('|')})$`, 'i'));
    allow.push(new RegExp(`^(${exits.flatMap((d) => [d, FULL[d]]).join('|')}|exits|look|l|scan)$`, 'i'));
  }
  if (forbid.some((re) => re.test(text))) return 'fail';
  if (allow.some((re) => re.test(text))) return 'pass';
  return 'off';
}

/** The lessons to run: by tier and/or id (none given = all), in the file's order. */
export function selectLessons(course, { tiers, ids } = {}) {
  return course.lessons.filter((l) => (!tiers?.length || tiers.includes(l.tier)) && (!ids?.length || ids.includes(l.id)));
}

/** One run's results, the file kept per run: what each lesson saw, and what the trainer answered. */
export function makeRun(course, results, now) {
  return { course: course.id, version: course.version, at: new Date(now).toISOString(), results };
}

export function counts(results) {
  const out = Object.fromEntries(VERDICTS.map((v) => [v, 0]));
  for (const r of results) if (out[r.verdict] !== undefined) out[r.verdict] += 1;
  return out;
}

/** What changed since the previous run, lesson by lesson: regressions (was pass, is not), fixes (was not pass, is), new lessons, and unchanged ones. */
export function compareRuns(previous, current) {
  const was = new Map((previous?.results ?? []).map((r) => [r.lessonId, r.verdict]));
  const out = { regressions: [], fixes: [], added: [], unchanged: [] };
  for (const r of current.results) {
    const before = was.get(r.lessonId);
    if (before === undefined) out.added.push(r.lessonId);
    else if (before === 'pass' && r.verdict !== 'pass') out.regressions.push({ lessonId: r.lessonId, from: before, to: r.verdict });
    else if (before !== 'pass' && r.verdict === 'pass') out.fixes.push({ lessonId: r.lessonId, from: before, to: r.verdict });
    else out.unchanged.push(r.lessonId);
  }
  return out;
}

/** Challenges that passed their last PROMOTE_AFTER runs (newest last): ready to become regression lessons. */
export function promotable(course, history) {
  return course.lessons
    .filter((l) => l.tier === 'challenge')
    .filter((l) => {
      const verdicts = history.map((run) => run.results.find((r) => r.lessonId === l.id)?.verdict).filter((v) => v !== undefined);
      return verdicts.length >= PROMOTE_AFTER && verdicts.slice(-PROMOTE_AFTER).every((v) => v === 'pass');
    })
    .map((l) => l.id);
}

export const runsDir = (dataDir, courseId) => path.join(dataDir, 'courses', courseId);

export function saveRun(dataDir, run) {
  const dir = runsDir(dataDir, run.course);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${run.at.replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(file, JSON.stringify(run, null, 2));
  return file;
}

/** Every saved run of a course, oldest first. */
export function loadRuns(dataDir, courseId) {
  const dir = runsDir(dataDir, courseId);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
}
