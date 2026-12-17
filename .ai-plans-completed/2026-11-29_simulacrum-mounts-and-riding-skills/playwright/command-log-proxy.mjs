// A loopback TCP proxy in front of the local simulacrum that records what the client sends, for the live autopilot checks.
//
//   node command-log-proxy.mjs <log file>        listens on 127.0.0.1:47123 (the emulator reaches it as 10.0.2.2:47123)
//
// Nothing is recorded until the game shows an in-world prompt, so the login name and password never reach the log. Beside the commands it
// records the riding flag from GMCP each time it changes, and the game's riding and fighting lines.
import fs from 'node:fs';
import net from 'node:net';

const [logFile] = process.argv.slice(2);
if (!logFile) throw new Error('usage: node command-log-proxy.mjs <log file>');
fs.writeFileSync(logFile, '');
const note = (kind, text) => fs.appendFileSync(logFile, `${new Date().toISOString().slice(11, 23)} ${kind} ${text}\n`);

const NOTABLE = /^(You mount|You dismount|You are thrown|You can only charge|You can't do that while mounted|Your charge|Your kick|.* is DEAD|You miss your|You aren't fighting)/;

net
  .createServer((client) => {
    const server = net.createConnection({ host: '127.0.0.1', port: 4000 });
    let inWorld = false;
    let riding = null;
    let typed = '';
    let heard = '';
    server.on('data', (d) => {
      client.write(d);
      const raw = d.toString('latin1');
      const flag = [...raw.matchAll(/"is_riding":(true|false)/g)].pop()?.[1];
      if (flag !== undefined && flag !== riding) {
        riding = flag;
        note('FLAG', `is_riding=${flag}`);
      }
      heard += raw.replace(/\u001b\[[0-9;]*m/g, '').replace(/\r/g, '');
      const lines = heard.split('\n');
      heard = lines.pop();
      for (const line of lines) if (inWorld && NOTABLE.test(line.trim())) note('GAME', line.trim());
      if (/\d+hp \d+m \d+mv>/.test(raw)) inWorld = true;
    });
    client.on('data', (d) => {
      server.write(d);
      // drop telnet negotiation and GMCP sub-negotiations: only typed lines are of interest
      const bytes = [];
      for (let i = 0; i < d.length; i++) {
        if (d[i] !== 255) bytes.push(d[i]);
        else if (d[i + 1] === 250) {
          const end = d.indexOf(Buffer.from([255, 240]), i + 2);
          i = end < 0 ? d.length : end + 1;
        } else i += 2;
      }
      typed += Buffer.from(bytes).toString('utf8');
      const lines = typed.split('\n');
      typed = lines.pop();
      for (const line of lines) if (inWorld) note('SENT', line.replace(/\r/g, ''));
    });
    const end = () => {
      client.destroy();
      server.destroy();
      note('CONN', 'closed');
    };
    client.on('close', end);
    client.on('error', end);
    server.on('close', end);
    server.on('error', end);
    note('CONN', 'open');
  })
  .listen(47123, '127.0.0.1', () => note('CONN', 'listening'));
