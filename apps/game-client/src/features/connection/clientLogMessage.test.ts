import { CLIENT_LOG_MAX_LENGTH, clientLogMessages } from './clientLogMessage';

const ESC = '\u001b';

describe('the lines the client prints that the server log keeps', () => {
  it('gives one message per tagged line, without colour codes and without the tag', () => {
    const raw = `\r\n${ESC}[38;5;214m[route]${ESC}[0m Walk stopped: the map is not sure which room you are in.\r\n${ESC}[1;33m[QuestBot] The shortcut walk failed (the walk ended): recalling and walking the usual way.${ESC}[0m\r\n`;
    expect(clientLogMessages(raw)).toEqual([
      { type: 'client-log', source: 'route', text: 'Walk stopped: the map is not sure which room you are in.' },
      {
        type: 'client-log',
        source: 'questbot',
        text: 'The shortcut walk failed (the walk ended): recalling and walking the usual way.',
      },
    ]);
  });

  it('leaves out a command echo, a blank line, untagged text and a tag with nothing after it', () => {
    const raw = `${ESC}[90m> look${ESC}[0m\r\n\r\njust some text\r\n[empty]   \r\n[x`;
    expect(clientLogMessages(raw)).toEqual([]);
    expect(clientLogMessages('')).toEqual([]);
  });

  it('strips control characters (the password marker among them) from a line and lower-cases its tag', () => {
    const [message] = clientLogMessages('[Route Walker] a\u0001b\u0007c');
    expect(message.source).toBe('route walker');
    expect(message.text).toBe('abc');
    expect(message.text).not.toContain('\u0001');
  });

  it('cuts a line that is too long and keeps the cut marked', () => {
    const [message] = clientLogMessages(`[route] ${'x'.repeat(CLIENT_LOG_MAX_LENGTH + 50)}`);
    expect(message.text).toHaveLength(CLIENT_LOG_MAX_LENGTH + 1);
    expect(message.text.endsWith('…')).toBe(true);
  });
});
