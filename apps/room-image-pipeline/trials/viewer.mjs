// Writes output/trial34/viewer.html: a self-contained page (pictures embedded, no libraries) to try the 360 panorama and
// the 2.5D depth effect of trial34.mjs. Open it in a browser.   node apps/room-image-pipeline/trials/viewer.mjs
import fs from 'node:fs';
import path from 'node:path';
import { OUT } from './common.mjs';

const dir = path.join(OUT, 'trial34');
const data = (name, from = dir) => `data:image/png;base64,${fs.readFileSync(path.join(from, `${name}.png`)).toString('base64')}`;
const three = path.join(OUT, 'flux3'); // the same takes and rooms from FLUX.3 klein (flux3.mjs)
const rooms = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
const mm = path.join(OUT, 'mm'); // `node viewer.mjs mm` shows only the redrawn demo (mm.mjs), in output/mm/viewer.html
const only = process.argv[2] === 'mm';
const scenes = only ? [
  ...[1, 2].map((n) => ({ label: `360, take ${n}`, mode: 1, image: data(`pano-${n}`, mm) })),
  ...rooms.map((r) => ({ label: `2.5D: ${r.title}`, mode: 0, image: data(`view-${r.id}`, mm), depth: data(`depth-${r.id}`, mm) })),
] : [
  ...[1, 2].map((n) => ({ label: `FLUX.3 360, take ${n}`, mode: 1, image: data(`pano-${n}`, three) })),
  ...rooms.map((r) => ({ label: `FLUX.3 2.5D: ${r.title}`, mode: 0, image: data(`view-${r.id}`, three), depth: data(`depth-${r.id}`, three) })),
  ...[1, 2].map((n) => ({ label: `FLUX.2 360, take ${n}`, mode: 1, image: data(`pano-${n}`) })),
  ...rooms.map((r) => ({ label: `FLUX.2 2.5D: ${r.title}`, mode: 0, image: data(`room-${r.id}`), depth: data(`depth-${r.id}`) })),
];

const page = `<!doctype html><meta charset="utf-8"><title>Room view trials</title>
<style>body{margin:0;background:#111;color:#ddd;font:14px system-ui;text-align:center}canvas{width:min(96vw,960px);aspect-ratio:16/9;cursor:grab;touch-action:none}
button{margin:4px;padding:6px 10px;background:#222;color:#ddd;border:1px solid #555}button[aria-pressed=true]{border-color:#c90}label{margin:8px;display:inline-block}</style>
<div id="bar"></div><canvas id="view" width="960" height="540"></canvas>
<p id="help"></p><label>Depth strength <input id="strength" type="range" min="0" max="0.08" step="0.002" value="0.03"></label>
<label>Show at window size <input id="small" type="checkbox"></label>
<script>
const scenes = ${JSON.stringify(scenes)};
const canvas = document.getElementById('view');
const gl = canvas.getContext('webgl');
const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
const program = gl.createProgram();
gl.attachShader(program, shader(gl.VERTEX_SHADER, 'attribute vec2 p; varying vec2 v; void main(){ v = p; gl_Position = vec4(p, 0.0, 1.0); }'));
gl.attachShader(program, shader(gl.FRAGMENT_SHADER, \`precision highp float; varying vec2 v; uniform sampler2D image, depth; uniform float mode, yaw, pitch, strength; uniform vec2 look;
void main(){
  if (mode > 0.5) {                       // 360: a ray from the middle of a sphere
    float t = tan(0.75);
    vec3 r = normalize(vec3(v.x * t, v.y * t * 9.0 / 16.0, 1.0));
    float cp = cos(pitch), sp = sin(pitch);
    r = vec3(r.x, r.y * cp + r.z * sp, r.z * cp - r.y * sp);
    float lon = atan(r.x, r.z) + yaw, lat = asin(r.y);
    gl_FragColor = texture2D(image, vec2(fract(lon / 6.2831853 + 0.5), 0.5 - lat / 3.14159265));
  } else {                                // 2.5D: near things (bright in the depth map) move more
    vec2 uv = vec2(v.x, -v.y) * 0.47 + 0.5;
    vec2 at = uv;
    for (int i = 0; i < 5; i++) at = uv + look * (texture2D(depth, at).r - 0.35) * strength;
    gl_FragColor = texture2D(image, at);
  }
}\`));
gl.linkProgram(program); gl.useProgram(program);
gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 3,-1, -1,3]), gl.STATIC_DRAW);
gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
const u = (n) => gl.getUniformLocation(program, n);
gl.uniform1i(u('image'), 0); gl.uniform1i(u('depth'), 1);
let scene, yaw = 0, pitch = 0, look = [0, 0], drag = null;
function texture(unit, src) {
  return new Promise((done) => { const img = new Image(); img.onload = () => {
    // WebGL 1 wants power-of-two sides to wrap, so draw the picture into one
    const c = document.createElement('canvas'); c.width = 2048; c.height = 1024; c.getContext('2d').drawImage(img, 0, 0, 2048, 1024);
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, c);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    done(); }; img.src = src; });
}
function paint() {
  gl.uniform1f(u('mode'), scene.mode); gl.uniform1f(u('yaw'), yaw); gl.uniform1f(u('pitch'), pitch);
  gl.uniform2f(u('look'), look[0], look[1]); gl.uniform1f(u('strength'), +document.getElementById('strength').value);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}
async function show(i) {
  scene = scenes[i]; yaw = pitch = 0; look = [0, 0];
  await texture(0, scene.image); if (scene.depth) await texture(1, scene.depth);
  document.getElementById('help').textContent = scene.mode ? 'Drag to turn.' : 'Move the pointer over the picture.';
  [...document.querySelectorAll('button')].forEach((b, n) => b.setAttribute('aria-pressed', n === i));
  paint();
}
scenes.forEach((s, i) => { const b = document.createElement('button'); b.textContent = s.label; b.onclick = () => show(i); document.getElementById('bar').append(b); });
canvas.onpointerdown = (e) => { drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); };
canvas.onpointerup = () => { drag = null; };
canvas.onpointermove = (e) => {
  if (scene.mode) {
    if (!drag) return;
    yaw -= (e.clientX - drag[0]) * 0.005; pitch = Math.max(-1.2, Math.min(1.2, pitch + (e.clientY - drag[1]) * 0.004)); drag = [e.clientX, e.clientY];
  } else {
    const r = canvas.getBoundingClientRect();
    look = [(e.clientX - r.left) / r.width * 2 - 1, (e.clientY - r.top) / r.height * 2 - 1];
  }
  paint();
};
document.getElementById('strength').oninput = paint;
document.getElementById('small').onchange = (e) => { canvas.style.width = e.target.checked ? '620px' : ''; canvas.width = e.target.checked ? 620 : 960; canvas.height = e.target.checked ? 349 : 540; gl.viewport(0, 0, canvas.width, canvas.height); paint(); };
show(0);
</script>`;
fs.writeFileSync(path.join(only ? mm : dir, 'viewer.html'), page);
console.log('wrote viewer.html', (page.length / 1048576).toFixed(1), 'MB');
