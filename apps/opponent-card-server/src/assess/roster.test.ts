import { mergeRosters, storedOrg, type Member, type Person } from './roster.js';

const member = (over: Partial<Member> = {}): Member => ({
  name: 'Testvorn',
  race: 'Sea elf',
  class: 'Illusionist',
  sex: 'Female',
  level: 51,
  lastLogin: '1/2/2026 3:04:05 PM',
  org: 'verminasia',
  orgType: 'kingdom',
  ...over,
});

describe('storedOrg', () => {
  it('writes clans and kingdoms as the export does', () => {
    expect(storedOrg({ org: 'newthalos', orgType: 'kingdom' })).toBe('NT');
    expect(storedOrg({ org: 'shalonesti', orgType: 'kingdom' })).toBe('SH');
    expect(storedOrg({ org: 'shalonesti', orgType: 'clan' })).toBe('Shalonesti');
    expect(storedOrg({ org: 'black_robes', orgType: 'clan' })).toBe('Black Robes');
  });
});

describe('mergeRosters', () => {
  it('takes race, class, sex and affiliation from the roster, keeping what only the export has', () => {
    const person: Person = { name: 'testvorn', level: 40, race: 'S-Elf', class: 'War', org: 'Slayers', orgType: 'clan', lastSeen: 5 };
    expect(mergeRosters([person], [member()])).toEqual([
      {
        name: 'testvorn', level: 51, race: 'Sea elf', class: 'Illusionist', sex: 'female', org: 'VR', orgType: 'kingdom',
        lastLogin: '1/2/2026 3:04:05 PM', lastSeen: 5,
      },
    ]);
  });

  it('keeps the higher level and the stored class when the roster cannot say', () => {
    const [merged] = mergeRosters([{ name: 'Testvorn', level: 51, class: 'Ill' }], [member({ level: 50, class: '???', sex: '', race: '' })]);
    expect(merged).toMatchObject({ level: 51, class: 'Ill' });
    expect(merged.sex).toBeUndefined();
    expect(merged.race).toBeUndefined();
  });

  it('adds a stub for a member who is not in the export', () => {
    expect(mergeRosters([], [member({ name: 'Kessa', sex: 'Male' })])).toEqual([
      expect.objectContaining({ name: 'Kessa', source: 'roster', sex: 'male', level: 51, org: 'VR' }),
    ]);
  });

  it('marks someone missing from a rostered kingdom, and leaves those with no roster to check alone', () => {
    const people: Person[] = [
      { name: 'Aubade', org: 'VR', orgType: 'kingdom' },
      { name: 'Loneone', org: 'Loner', orgType: 'clan' },
    ];
    const merged = mergeRosters(people, [member()]);
    expect(merged[0].onRoster).toBe(false);
    expect(merged[1]).toEqual(people[1]);
  });

  it('changes nothing without a roster', () => {
    const people: Person[] = [{ name: 'Aubade', org: 'VR', orgType: 'kingdom' }];
    expect(mergeRosters(people, [])).toEqual(people);
  });
});
