import { parseEqDeltaLine } from './eq-delta-parse';

describe('parseEqDeltaLine', () => {
  it.each([
    ['You wield a test blade.', { kind: 'wield', item: 'a test blade', isSecondary: false }],
    ['You wield (Glowing) a test dagger as a secondary weapon.', { kind: 'wield', item: 'a test dagger', isSecondary: true }],
    ['You stop using a test blade.', { kind: 'stop_using', item: 'a test blade' }],
    ['A test goblin DISARMS you and sends your weapon flying!', { kind: 'disarm', attacker: 'A test goblin' }],
    [
      'A test goblin hooks your weapon and wrenches it violently from your grasp!',
      { kind: 'disarm', attacker: 'A test goblin' },
    ],
  ])('reads %s', (line, expected) => {
    expect(parseEqDeltaLine(line)).toEqual(expected);
  });

  it.each([
    ['You light a test lantern and hold it.', 'used_as_light'],
    ['You hold a test orb in your hand.', 'held'],
    ['You release a test stone and it floats next to you.', 'floating_nearby'],
    ['You put a test quiver on your shoulder.', 'worn_as_quiver'],
    ['You slip a test blade over your shoulder.', 'sheathed'],
    ['You sheath a test blade.', 'sheathed'],
    ['You wear a test board as a shield.', 'worn_as_shield'],
    ['You wear a test ring on your left finger.', 'worn_on_finger'],
    ['You wear a test charm around your neck.', 'worn_around_neck'],
    ['You wear a test shirt on your torso.', 'worn_on_torso'],
    ['You wear a test cap on your head.', 'worn_on_head'],
    ['You wear a test trouser on your legs.', 'worn_on_legs'],
    ['You wear a test boot on your feet.', 'worn_on_feet'],
    ['You wear a test glove on your hands.', 'worn_on_hands'],
    ['You wear a test sleeve on your arms.', 'worn_on_arms'],
    ['You wear a test cloak about your torso.', 'worn_about_body'],
    ['You wear a test belt about your waist.', 'worn_about_waist'],
    ['You wear a test band around your right wrist.', 'worn_around_wrist'],
  ])('reads the slot of "%s"', (line, slot) => {
    expect(parseEqDeltaLine(line)).toMatchObject({ kind: 'wear', slot });
  });

  it.each([[''], ['You drop a test ring.'], ['You wear a test thing somewhere odd.']])('ignores "%s"', (line) => {
    expect(parseEqDeltaLine(line)).toBeNull();
  });
});
