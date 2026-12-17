// A stand-in game for the phone checks: a local telnet server that offers GMCP and walks a few rooms of the PUBLIC published map, printing each
// room as the game does (title, description, exits) and then sending `room_data`. It holds no account, character or private text, listens on
// 127.0.0.1 only (the emulator reaches it as 10.0.2.2) and stops by itself.
//
//   node fake-game-server.mjs [port] [minutes]
import net from 'node:net';

const SITE = 'http://localhost:5000';
const PORT = Number(process.argv[2] ?? 4999);
const MINUTES = Number(process.argv[3] ?? 20);
const NAMES = { N: 'north', S: 'south', E: 'east', W: 'west', NE: 'northeast', NW: 'northwest', SE: 'southeast', SW: 'southwest', U: 'up', D: 'down' };

const index = await (await fetch(`${SITE}/api/world-map/index`)).json();
const area = index.areas.find((a) => a.name === 'Althainia');
const rooms = new Map();
const links = new Map();
for (let offset = 0; offset !== null; ) {
  const page = await (await fetch(`${SITE}/api/world-map/area/${area.id}?limit=300&offset=${offset}`)).json();
  for (const sub of page.area.subzones) for (const room of sub.rooms) rooms.set(room.id, room);
  for (const link of page.links) links.set(link.id, link);
  offset = page.nextOffset;
}
const target = (room, dir) => rooms.get(links.get(room.exits[dir])?.to);
// start in a room whose title no other room has, with a neighbour east or west: the first answer is then sure
const titles = new Map();
for (const room of rooms.values()) titles.set(room.title, (titles.get(room.title) ?? 0) + 1);
const start = [...rooms.values()].find((r) => titles.get(r.title) === 1 && r.coords && (target(r, 'N') || target(r, 'E')) && Object.keys(r.exits).length >= 2);
console.log(`start ${start.id} "${start.title}" exits ${Object.keys(start.exits).join(',')}`);

const IAC = 255;
const WILL = 251;
const SB = 250;
const SE = 240;
const GMCP = 201;

function describe(socket, room) {
  const text = (room.description ?? '').replace(/\r?\n/g, '\r\n');
  const exits = Object.keys(room.exits).map((d) => NAMES[d]);
  socket.write(`\r\n${room.title}\r\n${text}\r\n\r\n[Exits: ${exits.join(' ')}]\r\n`);
  const body = Buffer.from(`room_data ${JSON.stringify({ room: room.title, exits, sector: room.sector ?? 'city' })}`, 'utf8');
  socket.write(Buffer.concat([Buffer.from([IAC, SB, GMCP]), body, Buffer.from([IAC, SE])]));
  socket.write('<100/100hp> \r\n');
}

const server = net.createServer((socket) => {
  let here = start;
  let pending = '';
  console.log('connected');
  socket.write(Buffer.from([IAC, WILL, GMCP]));
  setTimeout(() => describe(socket, here), 800);
  socket.on('data', (chunk) => {
    // the client's own telnet negotiation is dropped; what is left are the typed lines
    pending += chunk.toString('latin1').replace(/\xff[\xfb-\xfe]./g, '').replace(/\xff\xfa[\s\S]*?\xff\xf0/g, '').replace(/\xff[\xf0-\xfa]/g, '');
    for (let at = pending.indexOf('\n'); at >= 0; at = pending.indexOf('\n')) {
      const typed = pending.slice(0, at).trim().toUpperCase();
      // the game takes the words as well as the short forms
      const word = Object.keys(NAMES).find((dir) => NAMES[dir].toUpperCase() === typed) ?? typed;
      pending = pending.slice(at + 1);
      if (!word) continue;
      console.log('command', word.slice(0, 12));
      if (word === 'LOOK' || word === 'L') describe(socket, here);
      else if (NAMES[word] && target(here, word)) {
        here = target(here, word);
        console.log(`now ${here.id} "${here.title}"`);
        describe(socket, here);
      } else socket.write('Alas, you cannot go that way.\r\n<100/100hp> \r\n');
    }
  });
  socket.on('error', () => undefined);
});
server.listen(PORT, '127.0.0.1', () => console.log(`listening on 127.0.0.1:${PORT} for ${MINUTES} minutes`));
setTimeout(() => process.exit(0), MINUTES * 60_000).unref?.();
