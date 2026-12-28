// Turns viewer.html into output/share/moving.html with the web-size copies listed in output/share/moving/list.json, at
// window size. The pictures are embedded because a browser will not put a local file into WebGL.
//   node apps/room-image-pipeline/trials/share.mjs
import fs from 'node:fs';
import path from 'node:path';
import { OUT } from './common.mjs';

const mm = process.argv[2] === 'mm'; // the redrawn demo: output/mm/viewer.html into output/share-mm/
const share = path.join(OUT, mm ? 'share-mm' : 'share');
const data = (f) => `data:image/webp;base64,${fs.readFileSync(path.join(share, f.file)).toString('base64')}`;
const scenes = JSON.parse(fs.readFileSync(path.join(share, 'moving', 'list.json'), 'utf8')).map((s) => ({
  ...s,
  image: data(s.image),
  depth: s.depth && data(s.depth),
}));
const page = fs
  .readFileSync(path.join(OUT, mm ? 'mm' : 'trial34', 'viewer.html'), 'utf8')
  .replace(/^const scenes = .*;$/m, () => `const scenes = ${JSON.stringify(scenes)};`)
  .replace('<title>Room view trials</title>', '<title>Room views: 360 and 2.5D</title>')
  .replace('<input id="small" type="checkbox">', '<input id="small" type="checkbox" checked>')
  .replace('show(0);\n</script>', "show(0);\ndocument.getElementById('small').dispatchEvent(new Event('change'));\n</script>");
fs.writeFileSync(path.join(share, 'moving.html'), page);
console.log('moving.html', (page.length / 1048576).toFixed(1), 'MB');
