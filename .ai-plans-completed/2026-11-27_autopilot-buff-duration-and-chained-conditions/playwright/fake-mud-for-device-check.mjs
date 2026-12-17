// A throwaway fake game for the device check: speaks telnet + GMCP on loopback, records every line the client sends, and sends
// packets when told through a control file. Exits by itself after 20 minutes.
import net from 'node:net';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';

const [logFile, controlFile] = process.argv.slice(2);
writeFileSync(logFile, '');
writeFileSync(controlFile, '');
const log = (line) => appendFileSync(logFile, `${new Date().toISOString().slice(11, 23)} ${line}\n`);

const IAC = 255, WILL = 251, SB = 250, SE = 240, GMCP = 201;
let client = null;
const gmcp = (module, data) => {
  client?.write(Buffer.concat([Buffer.from([IAC, SB, GMCP]), Buffer.from(`${module} ${JSON.stringify(data)}`, 'latin1'), Buffer.from([IAC, SE])]));
  log(`<- ${module} ${JSON.stringify(data)}`);
};
const affect = (n, d) => ({ n, d, m: 0, lc: 'none', t: 0 });

const actions = {
  state: () => {
    gmcp('char_data', { hp: 100, max_hp: 100, mana: 100, max_mana: 100, move: 100, max_move: 100, is_fighting: false });
    gmcp('affect_data', { affects: [affect('sanctuary', 3), ...['armor', 'shield', 'stone skin', 'bless', 'frenzy'].map((n) => affect(n, 40))] });
  },
  tick: () => gmcp('tick', {}),
  recast: () => {
    gmcp('remove_affect', affect('sanctuary', 0));
    gmcp('add_affect', affect('sanctuary', 24));
  },
};

net
  .createServer((socket) => {
    client = socket;
    log('client connected');
    socket.write(Buffer.from([IAC, WILL, GMCP]));
    socket.write('Fake test world.\r\n');
    let buffer = '';
    socket.on('data', (chunk) => {
      // strip telnet negotiation and subnegotiation, keep typed lines
      const bytes = [...chunk];
      const text = [];
      for (let i = 0; i < bytes.length; i += 1) {
        if (bytes[i] !== IAC) { text.push(bytes[i]); continue; }
        if (bytes[i + 1] === SB) { while (i < bytes.length && !(bytes[i] === IAC && bytes[i + 1] === SE)) i += 1; i += 1; continue; }
        i += bytes[i + 1] >= WILL ? 2 : 1;
      }
      buffer += Buffer.from(text).toString('latin1');
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop();
      for (const line of lines) log(`-> ${line}`);
    });
    socket.on('error', () => {});
    socket.on('close', () => log('client closed'));
  })
  .listen(47123, '127.0.0.1', () => log('listening 127.0.0.1:47123'));

let done = 0;
setInterval(() => {
  if (!existsSync(controlFile)) return;
  const commands = readFileSync(controlFile, 'utf8').split('\n').filter(Boolean);
  for (const c of commands.slice(done)) actions[c]?.();
  done = commands.length;
}, 300);
setTimeout(() => process.exit(0), 20 * 60 * 1000);
