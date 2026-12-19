/**
 * The marks a picture holds, as a list a legend can read.
 *
 * `renderSvg` writes the ids of the marks it drew on the root element (`data-marks="walked,door"`, the canonical order of `MARK_IDS`, empty when the
 * picture has none), the way it writes `data-sectors` for the terrains. Every legend (the C# page, the game window, the Mapper) keeps a row for a mark only
 * while its id is in that list, so a key can never be out of step with a mark: a mark that is drawn without an id here is explained by no legend, and a
 * legend row that names an id this list does not hold can never show. Pure: no DOM, no clock.
 */

/** Every mark a legend can explain, in the order the legends list them. */
export const MARK_IDS = [
  'walked', // a line for an exit someone walked both ways
  'candidate', // a line for an exit that is on the map but not confirmed
  'conflict', // a line for an exit the sources disagree about
  'gap', // a `?` chip: an exit nobody has followed
  'offpage', // a `→` chip: an exit that leaves the area
  'beyond', // a faded room past the edge of the area
  'door', // a door on an exit
  'locked', // a locked door on an exit
  'stairs', // an up or down mark on a room
  'twist', // a round chip: an exit that does not lead straight on
  'teleport', // a square chip: an exit that lands far away
  'oneway', // an arrowhead on a join that has no way back
  'pill', // an IN, OUT, END or 1-WAY label on a maze room
  'maze', // a room drawn as a maze, loop, teleport or tangled room
  'arealink', // an arrow between two area boxes on a continent
] as const;

export type MarkId = (typeof MARK_IDS)[number];

/** The attribute value for a set of marks: the ids in `MARK_IDS` order, comma separated, empty for none. */
export function formatMarks(marks: ReadonlySet<MarkId>): string {
  return MARK_IDS.filter((id) => marks.has(id)).join(',');
}

/** The marks an attribute value names. Absent, empty and unknown ids give nothing: a picture of a newer renderer never makes an older legend throw. */
export function parseMarks(value: string | null | undefined): ReadonlySet<MarkId> {
  const marks = new Set<MarkId>();
  if (!value) return marks;
  for (const part of value.split(',')) {
    const id = part.trim();
    if ((MARK_IDS as readonly string[]).includes(id)) marks.add(id as MarkId);
  }
  return marks;
}

/** The text of an SVG's opening tag. The renderer escapes `>` in every value, so the first `>` closes it. */
function rootTag(svg: string): string {
  const end = svg.indexOf('>');
  return svg.startsWith('<svg') && end > 0 ? svg.slice(0, end) : '';
}

function rootAttribute(svg: string, name: string): string | null {
  const found = new RegExp(`\\s${name}="([^"]*)"`).exec(rootTag(svg));
  return found === null ? null : found[1];
}

/** The marks of a picture given as text (a picture with no `data-marks`, such as a message, holds none). */
export function marksOfSvg(svg: string): ReadonlySet<MarkId> {
  return parseMarks(rootAttribute(svg, 'data-marks'));
}

/** The terrain sectors a picture names in `data-sectors`, in the palette's order. */
export function sectorsOfSvg(svg: string): string[] {
  const value = rootAttribute(svg, 'data-sectors');
  return value === null ? [] : value.split(',').filter((sector) => sector !== '');
}
