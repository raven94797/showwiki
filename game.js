'use strict';
/* =========================================================
 * 泰拉瑞亚 · Web Edition  —— 地表世界
 * 世界生成 / 物理 / 挖掘放置 / 昼夜循环 / 视差背景
 * ========================================================= */

// ---------------- 工具 ----------------
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeNoise(seed) {
  const rand = mulberry32(seed);
  const perm = new Uint8Array(512);
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = (rand() * (i + 1)) | 0;
    const t = p[i]; p[i] = p[j]; p[j] = t;
  }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  const fade = t => t * t * (3 - 2 * t);
  function noise1(x) {
    const xi = Math.floor(x) & 255, xf = x - Math.floor(x);
    const u = fade(xf);
    return perm[xi] / 255 + (perm[xi + 1] / 255 - perm[xi] / 255) * u;
  }
  function noise2(x, y) {
    const xi = Math.floor(x) & 255, yi = Math.floor(y) & 255;
    const xf = x - Math.floor(x), yf = y - Math.floor(y);
    const u = fade(xf), v = fade(yf);
    const aa = perm[(perm[xi] + yi) & 255] / 255;
    const ba = perm[(perm[xi + 1] + yi) & 255] / 255;
    const ab = perm[(perm[xi] + yi + 1) & 255] / 255;
    const bb = perm[(perm[xi + 1] + yi + 1) & 255] / 255;
    return aa + (ba - aa) * u + (ab - aa) * v + (aa - ba - ab + bb) * u * v;
  }
  return { noise1, noise2 };
}

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;

// ---------------- 地表装饰物 / 萤火虫 ---------------
const decorations = [];
const fireflies = [];
const dustMotes = [];

// ---------------- 配置 ----------------
const TILE = 40;
const WORLD_W = 600, WORLD_H = 160;
const SURFACE_Y = 42;
const DAY_LENGTH = 240;

const T = { AIR: 0, GRASS: 1, DIRT: 2, STONE: 3, WOOD: 4, LEAVES: 5, SAND: 6 };
const TILE_DEF = {
  [T.GRASS]:  { key: 'grass',  name: '草方块', hard: 0.45, img: 'assets/tiles/grass.png',  cropTop: 0.10 },
  [T.DIRT]:   { key: 'dirt',   name: '泥土',   hard: 0.40, img: 'assets/tiles/dirt.png' },
  [T.STONE]:  { key: 'stone',  name: '石头',   hard: 1.05, img: 'assets/tiles/stone.png' },
  [T.WOOD]:   { key: 'wood',   name: '木材',   hard: 0.70, img: 'assets/tiles/wood.png' },
  [T.LEAVES]: { key: 'leaves', name: '树叶',   hard: 0.18, img: 'assets/tiles/leaves.png' },
  [T.SAND]:   { key: 'sand',   name: '沙子',   hard: 0.40, img: 'assets/tiles/sand.png' },
};
const HOTBAR_ORDER = [T.GRASS, T.DIRT, T.STONE, T.WOOD, T.LEAVES, T.SAND];

// ---------------- 全局状态 ----------------
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
let VW = 0, VH = 0;
function resize() {
  VW = canvas.width = window.innerWidth;
  VH = canvas.height = window.innerHeight;
}
window.addEventListener('resize', resize);
resize();

const world = new Uint8Array(WORLD_W * WORLD_H);
const surfaceH = new Int16Array(WORLD_W);
const tex = {};
const sprites = {};
const inv = {};
HOTBAR_ORDER.forEach(t => inv[t] = 0);
inv[T.DIRT] = 30; inv[T.WOOD] = 20; inv[T.STONE] = 20; inv[T.SAND] = 10; inv[T.GRASS] = 10; inv[T.LEAVES] = 10;

let selSlot = 0;
let timeOfDay = 0.32;
const cam = { x: 0, y: 0 };
const particles = [];
const clouds = [];
const stars = [];
let noise, noiseB;
let helpVisible = true;
let ready = false;

// ---------------- 资源加载 ----------------
function loadImage(src) {
  return new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => rej(new Error('load fail: ' + src));
    im.src = src;
  });
}

function makeTile(img, cropTop = 0) {
  const S = 64, c = document.createElement('canvas');
  c.width = c.height = S * 2;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = true;
  const sy = img.height * cropTop, sh = img.height - sy;
  g.drawImage(img, 0, sy, img.width, sh, 0, 0, S, S);
  g.save(); g.translate(S * 2, 0); g.scale(-1, 1);
  g.drawImage(img, 0, sy, img.width, sh, 0, 0, S, S); g.restore();
  g.save(); g.translate(0, S * 2); g.scale(1, -1);
  g.drawImage(img, 0, sy, img.width, sh, 0, 0, S, S); g.restore();
  g.save(); g.translate(S * 2, S * 2); g.scale(-1, -1);
  g.drawImage(img, 0, sy, img.width, sh, 0, 0, S, S); g.restore();
  return c;
}

function removeWhiteBG(img, threshold = 232) {
  const w = img.width, h = img.height;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  const id = g.getImageData(0, 0, w, h);
  const d = id.data;
  const visited = new Uint8Array(w * h);
  const stack = [];
  const isWhite = i => d[i * 4] >= threshold && d[i * 4 + 1] >= threshold && d[i * 4 + 2] >= threshold;
  for (let x = 0; x < w; x++) {
    if (isWhite(x)) stack.push(x);
    const bi = (h - 1) * w + x;
    if (isWhite(bi)) stack.push(bi);
  }
  for (let y = 0; y < h; y++) {
    const li = y * w;
    if (isWhite(li)) stack.push(li);
    const ri = y * w + w - 1;
    if (isWhite(ri)) stack.push(ri);
  }
  while (stack.length) {
    const i = stack.pop();
    if (visited[i] || !isWhite(i)) continue;
    visited[i] = 1;
    d[i * 4 + 3] = 0;
    const x = i % w, y = (i / w) | 0;
    if (x > 0) stack.push(i - 1);
    if (x < w - 1) stack.push(i + 1);
    if (y > 0) stack.push(i - w);
    if (y < h - 1) stack.push(i + w);
  }
  g.putImageData(id, 0, 0);
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (d[(y * w + x) * 4 + 3] > 8) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return c;
  const cw = maxX - minX + 1, ch = maxY - minY + 1;
  const out = document.createElement('canvas');
  out.width = cw; out.height = ch;
  out.getContext('2d').drawImage(c, minX, minY, cw, ch, 0, 0, cw, ch);
  return out;
}

// ---------------- 世界生成 ----------------
function idx(tx, ty) { return ty * WORLD_W + tx; }
function getTile(tx, ty) {
  if (tx < 0 || tx >= WORLD_W) return T.STONE;
  if (ty < 0) return T.AIR;
  if (ty >= WORLD_H) return T.STONE;
  return world[idx(tx, ty)];
}
function setTile(tx, ty, v) {
  if (tx < 0 || tx >= WORLD_W || ty < 0 || ty >= WORLD_H) return;
  world[idx(tx, ty)] = v;
}
function isSolidType(v) { return v !== T.AIR; }

function genWorld() {
  noise = makeNoise(1337);
  noiseB = makeNoise(8866);

  for (let x = 0; x < WORLD_W; x++) {
    const base = noise.noise1(x * 0.008) * 14;
    const hills = noise.noise1(x * 0.035 + 100) * 7;
    const detail = noise.noise1(x * 0.13 + 300) * 2;
    surfaceH[x] = Math.round(SURFACE_Y + base + hills + detail - 10);
  }

  for (let x = 0; x < WORLD_W; x++) {
    const desert = noiseB.noise1(x * 0.006 + 50) > 0.62;
    const dirtDepth = 4 + ((noise.noise1(x * 0.09 + 77) * 3) | 0);
    for (let y = surfaceH[x]; y < WORLD_H; y++) {
      const depth = y - surfaceH[x];
      if (depth === 0) setTile(x, y, desert ? T.SAND : T.GRASS);
      else if (depth <= (desert ? dirtDepth + 2 : dirtDepth)) setTile(x, y, desert ? T.SAND : T.DIRT);
      else setTile(x, y, T.STONE);
    }
  }

  for (let x = 2; x < WORLD_W - 2; x++) {
    for (let y = surfaceH[x] + 6; y < WORLD_H - 4; y++) {
      const n = noise.noise2(x * 0.075, y * 0.075);
      const n2 = noiseB.noise2(x * 0.05 + 40, y * 0.05);
      if (n > 0.74 || (n2 > 0.78 && n > 0.62)) setTile(x, y, T.AIR);
    }
  }

  const spawnTX = WORLD_W >> 1;
  let lastTree = -10;
  for (let x = 8; x < WORLD_W - 8; x++) {
    if (Math.abs(x - spawnTX) < 10) continue;
    if (x - lastTree < 7) continue;
    if (getTile(x, surfaceH[x]) !== T.GRASS) continue;
    if (Math.abs(surfaceH[x - 1] - surfaceH[x]) > 1 || Math.abs(surfaceH[x + 1] - surfaceH[x]) > 1) continue;
    if (noiseB.noise1(x * 0.21 + 9) < 0.56) continue;
    const big = noiseB.noise1(x * 0.21 + 9) > 0.82;
    growTree(x, surfaceH[x] - 1, big);
    lastTree = x;
  }

  const target = surfaceH[spawnTX];
  for (let x = spawnTX - 5; x <= spawnTX + 5; x++) {
    if (surfaceH[x] > target) {
      for (let y = target; y < surfaceH[x]; y++) setTile(x, y, T.AIR);
      surfaceH[x] = target;
      setTile(x, target, T.GRASS);
    }
  }
}
function genDecorations() {
  const r = mulberry32(7111);
  for (let x = 4; x < WORLD_W - 4; x++) {
    const sx = surfaceH[x] - 1;
    if (getTile(x, sx) !== T.AIR) continue;
    // flowers on grass
    if (getTile(x, surfaceH[x]) === T.GRASS && r() < 0.28) {
      const colors = [
        "rgba(255,80,80,0.9)","rgba(255,200,50,0.9)","rgba(255,160,200,0.85)",
        "rgba(100,180,255,0.85)","rgba(255,255,120,0.9)","rgba(220,120,255,0.85)"
      ];
      decorations.push({
        x: x * TILE + 6 + r() * (TILE - 14), y: surfaceH[x] * TILE - 8 - r() * 10,
        type: "flower", color: colors[(r() * colors.length) | 0], size: 4 + r() * 6,
        swayPhase: r() * 6.28, swaySpeed: 1.5 + r() * 2
      });
    }
    // small bushes
    if (getTile(x, surfaceH[x]) === T.GRASS && sx === surfaceH[x] - 1 && r() < 0.08) {
      decorations.push({
        x: x * TILE + 2 + r() * (TILE - 8), y: surfaceH[x] * TILE - 5,
        type: "bush", color: "rgba(40,110,35,0.9)", size: 8 + r() * 8,
        swayPhase: r() * 6.28, swaySpeed: 0.8 + r() * 1.2
      });
    }
  }
}

function growTree(tx, groundY, big=false) {
  const rand = mulberry32(tx * 31 + 7);
  const h = big ? 7 + ((rand() * 5) | 0) : 5 + ((rand() * 4) | 0);
  for (let i = 0; i < h; i++) setTile(tx, groundY - i, T.WOOD);
  const topY = groundY - h;
  const r = big ? 3 + ((rand() * 2) | 0) : 2 + ((rand() * 2) | 0);
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      const dist = Math.sqrt(dx * dx + dy * dy * 1.4);
      if (dist <= r + 0.4) {
        const x = tx + dx, y = topY + dy;
        const cur = getTile(x, y);
        if ((cur === T.AIR || cur === T.WOOD) && !(dx === 0 && dy > 0)) setTile(x, y, T.LEAVES);
      }
    }
  }
  setTile(tx, topY, T.WOOD);
  if (rand() < 0.5) setTile(tx, topY + 1, T.WOOD);
}

// ---------------- 音效 ----------------
let AC = null;
function audio() {
  if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)();
  if (AC.state === 'suspended') AC.resume();
  return AC;
}
function sfxDig() {
  try {
    const ac = audio();
    const buf = ac.createBuffer(1, ac.sampleRate * 0.06, ac.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / ch.length);
    const src = ac.createBufferSource(); src.buffer = buf;
    const f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 900;
    const g = ac.createGain(); g.gain.value = 0.18;
    src.connect(f); f.connect(g); g.connect(ac.destination); src.start();
  } catch (e) { }
}
function sfxPlace() {
  try {
    const ac = audio();
    const o = ac.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(160, ac.currentTime);
    o.frequency.exponentialRampToValueAtTime(70, ac.currentTime + 0.09);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.25, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 0.1);
    o.connect(g); g.connect(ac.destination);
    o.start(); o.stop(ac.currentTime + 0.11);
  } catch (e) { }
}
function sfxJump() {
  try {
    const ac = audio();
    const o = ac.createOscillator(); o.type = 'square';
    o.frequency.setValueAtTime(220, ac.currentTime);
    o.frequency.exponentialRampToValueAtTime(440, ac.currentTime + 0.1);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.06, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 0.12);
    o.connect(g); g.connect(ac.destination);
    o.start(); o.stop(ac.currentTime + 0.13);
  } catch (e) { }
}

// ---------------- 物理 ----------------
const GRAV = 0.55, MAX_FALL = 14;

function rectHitsSolid(x, y, w, h) {
  const x0 = Math.floor(x / TILE), x1 = Math.floor((x + w - 0.01) / TILE);
  const y0 = Math.floor(y / TILE), y1 = Math.floor((y + h - 0.01) / TILE);
  for (let ty = y0; ty <= y1; ty++)
    for (let tx = x0; tx <= x1; tx++)
      if (isSolidType(getTile(tx, ty))) return true;
  return false;
}

class Entity {
  constructor(x, y, w, h) {
    this.x = x; this.y = y; this.w = w; this.h = h;
    this.vx = 0; this.vy = 0;
    this.onGround = false;
    this.hp = 100;
    this.maxHp = 100;
    this.face = 1;
    this.walkPhase = 0;
  }
  moveX(dx) {
    this.x += dx;
    const x0 = Math.floor(this.x / TILE), x1 = Math.floor((this.x + this.w - 0.01) / TILE);
    const y0 = Math.floor(this.y / TILE), y1 = Math.floor((this.y + this.h - 0.01) / TILE);
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        if (isSolidType(getTile(tx, ty))) {
          if (dx > 0) this.x = tx * TILE - this.w - 0.01;
          else if (dx < 0) this.x = (tx + 1) * TILE + 0.01;
          this.vx = 0;
          return true;
        }
      }
    }
    return false;
  }
  moveY(dy) {
    this.y += dy;
    const x0 = Math.floor(this.x / TILE), x1 = Math.floor((this.x + this.w - 0.01) / TILE);
    const y0 = Math.floor(this.y / TILE), y1 = Math.floor((this.y + this.h - 0.01) / TILE);
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        if (isSolidType(getTile(tx, ty))) {
          if (dy > 0) { this.y = ty * TILE - this.h - 0.01; this.onGround = true; }
          else if (dy < 0) this.y = (ty + 1) * TILE + 0.01;
          this.vy = 0;
          return true;
        }
      }
    }
    return false;
  }
  physics() {
    this.vy = Math.min(this.vy + GRAV, MAX_FALL);
    this.moveX(this.vx);
    this.onGround = false;
    this.moveY(this.vy);
    if (!this.onGround && rectHitsSolid(this.x, this.y + 1.5, this.w, this.h) && this.vy >= 0) {
      this.onGround = true;
    }
  }
  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }
}

// ---------------- 玩家 ----------------
const player = new Entity(0, 0, 26, 92);
const P_SPEED = 4.4, P_JUMP = -13.6;

function updatePlayer(dt) {
  const left = keys['a'] || keys['arrowleft'];
player.hp = 100; player.maxHp = 100;
  const right = keys['d'] || keys['arrowright'];
  const jump = keys['w'] || keys[' '] || keys['arrowup'];

  let target = 0;
  if (left) { target = -P_SPEED; player.face = -1; }
  if (right) { target = P_SPEED; player.face = 1; }
  player.vx = lerp(player.vx, target, player.onGround ? 0.35 : 0.18);
  if (Math.abs(player.vx) < 0.05) player.vx = 0;

  if (jump && player.onGround && !player.jumpHeld) {
    player.vy = P_JUMP;
    player.jumpHeld = true;
    sfxJump();
  }
guide.hp = 80; guide.maxHp = 80;
  if (!jump) {
    player.jumpHeld = false;
    if (player.vy < P_JUMP * 0.4) player.vy = P_JUMP * 0.4;
  }

  player.physics();
  if (Math.abs(player.vx) > 0.5 && player.onGround) player.walkPhase += dt * 10;
  else player.walkPhase *= 0.8;
}

// ---------------- 向导 NPC ----------------
const guide = new Entity(0, 0, 26, 92);
guide.ai = { state: 'idle', timer: 2, dir: 1 };

function updateGuide(dt) {
  const ai = guide.ai;
  ai.timer -= dt;
  const distP = player.cx - guide.cx;
  const absDist = Math.abs(distP);
  const dyDist = player.cy - guide.cy;

  // If player is far, move toward them
  if (absDist > TILE * 10) {
    guide.face = distP > 0 ? 1 : -1;
    const speed = 2.4 + (absDist > TILE * 20 ? 1 : 0);
    guide.vx = lerp(guide.vx, guide.face * speed, 0.25);
    // Jump over obstacles
    const aheadX = guide.face > 0 ? guide.x + guide.w + 4 : guide.x - 4;
    const aheadTile = getTile(Math.floor(aheadX / TILE), Math.floor((guide.y + guide.h - 6) / TILE));
    const groundAhead = getTile(Math.floor(aheadX / TILE), Math.floor((guide.y + guide.h + TILE * 0.7) / TILE));
    if (aheadTile !== T.AIR && guide.onGround) guide.vy = P_JUMP * 0.9;
    if (groundAhead === T.AIR && guide.onGround) guide.vy = P_JUMP * 0.85;
  } else if (absDist > TILE * 4) {
    // Medium distance: casual follow
    guide.face = distP > 0 ? 1 : -1;
    guide.vx = lerp(guide.vx, guide.face * 1.8, 0.2);
  } else {
    // Nearby: wander around
    if (ai.timer <= 0) {
      if (ai.state === "idle") {
        ai.state = "walk";
        ai.dir = Math.random() < 0.5 ? -1 : 1;
        ai.timer = 1.5 + Math.random() * 3;
      } else {
        ai.state = "idle";
        ai.timer = 1 + Math.random() * 2.5;
      }
    }
    if (ai.state === "walk") {
      guide.face = ai.dir;
      guide.vx = lerp(guide.vx, ai.dir * 1.6, 0.2);
      const aheadX2 = ai.dir > 0 ? guide.x + guide.w + 2 : guide.x - 2;
      const wallAhead = getTile(Math.floor(aheadX2 / TILE), Math.floor((guide.y + guide.h - 6) / TILE));
      const groundAhead2 = getTile(Math.floor(aheadX2 / TILE), Math.floor((guide.y + guide.h + TILE * 0.7) / TILE));
      if (wallAhead !== T.AIR && guide.onGround) guide.vy = P_JUMP * 0.85;
      if (groundAhead2 === T.AIR && guide.onGround) { ai.dir *= -1; ai.timer = 1 + Math.random() * 2; }
    } else {
      guide.vx = lerp(guide.vx, 0, 0.3);
    }
  }

  guide.physics();
  if (Math.abs(guide.vx) > 0.3 && guide.onGround) guide.walkPhase += dt * 7;
  else guide.walkPhase *= 0.8;
}

// ---------------- 输入 ----------------
const keys = {};
const mouse = { x: 0, y: 0, left: false, right: false };

window.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  keys[k] = true;
  if (k === ' ') e.preventDefault();
  if (k === 'h') {
    helpVisible = !helpVisible;
    document.getElementById('help').style.display = helpVisible ? 'block' : 'none';
  }
  const n = parseInt(k, 10);
  if (n >= 1 && n <= HOTBAR_ORDER.length) selSlot = n - 1;
});
window.addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('mousedown', e => {
  if (e.button === 0) mouse.left = true;
  if (e.button === 2) mouse.right = true;
});
window.addEventListener('mouseup', e => {
  if (e.button === 0) mouse.left = false;
  if (e.button === 2) mouse.right = false;
});
window.addEventListener('mousemove', e => { mouse.x = e.clientX; mouse.y = e.clientY; });
window.addEventListener('wheel', e => {
  selSlot = (selSlot + (e.deltaY > 0 ? 1 : -1) + HOTBAR_ORDER.length) % HOTBAR_ORDER.length;
}, { passive: true });

// ---------------- 挖掘 / 放置 ----------------
const REACH = 5.5 * TILE;
const mining = { tx: -1, ty: -1, progress: 0 };
let placeCooldown = 0;
let swingTime = 0;   // 挥镐动画计时

function mouseTile() {
  const wx = mouse.x + cam.x, wy = mouse.y + cam.y;
  return { tx: Math.floor(wx / TILE), ty: Math.floor(wy / TILE), wx, wy };
}

function inReach(tx, ty) {
  const cx = (tx + 0.5) * TILE, cy = (ty + 0.5) * TILE;
  const dx = cx - player.cx, dy = cy - (player.y + player.h * 0.45);
  return dx * dx + dy * dy <= REACH * REACH;
}

function spawnBreakParticles(tx, ty, type) {
  const src = tex[type];
  if (!src) return;
  for (let i = 0; i < 9; i++) {
    const sx = ((Math.random() * 3) | 0) * 16 + ((Math.random() < 0.5) ? 64 : 0);
    const sy = ((Math.random() * 3) | 0) * 16 + ((Math.random() < 0.5) ? 64 : 0);
    particles.push({
      x: tx * TILE + TILE / 2 + (Math.random() - 0.5) * TILE * 0.6,
      y: ty * TILE + TILE / 2 + (Math.random() - 0.5) * TILE * 0.6,
      vx: (Math.random() - 0.5) * 5,
      vy: -Math.random() * 5 - 1,
      life: 0.55 + Math.random() * 0.4,
      t: 0,
      src, sx, sy, size: 9 + Math.random() * 5,
      spin: (Math.random() - 0.5) * 0.3,
      rot: Math.random() * 6.28,
    });
  }
}

function updateMining(dt) {
  placeCooldown -= dt;
  swingTime += dt;
  const { tx, ty } = mouseTile();
  const target = getTile(tx, ty);
  const canReach = inReach(tx, ty);

  if (mouse.left && canReach && target !== T.AIR) {
    if (mining.tx !== tx || mining.ty !== ty) {
      mining.tx = tx; mining.ty = ty; mining.progress = 0;
    }
    const def = TILE_DEF[target];
    mining.progress += dt / def.hard;
    if (Math.random() < dt * 14) sfxDig();
    if (Math.random() < dt * 30) {
      // 挖掘碎屑
      const src = tex[target];
      if (src) particles.push({
        x: (tx + 0.5) * TILE + (Math.random() - 0.5) * TILE * 0.7,
        y: (ty + 0.5) * TILE + (Math.random() - 0.5) * TILE * 0.7,
        vx: (Math.random() - 0.5) * 3, vy: -Math.random() * 3,
        life: 0.4, t: 0, src, sx: 32, sy: 32, size: 6 + Math.random() * 4,
        spin: (Math.random() - 0.5) * 0.4, rot: Math.random() * 6.28,
      });
    }
    if (mining.progress >= 1) {
      setTile(tx, ty, T.AIR);
      inv[target] = (inv[target] || 0) + 1;
      spawnBreakParticles(tx, ty, target);
      sfxDig();
      mining.progress = 0;
      mining.tx = -1;
    }
  } else {
    mining.progress = 0;
    mining.tx = -1;
  }

  // 放置
  if (mouse.right && canReach && target === T.AIR && placeCooldown <= 0) {
    const type = HOTBAR_ORDER[selSlot];
    if (inv[type] > 0) {
      // 需要邻接实心块
      let adjacent = false;
      for (let dy = -1; dy <= 1 && !adjacent; dy++)
        for (let dx = -1; dx <= 1 && !adjacent; dx++)
          if (dx || dy) if (isSolidType(getTile(tx + dx, ty + dy))) adjacent = true;
      if (adjacent) {
        const px = tx * TILE, py = ty * TILE;
        const overlapsPlayer = px < player.x + player.w && px + TILE > player.x && py < player.y + player.h && py + TILE > player.y;
        const overlapsGuide = px < guide.x + guide.w && px + TILE > guide.x && py < guide.y + guide.h && py + TILE > guide.y;
        if (!overlapsPlayer && !overlapsGuide) {
          setTile(tx, ty, type);
          inv[type]--;
          sfxPlace();
          placeCooldown = 0.16;
        }
      }
    }
  }
}

function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.t += dt;
    if (p.t >= p.life) { particles.splice(i, 1); continue; }
    p.vy += 0.35;
    p.x += p.vx;
    p.y += p.vy;
    p.rot += p.spin;
    // 简单地面反弹
    const tx = Math.floor(p.x / TILE), ty = Math.floor((p.y + p.size / 2) / TILE);
    if (isSolidType(getTile(tx, ty)) && p.vy > 0) {
      p.vy *= -0.45;
      p.vx *= 0.7;
      p.y = ty * TILE - p.size / 2 - 1;
    }
  }
}

// ---------------- 萤火虫 ----------------
function updateFireflies(dt) {
  for (const ff of fireflies) {
    ff.wx += ff.vx * dt;
    ff.wy += ff.vy * dt;
    ff.vy += Math.sin(performance.now() * 0.003 + ff.phase) * 0.08;
    // clamp to world bounds
    ff.wx = Math.max(0, Math.min(WORLD_W * TILE, ff.wx));
    ff.wy = Math.max(-200, Math.min(SURFACE_Y * TILE, ff.wy));
    ff.glow = 0.4 + 0.6 * Math.abs(Math.sin(performance.now() * 0.004 + ff.phase * 0.7));
  }
}

function initFireflies() {
  fireflies.length = 0;
  const r = mulberry32(9031);
  const sx = Math.max(0, cam.x);
  const sw = Math.min(VW, WORLD_W * TILE);
  const sy = 0;
  const sh = SURFACE_Y * TILE;
  for (let i = 0; i < 28; i++) {
    fireflies.push({
      wx: sx + r() * sw, wy: sy + r() * sh,
      vx: (r() - 0.5) * 40, vy: (r() - 0.5) * 25,
      phase: r() * 6.28, glow: 0.5, size: 2 + r() * 3
    });
  }
}

// ---------------- 相机 ----------------
function updateCamera(dt) {
  const tx = player.cx - VW / 2;
  const ty = player.cy - VH * 0.55;
  cam.x = lerp(cam.x, tx, 1 - Math.pow(0.002, dt));
  cam.y = lerp(cam.y, ty, 1 - Math.pow(0.002, dt));
  cam.x = clamp(cam.x, 0, WORLD_W * TILE - VW);
  cam.y = clamp(cam.y, -TILE * 20, WORLD_H * TILE - VH);
}

// ---------------- 天空 / 昼夜 ----------------
function skyState() {
  const h = Math.sin(timeOfDay * Math.PI * 2); // >0白天
  const day = clamp(h * 3 + 0.15, 0, 1);
  const dusk = clamp(1 - Math.abs(h) * 5, 0, 1);
  const night = clamp(-h * 3, 0, 1);
  return { h, day, dusk, night };
}
function mixColor(c1, c2, t) {
  return [lerp(c1[0], c2[0], t) | 0, lerp(c1[1], c2[1], t) | 0, lerp(c1[2], c2[2], t) | 0];
}
const SKY = {
  dayTop: [58, 132, 229], dayBot: [168, 216, 255],
  duskTop: [56, 52, 118], duskBot: [255, 148, 74],
  nightTop: [7, 9, 32], nightBot: [24, 29, 66],
};

function drawSky(s) {
  let top = mixColor(SKY.nightTop, SKY.dayTop, s.day);
  let bot = mixColor(SKY.nightBot, SKY.dayBot, s.day);
  top = mixColor(top, SKY.duskTop, s.dusk);
  bot = mixColor(bot, SKY.duskBot, s.dusk);
  const g = ctx.createLinearGradient(0, 0, 0, VH);
  g.addColorStop(0, `rgb(${top[0]},${top[1]},${top[2]})`);
  g.addColorStop(1, `rgb(${bot[0]},${bot[1]},${bot[2]})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VW, VH);
}

function drawStars(s) {
  if (s.night <= 0.05) return;
  ctx.save();
  for (const st of stars) {
    const tw = 0.55 + 0.45 * Math.sin(performance.now() * 0.002 * st.sp + st.ph);
    ctx.globalAlpha = s.night * tw * 0.9;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(st.x * VW, st.y * VH * 0.75, st.sz, st.sz);
  }
  ctx.restore();
}

function drawSunMoon(s) {
  const horizonY = (SURFACE_Y - 6) * TILE - cam.y;
  const ang = timeOfDay * Math.PI * 2;
  // 太阳
  const sunX = VW * (0.5 + 0.42 * Math.cos(ang - Math.PI / 2));
  const sunY = horizonY - Math.sin(ang) * VH * 0.42;
  if (s.h > -0.08) {
    ctx.save();
    const glow = ctx.createRadialGradient(sunX, sunY, 6, sunX, sunY, 90);
    glow.addColorStop(0, 'rgba(255,236,150,0.95)');
    glow.addColorStop(0.35, 'rgba(255,214,90,0.55)');
    glow.addColorStop(1, 'rgba(255,200,80,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sunX - 90, sunY - 90, 180, 180);
    ctx.fillStyle = '#ffe27a';
    ctx.beginPath(); ctx.arc(sunX, sunY, 26, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#fff3b8';
    ctx.beginPath(); ctx.arc(sunX - 4, sunY - 5, 17, 0, 6.29); ctx.fill();
    ctx.restore();
  }
  // 月亮
  const mang = ang + Math.PI;
  const moonX = VW * (0.5 + 0.42 * Math.cos(mang - Math.PI / 2));
  const moonY = horizonY - Math.sin(mang) * VH * 0.42;
  if (s.h < 0.08) {
    ctx.save();
    ctx.globalAlpha = clamp(s.night + 0.35, 0, 1);
    const glow = ctx.createRadialGradient(moonX, moonY, 8, moonX, moonY, 70);
    glow.addColorStop(0, 'rgba(220,228,255,0.5)');
    glow.addColorStop(1, 'rgba(220,228,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(moonX - 70, moonY - 70, 140, 140);
    ctx.fillStyle = '#e8edff';
    ctx.beginPath(); ctx.arc(moonX, moonY, 21, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#c9d2f0';
    ctx.beginPath(); ctx.arc(moonX - 6, moonY - 3, 5, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.arc(moonX + 5, moonY + 6, 4, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.arc(moonX + 7, moonY - 7, 3, 0, 6.29); ctx.fill();
    ctx.restore();
  }
}

function drawMountains() {
  const img = sprites.mountains;
  if (!img) return;
  const par = 0.25;
  const scale = (VH * 0.24) / img.height;
  const w = img.width * scale, h = img.height * scale;
  const baseY = (SURFACE_Y + 1.5) * TILE - cam.y * 0.9 - h;
  let off = -(cam.x * par) % w;
  if (off > 0) off -= w;
  ctx.save();
  ctx.globalAlpha = 0.9;
  for (let x = off; x < VW; x += w) {
    ctx.drawImage(img, x, baseY, w, h);
  }
  ctx.restore();
}

function drawClouds(dt) {
  ctx.save();
  ctx.fillStyle = '#ffffff';
  const wrapW = VW + 700;
  for (const c of clouds) {
    c.x += c.sp * dt;
    // 屏幕锚定 + 视差：x 在屏幕上循环，y 固定于天空区域
    let sx = (c.x - cam.x * 0.4) % wrapW;
    if (sx < -350) sx += wrapW;
    const sy = c.y - cam.y * 0.12;
    ctx.globalAlpha = 0.5 + c.o * 0.35;
    for (const b of c.blobs) {
      ctx.beginPath();
      ctx.ellipse(sx + b.dx * c.s, sy + b.dy * c.s, b.rx * c.s, b.ry * c.s, 0, 0, 6.29);
      ctx.fill();
    }
  }
  ctx.restore();
}

// ---------------- 世界渲染 ----------------
function drawTiles() {
  const x0 = Math.max(0, Math.floor(cam.x / TILE) - 1);
  const y0 = Math.max(0, Math.floor(cam.y / TILE) - 1);
  const x1 = Math.min(WORLD_W - 1, Math.ceil((cam.x + VW) / TILE) + 1);
  const y1 = Math.min(WORLD_H - 1, Math.ceil((cam.y + VH) / TILE) + 1);
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      const v = world[idx(tx, ty)];
      if (v === T.AIR) continue;
      const t = tex[v];
      if (!t) continue;
      // 变体选择（伪随机稳定）
      const h2 = (tx * 73856093) ^ (ty * 19349663);
      const sx = (h2 & 1) * 64, sy = ((h2 >> 1) & 1) * 64;
      ctx.drawImage(t, sx, sy, 64, 64, tx * TILE - cam.x, ty * TILE - cam.y, TILE + 0.5, TILE + 0.5);
      // 矿石点缀：石头层偶尔闪现铜矿斑点
      if (v === T.STONE && ty > SURFACE_Y + 8) {
        const n = noise.noise2(tx * 0.35, ty * 0.35);
        if (n > 0.82) {
          const px = tx * TILE - cam.x, py = ty * TILE - cam.y;
          ctx.fillStyle = 'rgba(224,132,60,0.85)';
          const r = mulberry32(tx * 91 + ty * 57);
          for (let i = 0; i < 4; i++) {
            ctx.fillRect(px + r() * (TILE - 8), py + r() * (TILE - 8), 6, 6);
          }
        }
      }
    }
  }
  // 地表草装饰
  ctx.strokeStyle = 'rgba(46,120,40,0.9)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let tx = x0; tx <= x1; tx++) {
    if (world[idx(tx, surfaceH[tx])] !== T.GRASS) continue;
    if (getTile(tx, surfaceH[tx] - 1) !== T.AIR) continue;
    const n = noiseB.noise1(tx * 0.5 + 7);
    if (n < 0.55) continue;
    const blades = 2 + ((n * 10) | 0);
    const bx = tx * TILE - cam.x, by = surfaceH[tx] * TILE - cam.y;
    for (let i = 0; i < blades; i++) {
      const gx = bx + 4 + ((i * 9 + tx * 13) % (TILE - 8));
      const gh = 5 + ((i * 7 + tx) % 6);
      ctx.moveTo(gx, by + 1);
      ctx.lineTo(gx + 2, by - gh);
    }
  }
  ctx.stroke();
}

function drawEntity(e, spr) {
  if (!spr) return;
  const scale = e.h / spr.height;
  const dw = spr.width * scale, dh = e.h;
  const bob = e.onGround ? Math.abs(Math.sin(e.walkPhase)) * 3 : 0;
  const tilt = e.onGround ? Math.sin(e.walkPhase) * 0.035 : clamp(e.vy * 0.004, -0.06, 0.08);
  ctx.save();
  ctx.translate(e.cx - cam.x, e.y + e.h - cam.y - bob);
  ctx.rotate(tilt);
  ctx.scale(e.face, 1);
  ctx.drawImage(spr, -dw / 2, -dh, dw, dh);
  ctx.restore();
}

function drawGuideName() {
  ctx.save();
  ctx.font = 'bold 13px "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillText('向导', guide.cx - cam.x + 1, guide.y - cam.y - 9);
  ctx.fillStyle = '#ffe98a';
  ctx.fillText('向导', guide.cx - cam.x, guide.y - cam.y - 10);
  ctx.restore();
}

function drawPlayerName() {
  ctx.save();
  ctx.font = "bold 13px \"Microsoft YaHei\", sans-serif";
  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.fillText("玩家", player.cx - cam.x + 1, player.y - cam.y - 9);
  ctx.fillStyle = "#b8e986";
  ctx.fillText("玩家", player.cx - cam.x, player.y - cam.y - 10);
  ctx.restore();
}

function drawHealthBar(e, yOff) {
  const w = 40, h = 5;
  const x = e.cx - cam.x - w / 2;
  const y = e.y - cam.y - yOff;
  const pct = e.hp / e.maxHp;
  ctx.save();
  // bg
  ctx.fillStyle = "rgba(0,0,0,0.5)";
  ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
  // bar
  const color = pct > 0.5 ? "#7ec850" : pct > 0.25 ? "#e6b422" : "#e04848";
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w * pct, h);
  ctx.restore();
}

function drawPickaxe() {
  // 挖掘/放置时的挥镐动画
  const active = (mouse.left && mining.tx >= 0) || placeCooldown > 0.06;
  if (!active) return;
  const { tx, ty } = mouseTile();
  const angToMouse = Math.atan2((ty + 0.5) * TILE - (player.y + player.h * 0.4), (tx + 0.5) * TILE - player.cx);
  const swing = Math.sin(swingTime * 18) * 0.55;
  ctx.save();
  ctx.translate(player.cx - cam.x, player.y + player.h * 0.42 - cam.y);
  const dir = Math.cos(angToMouse) >= 0 ? 1 : -1;
  ctx.scale(dir, 1);
  ctx.rotate((dir > 0 ? angToMouse : Math.PI - angToMouse) * 0.35 - 0.5 + swing);
  // 像素镐：柄
  ctx.fillStyle = '#8a5a2b';
  ctx.fillRect(6, -3, 30, 6);
  ctx.fillStyle = '#6e4520';
  ctx.fillRect(6, 1, 30, 2);
  // 镐头
  ctx.fillStyle = '#9aa3ad';
  ctx.fillRect(32, -12, 6, 24);
  ctx.fillRect(38, -12, 10, 5);
  ctx.fillRect(38, 7, 10, 5);
  ctx.fillStyle = '#c7ccd4';
  ctx.fillRect(32, -12, 6, 5);
  ctx.restore();
}

function drawMiningCrack() {
  if (mining.tx < 0 || mining.progress <= 0) return;
  const px = mining.tx * TILE - cam.x, py = mining.ty * TILE - cam.y;
  const stage = Math.min(3, (mining.progress * 4) | 0);
  const r = mulberry32(mining.tx * 131 + mining.ty * 17);
  ctx.save();
  ctx.strokeStyle = `rgba(20,16,10,${0.35 + stage * 0.18})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < 3 + stage * 3; i++) {
    const x1 = px + r() * TILE, y1 = py + r() * TILE;
    const x2 = x1 + (r() - 0.5) * TILE * 0.5, y2 = y1 + (r() - 0.5) * TILE * 0.5;
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
  }
  ctx.stroke();
  ctx.restore();
}

function drawHoverHighlight() {
  const { tx, ty } = mouseTile();
  if (!inReach(tx, ty)) return;
  if (getTile(tx, ty) === T.AIR && !mouse.right) {
    // 空气格：仅右键预览
  }
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  ctx.strokeRect(tx * TILE - cam.x + 1, ty * TILE - cam.y + 1, TILE - 2, TILE - 2);
  ctx.restore();
}

function drawParticles() {
  for (const p of particles) {
    const a = 1 - p.t / p.life;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(p.x - cam.x, p.y - cam.y);
    ctx.rotate(p.rot);
    ctx.drawImage(p.src, p.sx, p.sy, 16, 16, -p.size / 2, -p.size / 2, p.size, p.size);
    ctx.restore();
  }
}

function drawNightOverlay(s) {
  if (s.night <= 0.02) return;
  ctx.fillStyle = `rgba(6,8,30,${s.night * 0.42})`;
  ctx.fillRect(0, 0, VW, VH);
}

// ---------------- 热键栏 UI ----------------
const hotbarEl = document.getElementById('hotbar');
const slotEls = [];
function buildHotbar() {
  HOTBAR_ORDER.forEach((t, i) => {
    const slot = document.createElement(\"div\");
    slot.className = \"slot\";
    const num = document.createElement(\"span\");
    num.className = \"num\"; num.textContent = i + 1;
    const cv = document.createElement(\"canvas\");
    cv.width = cv.height = 64;
    const cnt = document.createElement(\"span\");
    cnt.className = \"count\";
    slot.appendChild(num); slot.appendChild(cv); slot.appendChild(cnt);
    hotbarEl.appendChild(slot);
    slotEls.push({ slot, cv, cnt, type: t });
  });
}


function drawFireflies() {
  ctx.save();
  for (const ff of fireflies) {
    const sx = ff.wx - cam.x;
    const sy = ff.wy - cam.y;
    if (sx < -30 || sx > VW + 30 || sy < -30 || sy > VH + 30) continue;
    ctx.globalAlpha = ff.glow;
    const gl = ctx.createRadialGradient(sx, sy, 0, sx, sy, ff.size * 3);
    gl.addColorStop(0, "rgba(255,255,140,0.9)");
    gl.addColorStop(0.5, "rgba(255,255,100,0.5)");
    gl.addColorStop(1, "rgba(255,255,60,0)");
    ctx.fillStyle = gl;
    ctx.fillRect(sx - ff.size * 3, sy - ff.size * 3, ff.size * 6, ff.size * 6);
    ctx.fillStyle = "#ffffaa";
    ctx.beginPath(); ctx.arc(sx, sy, ff.size * 0.5, 0, 6.29); ctx.fill();
  }
  ctx.restore();
}

function drawDecorations() {
  const now = performance.now() * 0.001;
  for (const d of decorations) {
    const sx = d.x - cam.x;
    const sy = d.y - cam.y;
    // screen bounds check
    if (sx < -20 || sx > VW + 20 || sy < -20 || sy > VH + 20) continue;
    const sway = Math.sin(now * d.swaySpeed + d.swayPhase) * 2;
    ctx.save();
    if (d.type === "flower") {
      ctx.fillStyle = d.color;
      const s = d.size;
      for (let p = 0; p < 4; p++) {
        const ang = (p / 4) * 6.28 + sway * 0.1;
        ctx.beginPath();
        ctx.arc(sx + Math.cos(ang) * s * 0.4 + sway, sy + Math.sin(ang) * s * 0.4, s * 0.35, 0, 6.29);
        ctx.fill();
      }
      ctx.fillStyle = "#fff59d";
      ctx.beginPath(); ctx.arc(sx + sway, sy, s * 0.25, 0, 6.29); ctx.fill();
    } else if (d.type === "bush") {
      ctx.fillStyle = d.color;
      for (let j = 0; j < 3; j++) {
        ctx.beginPath();
        ctx.arc(sx + (j - 1) * d.size * 0.4 + sway * j * 0.3, sy - j * 2, d.size * 0.45, 0, 6.29);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}

// 向导对话
// Canvas roundRect polyfill
if (!ctx.roundRect) {
  ctx.roundRect = function(x, y, w, h, r) {
    if (typeof r === "number") r = { tl: r, tr: r, br: r, bl: r };
    this.beginPath();
    this.moveTo(x + r.tl, y);
    this.lineTo(x + w - r.tr, y);
    this.quadraticCurveTo(x + w, y, x + w, y + r.tr);
    this.lineTo(x + w, y + h - r.br);
    this.quadraticCurveTo(x + w, y + h, x + w - r.br, y + h);
    this.lineTo(x + r.bl, y + h);
    this.quadraticCurveTo(x, y + h, x, y + h - r.bl);
    this.lineTo(x, y + r.tl);
    this.quadraticCurveTo(x, y, x + r.tl, y);
    this.closePath();
  };
}
let guideDialogue = "";
let dialogueTimer = 0;

const GUIDE_DIALOGUES = {
  morning: ["新的一天开始了！","早啊，冒险家！","今天天气不错。","准备好探索了吗？"],
  day: ["地下有好多矿石呢。","你可以右键放置方块。","试试挖一些石头吧。","那个方向有棵树。"],
  dusk: ["天快黑了...","今晚可能会有点暗。","黄昏的景色真美。","注意安全。"],
  night: ["晚上有点暗呢。","星星真亮啊。","你听到什么声音了吗？","夜深了，小心脚下。"],
  greeting: ["你好，冒险家！","有什么需要帮忙的吗？","欢迎来到这个世界！"]
};

function updateGuideDialogue(dt) {
  dialogueTimer -= dt;
  const dist = Math.hypot(player.cx - guide.cx, player.cy - guide.cy);
  if (dist > TILE * 5) {
    guideDialogue = "";
    dialogueTimer = 0;
    return;
  }
  if (dialogueTimer <= 0 && guideDialogue === "") {
    // pick dialogue based on time of day
    let pool;
    if (Math.abs(timeOfDay - 0.25) < 0.06) pool = GUIDE_DIALOGUES.morning;
    else if (Math.abs(timeOfDay - 0.75) < 0.06) pool = GUIDE_DIALOGUES.dusk;
    else if (timeOfDay > 0.4 && timeOfDay < 0.6) pool = GUIDE_DIALOGUES.night;
    else if (Math.random() < 0.3) pool = GUIDE_DIALOGUES.greeting;
    else pool = GUIDE_DIALOGUES.day;
    guideDialogue = pool[(Math.random() * pool.length) | 0];
    dialogueTimer = 2 + Math.random() * 2;
  }
  if (dialogueTimer <= 0 && guideDialogue !== "") {
    guideDialogue = "";
    dialogueTimer = 3 + Math.random() * 3;
  }
}

function drawGuideDialogue() {
  if (!guideDialogue) return;
  ctx.save();
  const fx = guide.cx - cam.x;
  const fy = guide.y - cam.y - 55;
  ctx.font = "13px \"Microsoft YaHei\", sans-serif";
  const m = ctx.measureText(guideDialogue);
  const pw = m.width + 18, ph = 28;
  // bubble bg
  ctx.fillStyle = "rgba(0,0,0,0.7)";
  ctx.beginPath();
  ctx.roundRect(fx - pw / 2, fy - ph, pw, ph, 6);
  ctx.fill();
  // bubble arrow
  ctx.beginPath();
  ctx.moveTo(fx - 6, fy);
  ctx.lineTo(fx, fy + 8);
  ctx.lineTo(fx + 6, fy);
  ctx.fill();
  // text
  ctx.fillStyle = "#fff";
  ctx.textAlign = "center";
  ctx.fillText(guideDialogue, fx, fy - ph / 2 + 5);
  ctx.restore();
}
function refreshHotbarIcons() {
  for (const s of slotEls) {
    const t = tex[s.type];
    if (!t) continue;
    const g = s.cv.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.drawImage(t, 0, 0, 64, 64, 0, 0, 64, 64);
  }
}
function updateHotbar() {
  for (let i = 0; i < slotEls.length; i++) {
    const s = slotEls[i];
    s.slot.classList.toggle('sel', i === selSlot);
    s.cnt.textContent = inv[s.type] || 0;
  }
}

function updateClock(s) {
  const el = document.getElementById('clock');
  if (s.night > 0.5) el.textContent = '☾ 夜晚';
  else if (s.dusk > 0.4) el.textContent = '☀ 黄昏';
  else el.textContent = '☀ 白天';
}

// ---------------- 云 / 星星初始化 ----------------
function initSky() {
  const r = mulberry32(2024);
  for (let i = 0; i < 10; i++) {
    const blobs = [];
    const n = 3 + ((r() * 3) | 0);
    for (let j = 0; j < n; j++) {
      blobs.push({ dx: j * 34 - n * 16 + r() * 12, dy: r() * 12 - 6, rx: 26 + r() * 20, ry: 13 + r() * 8 });
    }
    clouds.push({
      x: r() * 2400, y: 25 + r() * 190,
      s: 0.7 + r() * 0.9, sp: 0.25 + r() * 0.5, o: r(), blobs,
    });
  }
  for (let i = 0; i < 170; i++) {
    stars.push({ x: r(), y: r(), sz: r() < 0.8 ? 2 : 3, sp: 0.6 + r() * 2.4, ph: r() * 6.28 });
  }
}

// ---------------- 主循环 ----------------
let lastT = 0;
function loop(ts) {
  requestAnimationFrame(loop);
  if (!ready) return;
  let dt = Math.min((ts - lastT) / 1000, 0.05);
  lastT = ts;

  timeOfDay = (timeOfDay + dt / DAY_LENGTH) % 1;

  updatePlayer(dt);
  updateGuide(dt);
  updateMining(dt);
  updateParticles(dt);
  updateFireflies(dt);
  updateGuideDialogue(dt);
  updateCamera(dt);

  const s = skyState();
  drawSky(s);
  drawStars(s);
  if (s.night > 0.15) drawFireflies();
  // ambient dust during daytime
  if (s.day > 0.5 && Math.random() < 0.12) {
    dustMotes.push({
      wx: player.cx + (Math.random() - 0.5) * VW,
      wy: player.cy + (Math.random() - 0.5) * VH * 0.6,
      vx: (Math.random() - 0.5) * 8, vy: -Math.random() * 6,
      life: 0, maxLife: 3 + Math.random() * 5, size: 1 + Math.random() * 2
    });
  }
  // update dust
  for (let i = dustMotes.length - 1; i >= 0; i--) {
    const d = dustMotes[i]; d.life += dt;
    if (d.life >= d.maxLife) { dustMotes.splice(i, 1); continue; }
    d.wx += d.vx * dt; d.wy += d.vy * dt;
  }
  // draw dust
  ctx.save();
  for (const d of dustMotes) {
    const dsx = d.wx - cam.x, dsy = d.wy - cam.y;
    if (dsx < -10 || dsx > VW + 10 || dsy < -10 || dsy > VH + 10) continue;
    const a = 1 - d.life / d.maxLife;
    ctx.globalAlpha = a * 0.7;
    ctx.fillStyle = "#fffde8";
    ctx.fillRect(dsx, dsy, d.size, d.size);
  }
  ctx.restore();
  drawSunMoon(s);
  drawMountains();
  drawClouds(dt);
  drawTiles();
  drawDecorations();
  drawEntity(guide, sprites.guide);
  drawGuideName();
  drawPlayerName();
  drawHealthBar(player, 24);
  drawHealthBar(guide, 24);
  drawEntity(player, sprites.player);
  drawPickaxe();
  drawParticles();
  drawMiningCrack();
  drawNightOverlay(s);
  drawGuideDialogue();
  drawHoverHighlight();
  updateHotbar();
  updateClock(s);
}

// ---------------- 初始化 ----------------
async function init() {
  const loadbar = document.querySelector('#loadbar > div');
  const loadtext = document.getElementById('loadtext');
  const setP = (p, t) => { loadbar.style.width = (p * 100) + '%'; if (t) loadtext.textContent = t; };

  try {
    setP(0.05, '加载方块纹理…');
    const tileTypes = Object.keys(TILE_DEF).map(Number);
    const tileImgs = await Promise.all(tileTypes.map(t => loadImage(TILE_DEF[t].img)));
    tileTypes.forEach((t, i) => { tex[t] = makeTile(tileImgs[i], TILE_DEF[t].cropTop || 0); });
    setP(0.4, '处理角色素材…');

    const [pImg, gImg, mImg] = await Promise.all([
      loadImage('assets/sprites/player.png'),
      loadImage('assets/sprites/guide.png'),
      loadImage('assets/bg/mountains.png'),
    ]);
    setP(0.6, '抠除背景…');
    sprites.player = removeWhiteBG(pImg);
    setP(0.72);
    sprites.guide = removeWhiteBG(gImg);
    setP(0.84, '生成世界…');
    sprites.mountains = removeWhiteBG(mImg);

    await new Promise(r => setTimeout(r, 30));
    genWorld();
    genDecorations();
    initSky();
    buildHotbar();
    refreshHotbarIcons();

    // 出生点
    const spawnTX = WORLD_W >> 1;
    player.x = spawnTX * TILE + TILE / 2 - player.w / 2;
    player.y = (surfaceH[spawnTX] - 3) * TILE;
    guide.x = player.x + TILE * 4;
    guide.y = player.y;
    cam.x = player.cx - VW / 2;
    cam.y = player.cy - VH / 2;
    initFireflies();

    setP(1, '完成！');
    ready = true;
    setTimeout(() => {
      const lo = document.getElementById('loading');
      lo.style.opacity = '0';
      setTimeout(() => lo.remove(), 550);
    }, 250);
  } catch (err) {
    loadtext.textContent = '资源加载失败：' + err.message;
    console.error(err);
  }
}

requestAnimationFrame(loop);
init();

