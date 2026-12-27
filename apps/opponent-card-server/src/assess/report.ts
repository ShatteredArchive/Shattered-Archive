// The markdown the assessment writes: a section on a player's card, and one file for each race and class.

import { LEVEL, MIN_PEERS, OTHER_GEAR_HP, RED_READINGS, SOLID_READINGS, type Assessment, type GroupSummary, type Position, type Theoretical } from './assess.js';

import { withSection } from './section.js';

const HEADING = '## Assessment';
const status = (position: Position | null): string => (position ?? 'unknown').toUpperCase();

const FLAG_LINES = { red: '**Red flag**', unusual: '**Unusual**', none: '**Nothing unusual**' } as const;
const assumed = ({ set }: Theoretical): string => `+${set} set`;

export function section({ flag, why, theoretical, levelPosition, peerPosition, peers, readings }: Assessment): string {
  const lines = [
    HEADING,
    '',
    `- ${flag ? FLAG_LINES[flag] : '**Flag unknown**'}${why ? `: ${why}` : ''}`,
    `- **${status(levelPosition)}** hp for their level`,
    `- **${status(peerPosition)}** hp against **${peers}** ${peers === 1 ? 'peer' : 'peers'}`,
    `- **${readings}** ${readings === 1 ? 'reading' : 'readings'}`,
    theoretical
      ? `- **${theoretical.hp}** theoretical max (${assumed(theoretical)}), **${theoretical.hp + OTHER_GEAR_HP}** with other hp gear`
      : '- **UNKNOWN** theoretical max',
  ];
  return `${lines.join('\n')}\n`;
}

export function baseLine({ theoretical }: Assessment): string {
  return `- Theoretical max: ${theoretical ? `${theoretical.hp} (${assumed(theoretical)})` : 'unknown'}`;
}

/** The card with the theoretical max under its likely base HP, replacing any already there. */
export function withBaseLine(card: string, assessment: Assessment | null): string {
  const without = card.replace(/\r?\n- (Expected base HP|Theoretical max):.*/g, '');
  return assessment ? without.replace(/^- Likely base HP:.*$/m, (line) => `${line}\n${baseLine(assessment)}`) : without;
}

/** The card with its assessment section replaced, or added. Null removes it. */
export const withAssessment = (card: string, assessment: Assessment | null): string =>
  withSection(card, HEADING, assessment ? section(assessment) : null);

export function groupFile(summary: GroupSummary, usualGap: number | null): string {
  const { calculator } = summary;
  const lines = [`# ${summary.group}`, ''];
  if (summary.review) lines.push('**Flagged for review:** many of these players differ from the calculator the same way.', '');
  if (summary.players < MIN_PEERS) lines.push(`Fewer than ${MIN_PEERS} players: too few to rely on.`, '');
  lines.push(
    `- Players: ${summary.players} (level 51, ${SOLID_READINGS} or more readings)`,
    `- Left out as red-flagged or far outliers: ${summary.excluded}`,
    `- Low: ${summary.lowest} to ${summary.thirds[0]}`,
    `- Mid: ${summary.thirds[0]} to ${summary.thirds[1]}`,
    `- High: ${summary.thirds[1]} to ${summary.highest}`,
    `- Median: ${summary.median}`,
    '',
    '## Against the calculator',
    '',
  );
  if (!calculator) lines.push('No calculator figure.');
  else {
    lines.push(
      `- Expected (level-up and training HP plus gear): ${calculator.min} to ${calculator.max}`,
      `- Of ${calculator.players} estimates: ${calculator.below} below that range, ${calculator.inside} inside, ${calculator.above} above`,
      `- Median distance above the level-up and training average: ${calculator.gap}` +
        (usualGap === null ? '' : ` (all players: ${usualGap})`),
    );
  }
  return `${lines.join('\n')}\n`;
}

export function indexFile(by: 'class' | 'race', groups: readonly GroupSummary[], usualGap: number | null): string {
  const rows = groups.map(
    (g) =>
      `| [${g.group}](${encodeURIComponent(fileName(g.group))}) | ${g.players} | ${g.thirds[0]} to ${g.thirds[1]} | ${g.median} | ` +
      `${g.calculator ? g.calculator.gap : '-'} | ${g.review ? 'review' : g.players < MIN_PEERS ? 'too few' : ''} |`,
  );
  return [
    `# Base HP by ${by}`,
    '',
    'Estimates from fight logs, not the game\'s figures, and they include gear. Expected figures include every training session spent on HP. Compare',
    `groups with each other first. Usual distance above the calculator average: ${usualGap ?? 'unknown'}. A difference of 25 or 50 HP is`,
    'far below what these estimates can see.',
    '',
    `| ${by === 'class' ? 'Class' : 'Race'} | Players | Middle third | Median | Above calculator average | Note |`,
    '| --- | --- | --- | --- | --- | --- |',
    ...rows,
    '',
  ].join('\n');
}

/** One level 51 or other player with a theoretical max, for the list of those above it. */
export interface Ranged {
  level: number;
  race: string;
  cls: string;
  /** The likely band around the estimate. */
  band: { low: number; high: number };
  assessment: Assessment & { theoretical: Theoretical };
}

/** Readings below which an estimate is too shaky to list. */
const LISTED_READINGS = 4;

const TABLE = [
  '| Name | Race and class | Likely (band) | Theoretical max | Set | Over by | Why | Readings |',
  '| --- | --- | --- | --- | --- | --- | --- | --- |',
];

/** Red flags, unusual players, and apart from those the ones only their high estimate puts over; each the furthest over first. */
export function outOfRangeFile(players: readonly Ranged[]): string {
  const enough = players.filter((player) => player.level === LEVEL && player.assessment.readings >= LISTED_READINGS);
  const listed = (title: string, flag: 'red' | 'unusual', swings = false): string[] => {
    const rows = enough
      .filter((player) => player.assessment.flag === flag && (player.assessment.why === 'swings high') === swings)
      .map((player) => ({ ...player, over: player.assessment.likely - player.assessment.theoretical.hp }))
      .sort((a, b) => b.over - a.over || a.assessment.name.localeCompare(b.assessment.name))
      .map(({ race, cls, band, over, assessment: { name, likely, theoretical, readings, why } }) =>
        `| ${name} | ${race} ${cls} | ${likely} (${band.low} to ${band.high}) | ${theoretical.hp} | +${theoretical.set} | ` +
        `${over} | ${why} | ${readings}${readings < SOLID_READINGS ? ' (thin)' : ''} |`,
      );
    return [`## ${title} (${rows.length})`, '', ...(rows.length > 0 ? [...TABLE, ...rows] : ['None.']), ''];
  };
  return [
    '# Above the theoretical max',
    '',
    `${enough.length} level ${LEVEL} players with ${LISTED_READINGS} or more readings.`,
    '',
    '- Theoretical max: best rolls, all training on HP, the crafted set their class likely wears, no other gear.',
    `- Other HP gear adds up to ${OTHER_GEAR_HP}; many wear far less.`,
    `- Red flag: likely more than ${OTHER_GEAR_HP} over, or even the low estimate over. Needs ${RED_READINGS} readings.`,
    '- Unusual: likely over, or a red case with too few readings.',
    `- Watch: the high estimate is more than ${OTHER_GEAR_HP} over.`,
    '- Estimates come from fight logs, not the game. "Over by" is likely minus theoretical max.',
    '',
    ...listed('Red flags', 'red'),
    ...listed('Unusual', 'unusual'),
    ...listed('Watch: likely is within, only the high estimate is far over', 'unusual', true),
  ].join('\n');
}

export const fileName = (group: string): string => `${group.replace(/[^A-Za-z0-9 -]/g, '')}.md`;
