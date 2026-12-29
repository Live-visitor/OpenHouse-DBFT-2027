import * as THREE from 'three';
import { mountCoin } from '/coin3d.js';

/* ================================================================== */
/* helpers                                                             */
/* ================================================================== */
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 });
const cap = s => s[0].toUpperCase() + s.slice(1);
const RES = ['sand', 'coal', 'iron', 'gold', 'diamond'];
const RCOL = { sand: '#dbd3a0', coal: '#4a4a4a', iron: '#d8af93', gold: '#fcee4b', diamond: '#5decf5' };
const ZCOL = { A: '#38a169', B: '#718096', C: '#3182ce', D: '#d69e2e', E: '#805ad5', F: '#e53e3e' };
const hueOf = name => { let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
const isTouch = matchMedia('(pointer:coarse)').matches || 'ontouchstart' in window;
if (isTouch) document.body.classList.add('touch');
const swatch = r => `<span class="sw" style="background:${RCOL[r]}"></span>`;
const timeStr = t => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const short = h => h ? h.slice(0, 8) + '...' + h.slice(-4) : '';

let actx;
function beep(f = 660, d = 0.08, type = 'square', v = 0.03) {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = type; o.frequency.value = f; g.gain.value = v; o.connect(g); g.connect(actx.destination);
    o.start(); g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + d); o.stop(actx.currentTime + d);
  } catch (e) { /* audio blocked */ }
}

/* ================================================================== */
/* state + network                                                     */
/* ================================================================== */
const S = { me: null, world: null, market: null, assets: null, lb: null, chain: [], gallery: null, joined: false, built: false, offset: 0, results: [], detail: {}, receipt: null, hack: null };
let ws, joinReq = null;

function connect() {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  ws.onopen = () => { $('#conn').classList.add('hidden'); if (joinReq) send({ type: 'join', ...joinReq }); };
  ws.onmessage = e => { try { handle(JSON.parse(e.data)); } catch (err) { console.error(err); } };
  ws.onclose = () => { if (S.joined) $('#conn').classList.remove('hidden'); setTimeout(connect, 1500); };
}
function send(o) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); }

/* ================================================================== */
/* three.js setup                                                      */
/* ================================================================== */
const canvas = $('#c');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: !isTouch, powerPreference: 'high-performance' });
} catch (e) {
  document.body.insertAdjacentHTML('beforeend', '<div style="position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:#222;color:#fff;z-index:99;padding:20px;text-align:center">WebGL is not available on this device. Try a newer browser.</div>');
  throw e;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, isTouch ? 1.5 : 2));
const scene = new THREE.Scene();
scene.background = new THREE.Color('#87ceeb');
scene.fog = new THREE.Fog('#87ceeb', 70, 200);
const camera = new THREE.PerspectiveCamera(72, 1, 0.1, 400);
camera.rotation.order = 'YXZ';
scene.add(camera);
scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8a70, 1.5));
const sun = new THREE.DirectionalLight(0xffffff, 1.6);
sun.position.set(60, 100, 40);
scene.add(sun);
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

/* ---------- procedural minecraft-like textures ---------- */
function pixTex(draw, size = 16) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapLinearFilter;
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const cl = v => Math.max(0, Math.min(255, v));
  return `rgb(${cl((n >> 16) + amt)},${cl(((n >> 8) & 255) + amt)},${cl((n & 255) + amt)})`;
}
function noiseTex(base, amp, spots) {
  return pixTex((g, s) => {
    for (let x = 0; x < s; x++) for (let y = 0; y < s; y++) { g.fillStyle = shade(base, (Math.random() - 0.5) * amp); g.fillRect(x, y, 1, 1); }
    if (spots) for (let i = 0; i < spots.n; i++) { g.fillStyle = spots.c; g.fillRect(1 + Math.floor(Math.random() * 13), 1 + Math.floor(Math.random() * 13), 2, 2); }
  });
}
const TEX = {};
TEX.grass = noiseTex('#5fa043', 28); TEX.grass.repeat.set(600, 600);
TEX.stone = noiseTex('#8a8a8a', 30);
TEX.sand = noiseTex('#dbd3a0', 22);
TEX.coal = noiseTex('#858585', 24, { n: 7, c: '#1c1c1c' });
TEX.iron = noiseTex('#858585', 24, { n: 7, c: '#d8af93' });
TEX.gold = noiseTex('#858585', 24, { n: 6, c: '#fcee4b' });
TEX.diamond = noiseTex('#858585', 24, { n: 6, c: '#5decf5' });
TEX.planks = noiseTex('#a9824f', 20);
TEX.dirt = noiseTex('#7a5a3a', 24);
TEX.brick = pixTex((g) => {
  g.fillStyle = '#9a9a9a'; g.fillRect(0, 0, 16, 16);
  g.fillStyle = '#6c6c6c';
  for (const y of [0, 4, 8, 12]) g.fillRect(0, y, 16, 1);
  for (let r = 0; r < 4; r++) { const off = r % 2 ? 0 : 8; g.fillRect(off, r * 4, 1, 4); g.fillRect((off + 8) % 16, r * 4, 1, 4); }
});
const lam = (map, color) => new THREE.MeshLambertMaterial({ map, color: color ? new THREE.Color(color) : 0xffffff });
const solid = color => new THREE.MeshLambertMaterial({ color: new THREE.Color(color) });
const glow = (color, k = 0.9) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k) });

/* ---------- label sprites + canvas signs ---------- */
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function makeLabel(text, opts = {}) {
  const { color = '#fff', bg = 'rgba(0,0,0,.6)', size = 44, w = 512, h = 80, scale = 1.1 } = opts;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
  sp.scale.set(scale * w / h, scale, 1);
  sp.userData.set = (t, col) => {
    const g = c.getContext('2d'); g.clearRect(0, 0, w, h);
    g.fillStyle = bg; roundRect(g, 4, 4, w - 8, h - 8, 14); g.fill();
    g.fillStyle = col || color; g.font = `bold ${size}px monospace`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(t, w / 2, h / 2 + 3, w - 24); tex.needsUpdate = true;
  };
  sp.userData.set(text);
  return sp;
}
function makeBoard(w, h, pw, ph) {
  const c = document.createElement('canvas'); c.width = pw; c.height = ph;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
  return { mesh, g: c.getContext('2d'), tex, pw, ph };
}
function makeSign(text, w, h, bg, fg) {
  const b = makeBoard(w, h, 1024, Math.round(1024 * h / w));
  const g = b.g; g.fillStyle = bg; g.fillRect(0, 0, b.pw, b.ph);
  g.strokeStyle = '#000'; g.lineWidth = 16; g.strokeRect(8, 8, b.pw - 16, b.ph - 16);
  g.fillStyle = fg; g.font = `bold ${Math.round(b.ph * 0.42)}px monospace`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, b.pw / 2, b.ph / 2 + 6, b.pw - 60); b.tex.needsUpdate = true;
  return b.mesh;
}

/* ================================================================== */
/* world                                                               */
/* ================================================================== */
const colliders = [];   // static: {mn:[x,y,z], mx:[x,y,z]}
let blocks = [];        // mineable: {id,type,cx,cz,mn,mx,alive,inst,waiting}
const blockMeshes = {};
const anim = [];
const terminals = [];
const galleryLabels = {};
let hubBoard, mineBoard, tickerBoard;
const towers = {};
const zoneBy = {};
const dummy = new THREE.Object3D();

function addBox(x, y, z, w, h, d, mat, collide = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y + h / 2, z); scene.add(m);
  if (collide) colliders.push({ mn: [x - w / 2, y, z - d / 2], mx: [x + w / 2, y + h, z + d / 2] });
  return m;
}
function faceHub(obj, zx, zz) { obj.rotation.y = Math.atan2(-zx, -zz); }

function makeNPC(robe, x, z, faceX, faceZ) {
  const g = new THREE.Group();
  const robeM = solid(robe), skin = solid('#d9a066');
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.3, 0.6), robeM); body.position.y = 0.65; g.add(body);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.62, 0.62), skin); head.position.y = 1.62; g.add(head);
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.26, 0.2), solid('#b7814f')); nose.position.set(0, 1.58, 0.4); g.add(nose);
  const arms = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.28, 0.34), robeM); arms.position.set(0, 1.0, 0.34); g.add(arms);
  const eyeM = solid('#222');
  [-0.15, 0.15].forEach(ex => { const e = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.05), eyeM); e.position.set(ex, 1.7, 0.32); g.add(e); });
  g.position.set(x, 0, z);
  g.rotation.y = Math.atan2(faceX - x, faceZ - z);
  scene.add(g);
  colliders.push({ mn: [x - 0.45, 0, z - 0.45], mx: [x + 0.45, 1.95, z + 0.45] });
  return g;
}
function addTerminal(t) {
  const npc = makeNPC(t.color, t.x, t.z, t.fx ?? 0, t.fz ?? 0);
  const lab = makeLabel(t.name, { color: '#ffe08a', size: 46, scale: 0.7 }); lab.position.set(t.x, 2.7, t.z); scene.add(lab);
  const sub = makeLabel(t.sub, { color: '#fff', size: 34, scale: 0.45, h: 60 }); sub.position.set(t.x, 2.15, t.z); scene.add(sub);
  anim.push((time) => { lab.position.y = 2.7 + Math.sin(time * 2 + t.x) * 0.06; });
  terminals.push({ ...t, npc });
}

function buildWorld(W) {
  W.zones.forEach(z => { zoneBy[z.key] = z; });
  /* ground */
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshLambertMaterial({ map: TEX.grass }));
  ground.rotation.x = -Math.PI / 2; scene.add(ground);

  /* roads from hub to each zone */
  const roadMat = lam(TEX.brick, '#b9b9b9'); TEX.brick.repeat.set(1, 1);
  W.zones.filter(z => z.key !== 'hub').forEach(z => {
    const len = Math.hypot(z.x, z.z);
    const rt = TEX.brick.clone(); rt.needsUpdate = true; rt.repeat.set(5, len);
    const m = new THREE.Mesh(new THREE.BoxGeometry(5, 0.08, len), new THREE.MeshLambertMaterial({ map: rt, color: 0xcfcfcf }));
    m.position.set(z.x / 2, 0.04, z.z / 2); m.rotation.y = Math.atan2(z.x, z.z); scene.add(m);
  });

  buildHub(W);
  W.zones.filter(z => !['hub', 'mine'].includes(z.key)).forEach(buildZoneBase);
  buildMining(W);
  buildExchange(); buildInvest(); buildP2P(); buildGallery(W);
  buildDecor(W);
  buildBlocks(W);

  /* terminals */
  const z = zoneBy;
  addTerminal({ id: 'hub', name: 'Guide Gen', sub: 'Spawn Hub guide', x: 8, z: -5, panel: 'hub', tab: 'guide', color: '#38a169', fx: 0, fz: 8 });
  addTerminal({ id: 'board', name: 'Leaderboard', sub: 'Top players', x: 0, z: -13, panel: 'hub', tab: 'board', color: '#c8991c', fx: 0, fz: 8 });
  addTerminal({ id: 'mine', name: 'Foreman Hash', sub: 'Mining guide', x: -7, z: -49, panel: 'mine', color: '#718096', fx: 0, fz: 0 });
  addTerminal({ id: 'exchange', name: 'Trader Tick', sub: 'Exchange', x: z.exchange.x, z: z.exchange.z, panel: 'exchange', color: '#3182ce', fx: 0, fz: 0 });
  addTerminal({ id: 'invest', name: 'Broker Bonds', sub: 'Investments', x: z.invest.x, z: z.invest.z, panel: 'invest', color: '#d69e2e', fx: 0, fz: 0 });
  addTerminal({ id: 'p2p', name: 'Postmaster Node', sub: 'P2P transfers', x: z.p2p.x, z: z.p2p.z, panel: 'p2p', color: '#805ad5', fx: 0, fz: 0 });
  addTerminal({ id: 'gallery', name: 'Curator Token', sub: 'NFT gallery', x: z.gallery.x, z: z.gallery.z, panel: 'gallery', color: '#e53e3e', fx: 0, fz: 0 });
  addTerminal({ id: 'keepsake', name: 'Mint Press', sub: 'Keepsake NFT (5 CUBES)', x: z.gallery.x, z: z.gallery.z + 5.5, panel: 'souvenir', color: '#d946ef', fx: 0, fz: 0 });
  terminals.forEach(t => { if (t.id !== 'hub' && t.id !== 'board' && t.id !== 'mine') t.npc.rotation.y = Math.atan2(-t.x, -t.z); });
}

function buildHub(W) {
  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(24, 24, 0.12, 48), new THREE.MeshLambertMaterial({ map: TEX.brick, color: 0xd4d4d4 }));
  const pt = TEX.brick.clone(); pt.needsUpdate = true; pt.repeat.set(24, 24); plaza.material.map = pt;
  plaza.position.y = 0.06; scene.add(plaza);
  /* genesis monument */
  addBox(0, 0, 0, 4, 1, 4, lam(TEX.stone, '#bdbdbd'));
  addBox(0, 1, 0, 2.4, 2.4, 2.4, lam(TEX.gold));
  const gl = makeLabel('GENESIS CUBES #0', { color: '#ffe08a', size: 46, scale: 0.7 }); gl.position.set(0, 2.1, 1.9); scene.add(gl);
  anim.push(t => { gl.position.y = 2.1 + Math.sin(t * 1.5) * 0.05; });
  /* lamps */
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2, x = Math.sin(a) * 19, z = -Math.cos(a) * 19;
    addBox(x, 0.1, z, 0.3, 3.4, 0.3, solid('#444'), false);
    const l = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.7, 0.7), glow('#ffd76a')); l.position.set(x, 3.8, z); scene.add(l);
  }
  /* leaderboard board (north of the monument, faces the spawn point) */
  hubBoard = makeBoard(20, 12.5, 1024, 640);
  hubBoard.mesh.position.set(0, 9.5, -17.2); scene.add(hubBoard.mesh);
  addBox(-10.4, 0, -17.4, 0.8, 17, 0.8, lam(TEX.planks), true);
  addBox(10.4, 0, -17.4, 0.8, 17, 0.8, lam(TEX.planks), true);
  addBox(0, 15.9, -17.4, 21.6, 0.8, 0.8, lam(TEX.planks), false);
  addBox(0, 2.8, -17.4, 21.6, 0.5, 0.5, lam(TEX.planks), false);
  /* welcome sign */
  const s = makeSign('A  BLOCKCHAIN SPAWN HUB', 14, 2.8, '#1f6d45', '#fff'); s.position.set(0, 18.8, -17.6); scene.add(s);
  /* spawn pad */
  const pad = new THREE.Mesh(new THREE.BoxGeometry(5, 0.05, 5), glow('#38a169', 0.7)); pad.position.set(0, 0.14, 12); scene.add(pad);
}

function buildZoneBase(z) {
  const col = new THREE.Color(ZCOL[z.id]);
  const platMat = new THREE.MeshLambertMaterial({ map: TEX.brick, color: col.clone().lerp(new THREE.Color('#ffffff'), 0.55) });
  const pilMat = new THREE.MeshLambertMaterial({ map: TEX.stone, color: col });
  addBox(z.x, 0, z.z, 22, 0.4, 22, platMat);
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => addBox(z.x + sx * 10, 0.4, z.z + sz * 10, 1.2, 6, 1.2, pilMat));
  addBox(z.x, 6.4, z.z - 10, 22, 0.6, 0.6, pilMat, false); addBox(z.x, 6.4, z.z + 10, 22, 0.6, 0.6, pilMat, false);
  addBox(z.x - 10, 6.4, z.z, 0.6, 0.6, 22, pilMat, false); addBox(z.x + 10, 6.4, z.z, 0.6, 0.6, 22, pilMat, false);
  const len = Math.hypot(z.x, z.z), dx = -z.x / len, dz = -z.z / len;
  const sign = makeSign(`${z.id}  ${z.name.toUpperCase()}`, 16, 3, ZCOL[z.id], '#fff');
  sign.position.set(z.x + dx * 8.5, 8.8, z.z + dz * 8.5); sign.rotation.y = Math.atan2(dx, dz); scene.add(sign);
  const sign2 = sign.clone(); sign2.position.set(z.x - dx * 0.1, 8.8, z.z - dz * 0.1);
}

function buildMining(W) {
  const z = zoneBy.mine;
  /* gate arch */
  const stone = lam(TEX.stone, '#9a9a9a');
  addBox(-6, 0, -52, 1.6, 7, 1.6, stone); addBox(6, 0, -52, 1.6, 7, 1.6, stone);
  addBox(0, 7, -52, 14, 1.4, 1.6, stone, false);
  const sign = makeSign('B  MINING ZONE', 12, 2.4, '#4a5568', '#ffe08a'); sign.position.set(0, 9.6, -52); scene.add(sign);
  /* ground tints + patch signs */
  const tints = ['#c9b97a', '#6b6b6b', '#2b3a4a'];
  W.patches.forEach((p, i) => {
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(15, 34), new THREE.MeshLambertMaterial({ color: new THREE.Color(tints[i]) }));
    plane.rotation.x = -Math.PI / 2; plane.position.set(p.cx, 0.03, -77); scene.add(plane);
    const diffCol = { Easy: '#2f855a', Medium: '#b7791f', Hard: '#c53030' }[p.diff];
    const sg = makeSign(`${p.name.toUpperCase()}: ${p.diff.toUpperCase()}`, 12, 2, diffCol, '#fff');
    sg.position.set(p.cx, 5.2, -58); scene.add(sg);
    addBox(p.cx - 6, 0, -58, 0.5, 4.2, 0.5, lam(TEX.planks), false); addBox(p.cx + 6, 0, -58, 0.5, 4.2, 0.5, lam(TEX.planks), false);
  });
  /* rock walls on the sides and back */
  const rock = lam(TEX.stone, '#707070');
  for (let zz = -104; zz < -56; zz += 4) { addBox(-29, 0, zz, 3, 3 + (zz % 3 + 3) % 3, 3, rock); addBox(29, 0, zz, 3, 3 + (zz % 5 + 5) % 3, 3, rock); }
  for (let xx = -28; xx <= 28; xx += 4) addBox(xx, 0, -104, 3, 4 + (Math.abs(xx) % 3), 3, rock);
  /* mining leaderboard */
  mineBoard = makeBoard(9, 6, 768, 512); mineBoard.mesh.position.set(9, 4.2, -49.4); scene.add(mineBoard.mesh);
  addBox(4.8, 0, -49.5, 0.5, 7, 0.5, lam(TEX.planks), false); addBox(13.2, 0, -49.5, 0.5, 7, 0.5, lam(TEX.planks), false);
}

function buildExchange() {
  const z = zoneBy.exchange, len = Math.hypot(z.x, z.z), dx = -z.x / len, dz = -z.z / len;
  tickerBoard = makeBoard(14, 4, 1024, 292);
  tickerBoard.mesh.position.set(z.x - dx * 8, 3.6, z.z - dz * 8); tickerBoard.mesh.rotation.y = Math.atan2(dx, dz); scene.add(tickerBoard.mesh);
  RES.forEach((r, i) => addBox(z.x + dz * (i - 2) * 3 - dx * 5.5, 0.4, z.z - dx * (i - 2) * 3 - dz * 5.5, 1.3, 0.8 + i * 0.35, 1.3, lam(TEX[r])));
}
function buildInvest() {
  const z = zoneBy.invest;
  ['sand', 'iron', 'gold', 'diamond'].forEach((a, i) => {
    const ang = i / 4 * Math.PI * 2 + Math.PI / 4, x = z.x + Math.cos(ang) * 7.5, zz = z.z + Math.sin(ang) * 7.5;
    const m = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1, 2.2), lam(TEX[a])); m.position.set(x, 0.4, zz); scene.add(m);
    colliders.push({ mn: [x - 1.1, 0.4, zz - 1.1], mx: [x + 1.1, 4.4, zz + 1.1] });
    const lab = makeLabel(a === 'sand' ? 'SAND CO' : a === 'iron' ? 'IRON CORP' : a === 'gold' ? 'GOLD RESERVE' : 'DIAMOND VENT.', { size: 40, scale: 0.55, h: 70 });
    scene.add(lab); towers[a] = { m, lab, x, z: zz };
    setTower(a, 100);
  });
}
function setTower(a, idx) { const t = towers[a]; const h = Math.max(0.6, Math.min(8, idx / 100 * 3)); t.m.scale.y = h; t.m.position.y = 0.4 + h / 2; t.lab.position.set(t.x, 0.4 + h + 0.9, t.z); }
function buildP2P() {
  const z = zoneBy.p2p, nodes = [];
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2, x = z.x + Math.cos(a) * 8.5, zz = z.z + Math.sin(a) * 8.5;
    const n = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), glow('#a78bfa')); n.position.set(x, 1.2, zz); scene.add(n); nodes.push(n);
    addBox(x, 0.4, zz, 0.6, 0.4, 0.6, solid('#333'), false);
  }
  const pts = []; for (let i = 0; i < 8; i++) { pts.push(nodes[i].position, nodes[(i + 1) % 8].position, nodes[i].position, nodes[(i + 3) % 8].position); }
  scene.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xc4b5fd })));
  const pk = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), glow('#fde047')); scene.add(pk);
  anim.push(t => { const u = (t * 0.8) % 8, i = Math.floor(u), f = u - i; pk.position.lerpVectors(nodes[i].position, nodes[(i + 3) % 8].position, f); nodes.forEach((n, k) => { n.rotation.y = t + k; }); });
}
function buildGallery(W) {
  const z = zoneBy.gallery;
  W.items.forEach((it, i) => {
    const a = i / W.items.length * Math.PI * 2, x = z.x + Math.cos(a) * 8.5, zz = z.z + Math.sin(a) * 8.5;
    addBox(x, 0.4, zz, 1.6, 1.1, 1.6, lam(TEX.stone, '#d8d8d8'));
    const c = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), new THREE.MeshLambertMaterial({ color: new THREE.Color(it.color), emissive: new THREE.Color(it.color).multiplyScalar(0.35) }));
    c.position.set(x, 2.5, zz); scene.add(c);
    const lab = makeLabel(it.name, { size: 36, scale: 0.55, h: 70, w: 640 }); lab.position.set(x, 3.6, zz); scene.add(lab);
    galleryLabels[it.id] = { lab, name: it.name, supply: it.supply };
    anim.push(t => { c.rotation.y = t * 1.2 + i; c.position.y = 2.5 + Math.sin(t * 2 + i) * 0.12; });
  });
}

function buildDecor(W) {
  /* clouds */
  const cm = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 });
  const clouds = [];
  for (let i = 0; i < 14; i++) { const c = new THREE.Mesh(new THREE.BoxGeometry(14 + Math.random() * 14, 3, 8 + Math.random() * 8), cm); c.position.set(-160 + Math.random() * 320, 55 + Math.random() * 15, -160 + Math.random() * 280); scene.add(c); clouds.push(c); }
  anim.push((t, dt) => clouds.forEach(c => { c.position.x += dt * 1.5; if (c.position.x > 170) c.position.x = -170; }));
  /* trees */
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const pts = [];
  for (let i = 0; i < 160 && pts.length < 70; i++) {
    const x = -130 + rnd() * 260, z = -125 + rnd() * 230;
    if (W.zones.some(q => Math.hypot(q.x - x, q.z - z) < 30)) continue;
    if (x > W.mineRect.x0 - 6 && x < W.mineRect.x1 + 6 && z > W.mineRect.z0 - 6 && z < W.mineRect.z1 + 6) continue;
    if (W.zones.some(q => { if (q.key === 'hub') return false; const l = Math.hypot(q.x, q.z), t = Math.max(0, Math.min(1, (x * q.x + z * q.z) / (l * l))); return Math.hypot(x - q.x * t, z - q.z * t) < 6; })) continue;
    pts.push([x, z]);
  }
  const trunk = new THREE.InstancedMesh(new THREE.BoxGeometry(0.8, 4, 0.8), lam(TEX.planks, '#6b4a2b'), pts.length);
  const leaves = new THREE.InstancedMesh(new THREE.BoxGeometry(3.4, 3, 3.4), solid('#3f8f2f'), pts.length);
  pts.forEach(([x, z], i) => { dummy.position.set(x, 2, z); dummy.scale.set(1, 1, 1); dummy.rotation.set(0, 0, 0); dummy.updateMatrix(); trunk.setMatrixAt(i, dummy.matrix); dummy.position.set(x, 5, z); dummy.updateMatrix(); leaves.setMatrixAt(i, dummy.matrix); colliders.push({ mn: [x - 0.4, 0, z - 0.4], mx: [x + 0.4, 4, z + 0.4] }); });
  scene.add(trunk, leaves);
}

function buildBlocks(W) {
  const counts = {}; RES.forEach(r => { counts[r] = 0; });
  const list = [];
  for (let i = 0; i < W.blocks.length; i += 3) { const type = RES[W.blocks[i]]; list.push({ id: i / 3, type, gx: W.blocks[i + 1], gz: W.blocks[i + 2] }); counts[type]++; }
  RES.forEach(r => {
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), lam(TEX[r]), Math.max(1, counts[r]));
    im.frustumCulled = false; blockMeshes[r] = { im, n: 0 }; scene.add(im);
  });
  blocks = list.map(b => {
    const bm = blockMeshes[b.type], inst = bm.n++;
    const cx = b.gx + 0.5, cz = b.gz + 0.5;
    dummy.position.set(cx, 0.5, cz); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); bm.im.setMatrixAt(inst, dummy.matrix);
    return { id: b.id, type: b.type, cx, cz, mn: [cx - 0.5, 0, cz - 0.5], mx: [cx + 0.5, 1, cz + 0.5], alive: true, inst, waiting: 0 };
  });
  RES.forEach(r => { blockMeshes[r].im.instanceMatrix.needsUpdate = true; });
}
function setBlockAlive(id, alive) {
  const b = blocks[id]; if (!b) return;
  b.alive = alive; b.waiting = 0;
  dummy.position.set(b.cx, 0.5, b.cz); dummy.scale.setScalar(alive ? 1 : 0); dummy.updateMatrix();
  const im = blockMeshes[b.type].im; im.setMatrixAt(b.inst, dummy.matrix); im.instanceMatrix.needsUpdate = true;
  if (alive && Math.abs(P.x - b.cx) < 0.8 && Math.abs(P.z - b.cz) < 0.8 && P.y < 1) { P.y = 1.01; P.vy = 0; }
}

/* ---------- selection outline, crack overlay, hand tool, particles ---------- */
const outline = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.01, 1.01, 1.01)), new THREE.LineBasicMaterial({ color: 0x000000 }));
outline.visible = false; scene.add(outline);
const crack = new THREE.Mesh(new THREE.BoxGeometry(1.03, 1.03, 1.03), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0 }));
crack.visible = false; scene.add(crack);
const hand = new THREE.Group();
{
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.5, 0.08), solid('#8b5a2b')); handle.position.set(0, -0.05, 0);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.09, 0.09), solid('#cbd5e0')); head.position.set(0, 0.22, 0);
  hand.add(handle, head); hand.position.set(0.42, -0.34, -0.7); hand.rotation.set(0.2, 0.4, -0.5);
  hand.traverse(o => { if (o.material) { o.material.depthTest = false; } o.renderOrder = 999; });
  camera.add(hand);
}
const particles = [];
function burst(b) {
  for (let i = 0; i < 9; i++) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.16), lam(TEX[b.type]));
    m.position.set(b.cx + (Math.random() - 0.5) * 0.7, 0.5 + (Math.random() - 0.5) * 0.7, b.cz + (Math.random() - 0.5) * 0.7); scene.add(m);
    particles.push({ m, v: new THREE.Vector3((Math.random() - 0.5) * 4, 2 + Math.random() * 3, (Math.random() - 0.5) * 4), life: 0.7 });
  }
}
anim.push((t, dt) => {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i]; p.life -= dt; p.v.y -= 14 * dt; p.m.position.addScaledVector(p.v, dt);
    if (p.life <= 0) { scene.remove(p.m); p.m.geometry.dispose(); particles.splice(i, 1); }
  }
});

/* ================================================================== */
/* other players                                                       */
/* ================================================================== */
const avatars = new Map();
function makeAvatar(name) {
  const hue = hueOf(name), g = new THREE.Group();
  const cl = new THREE.Color(`hsl(${hue},65%,50%)`), skin = solid('#e0b080');
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.8, 0.3), new THREE.MeshLambertMaterial({ color: cl })); body.position.y = 1.1; g.add(body);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), new THREE.MeshLambertMaterial({ color: new THREE.Color('#e0b080') })); head.position.y = 1.75; g.add(head);
  [-0.12, 0.12].forEach(x => { const e = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.04), solid('#222')); e.position.set(x, 1.78, -0.26); g.add(e); });
  const legM = solid('#33405a'); const legs = [];
  [-0.15, 0.15].forEach(x => { const l = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.7, 0.28), legM); l.geometry.translate(0, -0.35, 0); l.position.set(x, 0.7, 0); g.add(l); legs.push(l); });
  const arms = []; [-0.45, 0.45].forEach(x => { const a = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.7, 0.22), new THREE.MeshLambertMaterial({ color: skin.color })); a.geometry.translate(0, -0.3, 0); a.position.set(x, 1.45, 0); g.add(a); arms.push(a); });
  const tag = makeLabel(name, { size: 40, scale: 0.42, h: 64, w: 384 }); tag.position.y = 2.45; g.add(tag);
  scene.add(g);
  return { g, legs, arms, tx: 0, tz: 0, ty: 0, tr: 0, moving: 0 };
}
function updateAvatars(dt, time) {
  avatars.forEach(a => {
    const dx = a.tx - a.g.position.x, dz = a.tz - a.g.position.z;
    const d = Math.hypot(dx, dz);
    if (d > 20) { a.g.position.x = a.tx; a.g.position.z = a.tz; } else { a.g.position.x += dx * Math.min(1, dt * 10); a.g.position.z += dz * Math.min(1, dt * 10); }
    a.g.position.y += (a.ty - a.g.position.y) * Math.min(1, dt * 10);
    let dr = a.tr - a.g.rotation.y; dr = Math.atan2(Math.sin(dr), Math.cos(dr)); a.g.rotation.y += dr * Math.min(1, dt * 10);
    const mv = d > 0.05; const sw = mv ? Math.sin(time * 9) * 0.7 : 0;
    a.legs[0].rotation.x = sw; a.legs[1].rotation.x = -sw; a.arms[0].rotation.x = -sw; a.arms[1].rotation.x = sw;
  });
}
function applyPlayers(list) {
  const seen = new Set();
  list.forEach(p => {
    if (S.me && p.n === S.me.name) return;
    seen.add(p.n);
    let a = avatars.get(p.n);
    if (!a) { a = makeAvatar(p.n); a.g.position.set(p.x, p.y, p.z); avatars.set(p.n, a); }
    a.tx = p.x; a.tz = p.z; a.ty = p.y; a.tr = p.r;
  });
  avatars.forEach((a, n) => { if (!seen.has(n)) { scene.remove(a.g); avatars.delete(n); } });
}

/* ================================================================== */
/* controls + physics                                                  */
/* ================================================================== */
const P = { x: 0, y: 0, z: 12, vy: 0, yaw: 0, pitch: 0, onGround: true };
const keys = {}; let mineHeld = false, jumpQ = false;
const joy = { x: 0, y: 0 };
let panelOpen = false;
const REACH = 6;

addEventListener('keydown', e => {
  if (!S.joined) return;
  if (panelOpen) { if (e.code === 'Escape') closePanel(); return; }
  if (e.target && e.target.tagName === 'INPUT') return;
  keys[e.code] = true;
  if (e.code === 'Space') { jumpQ = true; e.preventDefault(); }
  if (e.code === 'KeyE') useNearest();
  if (e.code === 'KeyM') openPanel('map');
  if (e.code === 'KeyL') openPanel('board');
});
addEventListener('keyup', e => { keys[e.code] = false; });
canvas.addEventListener('mousedown', e => {
  if (!S.joined || panelOpen) return;
  if (!isTouch && document.pointerLockElement !== canvas) { canvas.requestPointerLock(); return; }
  if (e.button === 0) mineHeld = true;
});
addEventListener('mouseup', e => { if (e.button === 0) mineHeld = false; });
addEventListener('mousemove', e => {
  if (document.pointerLockElement !== canvas || panelOpen) return;
  P.yaw -= e.movementX * 0.0022; P.pitch = Math.max(-1.5, Math.min(1.5, P.pitch - e.movementY * 0.0022));
});
document.addEventListener('pointerlockchange', () => { $('#hint').classList.toggle('hidden', isTouch || document.pointerLockElement === canvas || !S.joined || panelOpen); });

/* touch */
if (isTouch) {
  const jz = $('#joyZone'), base = $('#joyBase'), knob = $('#joyKnob'); let jid = null, jo = null;
  jz.addEventListener('pointerdown', e => { jid = e.pointerId; jz.setPointerCapture(jid); jo = { x: e.clientX, y: e.clientY }; base.style.display = 'block'; base.style.left = (e.clientX - 55) + 'px'; base.style.top = (e.clientY - 55 - jz.getBoundingClientRect().top) + 'px'; });
  jz.addEventListener('pointermove', e => { if (e.pointerId !== jid) return; let dx = e.clientX - jo.x, dy = e.clientY - jo.y; const l = Math.hypot(dx, dy), m = 50; if (l > m) { dx = dx / l * m; dy = dy / l * m; } knob.style.left = (30 + dx) + 'px'; knob.style.top = (30 + dy) + 'px'; joy.x = dx / m; joy.y = dy / m; });
  const jend = e => { if (e.pointerId !== jid) return; jid = null; joy.x = joy.y = 0; base.style.display = 'none'; knob.style.left = knob.style.top = '30px'; };
  jz.addEventListener('pointerup', jend); jz.addEventListener('pointercancel', jend);
  const lz = $('#lookZone'); let lid = null, lp = null;
  lz.addEventListener('pointerdown', e => { lid = e.pointerId; lz.setPointerCapture(lid); lp = { x: e.clientX, y: e.clientY }; });
  lz.addEventListener('pointermove', e => { if (e.pointerId !== lid) return; P.yaw -= (e.clientX - lp.x) * 0.006; P.pitch = Math.max(-1.5, Math.min(1.5, P.pitch - (e.clientY - lp.y) * 0.006)); lp = { x: e.clientX, y: e.clientY }; });
  const lend = e => { if (e.pointerId === lid) lid = null; };
  lz.addEventListener('pointerup', lend); lz.addEventListener('pointercancel', lend);
  const bm = $('#btnMine'); bm.addEventListener('pointerdown', e => { mineHeld = true; bm.setPointerCapture(e.pointerId); e.preventDefault(); }); bm.addEventListener('pointerup', () => { mineHeld = false; }); bm.addEventListener('pointercancel', () => { mineHeld = false; });
  $('#btnJump').addEventListener('pointerdown', e => { jumpQ = true; e.preventDefault(); });
  $('#btnUse').addEventListener('pointerdown', e => { useNearest(); e.preventDefault(); });
}
$('#prompt').addEventListener('click', () => useNearest());

function overlapXZ(c, x, z, r) { return x + r > c.mn[0] && x - r < c.mx[0] && z + r > c.mn[2] && z - r < c.mx[2]; }
function blockedAt(x, y, z) {
  const r = 0.3;
  for (const c of colliders) if (overlapXZ(c, x, z, r) && y < c.mx[1] - 0.001 && y + 1.8 > c.mn[1] && c.mx[1] > y + 0.6) return true;
  for (const b of blocks) if (b.alive && Math.abs(b.cx - x) < 1 && Math.abs(b.cz - z) < 1 && overlapXZ(b, x, z, r) && c1(b, y)) return true;
  return false;
}
function c1(b, y) { return y < b.mx[1] - 0.001 && y + 1.8 > b.mn[1] && b.mx[1] > y + 0.6; }
function floorAt(x, y, z) {
  let f = 0; const r = 0.3;
  for (const c of colliders) if (overlapXZ(c, x, z, r) && c.mx[1] <= y + 0.61 && c.mx[1] > f) f = c.mx[1];
  for (const b of blocks) if (b.alive && Math.abs(b.cx - x) < 1 && Math.abs(b.cz - z) < 1 && overlapXZ(b, x, z, r) && b.mx[1] <= y + 0.61 && b.mx[1] > f) f = b.mx[1];
  return f;
}
function stepPhysics(dt) {
  if (panelOpen) return;
  let mx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + joy.x;
  let mz = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - joy.y;
  const l = Math.hypot(mx, mz); if (l > 1) { mx /= l; mz /= l; }
  const speed = keys.ShiftLeft ? 8.5 : 5.8;
  const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), rx = Math.cos(P.yaw), rz = -Math.sin(P.yaw);
  const dx = (fx * mz + rx * mx) * speed * dt, dz = (fz * mz + rz * mx) * speed * dt;
  if (dx) { P.x += dx; if (blockedAt(P.x, P.y, P.z)) P.x -= dx; }
  if (dz) { P.z += dz; if (blockedAt(P.x, P.y, P.z)) P.z -= dz; }
  P.x = Math.max(-125, Math.min(125, P.x)); P.z = Math.max(-100, Math.min(95, P.z));
  if (jumpQ && P.onGround) { P.vy = 8.4; P.onGround = false; }
  jumpQ = false;
  P.vy -= 26 * dt; P.y += P.vy * dt;
  const f = floorAt(P.x, P.y, P.z);
  if (P.y <= f) { P.y = f; P.vy = 0; P.onGround = true; } else P.onGround = false;
}
function teleport(x, z, yaw) { P.x = x; P.z = z; P.y = 0.5; P.vy = 0; if (yaw !== undefined) P.yaw = yaw; }

/* ================================================================== */
/* mining                                                              */
/* ================================================================== */
let target = -1; const mine = { id: -1, t: 0 };
function rayBox(o, d, b, maxT) {
  let tmin = 0, tmax = maxT;
  for (let a = 0; a < 3; a++) {
    if (Math.abs(d[a]) < 1e-8) { if (o[a] < b.mn[a] || o[a] > b.mx[a]) return -1; }
    else { let t1 = (b.mn[a] - o[a]) / d[a], t2 = (b.mx[a] - o[a]) / d[a]; if (t1 > t2) { const s = t1; t1 = t2; t2 = s; } tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2); if (tmin > tmax) return -1; }
  }
  return tmin;
}
function updateTarget() {
  if (panelOpen) { target = -1; outline.visible = false; return; }
  const o = [camera.position.x, camera.position.y, camera.position.z];
  const cp = Math.cos(P.pitch), d = [-Math.sin(P.yaw) * cp, Math.sin(P.pitch), -Math.cos(P.yaw) * cp];
  let best = -1, bt = REACH; const now = performance.now();
  for (const b of blocks) {
    if (!b.alive) continue;
    if (b.waiting && now - b.waiting < 1500) continue;
    const dx = b.cx - o[0], dz = b.cz - o[2]; if (dx * dx + dz * dz > (REACH + 1) * (REACH + 1)) continue;
    const t = rayBox(o, d, b, bt); if (t >= 0 && t < bt) { bt = t; best = b.id; }
  }
  target = best;
  if (best >= 0) { outline.visible = true; outline.position.set(blocks[best].cx, 0.5, blocks[best].cz); } else outline.visible = false;
}
function updateMining(dt, time) {
  const bar = $('#mineBar'), fill = bar.firstElementChild;
  const want = mineHeld && target >= 0 && !panelOpen && S.me;
  if (!want) { mine.id = -1; mine.t = 0; crack.visible = false; bar.style.display = 'none'; hand.rotation.x += (0.2 - hand.rotation.x) * Math.min(1, dt * 10); return; }
  if (mine.id !== target) { mine.id = target; mine.t = 0; send({ type: 'mineStart', id: target }); }
  const b = blocks[target];
  const need = S.world.resources[b.type].hit / (S.me.perks.speed || 1);
  mine.t += dt; const prog = Math.min(1, mine.t / need);
  crack.visible = true; crack.position.set(b.cx, 0.5, b.cz); crack.material.opacity = prog * 0.6;
  bar.style.display = 'block'; fill.style.width = (prog * 100) + '%';
  hand.rotation.x = 0.2 - Math.abs(Math.sin(time * 14)) * 0.9;
  if (mine.t >= need) { send({ type: 'mineDone', id: b.id }); b.waiting = performance.now(); mine.id = -1; mine.t = 0; crack.visible = false; }
}

/* ================================================================== */
/* interaction                                                         */
/* ================================================================== */
let nearT = null;
function updatePrompt() {
  nearT = null; let bd = 4.2;
  if (!panelOpen) for (const t of terminals) { const d = Math.hypot(t.x - P.x, t.z - P.z); if (d < bd) { bd = d; nearT = t; } }
  const el = $('#prompt'), ub = $('#btnUse');
  if (nearT) { el.style.display = 'block'; el.innerHTML = isTouch ? `Tap to talk to <b>${esc(nearT.name)}</b>` : `Press <b>E</b> to talk to <b>${esc(nearT.name)}</b>`; if (isTouch) ub.style.display = 'flex'; }
  else { el.style.display = 'none'; ub.style.display = 'none'; }
}
function useNearest() { if (nearT) { if (nearT.tab) ui.tab[nearT.panel] = nearT.tab; openPanel(nearT.panel); } }

/* zone banner */
let curZone = '';
function updateZoneBanner() {
  if (!S.world) return;
  let best = null, bd = 1e9;
  S.world.zones.forEach(z => { const d = Math.hypot(P.x - z.x, P.z - z.z); const lim = z.key === 'hub' ? 26 : z.key === 'mine' ? 55 : 16; if (d < lim && d < bd) { bd = d; best = z; } });
  if (P.z < -52 && P.z > -104 && Math.abs(P.x) < 30) best = zoneBy.mine;
  const name = best ? `${best.id}  ${best.name}` : '';
  if (name !== curZone) { curZone = name; const b = $('#zoneBanner'); if (name) { b.textContent = name; b.classList.add('show'); clearTimeout(updateZoneBanner.t); updateZoneBanner.t = setTimeout(() => b.classList.remove('show'), 2600); } else b.classList.remove('show'); }
}

/* ================================================================== */
/* boards drawn on canvases                                            */
/* ================================================================== */
function drawBoard(b, title, cols, footer) {
  const g = b.g, W = b.pw, H = b.ph;
  g.fillStyle = '#16202e'; g.fillRect(0, 0, W, H);
  g.strokeStyle = '#f6c744'; g.lineWidth = 10; g.strokeRect(5, 5, W - 10, H - 10);
  g.fillStyle = '#f6c744'; g.font = `bold ${H * 0.085}px monospace`; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.fillText(title, W / 2, H * 0.12);
  cols.forEach((c, ci) => {
    const x0 = W * (ci / cols.length) + 24, cw = W / cols.length - 48;
    g.fillStyle = '#9ae6b4'; g.font = `bold ${H * 0.05}px monospace`; g.textAlign = 'left'; g.fillText(c.head, x0, H * 0.21);
    c.rows.slice(0, 8).forEach((r, i) => {
      const y = H * 0.29 + i * H * 0.085;
      const mine = !!(S.me && r[0] === S.me.name);
      g.fillStyle = mine ? '#68d391' : i === 0 ? '#ffd76a' : i === 1 ? '#e2e8f0' : i === 2 ? '#e0a370' : '#cbd5e0'; g.font = `bold ${H * 0.05}px monospace`;
      g.textAlign = 'left'; g.fillText(`${i + 1}. ${r[0]}`.slice(0, 17), x0, y);
      g.textAlign = 'right'; g.fillText(r[1], x0 + cw, y);
    });
    if (!c.rows.length) { g.fillStyle = '#718096'; g.textAlign = 'left'; g.font = `bold ${H * 0.05}px monospace`; g.fillText('No players yet', x0, H * 0.3); }
  });
  g.fillStyle = '#718096'; g.font = `bold ${H * 0.04}px monospace`; g.textAlign = 'center'; g.fillText(footer, W / 2, H * 0.96);
  b.tex.needsUpdate = true;
}
function updateBoards() {
  if (!S.lb || !hubBoard) return;
  const lb = S.lb;
  drawBoard(hubBoard, 'LEADERBOARD', [
    { head: 'RICHEST (net worth)', rows: lb.worth.map(r => [r.name, fmt(r.value)]) },
    { head: 'TOP MINERS (BlockCoin mined)', rows: lb.mining.map(r => [r.name, fmt(r.earned)]) }],
    `${S.me ? 'You: #' + S.me.rank + ' of ' + S.me.of + '    ' : ''}${lb.online} online    block ${lb.height}`);
  drawBoard(mineBoard, 'TOP MINERS', [{ head: 'CUBES earned from mining', rows: lb.mining.map(r => [r.name, fmt(r.earned)]) }], `Total mined: ${fmt(lb.totalMined)} CUBES`);
  towersAndGallery();
}
function towersAndGallery() {
  if (!S.lb) return;
  Object.keys(galleryLabels).forEach(id => { const g = galleryLabels[id]; const mn = S.lb.minted[id] || 0; const key = mn + '/' + g.supply; if (g.key !== key) { g.key = key; g.lab.userData.set(`${g.name} ${mn}/${g.supply}`, mn >= g.supply ? '#fc8181' : '#fff'); } });
}
function updateTicker() {
  if (!S.market || !tickerBoard) return;
  const g = tickerBoard.g, W = tickerBoard.pw, H = tickerBoard.ph;
  g.fillStyle = '#0b1220'; g.fillRect(0, 0, W, H); g.strokeStyle = '#3182ce'; g.lineWidth = 10; g.strokeRect(5, 5, W - 10, H - 10);
  g.font = 'bold 30px monospace'; g.fillStyle = '#63b3ed'; g.textAlign = 'left'; g.fillText('LIVE MARKET (CUBES per unit)', 24, 44);
  RES.forEach((r, i) => {
    const m = S.market.res[r], x = 24 + i * 198, up = m.change >= 0;
    g.fillStyle = RCOL[r]; g.fillRect(x, 70, 20, 20); g.fillStyle = '#fff'; g.font = 'bold 28px monospace'; g.fillText(r.toUpperCase(), x + 28, 88);
    g.font = 'bold 44px monospace'; g.fillStyle = '#ffd76a'; g.fillText(fmt(m.price), x, 150);
    g.font = 'bold 28px monospace'; g.fillStyle = up ? '#68d391' : '#fc8181'; g.fillText((up ? '+' : '') + m.change.toFixed(1) + '%', x, 190);
    const h = m.hist.slice(-20), mn = Math.min(...h), mxv = Math.max(...h) || 1, rg = (mxv - mn) || 1;
    g.strokeStyle = up ? '#68d391' : '#fc8181'; g.lineWidth = 4; g.beginPath();
    h.forEach((v, k) => { const px = x + k * (170 / 19), py = 270 - ((v - mn) / rg) * 55; k ? g.lineTo(px, py) : g.moveTo(px, py); }); g.stroke();
  });
  tickerBoard.tex.needsUpdate = true;
}

/* ================================================================== */
/* HUD                                                                 */
/* ================================================================== */
function hud() {
  const me = S.me; if (!me) return;
  $('#hName').textContent = me.name; $('#hBal').textContent = fmt(me.balance); $('#hCube').textContent = fmt(me.cube); $('#hNW').textContent = fmt(me.netWorth);
  $('#hRank').textContent = me.rank || '-'; $('#hOf').textContent = me.of || '';
  $('#inv').innerHTML = RES.map(r => `<span class="chip">${swatch(r)}${me.inv[r]}</span>`).join('');
  const pk = []; if (me.perks.speed > 1) pk.push(`Mining x${me.perks.speed}`); if (me.perks.bonus > 0) pk.push(`+${Math.round(me.perks.bonus * 100)}% rewards`);
  $('#perk').textContent = pk.join('  ');
}
function toast(text, kind = 'info') {
  const el = document.createElement('div'); el.className = 'toast ' + kind; el.textContent = text; $('#toasts').appendChild(el);
  while ($('#toasts').children.length > 5) $('#toasts').firstChild.remove();
  setTimeout(() => el.remove(), kind === 'news' ? 7000 : 4500);
  beep(kind === 'err' ? 180 : kind === 'ok' ? 880 : 560, 0.09, kind === 'err' ? 'sawtooth' : 'square');
}
function rewardPop(amount, res) {
  const el = document.createElement('div'); el.id = 'pop'; el.innerHTML = `+${fmt(amount)} BlockCoin ${swatch(res)}`; $('#hud').appendChild(el); setTimeout(() => el.remove(), 1000);
  beep(500 + RES.indexOf(res) * 120, 0.1, 'triangle', 0.05);
}
let miniT = 0;
function drawMini() {
  const c = $('#mini'), g = c.getContext('2d'), W = c.width;
  g.fillStyle = '#4a7c3a'; g.fillRect(0, 0, W, W);
  const sc = 0.85, cx = W / 2, cy = W / 2;
  const tx = (x, z) => [cx + (x - P.x) * sc, cy + (z - P.z) * sc];
  g.save(); g.translate(cx, cy); g.rotate(P.yaw); g.translate(-cx, -cy);
  if (S.world) {
    const r = S.world.mineRect; const a = tx(r.x0, r.z0), b = tx(r.x1, r.z1); g.fillStyle = '#6b6b6b'; g.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
    S.world.zones.forEach(z => { const p = tx(z.x, z.z); g.fillStyle = ZCOL[z.id]; g.fillRect(p[0] - 14, p[1] - 14, 28, 28); g.strokeStyle = '#000'; g.lineWidth = 3; g.strokeRect(p[0] - 14, p[1] - 14, 28, 28); g.fillStyle = '#fff'; g.font = 'bold 20px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(z.id, p[0], p[1] + 1); });
  }
  avatars.forEach(a => { const p = tx(a.g.position.x, a.g.position.z); g.fillStyle = '#fff'; g.fillRect(p[0] - 3, p[1] - 3, 6, 6); });
  g.restore();
  g.fillStyle = '#fde047'; g.beginPath(); g.moveTo(cx, cy - 9); g.lineTo(cx + 7, cy + 7); g.lineTo(cx - 7, cy + 7); g.closePath(); g.fill(); g.strokeStyle = '#000'; g.lineWidth = 2; g.stroke();
}

/* ================================================================== */
/* panels                                                              */
/* ================================================================== */
const ui = { panel: null, tab: { hub: 'guide', mine: 'info', exchange: 'market', invest: 'portfolio', p2p: 'send', gallery: 'shop', souvenir: 'design' }, slide: 0, qty: 1, lbMode: 'worth', recip: '', amount: '', confirm: null, openBlock: null, hackBlock: null, sv: null, coin: null, gate: false, gateMax: 0, gateInit: false };
const panelEl = $('#panel'), bodyEl = $('#pbody');
let pointerDown = false, dirty = false;
panelEl.addEventListener('pointerdown', () => { pointerDown = true; });
// A refresh that arrived while a button was held is applied just after the click has fired, so the click is never lost.
addEventListener('pointerup', () => { pointerDown = false; setTimeout(() => { if (dirty && !pointerDown) { dirty = false; renderPanel(); } }, 60); });

const A = (act, label, data = {}, cls = '') => `<button class="btn ${cls}" data-act="${act}" ${Object.entries(data).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')}>${label}</button>`;
const tabsHTML = (panel, list) => `<div class="tabs">${list.map(([k, l]) => `<button data-act="tab" data-tab="${k}" class="${ui.tab[panel] === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
const learn = (title, text) => `<div class="learn"><b>${title}:</b> ${text}</div>`;
function spark(h, w = 90, ht = 26) {
  if (!h || h.length < 2) return '';
  const mn = Math.min(...h), mx = Math.max(...h), rg = (mx - mn) || 1, up = h[h.length - 1] >= h[0];
  const pts = h.map((v, i) => `${(i / (h.length - 1) * w).toFixed(1)},${(ht - 2 - (v - mn) / rg * (ht - 4)).toFixed(1)}`).join(' ');
  return `<svg class="spark" width="${w}" height="${ht}"><polyline fill="none" stroke="${up ? '#68d391' : '#fc8181'}" stroke-width="2" points="${pts}"/></svg>`;
}
function txRow(t) {
  const me = S.me.name; const plus = t.to === me, minus = t.from === me;
  const sign = plus && !minus ? '+' : minus && !plus ? '-' : '';
  const cls = sign === '+' ? 'up' : sign === '-' ? 'dn' : '';
  return `<tr><td class="dim">${timeStr(t.time)}</td><td>${esc(t.detail)}<div class="mono dim">${t.id}</div></td><td class="${cls}" style="text-align:right">${sign}${fmt(t.amount)}</td><td class="dim">${t.block ? '#' + t.block : 'pending'}</td></tr>`;
}
const txTable = list => list.length ? `<table><tr><th>Time</th><th>Transaction</th><th style="text-align:right">Amount</th><th>Block</th></tr>${list.map(txRow).join('')}</table>` : '<div class="dim">No transactions yet.</div>';

const SLIDES = [
  { t: 'Welcome to From Blocks to Riches!', b: 'You start with 100 CUBES. Mine BlockCoin, swap it at the Exchange, then spend your CUBES on investments, transfers or NFTs. Every action is written to a shared public ledger. The richest player wins!' },
  { t: 'Mining: where new coins come from', b: 'Walk north through the stone gate to the Mining Zone. Hold left click (or the MINE button) on a block. Each mined block creates brand new BlockCoin, and mined blocks grow back after a while, so coins are scarce. Real miners use computers to add blocks to a blockchain and earn new coins.' },
  { t: 'Exchange: swap and take out', b: 'Take your BlockCoin to Trader Tick. Swap it for other coins (sand, coal, iron, gold, diamond) or sell those coins back, then take your BlockCoin out as spendable CUBES. Prices move all the time: when many people sell, the price drops; when many buy, it climbs. A 2% fee applies to every exchange.' },
  { t: 'Investments: smart contracts', b: 'At the Investment Centre your CUBES earns returns each round. The rules are coded in advance, like a smart contract: no boss approves your payout. Higher risk can mean bigger wins or losses. Pull out too early and the contract charges a fee.' },
  { t: 'P2P transfers: transparent records', b: 'Send CUBES straight to another player. No bank sits in the middle. Your transaction gets a unique ID and is bundled with others into a block, linked to the previous block by a hash. That chain of blocks is the blockchain.' },
  { t: 'Your quest: 3 stations', b: 'Finish 3 stations: (1) mine a block in Zone B, (2) make an exchange in Zone C, and (3) spend CUBES in ANY ONE of: the Mint Press NFT keepsake in Zone F (5 CUBES, redesigns are free), an investment in Zone D, or a P2P transfer in Zone E. Press QUEST (top right) anywhere to check progress. When all 3 are done, show your screen to a Blockchain SIG member to collect your official certificate.' },
  { t: 'NFTs: digital ownership', b: 'An NFT is a unique digital item with a record of every owner. Visit the Gallery to collect limited-edition pickaxes and collectibles. Some give you powers! You can trade them with other players.' },
  { t: 'Decentralisation', b: 'Notice that no single trader controls the economy. Every player is a node. Random players even validate blocks and earn a reward. Many participants agree on the same records without trusting one central party.' },
];

function lbHTML(forceMode) {
  const lb = S.lb; if (!lb) return '<div class="dim">Loading...</div>';
  const mode = forceMode || ui.lbMode, me = S.me;
  const rows = mode === 'worth' ? lb.worth.map(r => [r.name, fmt(r.value), r.nfts ? `${r.nfts} NFT` : '', r.online]) : lb.mining.map(r => [r.name, fmt(r.earned), `${r.blocks} blocks`, null]);
  const dot = on => on === true ? '<span class="up">&#9679;</span> ' : on === false ? '<span class="dim">&#9679;</span> ' : '';
  const row = (rank, r, you) => `<tr class="${you ? 'hl' : ''}"><td>${rank}</td><td>${dot(r[3])}${esc(r[0])}${you ? ' <span class="gold">(you)</span>' : ''}</td><td style="text-align:right" class="gold">${r[1]}</td><td class="dim">${r[2]}</td></tr>`;
  const sep = '<tr><td colspan="4" class="dim" style="text-align:center">...</td></tr>';
  let h = '';
  if (!forceMode) h += `<div class="tabs"><button data-act="lbmode" data-m="worth" class="${mode === 'worth' ? 'on' : ''}">Net worth</button><button data-act="lbmode" data-m="mining" class="${mode === 'mining' ? 'on' : ''}">Top miners</button></div>`;
  const inList = !!me && rows.some(r => r[0] === me.name);
  let body = rows.map((r, i) => row(i + 1, r, !!me && r[0] === me.name)).join('');
  if (me && !inList) {
    if (mode === 'worth') body += sep + row(me.rank || '-', [me.name, fmt(me.netWorth), '', true], true);
    else if (me.mined > 0) body += sep + row('-', [me.name, fmt(me.minedEarned), `${me.mined} blocks`, null], true);
  }
  h += body ? `<table><tr><th>#</th><th>Player</th><th style="text-align:right">${mode === 'worth' ? 'Net worth' : 'Mined CUBES'}</th><th></th></tr>${body}</table>` : '<div class="dim">Nobody on the board yet. Be the first!</div>';
  return h + `<div class="dim" style="margin-top:8px">${lb.online} online, ${lb.players} players, block height ${lb.height}</div>`;
}

/* ---------- Hacker's Desk: tamper evidence ---------- */
function ensureHack() {
  if (!S.chain.length) { send({ type: 'chain' }); return; }
  // Default to an older block: the more blocks come after the edited one, the more of the chain visibly breaks.
  if (!S.chain.some(b => b.height === ui.hackBlock)) { ui.hackBlock = S.chain[Math.min(3, S.chain.length - 1)].height; S.hack = null; }
  if (!S.detail[ui.hackBlock]) send({ type: 'block', height: ui.hackBlock });
}
function hackCard(x, r) {
  if (r.remine) return `<div class="hk fix"><b class="gold">Block #${x.height}: re-mined</b> <span class="dim">${fmt(x.attempts)} hash attempts</span><div class="mono"><span class="struck">${short(x.oldHash)}</span> &rarr; ${short(x.newHash)}</div></div>`;
  const edited = x.role === 'edited';
  const why = edited ? `Its transactions changed, so its Merkle root changed: ${short(x.oldMerkle)} &rarr; ${short(x.newMerkle)}` : 'The block before it changed, so its link no longer matches and its hash changes too.';
  return `<div class="hk bad"><b class="dn">Block #${x.height}: ${edited ? 'EDITED' : 'BROKEN'}</b><div class="dim">${why}</div><div class="mono"><span class="struck">${short(x.oldHash)}</span> &rarr; <span class="redhash">${short(x.newHash)}</span></div>${x.powOk ? '' : `<div class="dn">Proof of work failed: the hash does not start with ${r.prefix}</div>`}</div>`;
}
function hackHTML() {
  let h = learn('Immutability', 'Every block stores a hash, a fingerprint of its contents and of the block before it. Edit one old transaction on your private copy of the ledger and watch the fingerprints change down the chain. The real ledger is never touched.');
  if (!S.chain.length) return h + '<div class="dim">No blocks yet. Mine something or send a transfer and a block appears within seconds.</div>';
  const hb = ui.hackBlock, det = S.detail[hb];
  h += `<div class="row"><span class="dim">1. Pick a block (older blocks have more blocks after them to break):</span>${S.chain.slice(0, 8).map(b => A('hackPick', '#' + b.height + ' (' + b.txCount + ' tx)', { h: b.height }, hb === b.height ? 'gold sm' : 'grey sm')).join('')}</div>`;
  if (!det) return h + '<div class="dim">Loading block...</div>';
  const txs = det.txs.slice().sort((a, b) => (b.type === 'transfer') - (a.type === 'transfer')).slice(0, 8);
  h += `<div class="panel-in"><div class="dim">2. Change an amount</div><table><tr><th>ID</th><th>Transaction</th><th>Amount</th><th></th></tr>${txs.map(t => `<tr><td class="mono">${t.id}</td><td>${esc(t.from)} &rarr; ${esc(t.to)}<div class="dim">${esc(t.detail)}</div></td><td><input class="num" style="width:90px" id="hk-${t.id}" type="number" min="0" value="${t.amount}"></td><td>${A('hackEdit', 'Tamper', { tx: t.id }, 'sell sm')}</td></tr>`).join('')}</table></div>`;
  const r = S.hack && S.hack.height === hb ? S.hack : null;
  if (!r) return h + '<div class="dim">Pick a transaction, type a new amount and press Tamper.</div>';
  h += `<div class="panel-in" style="border-color:#d94a3d"><b class="dn">3. Result:</b> you changed <b>${esc(r.tx.from)} &rarr; ${esc(r.tx.to)}</b> from <b>${fmt(r.tx.old)}</b> to <b class="dn">${fmt(r.tx.new)}</b> in block #${r.height}.</div>`;
  if (r.before) h += `<div class="hk ok"><b class="up">Block #${r.before.height}: VALID</b><div class="mono">${short(r.before.hash)}</div></div>`;
  h += r.rows.map(x => hackCard(x, r)).join('');
  const hidden = r.laterCount - (r.rows.length - 1);
  if (hidden > 0) h += `<div class="dim">...and ${hidden} more blocks after these.</div>`;
  if (r.remine) {
    h += `<div class="learn"><b>Repair cost:</b> to hide your edit you redid the proof of work for ${r.laterCount + 1} blocks, ${fmt(r.total)} hash attempts. The real network adds a block every ${r.blockSecs} seconds, so you would have to keep redoing this work forever. Tampering is possible, but hiding it is very expensive.</div>`;
  } else {
    h += `<div class="learn"><b>4. Why it breaks:</b> a block's hash covers the previous block's hash. Change one record and every later block no longer fits. To hide it you must redo the proof of work (a hash starting with ${r.prefix}) for all ${r.laterCount + 1} blocks.</div>${A('hackRemine', 'Try to repair the chain (re-mine)', {}, 'gold')}`;
  }
  return h + A('hackReset', 'Undo my hack', {}, 'grey');
}

const KIC = {
  palette: '<path d="M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.5-2s0-2 1.5-2h2a3 3 0 0 0 3-3c0-5-4-11-8-11z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10.5" cy="7" r="1"/><circle cx="15.5" cy="7.5" r="1"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  cube: '<path d="M12 2l8 4.5v9L12 20l-8-4.5v-9zM12 11v9M4 6.5l8 4.5 8-4.5"/>',
  person: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/>',
  heart: '<path d="M12 20s-8-5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 9c0 6-8 11-8 11z"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="M3 17l5-4 4 3 4-5 5 5"/>',
  sparkle: '<path d="M12 2l2 7 7 2-7 2-2 7-2-7-7-2 7-2z"/>',
  share: '<circle cx="6" cy="12" r="2.5"/><circle cx="17" cy="6" r="2.5"/><circle cx="17" cy="18" r="2.5"/><path d="M8.3 10.8l6.4-3.6M8.3 13.2l6.4 3.6"/>',
  pencil: '<path d="M4 20l4-1 11-11-3-3L5 16zM14 6l3 3"/>',
  hand: '<path d="M9 11V5a1.5 1.5 0 0 1 3 0v5m0-1a1.5 1.5 0 0 1 3 0v2m0-1a1.5 1.5 0 0 1 3 0v4c0 4-2 6-6 6-3 0-4-1-6-4l-2-3a1.5 1.5 0 0 1 2.4-1.8L9 14"/>',
};
const kic = (n, sz = 22) => `<svg class="kic" viewBox="0 0 24 24" width="${sz}" height="${sz}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${KIC[n] || ''}</svg>`;
const two = t => esc(t).replace(' (', '<br>(').replace(/^([A-Za-z]+) ([A-Za-z]+)$/, '$1<br>$2');
let skyCache = '';
function skyline() {
  if (skyCache) return skyCache;
  let b = '', x = 0, i = 0; const hs = [90, 140, 110, 190, 120, 230, 150, 100, 210, 130, 260, 120, 170, 95, 200, 150, 240, 115, 180, 135];
  while (x < 1600) { const w = 34 + (i * 7) % 38, h = hs[i % hs.length] * (0.7 + (i % 4) * 0.12); b += `<rect x="${x}" y="${420 - h}" width="${w}" height="${h}" fill="#0b1250" stroke="#4a63ff" stroke-opacity=".5"/><rect x="${x}" y="${420 - h}" width="${w}" height="${h}" fill="url(#kw)"/>`; x += w + 4; i++; }
  skyCache = `<svg viewBox="0 0 1600 420" preserveAspectRatio="xMidYMax slice" width="100%" height="100%"><defs><pattern id="kw" width="12" height="18" patternUnits="userSpaceOnUse"><rect x="3" y="4" width="4" height="7" fill="#7ea2ff" fill-opacity=".55"/></pattern><linearGradient id="kg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a52ff" stop-opacity="0"/><stop offset="1" stop-color="#4a63ff" stop-opacity=".45"/></linearGradient></defs><rect width="1600" height="420" fill="url(#kg)"/>${b}</svg>`;
  return skyCache;
}
function bgThumb(k) {
  const Art = window.BTArt, t = Art.THEMES[(ui.sv && ui.sv.theme) || 'red'];
  return `<svg viewBox="0 0 60 60" width="52" height="64" preserveAspectRatio="xMidYMid slice" style="border-radius:8px;background:linear-gradient(${t.mid},${t.dark})"><g stroke="${t.glow}" fill="none" stroke-width="1.4" opacity=".9">${{
    city: `<path d="M6 54V30h8v24M16 54V18h9v36M27 54V26h8v28M37 54V12h9v42M48 54V32h7v22"/>`,
    neon: `<path d="M4 34h52M30 34L6 56M30 34L18 56M30 34L30 56M30 34L42 56M30 34L54 56"/><circle cx="30" cy="30" r="9"/>`,
    chain: `<polygon points="22,10 32,10 37,19 32,28 22,28 17,19"/><polygon points="37,28 47,28 52,37 47,46 37,46 32,37"/><polygon points="12,34 22,34 27,43 22,52 12,52 7,43"/>`,
    globe: `<circle cx="30" cy="30" r="21"/><ellipse cx="30" cy="30" rx="9" ry="21"/><path d="M9 30h42M13 19h34M13 41h34"/>`,
    circuit: `<path d="M4 16h14v12h16M56 22H44v14M4 44h18v10M56 50H40"/><circle cx="18" cy="16" r="2.5"/><circle cx="34" cy="28" r="2.5"/><circle cx="44" cy="36" r="2.5"/>`,
    none: `<circle cx="30" cy="30" r="14"/>`,
  }[k]}</g></svg>`;
}
let logoData = null;
fetch('/nyp-logo.png').then(r => r.ok ? r.blob() : null).then(b => { if (!b || !b.size) return; const fr = new FileReader(); fr.onload = () => { logoData = fr.result; if (ui.coin) ui.coin.update(ui.sv); }; fr.readAsDataURL(b); }).catch(() => { /* no logo file: the plain NYP text is used */ });
function ensureCoin() {
  const host = document.getElementById('coinHost'); if (!host || !S.me) return;
  try {
    if (!ui.coin) ui.coin = mountCoin(THREE, host, ui.sv, window.BTArt, { name: S.me.name, getLogo: () => logoData });
    else if (ui.coin.el.parentNode !== host) host.appendChild(ui.coin.el);
  } catch (e) { host.innerHTML = '<div class="dim">3D preview is not available on this device. You can still generate and save your keepsake.</div>'; }
}
async function dlKeepsake() {
  try {
    const svg = await (await fetch(`/s/${S.me.sCode}/nft.svg?t=${Date.now()}`)).text();
    const img = new Image(); await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); });
    const c = document.createElement('canvas'); c.width = 1080; c.height = 1350; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 1080, 1350); g.drawImage(img, 0, 0, 1080, 1350);
    const blob = await new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('png')), 'image/png'));
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'keepsake.png'; document.body.appendChild(a); a.click(); a.remove(); toast('Downloaded keepsake.png', 'ok');
  } catch (e) { toast('Could not download here. Scan the QR code to save it on your phone.', 'err'); }
}
const coinRefresh = () => { if (ui.coin) ui.coin.update(ui.sv); };
const PANELS = {
  hub: { title: () => 'A  Blockchain Spawn Hub', html() {
    let h = ui.gate ? '' : tabsHTML('hub', [['guide', 'Guide'], ['board', 'Leaderboard']]);
    if (ui.gate || ui.tab.hub === 'guide') { const s = SLIDES[ui.slide], last = ui.slide === SLIDES.length - 1;
      if (ui.gate) h += `<div class="learn gate"><b>Info guide: read all ${SLIDES.length} steps before you play.</b> It takes about 2 minutes.<div class="gbar"><i style="width:${Math.round((ui.gateMax + 1) / SLIDES.length * 100)}%"></i></div></div>`;
      h += `<div class="npc guide"><div class="npcface"></div><div class="bubble"><h3>${s.t}</h3><p>${s.b}</p></div></div><div class="row">${A('slide', 'Back', { dir: -1 }, 'grey' + (ui.gate && ui.slide === 0 ? ' dis' : ''))}<span class="dim">${ui.slide + 1} / ${SLIDES.length}</span>${ui.gate && last ? A('guideDone', 'START PLAYING', {}, 'gold') : A('slide', 'Next', { dir: 1 }, 'gold')}</div>`;
    } else h += lbHTML();
    return h; } },
  mine: { title: () => 'B  Mining Zone', html() {
    const W = S.world, sp = (S.me.perks.speed || 1);
    let h = learn('Mining', 'New BlockCoin is created only when a block is mined. Mined blocks regrow after a delay, which makes coins scarce. Rarer blocks take longer to mine but pay more. Next, swap your BlockCoin at the Exchange (Zone C).');
    h += `<table><tr><th>Resource</th><th>Reward</th><th>Mining time</th><th>Regrows in</th></tr>${RES.map(r => `<tr><td>${swatch(r)} ${cap(r)}</td><td class="gold">${W.resources[r].reward} BlockCoin</td><td>${(W.resources[r].hit / sp).toFixed(1)}s</td><td>${W.resources[r].regen}s</td></tr>`).join('')}</table>`;
    h += `<div class="panel-in" style="margin-top:10px"><b class="gold">Mining areas</b><br>${W.patches.map(p => `${p.name} (${p.diff}): ${p.diff === 'Easy' ? 'mostly sand and coal' : p.diff === 'Medium' ? 'coal, iron and some gold' : 'gold and rare diamonds'}`).join('<br>')}<div class="dim" style="margin-top:6px">Tip: Merkle Pickaxe, Validator Drill and Hashrate Rig NFTs from the Gallery make you mine faster or earn more.</div></div>`;
    return h + `<b class="gold">Top miners</b>${lbHTML('mining')}`; } },
  exchange: { title: () => 'C  Blockchain Exchange', html() {
    const m = S.market, me = S.me; if (!m) return 'Loading...';
    let h = tabsHTML('exchange', [['market', 'Market'], ['history', 'My history']]);
    if (ui.tab.exchange === 'history') return h + txTable(me.tx);
    h += learn('Swap and take out', `Mine BlockCoin in Zone B, then swap it for other coins or take it out as spendable CUBES. Every exchange pays a ${m.spread * 100}% fee. Prices rise when more people buy than sell and fall when more people sell.`);
    h += `<div class="panel-in"><div class="row" style="margin:0"><div style="margin-right:28px">Your BlockCoin<br><b class="gold">${fmt(me.cube)}</b></div><div>Your CUBES<br><b>${fmt(me.balance)}</b></div></div><div class="row" style="margin-top:8px"><span class="dim">Take out as CUBES:</span><input class="num" id="cashAmt" type="number" min="1" placeholder="BlockCoin amount">${A('cashout', 'Take out', {}, 'gold')}${A('cashoutAll', 'All', {}, 'grey')}</div><div class="dim">You get ${(1 - m.spread) * 100}% of the BlockCoin as CUBES.</div></div>`;
    h += `<div class="row"><span class="dim">Swap BlockCoin for other coins. Quantity:</span>${[1, 5, 10, 25, 'max'].map(q => A('qty', q === 'max' ? 'MAX' : 'x' + q, { q }, ui.qty === q ? 'gold' : 'grey')).join('')}</div>`;
    h += `<table><tr><th>Coin</th><th>Price (BlockCoin)</th><th>Change</th><th>Trend</th><th>Demand</th><th>You own</th><th></th></tr>${RES.map(r => { const x = m.res[r], up = x.change >= 0, pr = x.pressure; const dl = pr > 0.25 ? '<span class="up">High</span>' : pr < -0.25 ? '<span class="dn">Low</span>' : '<span class="dim">Normal</span>';
      return `<tr><td>${swatch(r)} ${cap(r)}</td><td class="gold">${fmt(x.price)}</td><td class="${up ? 'up' : 'dn'}">${up ? '&#9650;' : '&#9660;'} ${Math.abs(x.change).toFixed(1)}%</td><td>${spark(x.hist)}</td><td>${dl}</td><td>${me.inv[r]}</td><td style="white-space:nowrap">${A('buy', 'Swap in', { res: r }, 'sm')}${A('sell', 'Swap out', { res: r }, 'sell sm')}</td></tr>`; }).join('')}</table>`;
    if (m.news.length) h += `<div class="panel-in" style="margin-top:10px"><b class="gold">Market news</b>${m.news.slice().reverse().map(n => `<div>${esc(n.text)}</div>`).join('')}</div>`;
    return h; } },
  invest: { title: () => 'D  Investment Centre', html() {
    const as = S.assets, me = S.me; if (!as) return 'Loading...';
    const pos = Object.fromEntries(me.invest.map(p => [p.asset, p]));
    const tot = me.invest.reduce((s, p) => ({ v: s.v + p.value, c: s.c + p.cost }), { v: 0, c: 0 });
    const pl = tot.v - tot.c + me.realized;
    const left = Math.max(0, Math.round((as.nextRoundAt - (Date.now() + S.offset)) / 1000));
    let h = tabsHTML('invest', [['portfolio', 'Invest'], ['history', 'My history']]);
    if (ui.tab.invest === 'history') return h + txTable(me.tx);
    h += learn('Smart contracts', `The rules below run automatically. Investments gain or lose value at the end of every ${Math.round(as.roundMs / 1000)} second round. Withdrawing within ${Math.round(as.earlyMs / 1000)}s of depositing costs a ${as.penalty * 100}% early-exit fee. Nobody can change the rules mid-game.`);
    h += `<div class="panel-in"><div class="row" style="margin:0"><div>Balance<br><b class="gold">${fmt(me.balance)}</b></div><div>Invested<br><b>${fmt(tot.c)}</b></div><div>Value now<br><b>${fmt(tot.v)}</b></div><div>Profit / loss<br><b class="${pl >= 0 ? 'up' : 'dn'}">${pl >= 0 ? '+' : ''}${fmt(pl)}</b></div><div>Next payout<br><b>${left}s</b></div></div></div>`;
    h += `<div class="row"><span class="dim">Amount (CUBES):</span><input class="num" id="investAmt" type="number" min="${S.world.config.minInvest}" placeholder="min ${S.world.config.minInvest}"></div>`;
    h += `<div class="grid">${S.world.assetOrder.map(a => { const x = as.assets[a], p = pos[a];
      return `<div class="item"><span class="badge risk-${x.risk}">${x.risk} risk</span><h4>${x.name}</h4><div class="dim">Return per round: ${x.min}% to ${x.max}%</div><div>Price index <b class="gold">${fmt(x.index)}</b> ${spark(x.hist, 70, 22)}</div><div class="dim">Last round: <span class="${x.last >= 0 ? 'up' : 'dn'}">${x.last >= 0 ? '+' : ''}${x.last.toFixed(1)}%</span></div>
      ${p ? `<div class="panel-in" style="margin:6px 0">You hold <b>${fmt(p.value)}</b><br><span class="${p.pnl >= 0 ? 'up' : 'dn'}">${p.pnl >= 0 ? '+' : ''}${fmt(p.pnl)} (${p.pct}%)</span></div>` : ''}
      <div>${A('invest', 'Invest', { asset: a }, 'sm')}${p ? A('withdraw', 'Withdraw', { asset: a }, 'gold sm') + A('withdrawAll', 'All', { asset: a }, 'sell sm') : ''}</div></div>`; }).join('')}</div>`;
    return h; } },
  p2p: { title: () => 'E  P2P Trading & Transfer Centre', html() {
    const me = S.me;
    let h = tabsHTML('p2p', [['send', 'Send'], ['history', 'My history'], ['ledger', 'Public ledger']]);
    if (ui.tab.p2p === 'history') return h + txTable(me.tx);
    if (ui.tab.p2p === 'ledger') {
      h += learn('The blockchain', 'Transactions are grouped into blocks. Each block stores the hash of the one before it, so changing old records would break the chain. A random player validates each block by finding a hash that starts with zeros, and earns a reward.');
      h += S.chain.length ? S.chain.map(b => `<div class="panel-in"><div class="row" style="margin:0;justify-content:space-between"><b class="gold">Block #${b.height}</b><span class="dim">${timeStr(b.time)} &middot; ${b.txCount} tx &middot; validator ${esc(b.validator)}</span></div><div class="mono">hash ${short(b.hash)}<br>prev ${short(b.prev)}<br>nonce ${b.nonce}</div>${A('blockToggle', ui.openBlock === b.height ? 'Hide transactions' : 'Show transactions', { h: b.height }, 'grey sm')}${ui.openBlock === b.height && S.detail[b.height] ? `<table>${S.detail[b.height].txs.slice(0, 40).map(t => `<tr><td class="mono">${t.id}</td><td>${esc(t.from)} &rarr; ${esc(t.to)}</td><td style="text-align:right">${fmt(t.amount)}</td></tr>`).join('')}</table>` : ''}</div>`).join('') : '<div class="dim">No blocks yet. The first one appears after the next transaction.</div>';
      return h;
    }
    h += learn('Peer-to-peer', `Send CUBES straight to another player with no bank in between. Your balance: <b class="gold">${fmt(me.balance)}</b>. Every transfer gets a unique ID and is recorded on the public ledger.`);
    h += `<div class="panel-in"><div>1. Find a player</div><div class="row"><input class="txt" id="p2pSearch" placeholder="Search username..." autocomplete="off" autocapitalize="off"></div>
      <div>${S.results.map(r => A('pick', esc(r.name) + (r.online ? ' (online)' : ''), { name: r.name }, 'blue sm')).join('') || '<span class="dim">Type at least one letter</span>'}</div>
      <div style="margin-top:6px">Recipient: <b class="gold">${ui.recip ? esc(ui.recip) : 'none selected'}</b></div></div>
      <div class="panel-in"><div>2. Amount</div><div class="row"><input class="num" id="p2pAmount" type="number" min="1" placeholder="CUBES">${A('review', 'Review transfer', {}, 'gold')}</div></div>`;
    if (ui.confirm) h += `<div class="panel-in" style="border-color:#c8991c"><b class="gold">Confirm transaction</b><div>Send <b>${fmt(ui.confirm.amount)} CUBES</b> to <b>${esc(ui.confirm.to)}</b>?</div><div class="dim">This cannot be undone.</div>${A('confirmSend', 'Confirm and sign', {}, '')}${A('cancel', 'Cancel', {}, 'grey')}</div>`;
    if (S.receipt) { const live = me.tx.find(t => t.id === S.receipt.id) || S.receipt;
      h += `<div class="panel-in" style="border-color:#3fae2a"><b class="up">Transaction sent</b><table><tr><td class="dim">Transaction ID</td><td class="mono">${live.id}</td></tr><tr><td class="dim">Sender</td><td>${esc(live.from)}</td></tr><tr><td class="dim">Receiver</td><td>${esc(live.to)}</td></tr><tr><td class="dim">Amount</td><td class="gold">${fmt(live.amount)} CUBES</td></tr><tr><td class="dim">Timestamp</td><td>${new Date(live.time).toLocaleString()}</td></tr><tr><td class="dim">Status</td><td>${live.block ? `<span class="up">Confirmed in block #${live.block}</span>` : '<span class="gold">Pending: waiting to be added to a block</span>'}</td></tr></table></div>`; }
    return h; } },
  gallery: { title: () => 'F  NFT & Digital Ownership Gallery', html() {
    const me = S.me, G = S.gallery;
    let h = tabsHTML('gallery', [['shop', 'Shop'], ['market', 'Player market'], ['mine', `My collection (${me.nfts.length})`], ['collectors', 'Top collectors']]);
    h += learn('NFTs', 'A non-fungible token is a unique digital item. The record of who owns it, and who owned it before, is public. Supply is limited, so rare items can gain value. Your balance: <b class="gold">' + fmt(me.balance) + ' CUBES</b>');
    if (!G) return h + '<div class="dim">Loading...</div>';
    const cube = c => `<div class="cube" style="background:${c}"></div>`;
    const tab = ui.tab.gallery;
    if (tab === 'shop') h += `<div class="grid">${G.items.map(i => `<div class="item">${cube(i.color)}<h4>${i.name}</h4><span class="badge r-${i.rarity}">${i.rarity}</span> <span class="dim">${i.kind}</span><div class="dim" style="margin:4px 0">${i.desc}</div><div>Minted <b>${i.minted}/${i.supply}</b></div><div class="gold">${fmt(i.price)} CUBES</div>${i.minted >= i.supply ? '<span class="dn">Sold out</span>' : A('nftBuy', 'Buy', { item: i.id }, 'sm')}</div>`).join('')}</div>`;
    if (tab === 'market') h += G.listings.length ? `<div class="grid">${G.listings.map(n => `<div class="item">${cube(n.color)}<h4>${n.name} #${n.edition}</h4><span class="badge r-${n.rarity}">${n.rarity}</span><div class="dim">Owner ${esc(n.owner)}</div><div class="gold">${fmt(n.listing)} CUBES</div>${n.owner === me.name ? '<span class="dim">Your listing</span>' : A('nftBuyListing', 'Buy', { token: n.token }, 'sm')}</div>`).join('')}</div>` : '<div class="dim">No player listings yet. List one of your items from My collection!</div>';
    if (tab === 'mine') h += me.nfts.length ? `<div class="grid">${me.nfts.map(n => `<div class="item">${cube(n.color)}<h4>${n.name}</h4><span class="badge r-${n.rarity}">${n.rarity}</span> <span class="dim">#${n.edition}/${n.supply}</span><div class="mono dim">${n.token}</div><div class="dim" style="margin:4px 0">Provenance: ${n.history.map(x => esc(x.from) + ' &rarr; ' + esc(x.to)).join(', ')}</div>${n.listing ? `<div class="gold">Listed at ${fmt(n.listing)}</div>${A('nftDelist', 'Remove listing', { token: n.token }, 'grey sm')}` : `<div class="row" style="margin:2px 0"><input class="num" style="width:90px" id="lp-${n.token}" type="number" min="1" placeholder="price">${A('nftList', 'List', { token: n.token }, 'gold sm')}</div>`}</div>`).join('')}</div>` : '<div class="dim">You do not own any NFTs yet. Buy one in the Shop!</div>';
    if (tab === 'collectors') h += G.collectors.length ? G.collectors.map((c, i) => `<div class="panel-in"><b class="gold">${i + 1}. ${esc(c.name)}</b> <span class="dim">${c.count} items, value ${fmt(c.value)}</span><div>${c.items.map(x => `<span class="badge r-${x.rarity}">${esc(x.name)} #${x.edition}</span> `).join('')}</div></div>`).join('') : '<div class="dim">Nobody owns an NFT yet.</div>';
    return h; } },
  board: { title: () => 'Leaderboard', html() { return lbHTML(); } },
  map: { title: () => 'Map and fast travel', html() {
    let h = learn('Fast travel', 'Tap a zone to jump there. You can also walk: roads lead from the hub to every zone.');
    h += `<div class="grid">${S.world.zones.map(z => `<div class="item" style="border-color:${ZCOL[z.id]}"><b style="color:${ZCOL[z.id]}">${z.id}</b> ${z.name}<div style="margin-top:6px">${A('goto', 'Go there', { key: z.key }, 'sm')}</div></div>`).join('')}</div>`;
    return h; } },
  souvenir: { title: () => 'F  Mint Press: DBFT keepsake NFT', html() {
    const me = S.me, Art = window.BTArt; if (!Art) return '<div class="dim">Loading...</div>';
    if (!ui.sv) ui.sv = JSON.parse(JSON.stringify(Art.clean(me.souvenir) || Art.DEFAULT));
    const sv = ui.sv, have = Art.PARTS.filter(p => me.cert && me.cert[p.id]).length, done = have === Art.PARTS.length;
    const wm = logoData ? `<img class="kimg" alt="NYP" src="${logoData}">` : `<span class="kwm">NY<b>P</b></span><span class="kwt">NANYANG<br>POLYTECHNIC</span>`;
    const head = `<div class="khead"><div class="kbrand">${wm}</div><div class="ksep"></div><div class="kdbft"><b>DBFT</b><span>Diploma in Business &amp;<br>Financial Technology</span></div><div class="kmotto">LEARN <i>&#8226;</i> INNOVATE <i>&#8226;</i> TRANSFORM</div><button class="kclose" data-act="svclose" aria-label="Close">X</button></div>`;
    const tag = esc(sv.tag || Art.DEFAULT_TAG);
    const qr = `<div class="kcard kqr" id="kpQr"><div class="qrbox"><img alt="QR code for your keepsake page" src="/s/${me.sCode}/qr.svg"></div><div style="flex:1;min-width:200px"><h4>${kic('share')} Scan to save your keepsake</h4><div class="kdim">Point your camera at the QR code. Your DBFT Open House keepsake opens on your phone, ready to share!${me.souvenir ? '' : ' Press Generate My Keepsake first.'}</div><div class="kshare">Share it with <b>${tag}</b></div><div class="mono kdim" style="margin:6px 0">${esc(me.sUrl)}</div><div class="row">${me.souvenir ? A('dlpng', 'Download', {}, 'sm blue') : ''}</div></div></div>`;
    let h = `<div class="kpage"><div class="kbg">${skyline()}</div><div class="kin2">` + head;
    if (ui.tab.souvenir === 'design') {
      const T = Art.THEMES, tiles = (obj, cur, act, multi) => Object.keys(obj).map(k => `<button class="ktile ${multi ? (cur.includes(k) ? 'on' : '') : (cur === k ? 'on' : '')}" data-act="${act}" data-v="${k}"><span class="kti">${act === 'svbg' ? bgThumb(k) : Art.icon(k, '#fff', 40)}</span><span>${two(typeof obj[k] === 'string' ? obj[k] : obj[k].name)}</span></button>`).join('');
      h += `<h2 class="ktitle">Your <b>DBFT</b> Open House Keepsake is Ready!</h2><span class="kp-hint">${kic('hand', 20)} Drag the coin to spin it</span><div class="klayout">`
        + `<div class="kleft">`
        + `<div class="kcard"><h4>${kic('palette')} Choose Your Colour Theme</h4><div class="kswrow">${Object.keys(T).map(k => `<button class="ksw ${sv.theme === k ? 'on' : ''}" data-act="svtheme" data-v="${k}"><i style="background:radial-gradient(circle at 35% 28%,#fff9,${T[k].c1} 22%,${T[k].c2} 70%,${T[k].mid})"></i>${two(T[k].name)}</button>`).join('')}</div></div>`
        + `<div class="kcard"><h4>${kic('star')} Pick a Design Style</h4><div class="ktiles k4">${tiles(Art.STYLES, sv.style, 'svstyle')}</div></div>`
        + `<div class="kcard"><h4>${kic('cube')} Add FinTech Elements <span class="kdim">(max 4)</span></h4><div class="ktiles k6">${tiles(Art.ELEMS, sv.elems, 'svelem', true)}</div></div>`
        + `</div><div class="kcenter"><div class="coinhost" id="coinHost"></div><button class="kgen" data-act="svgen">&#10227;&nbsp; ${me.cert && me.cert.nft ? 'Update My Keepsake (free)' : `Generate My Keepsake (${me.keepsakeCost} CUBES)`} <span class="spk">&#10022;</span></button><div class="kdim" style="text-align:center;margin-top:6px">${me.cert && me.cert.nft ? 'You already own your keepsake. Redesigns cost nothing.' : `First generate costs ${me.keepsakeCost} CUBES and completes the NFT station of your quest. You have ${fmt(me.balance)} CUBES.`}</div></div>`
        + `<div class="kright">`
        + `<div class="kcard"><h4>${kic('person')} Personalise It</h4><div class="kfield">${kic('person', 20)}<input id="svNick" maxlength="16" placeholder="Name on token (optional)" value="${esc(sv.nick || '')}"><span class="kcount" id="svNickN">${(sv.nick || '').length}/16</span></div><div class="kfield">${kic('pencil', 20)}<input id="svTagline" maxlength="30" placeholder="Tagline (optional)" value="${esc(sv.tagline)}"><span class="kcount" id="svTaglineN">${sv.tagline.length}/30</span></div><div class="kfield"><b class="khash">#</b><input id="svTag" maxlength="25" value="${esc(sv.tag.replace(/^#/, ''))}"><button class="kx" data-act="svtagclear" aria-label="Reset hashtag">&#10005;</button></div></div>`
        + `<div class="kcard"><h4>${kic('heart')} Add Your Interests</h4><div class="kchips">${Art.INTERESTS.map(i => `<button class="kchip ${sv.interests.includes(i) ? 'on' : ''}" data-act="svint" data-v="${i}">${i}</button>`).join('')}</div></div>`
        + `<div class="kcard"><h4>${kic('image')} Choose a Background</h4><div class="kbgs">${Object.keys(Art.BGS).map(k => `<button class="kbgt ${sv.bg === k ? 'on' : ''}" data-act="svbg" data-v="${k}" title="${esc(Art.BGS[k])}">${bgThumb(k)}</button>`).join('')}</div></div>`
        + `</div></div>`;
      h += `<div class="kcard kexp"><h4>${kic('sparkle')} Explore More Designs</h4><div class="thumbs">${Art.PRESETS.map((pr, i) => `<button class="thumb" data-act="svpreset" data-v="${i}">${Art.coinFace({ ...pr, tagline: '', interests: [] }, 'front', { name: me.name, logo: logoData, size: 150 })}<b>${esc(pr.name)}</b><span>${esc(pr.line)}</span></button>`).join('')}</div></div>`;
      h += `<div class="kbottom">${qr}<button class="kjourney" data-act="openCert"><span class="kstar">${kic('star', 30)}</span><span><b>Your Quest</b><br><small>${have}/${Art.PARTS.length} stations done. Tap to see progress.</small></span><span class="kchev">&#8250;</span></button></div>`;
    }
    return h + '</div></div>'; } },
  cert: { title: () => 'Quest', html() {
    const me = S.me, Art = window.BTArt; if (!Art) return '<div class="dim">Loading...</div>';
    const have = Art.PARTS.filter(p => me.cert && me.cert[p.id]).length, n = Art.PARTS.length, done = have === n;
    const where = { mine: [['mine', 'Go there']], exchange: [['exchange', 'Go there']], spend: [['gallery', 'NFT'], ['invest', 'Invest'], ['p2p', 'P2P']] }, viaName = { nft: 'NFT', invest: 'Investment', p2p: 'P2P transfer' };
    let h = learn('Quest', 'Finish the ' + n + ' stations to complete your quest. For the last one, pick ANY ONE way to spend CUBES. You can check your progress from anywhere in the game.');
    h += `<div class="kbar"><i style="width:${Math.round(have / n * 100)}%"></i><span>${have} / ${n} stations</span></div>`;
    h += `<div class="pieces">${Art.PARTS.map((p, i) => { const on = !!(me.cert && me.cert[p.id]); return `<div class="piece ${on ? 'on' : ''}"><div class="pn">${on ? '&#10003;' : i + 1}</div><b>${esc(p.label)}</b><div class="dim">${esc(p.how)}</div>${on ? '<div class="up">DONE' + (p.id === 'spend' && me.spendVia ? ' (' + viaName[me.spendVia] + ')' : '') + '</div>' : where[p.id].map(w => A('goto', w[1], { key: w[0] }, 'sm')).join(' ')}</div>`; }).join('')}</div>`;
    if (!done) return h + `<div class="panel-in dim">Finish the remaining stations. Your progress is saved automatically.</div>`;
    h += `<div class="questdone"><div class="qd1">QUEST COMPLETE</div><div class="qd2">${esc(me.name)}</div><div class="qd3">All ${n} stations done</div></div>`;
    h += `<div class="panel-in" style="border-color:#f6c945"><b class="gold">Final step:</b> show this screen to a Blockchain SIG member. Your progress is already recorded, and they will give you your official certificate.</div>`;
    return h; } },
  help: { title: () => 'How to play', html() {
    return `<div class="panel-in"><b class="gold">Goal</b><br>Grow your net worth: mine, trade, invest and collect.</div>
    <div class="panel-in"><b class="gold">Computer controls</b><br>Click the game to capture the mouse. WASD move, Shift run, Space jump, hold left click on a block to mine, E talk to NPCs, M map, L leaderboard, Esc closes menus.</div>
    <div class="panel-in"><b class="gold">Phone controls</b><br>Left thumb: move. Right thumb: look around. Hold MINE while aiming the crosshair at a block. JUMP to climb blocks. USE appears near NPCs.</div>
    <div class="panel-in"><b class="gold">Flow</b><br>Mine resources, sell them at the Exchange, invest the CUBES, send tokens to friends, and spend on NFTs that boost your mining.</div>
    <div class="dim">Educational simulation. No real money or cryptocurrency is involved.</div>`; } },
};

function openPanel(name) {
  if (!S.joined) return;
  ui.panel = name; panelOpen = true; mineHeld = false; Object.keys(keys).forEach(k => { keys[k] = false; });
  if (document.pointerLockElement) document.exitPointerLock();
  panelEl.classList.remove('hidden');
  $('#hint').classList.add('hidden');
  if (name === 'p2p') { send({ type: 'chain' }); }
  if (name !== 'souvenir' && ui.coin) { ui.coin.dispose(); ui.coin = null; }
  if (name === 'gallery') send({ type: 'gallery' });
  if (name === 'exchange' || name === 'invest') { /* data already streaming */ }
  renderPanel(true);
}
function closePanel() { if (ui.gate) { toast('Read the whole guide first, then press START PLAYING', 'err'); return; } ui.panel = null; panelOpen = false; panelEl.classList.add('hidden'); ui.confirm = null; if (ui.coin) { ui.coin.dispose(); ui.coin = null; } bodyEl.classList.remove('kp'); panelEl.classList.remove('full'); }
function renderPanel(reset) {
  if (!ui.panel) return;
  if (pointerDown && !reset) { dirty = true; return; }
  const p = PANELS[ui.panel]; if (!p || !S.me) return;
  const saved = {}; let focusId = null, selS = 0, selE = 0;
  bodyEl.querySelectorAll('input[id]').forEach(i => { saved[i.id] = i.value; });
  const ae = document.activeElement; if (ae && ae.id && bodyEl.contains(ae)) { focusId = ae.id; selS = ae.selectionStart; selE = ae.selectionEnd; }
  const sc = bodyEl.scrollTop;
  $('#ptitle').textContent = p.title();
  bodyEl.innerHTML = p.html();
  if (!reset) { Object.keys(saved).forEach(id => { const el = document.getElementById(id); if (el) el.value = saved[id]; }); bodyEl.scrollTop = sc; }
  else bodyEl.scrollTop = 0;
  bodyEl.classList.toggle('kp', ui.panel === 'souvenir'); panelEl.classList.toggle('full', ui.panel === 'souvenir');
  if (ui.panel === 'souvenir' && ui.tab.souvenir === 'design') ensureCoin();
  if (focusId) { const el = document.getElementById(focusId); if (el) { el.focus(); try { el.setSelectionRange(selS, selE); } catch (e) { /* number input */ } } }
}
const refreshPanel = (...names) => { if (ui.panel && (!names.length || names.includes(ui.panel))) renderPanel(); };

$('#pclose').addEventListener('click', closePanel);
document.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => { if (!panelOpen) openPanel(b.dataset.open); }));
let searchT;
bodyEl.addEventListener('input', e => {
  if (e.target.id === 'svNick') {
    const val = e.target.value, n = document.getElementById('svNickN'); if (n) n.textContent = val.length + '/16';
    if (window.BTArt.clean({ ...ui.sv, nick: val })) { ui.sv.nick = val.trim(); coinRefresh(); }
  }
  if (e.target.id === 'svTagline' || e.target.id === 'svTag') {
    const t = e.target.id === 'svTag'; let val = e.target.value;
    if (!t) { const n = document.getElementById('svTaglineN'); if (n) n.textContent = val.length + '/30'; }
    if (t) { val = '#' + val.replace(/^#/, ''); if (window.BTArt.clean({ ...ui.sv, tag: val || undefined })) { ui.sv.tag = val || window.BTArt.DEFAULT_TAG; coinRefresh(); } }
    else if (window.BTArt.clean({ ...ui.sv, tagline: val })) { ui.sv.tagline = val.trim(); coinRefresh(); }
  }
  if (e.target.id === 'p2pSearch') { clearTimeout(searchT); const q = e.target.value; searchT = setTimeout(() => { if (q.trim()) send({ type: 'search', q }); else { S.results = []; refreshPanel('p2p'); } }, 200); }
});
bodyEl.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const d = b.dataset, v = id => (document.getElementById(id) || {}).value;
  switch (d.act) {
    case 'tab': ui.tab[ui.panel] = d.tab; if (d.tab === 'ledger') send({ type: 'chain' }); if (d.tab === 'hack') ensureHack(); if (ui.panel === 'gallery') send({ type: 'gallery' }); break;
    case 'slide':
      if (ui.gate) { ui.slide = Math.max(0, Math.min(SLIDES.length - 1, ui.slide + (+d.dir))); ui.gateMax = Math.max(ui.gateMax, ui.slide); }
      else ui.slide = (ui.slide + (+d.dir) + SLIDES.length) % SLIDES.length;
      break;
    case 'guideDone': if (ui.gateMax < SLIDES.length - 1) return; ui.gate = false; try { localStorage.setItem('bt_guided_' + S.me.name.toLowerCase(), '1'); } catch (e) { /* storage blocked */ } closePanel(); toast('Guide complete. Walk north to the Mining Zone and start earning!', 'ok'); return;
    case 'lbmode': ui.lbMode = d.m; break;
    case 'svclose': closePanel(); return;
    case 'svtagclear': ui.sv.tag = window.BTArt.DEFAULT_TAG; coinRefresh(); break;
    case 'svtheme': ui.sv.theme = d.v; coinRefresh(); break;
    case 'svstyle': ui.sv.style = d.v; coinRefresh(); break;
    case 'svbg': ui.sv.bg = d.v; coinRefresh(); break;
    case 'svelem': { const i = ui.sv.elems.indexOf(d.v); if (i >= 0) ui.sv.elems.splice(i, 1); else if (ui.sv.elems.length >= 4) { toast('Pick up to 4 elements', 'err'); return; } else ui.sv.elems.push(d.v); coinRefresh(); break; }
    case 'svint': { const i = ui.sv.interests.indexOf(d.v); if (i >= 0) ui.sv.interests.splice(i, 1); else ui.sv.interests.push(d.v); coinRefresh(); break; }
    case 'svpreset': { const pr = window.BTArt.PRESETS[+d.v]; ui.sv = { ...ui.sv, theme: pr.theme, style: pr.style, bg: pr.bg, elems: pr.elems.slice() }; coinRefresh(); toast(pr.name + ' applied', 'ok'); break; }
    case 'svgen': {
      ui.sv.nick = (v('svNick') || '').trim(); ui.sv.tagline = (v('svTagline') || '').trim(); let tg = (v('svTag') || '').trim().replace(/^#/, ''); tg = tg ? '#' + tg : ''; ui.sv.tag = tg || window.BTArt.DEFAULT_TAG;
      if (!window.BTArt.clean(ui.sv)) { toast('Check the name (16 max) and the tagline (letters, numbers and basic punctuation, 30 max) and the hashtag (letters and numbers only)', 'err'); return; }
      send({ type: 'souvenir', ...ui.sv }); coinRefresh(); setTimeout(() => { const q = document.getElementById('kpQr'); if (q) q.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 450); return; }
    case 'qty': ui.qty = d.q === 'max' ? 'max' : +d.q; break;
    case 'buy': send({ type: 'buy', res: d.res, qty: ui.qty }); return;
    case 'sell': send({ type: 'sell', res: d.res, qty: ui.qty }); return;
    case 'cashout': { const a = +v('cashAmt'); if (!(a > 0)) { toast('Type how much BlockCoin to take out, or press All', 'err'); return; } send({ type: 'cashout', amount: a }); return; }
    case 'cashoutAll': send({ type: 'cashout', amount: 'max' }); return;
    case 'dlpng': dlKeepsake(); return;
    case 'invest': send({ type: 'invest', asset: d.asset, amount: +v('investAmt') }); return;
    case 'withdraw': { const a = +v('investAmt'); if (!(a > 0)) { toast('Type an amount to withdraw, or press All', 'err'); return; } send({ type: 'withdraw', asset: d.asset, amount: a }); return; }
    case 'withdrawAll': send({ type: 'withdraw', asset: d.asset, all: true }); return;
    case 'pick': ui.recip = d.name; S.results = []; break;
    case 'review': { const a = +v('p2pAmount'); if (!ui.recip) { toast('Pick a recipient first', 'err'); return; } if (!(a >= 1)) { toast('Enter an amount of at least 1', 'err'); return; } if (a > S.me.balance) { toast('Not enough CUBES', 'err'); return; } ui.confirm = { to: ui.recip, amount: a }; S.receipt = null; break; }
    case 'cancel': ui.confirm = null; break;
    case 'confirmSend': send({ type: 'transfer', to: ui.confirm.to, amount: ui.confirm.amount }); ui.confirm = null; break;
    case 'blockToggle': { const h = +d.h; if (ui.openBlock === h) ui.openBlock = null; else { ui.openBlock = h; send({ type: 'block', height: h }); } break; }
    case 'hackPick': ui.hackBlock = +d.h; S.hack = null; if (!S.detail[ui.hackBlock]) send({ type: 'block', height: ui.hackBlock }); break;
    case 'hackEdit': { const a = +v('hk-' + d.tx); if (!(a >= 0)) { toast('Type a new amount first', 'err'); return; } send({ type: 'tamper', height: ui.hackBlock, tx: d.tx, amount: a }); return; }
    case 'hackRemine': if (S.hack) send({ type: 'tamper', height: S.hack.height, tx: S.hack.tx.id, amount: S.hack.tx.new, remine: true }); return;
    case 'hackReset': S.hack = null; break;
    case 'openCert': closePanel(); openPanel('cert'); return;
    case 'nftBuy': send({ type: 'buyNft', item: d.item }); return;
    case 'nftList': { const p = +v('lp-' + d.token); if (!(p >= 1)) { toast('Enter a price of at least 1', 'err'); return; } send({ type: 'listNft', token: d.token, price: p }); return; }
    case 'nftDelist': send({ type: 'delistNft', token: d.token }); return;
    case 'nftBuyListing': send({ type: 'buyListing', token: d.token }); return;
    case 'goto': { const z = zoneBy[d.key]; closePanel(); if (d.key === 'mine') teleport(0, -47, 0); else { const l = Math.hypot(z.x, z.z) || 1; teleport(z.x - z.x / l * 13, z.z - z.z / l * 13, Math.atan2(z.x, z.z) + Math.PI); } return; }
  }
  renderPanel();
});

/* ================================================================== */
/* server messages                                                     */
/* ================================================================== */
function onWelcome(m) {
  S.me = m.me; S.world = m.world; S.market = m.market; S.assets = m.assets; S.lb = m.lb; S.chain = m.chain;
  S.offset = m.serverNow - Date.now(); S.assets.serverNow = m.serverNow;
  localStorage.setItem('bt_token', m.token); localStorage.setItem('bt_name', m.me.name);
  joinReq = { name: m.me.name, token: m.token };
  if (!S.built) {
    buildWorld(S.world); S.built = true;
    P.x = 0; P.z = 12; P.yaw = 0;
  }
  m.mined.forEach(([id]) => setBlockAlive(id, false));
  $('#login').classList.add('hidden'); $('#hud').classList.remove('hidden'); $('#conn').classList.add('hidden');
  S.joined = true; hud(); updateBoards(); updateTicker(); applyAssets();
  if (!isTouch) $('#hint').classList.remove('hidden');
  if (!ui.gateInit) {
    ui.gateInit = true;
    let done = false; try { done = localStorage.getItem('bt_guided_' + m.me.name.toLowerCase()) === '1'; } catch (e) { /* storage blocked */ }
    if (!done) { ui.gate = true; ui.gateMax = 0; ui.slide = 0; ui.tab.hub = 'guide'; openPanel('hub'); }
  }
}
function applyAssets() { if (!S.assets || !towers.sand) return; Object.keys(S.assets.assets).forEach(a => { if (towers[a]) setTower(a, S.assets.assets[a].index); }); }

function handle(m) {
  switch (m.type) {
    case 'joinError': $('#loginErr').textContent = m.text; $('#playBtn').disabled = false; joinReq = null; break;
    case 'welcome': onWelcome(m); break;
    case 'me': { const oldRank = S.me && S.me.rank; S.me = m.me; hud(); if (oldRank !== m.me.rank) updateBoards(); refreshPanel(); break; }
    case 'market': S.market = m.market; updateTicker(); refreshPanel('exchange'); break;
    case 'assets': S.assets = m.assets; S.offset = m.assets.serverNow - Date.now(); applyAssets(); refreshPanel('invest'); break;
    case 'lb': S.lb = m.lb; updateBoards(); refreshPanel('hub', 'mine', 'board'); break;
    case 'players': applyPlayers(m.list); break;
    case 'blockMined': { const b = blocks[m.id]; if (b && b.alive) { burst(b); setBlockAlive(m.id, false); } break; }
    case 'blockRespawn': m.ids.forEach(id => setBlockAlive(id, true)); break;
    case 'reward': rewardPop(m.amount, m.res); break;
    case 'toast': toast(m.text, m.kind); break;
    case 'news': toast(m.text, 'news'); break;
    case 'searchResult': S.results = m.results; refreshPanel('p2p'); break;
    case 'receipt': S.receipt = m.tx; ui.confirm = null; refreshPanel('p2p'); break;
    case 'chain': S.chain = m.blocks; if (ui.panel === 'p2p' && ui.tab.p2p === 'hack') ensureHack(); refreshPanel('p2p'); break;
    case 'tamperResult': S.hack = m; refreshPanel('p2p'); break;
    case 'block': S.chain.unshift(m.block); S.chain = S.chain.slice(0, 40); refreshPanel('p2p'); break;
    case 'blockDetail': S.detail[m.block.height] = m.block; refreshPanel('p2p'); break;
    case 'gallery': S.gallery = m.gallery; refreshPanel('gallery'); break;
    case 'reset': localStorage.removeItem('bt_token'); localStorage.removeItem('bt_name'); location.reload(); break;
  }
}

/* ================================================================== */
/* login + main loop                                                   */
/* ================================================================== */
try { const r0 = JSON.parse(localStorage.getItem('bt_reg') || 'null'); if (r0) { $('#fullIn').value = r0.fullName || ''; } } catch (e) { /* ignore */ }
function tryJoin() {
  const savedName = localStorage.getItem('bt_name') || '', reg = { fullName: $('#fullIn').value.trim() };
  if (reg.fullName.length < 1) { reg.fullName = 'Player' + (100 + Math.floor(Math.random() * 900)); $('#fullIn').value = reg.fullName; }
  try { localStorage.setItem('bt_reg', JSON.stringify(reg)); } catch (e) { /* ignore */ }
  $('#loginErr').textContent = ''; $('#playBtn').disabled = true;
  const token = savedName ? localStorage.getItem('bt_token') : null, name = token ? savedName : '';
  joinReq = { name, token, reg }; send({ type: 'join', ...joinReq });
  beep(660, 0.1);
}
$('#playBtn').addEventListener('click', tryJoin);
['#fullIn'].forEach(i => $(i).addEventListener('keydown', e => { if (e.key === 'Enter') tryJoin(); }));
connect();

let last = performance.now(), posT = 0, miniN = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const time = now / 1000;
  if (S.joined && S.built) {
    stepPhysics(dt);
    camera.position.set(P.x, P.y + 1.62, P.z); camera.rotation.set(P.pitch, P.yaw, 0);
    updateTarget(); updateMining(dt, time); updateAvatars(dt, time);
    anim.forEach(f => f(time, dt));
    updatePrompt(); updateZoneBanner();
    posT += dt; if (posT > 0.15) { posT = 0; send({ type: 'pos', x: +P.x.toFixed(2), y: +P.y.toFixed(2), z: +P.z.toFixed(2), r: +P.yaw.toFixed(2) }); }
    if (++miniN % 6 === 0) drawMini();
    if (ui.panel === 'invest' && miniN % 30 === 0) renderPanel();
  } else {
    camera.position.set(Math.sin(time * 0.15) * 50, 22, Math.cos(time * 0.15) * 50 + 10); camera.lookAt(0, 3, 0); camera.rotation.order = 'YXZ';
    if (S.built) anim.forEach(f => f(time, dt));
  }
  renderer.render(scene, camera);
}
requestAnimationFrame(frame);
window.__bt = { S, P, ui, openPanel, send };
