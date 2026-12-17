#!/usr/bin/env node
/**
 * The training pilot: a VISIBLE browser window that signs in to the Simulacrum, plays the throwaway character, turns Claude training on in the
 * Copilot window and then answers Copilot's suggestions as Claude directs, through two files in the rendezvous folder:
 *
 *   pending.json   written by the pilot: the suggestion on screen (id, command, rationale, kind, sphere, situation) and the end of the game screen
 *   answer.json    written by Claude: { id, action: approve | correct | reject | wait, command?, why? } or { action: stop }  (see lib/answers.mjs)
 *   error.json     written by the pilot when an answer is refused (what is wrong); the pilot keeps waiting for a better one
 *
 *   node .claude/skills/copilot-train/scripts/pilot.mjs --account <test-account.local.json> --character <character.local.json> \
 *        --dir <rendezvous folder> --session <session log .jsonl> [--max-minutes 60]
 *        [--course .claude/skills/copilot-train/course/fire-field.json [--tier basics,regression] [--lesson id,id]]
 *
 * With --course the pilot also PLAYS the course (lib/course.mjs): for each lesson it walks the character to the lesson's room, types the lesson's safe
 * staging commands, waits for the next suggestion, judges it (pass, fail, off, silent, stuck) and puts it in pending.json with the lesson on it.
 * Claude answers it exactly as in a free session. The run is saved with its verdicts and compared with the previous run of the same course.
 *
 * The window is always visible (lib/headed.mjs refuses a hidden one) so the owner can watch every screen. The pilot dials only the Simulacrum.
 * It never starts the game server, the Copilot server or a model; those are the owner's. Training turns itself off when the pilot ends.
 */
/* global console, process, setTimeout */
import fs from 'node:fs';
import path from 'node:path';
import { withPage } from 'file:///C:/Projects/Shattered-AI/tools/browser-test/lib/browser.mjs';
import { validateAnswer } from './lib/answers.mjs';
import { compareRuns, counts, isSafeStage, judge, loadRuns, makeRun, promotable, saveRun, selectLessons, validateCourse } from './lib/course.mjs';
import { loadAreas, locate, route } from './lib/firefield.mjs';
import { pilotLaunchOptions } from './lib/headed.mjs';
import { enterSimulacrum, loadCharacter, screenText, SIM_SITE, tailLines } from './lib/simulacrum.mjs';
import { appendEntry, entryFor, maskSecrets } from './lib/sessionLog.mjs';
import { COPILOT_BASE, setLogSource } from './lib/logsource.mjs';
import { applyAnswer, readCards, startTraining, stopTraining } from './lib/ui.mjs';

function argument(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] !== undefined ? process.argv[i + 1] : fallback;
}
const need = (name) => {
  const value = argument(name);
  if (value === undefined) throw new Error(`--${name} is required`);
  return value;
};
const list = (name) => (argument(name) ?? '').split(',').map((s) => s.trim()).filter(Boolean);

const account = JSON.parse(fs.readFileSync(need('account'), 'utf8'));
const character = loadCharacter(need('character'));
const dir = path.resolve(need('dir'));
const sessionFile = path.resolve(need('session'));
const dataDir = path.resolve(argument('data', path.join(path.dirname(sessionFile), '..')));
const maxMs = Number(argument('max-minutes', '60')) * 60_000;
fs.mkdirSync(dir, { recursive: true });
const pendingFile = path.join(dir, 'pending.json');
const answerFile = path.join(dir, 'answer.json');
const errorFile = path.join(dir, 'error.json');
const log = (text) => console.log(`[pilot ${new Date().toISOString().slice(11, 19)}] ${text}`);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const launch = pilotLaunchOptions(process.argv.slice(2), process.env); // throws when a hidden browser was asked for
for (const file of [pendingFile, answerFile, errorFile]) fs.rmSync(file, { force: true });

const courseFile = argument('course');
const course = courseFile ? JSON.parse(fs.readFileSync(path.resolve(courseFile), 'utf8')) : undefined;
const area = course ? loadAreas(course.areaFiles ?? ['firefield.are']) : undefined;
if (course) {
  const problems = validateCourse(course, area.rooms);
  if (problems.length) throw new Error(`the course is not sound:\n  ${problems.join('\n  ')}`);
}

/**
 * Waits for Claude's answer to the card on screen and applies it. Returns { status: 'applied', answer } | { status: 'stop' } | { status: 'wait' } |
 * { status: 'timeout' }.
 */
async function awaitAnswer(game, card, started, extra = {}) {
  fs.writeFileSync(pendingFile, JSON.stringify({ ...card, ...extra, screen: maskSecrets(tailLines(await screenText(game), 25), [character.password, account.password]), at: new Date().toISOString() }, null, 2));
  log(`pending ${card.id}: ${card.command}  (${card.sphere}/${card.kind})${extra.lesson ? `  [${extra.lesson.id}: ${extra.lesson.verdict}]` : ''} — waiting for answer.json`);
  while (Date.now() - started < maxMs) {
    await sleep(500);
    if (!fs.existsSync(answerFile)) continue;
    let raw;
    try {
      raw = JSON.parse(fs.readFileSync(answerFile, 'utf8'));
    } catch {
      continue; // half-written: read it again in a moment
    }
    const checked = validateAnswer(raw, card.id);
    fs.rmSync(answerFile, { force: true });
    if (!checked.ok) {
      fs.writeFileSync(errorFile, JSON.stringify({ id: card.id, problem: checked.problem }, null, 2));
      log(`answer refused: ${checked.problem}`);
      continue;
    }
    fs.rmSync(errorFile, { force: true });
    const answer = checked.answer;
    if (answer.action === 'stop') return { status: 'stop' };
    if (answer.action === 'wait') {
      await sleep(5000);
      return { status: 'wait' };
    }
    // A card lives 60 s on the server (apps/copilot-server suggest/service.ts ttl) and goes when the situation moves on, so the trainer's answer
    // may arrive after it is gone. Copilot makes a new suggestion for the same situation within seconds: hold the answer for the same command.
    let target = card;
    let present = (await readCards(game)).find((c) => c.command === card.command);
    for (const until = Date.now() + 90_000; !present && Date.now() < until; ) {
      await sleep(2000);
      present = (await readCards(game)).find((c) => c.command === card.command);
    }
    fs.rmSync(pendingFile, { force: true });
    if (!present) {
      log(`expired ${card.id}: the card went before the answer and "${card.command}" did not come back in 90 s`);
      return { status: 'expired', answer };
    }
    target = present;
    try {
      await applyAnswer(game, target, answer);
    } catch (error) {
      log(`could not apply ${answer.action} to "${card.command}": ${String(error.message).split('\n')[0]}`);
      return { status: 'failed', answer };
    }
    log(`${answer.action} ${card.id}`);
    await sleep(1200);
    return { status: 'applied', answer };
  }
  return { status: 'timeout' };
}

/** Walks the character to the lesson's room and types its staging commands. Everything typed passes isSafeStage. Returns { ok, room, note }. */
async function stage(game, send, lesson, last) {
  const type = async (command, ms = 1000) => {
    if (!isSafeStage(command)) throw new Error(`refusing to type "${command}" while staging`);
    await send(command);
    await sleep(ms);
  };
  const where = async () => locate(area.rooms, tailLines(await screenText(game), 40));
  await type('stand', 700);
  await type('look', 900);
  let room = (await where()) ?? last;
  const walk = async (target) => {
    for (let step = 0; step < 40 && room !== target; step += 1) {
      const path_ = room === undefined ? undefined : route(area.rooms, room, target, lesson.avoid);
      if (!path_) return { ok: false, room, note: room === undefined ? 'the screen does not show which room this is' : `no way from ${room} to ${target}` };
      await type(path_[0], 1100);
      const text = tailLines(await screenText(game), 8).join('\n');
      if (/still fighting/i.test(text)) await type('flee', 1500);
      await type('look', 700);
      room = (await where()) ?? room;
    }
    return room === target ? { ok: true, room } : { ok: false, room, note: 'did not arrive in 40 steps' };
  };
  for (const step of lesson.prepare ?? []) {
    const gone = await walk(step.go);
    if (!gone.ok) return gone;
    for (const command of step.do ?? []) await type(command, 900);
  }
  const arrived = await walk(lesson.at);
  if (!arrived.ok) return arrived;
  for (const command of lesson.stage ?? []) await type(command, 900);
  return { ok: true, room };
}

/**
 * Before the first lesson: the model is cold (it loads on the first switch-on) and Copilot makes its own opening suggestions (who the character is),
 * so a lesson staged straight away would read as "silent" for a reason that is not the lesson's. Wait for the first card (up to --warmup-seconds,
 * default 240), then give the trainer every card on screen as a free answer, tagged `warmup`, so the lessons start from an empty window.
 */
async function warmUp(game, started) {
  const until = Date.now() + Number(argument('warmup-seconds', '240')) * 1000;
  let cards = await readCards(game);
  while (cards.length === 0 && Date.now() < until) {
    await sleep(2000);
    cards = await readCards(game);
  }
  log(cards.length ? `warm-up: ${cards.length} card(s) on screen` : 'warm-up: no suggestion came in time (the lessons start anyway)');
  const info = { id: 'warmup', tier: 'warmup', area: 'other', title: 'Not part of a lesson: what Copilot suggests on its own', verdict: 'off' };
  for (const card of cards.slice(0, 6)) {
    const outcome = await awaitAnswer(game, card, started, { lesson: info });
    if (outcome.status === 'applied') appendEntry(sessionFile, { ...entryFor(card, outcome.answer, Date.now()), lesson: 'warmup', tier: 'warmup' });
    if (outcome.status === 'stop' || outcome.status === 'timeout') return false;
  }
  return true;
}

async function playCourse(game, send, started) {
  const lessons = selectLessons(course, { tiers: list('tier'), ids: list('lesson') });
  log(`course ${course.id} v${course.version}: ${lessons.length} lessons`);
  if (!(await warmUp(game, started))) return;
  const results = [];
  let room;
  let stopping = false;
  for (const lesson of lessons) {
    if (stopping || Date.now() - started > maxMs) break;
    const staged = await stage(game, send, lesson, room);
    room = staged.room ?? room;
    if (!staged.ok) {
      log(`${lesson.id}: stuck (${staged.note})`);
      results.push({ lessonId: lesson.id, tier: lesson.tier, area: lesson.area, verdict: 'stuck', note: staged.note });
      continue;
    }
    const before = new Set((await readCards(game)).map((c) => c.id));
    // The model needs 60 to 100 s for a suggestion, and one is shown only while the character stays in the situation it was made for (suggest/service.ts
    // current()), so the character stands still and waits: 300 s by default, a lesson's own waitSeconds or --wait-seconds overrides it.
    const until = Date.now() + Number(argument('wait-seconds', lesson.waitSeconds ?? 300)) * 1000;
    let card;
    while (!card && Date.now() < until && !stopping) {
      card = (await readCards(game)).find((c) => !before.has(c.id));
      if (!card) await sleep(1500);
    }
    if (!card) {
      log(`${lesson.id}: silent`);
      results.push({ lessonId: lesson.id, tier: lesson.tier, area: lesson.area, verdict: 'silent' });
      continue;
    }
    const verdict = judge(lesson, card.command, area.rooms);
    const info = { id: lesson.id, tier: lesson.tier, area: lesson.area, title: lesson.title, rule: lesson.rule, teaches: lesson.teaches, expect: lesson.expect, verdict };
    let outcome = await awaitAnswer(game, card, started, { lesson: info });
    for (let again = 0; outcome.status === 'wait' && again < 3; again += 1) outcome = await awaitAnswer(game, card, started, { lesson: info });
    const result = { lessonId: lesson.id, tier: lesson.tier, area: lesson.area, verdict, command: card.command, rationale: card.rationale };
    if (outcome.status === 'applied') {
      Object.assign(result, { action: outcome.answer.action });
      if (outcome.answer.command) result.corrected = outcome.answer.command;
      if (outcome.answer.why) result.why = outcome.answer.why;
      appendEntry(sessionFile, { ...entryFor(card, outcome.answer, Date.now()), lesson: lesson.id, tier: lesson.tier, verdict });
    }
    else if (outcome.status === 'expired' || outcome.status === 'failed') result.note = outcome.status === 'expired' ? 'the card went before the answer' : 'the answer could not be applied';
    results.push(result);
    if (outcome.status === 'stop' || outcome.status === 'timeout') stopping = true;
  }
  const run = { ...makeRun(course, results, Date.now()), waitSeconds: Number(argument('wait-seconds', '300')), selection: { tiers: list('tier'), lessons: list('lesson') } };
  const history = loadRuns(dataDir, course.id);
  const diff = compareRuns(history[history.length - 1], run);
  const file = saveRun(dataDir, run);
  const report = { run: path.basename(file), counts: counts(results), compared: diff, promote: promotable(course, [...history, run]) };
  fs.writeFileSync(path.join(dir, 'report.json'), JSON.stringify(report, null, 2));
  log(`course done: ${JSON.stringify(report.counts)}; regressions: ${diff.regressions.length}; fixes: ${diff.fixes.length}; saved ${file}`);
}

await withPage(
  SIM_SITE,
  async (page) => {
    const { game, send } = await enterSimulacrum(page, { account, character, log });
    await page.close(); // only the game client stays, in front, where the owner watches
    await game.bringToFront();
    // Copilot follows ONE game-log folder: the Simulacrum's is written apart from the production game's, so tell it which to read before it is
    // switched on. The refusal (folder not mounted) stops the session here instead of letting it wait on logs that never come.
    const copilotUrl = argument('copilot-url', COPILOT_BASE);
    await setLogSource(game, 'sandbox', copilotUrl);
    log('Copilot follows the Simulacrum logs');
    try {
      const connections = await startTraining(game);
      log(`receiving from ${connections.receiving}, sending to ${connections.sending}`);
      log('training is on; waiting for suggestions');

      const started = Date.now();
      if (course) {
        await playCourse(game, send, started);
      } else {
        let stopping = false;
        const seen = new Set();
        while (!stopping && Date.now() - started < maxMs) {
          const card = (await readCards(game)).find((c) => !seen.has(c.id));
          if (!card) {
            await sleep(1500);
            continue;
          }
          const outcome = await awaitAnswer(game, card, started);
          if (outcome.status === 'stop' || outcome.status === 'timeout') stopping = true;
          if (outcome.status === 'applied') appendEntry(sessionFile, entryFor(card, outcome.answer, Date.now()));
          if (outcome.status !== 'wait') seen.add(card.id);
        }
      }
      await stopTraining(game);
      log('training is off; the session ended');
    } finally {
      // whatever happened, the owner's own Copilot goes back to the production game's logs
      await setLogSource(game, 'dsl', copilotUrl).catch((error) => log(`could not move Copilot back to the production logs: ${error.message}`));
    }
  },
  launch,
);
