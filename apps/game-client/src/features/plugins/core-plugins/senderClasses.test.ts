// Every core plugin that sends game commands declares how it treats the emergency stop (RUNLOOP-06). A new sender fails here until
// it is given a class, and a job or automatic sender fails until it is connected to the stop.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * job: ends on the stop (onEmergencyStop). automatic: held while the stop holds. own-command: sends only what the player's own
 * command asks for. reaction: a defence that keeps running, by the owner's decision.
 */
type SenderClass = 'job' | 'automatic' | 'own-command' | 'reaction';

const CLASSES: Record<string, SenderClass[]> = {
  'auto-group': ['reaction'],
  'auto-rescue': ['reaction'],
  brew: ['own-command'],
  'crafting-helper': ['job'],
  disarm: ['reaction'],
  enchant: ['job', 'own-command'],
  gourd: ['job', 'own-command'],
  'level-progress': ['automatic', 'own-command'],
  respell: ['reaction'],
  roller: ['automatic'],
  standup: ['reaction'],
  'warlock-alphabet': ['own-command'],
};

const SUFFIX = '.plugin.ts';
const sources = new Map(
  readdirSync(__dirname)
    .filter((f) => f.endsWith(SUFFIX))
    .map((f) => [
      f.slice(0, -SUFFIX.length),
      // comments mention sendCommand without sending
      readFileSync(join(__dirname, f), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, ''),
    ]),
);
const sends = (source: string) => /sendCommand\s*\(|executeAlias\s*\(|shatteredarchive:send-command/.test(source);

it('classifies exactly the plugins that send commands', () => {
  const senders = [...sources].filter(([, source]) => sends(source)).map(([name]) => name);

  expect(senders.sort()).toEqual(Object.keys(CLASSES).sort());
});

it.each(Object.entries(CLASSES))('%s is connected to the stop the way its class says', (name, classes) => {
  const source = sources.get(name)!;

  expect(/\bonEmergencyStop\b/.test(source)).toBe(classes.includes('job'));
  if (classes.includes('job')) expect(source).toContain('mayStartAutomation(');
  if (classes.includes('automatic')) expect(source).toContain('isEmergencyStopHeld(');
  if (!classes.includes('job') && !classes.includes('automatic')) expect(source).not.toContain('emergencyStop');
});

// The quest engine is not a plugin any more (the quest bot plugin was retired), so it is declared here: a job that ends on the stop.
describe('the quest engine is a job connected to the emergency stop', () => {
  const read = (rel: string) =>
    readFileSync(join(__dirname, rel), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');
  const engine = read('../../questing/questEngine.ts');
  const hook = read('../../../hooks/useQuesting.ts');

  it('sends commands, so it needs a class', () => {
    expect(sends(engine)).toBe(true);
  });

  it('refuses a script start while the stop holds, and ends on the stop', () => {
    expect(engine).toContain('mayStartAutomation(');
    expect(engine).toMatch(/function onEmergencyStop\b/);
    expect(hook).toContain("onEmergencyStop('questing'");
  });

  it('is not a registered plugin any more', () => {
    expect([...sources.keys()]).not.toContain('questbot');
  });
});
