import { characterKeyOn } from './autolevelingClass';
import { currentCharacterKey } from '../character/characterStore';

jest.mock('../character/characterStore', () => ({
  currentCharacterKey: jest.fn(),
  connectionOfCharacter: (key: string) => key.split('::')[0],
}));

const current = currentCharacterKey as jest.Mock;

describe('the character the wizard speaks for', () => {
  it('is the character in the game on this connection', () => {
    current.mockReturnValue('conn-a::ann');
    expect(characterKeyOn('conn-a')).toBe('conn-a::ann');
  });

  it('is nobody when the character in the game is on another connection', () => {
    current.mockReturnValue('conn-b::ann');
    expect(characterKeyOn('conn-a')).toBeNull();
  });

  it('is nobody when no character is in the game', () => {
    current.mockReturnValue(null);
    expect(characterKeyOn('conn-a')).toBeNull();
  });
});
