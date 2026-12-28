// Brings the People plugin's list up to date from the public clan and kingdom rosters, and adds everyone on them.

/** One row of a roster, as fetch-rosters.mjs stores it. */
export interface Member {
  name: string;
  race: string;
  class: string;
  sex: string;
  level: number;
  lastLogin: string;
  /** The page's name, such as "newthalos" or "black_robes". */
  org: string;
  orgType: 'clan' | 'kingdom';
}

/** A person as the People plugin stores one, with what only the roster knows. */
export interface Person {
  name: string;
  level?: number;
  race?: string;
  class?: string;
  sex?: 'male' | 'female';
  org?: string;
  orgType?: string;
  lastLogin?: string;
  /** "roster": not in the export. */
  source?: 'roster';
  /** false: their clan or kingdom has a roster and they are not on it. */
  onRoster?: false;
  [other: string]: unknown;
}

/** The kingdoms the who list prints short. */
const KINGDOMS: Record<string, string> = {
  althainia: 'AL', arkane: 'AR', newthalos: 'NT', shalonesti: 'SH', thaxanos: 'THAX', verminasia: 'VR',
};

/** The clan or kingdom as the export writes it. */
export const storedOrg = ({ org, orgType }: Pick<Member, 'org' | 'orgType'>): string =>
  (orgType === 'kingdom' ? KINGDOMS[org] : undefined) ??
  org.split('_').map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');

const orgKey = (orgType: string | undefined, org: string | undefined): string => `${orgType} ${org}`.toLowerCase();

function fromRoster(person: Person, member: Member): Person {
  const sex = member.sex.toLowerCase();
  return {
    ...person,
    level: Math.max(member.level, person.level ?? 0),
    race: member.race || person.race,
    // some rows show "???" for a class the site does not print
    class: /^\w/.test(member.class) ? member.class : person.class,
    ...(sex === 'male' || sex === 'female' ? { sex } : {}),
    org: storedOrg(member),
    orgType: member.orgType,
    lastLogin: member.lastLogin,
  };
}

export function mergeRosters(people: readonly Person[], roster: readonly Member[]): Person[] {
  if (roster.length === 0) return [...people];
  const members = new Map(roster.map((member) => [member.name.toLowerCase(), member]));
  const rostered = new Set(roster.map((member) => orgKey(member.orgType, storedOrg(member))));
  const exported = new Set<string>();
  const merged = people.map((person): Person => {
    const key = String(person.name).toLowerCase();
    exported.add(key);
    const member = members.get(key);
    if (member) return fromRoster(person, member);
    return rostered.has(orgKey(person.orgType, person.org)) ? { ...person, onRoster: false } : person;
  });
  for (const [key, member] of members) {
    if (!exported.has(key)) merged.push(fromRoster({ name: member.name, source: 'roster' }, member));
  }
  return merged;
}
