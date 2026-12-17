// Glowmix — main game: state, rendering, input, CrazyGames integration.
import { DX, DY, LEVEL_COUNT, WORLD_SIZE, getLevel, getDaily, evaluate, resetLevel, curMask, rotMask } from './levels.js';
import { SDK } from './sdk.js';
import { Audio } from './audio.js';
import { CONFIG } from './config.js';

const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');
const bannerEl = document.getElementById('banner');
let W = 0, H = 0, DPR = 1;

// ---------- palette ----------
const COL = { 1: [255, 92, 82], 2: [96, 236, 124], 4: [84, 156, 255], 3: [255, 222, 84], 5: [238, 104, 255], 6: [86, 236, 240], 7: [255, 251, 232] };
const rgba = (bits, a = 1) => { const c = COL[bits]; return c ? `rgba(${c[0]},${c[1]},${c[2]},${a})` : `rgba(60,66,110,${a})`; };
const FONT = (px, wt = 700) => `${wt} ${Math.round(px)}px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif`;
const WORLDS = [
  ['Firefly Meadow', 232], ['Mossy Hollow', 200], ['Moonlit Pond', 214], ['Willow Path', 258], ['Starfall Ridge', 244],
  ['Misty Marsh', 188], ['Crystal Caves', 274], ['Aurora Fields', 170], ['Lantern Bay', 222], ['The Night Sky', 250],
];
const TUTORIAL = {
  1: 'Tap a tile to turn it. Lead the light to the lantern!',
  3: 'One light can fill several lanterns.',
  6: 'Lights mix! Red + Green make Yellow. The dots show what a lantern needs.',
  9: 'Keep lights apart when lanterns need different colours.',
  25: 'Bridges let two beams cross without mixing.',
  35: 'Tiles marked with the same symbol turn together.',
};
const TWIN_COL = ['#ff9ad5', '#9affe0', '#ffe08a', '#b2bdff'];

// ---------- save ----------
const save = {
  unlocked: 1, stars: {}, best: {}, sparks: CONFIG.START_SPARKS, released: 0,
  daily: { done: '', streak: 0 }, muted: false,
};
function loadSave() {
  try { const raw = SDK.getItem(CONFIG.SAVE_KEY); if (raw) Object.assign(save, JSON.parse(raw)); } catch (e) { /* corrupt save */ }
}
function persist() { SDK.setItem(CONFIG.SAVE_KEY, JSON.stringify(save)); }
const dateStr = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => dateStr(new Date());
const yesterday = () => { const d = new Date(); d.setDate(d.getDate() - 1); return dateStr(d); };
const clearedCount = () => Object.values(save.stars).filter((s) => s > 0).length + Object.keys(save.stars).filter((k) => save.stars[k] === 0).length;

// ---------- state ----------
// Promo mode (covers / preview videos only): ?promo=cover or ?promo=video. Never active on CrazyGames.
const PROMO = new URLSearchParams(location.search).get('promo');
const S = {
  screen: 'loading', lvl: null, ev: null, levelNum: 1, isDaily: false,
  moves: 0, hints: 0, solved: false, winT: 0, levelTime: 0, result: null,
  anim: new Map(), prevOk: new Set(), particles: [], risers: [],
  buttons: [], toast: null, busy: false, page: 0, t: 0, tutFade: 1, tapped: false, L: {},
  introT: 0, pop: new Map(), rings: [], floats: [], confetti: [], press: null,
};

// ---------- background decor ----------
const rnd = (() => { let s = 12345; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
const STARS = Array.from({ length: 140 }, () => ({ x: rnd(), y: rnd() * 0.75, r: 0.4 + rnd() * 1.3, p: rnd() * 6.28 }));
const FLIES = Array.from({ length: 16 }, () => ({ x: rnd(), y: 0.45 + rnd() * 0.5, p: rnd() * 6.28, s: 0.3 + rnd() * 0.7 }));
const SKY = Array.from({ length: 70 }, () => ({ x: rnd(), p: rnd(), s: 0.012 + rnd() * 0.02, c: [1, 2, 4, 3, 5, 6, 7][Math.floor(rnd() * 7)], z: 0.5 + rnd() * 0.7 }));

// ---------- helpers ----------
function rr(x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function starPath(cx, cy, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * 0.45 : r; ctx.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q); }
  ctx.closePath();
}
function text(str, x, y, px, color = '#fff', align = 'center', wt = 700) {
  ctx.font = FONT(px, wt); ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillText(str, x, y);
}
function wrapText(str, maxW, px) {
  ctx.font = FONT(px, 600);
  const words = str.split(' '), lines = [];
  let line = '';
  for (const w of words) { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; }
  if (line) lines.push(line);
  return lines;
}
function button(x, y, w, h, fn, draw, opts = {}) {
  const id = opts.id || `${Math.round(x)}:${Math.round(y)}`;
  S.buttons.push({ x, y, w, h, fn, id });
  const pressed = S.press && S.press.id === id && S.t - S.press.t < 0.14;
  const r = opts.r ?? Math.min(16, h / 2);
  ctx.save();
  if (pressed) { ctx.translate(x + w / 2, y + h / 2); ctx.scale(0.94, 0.94); ctx.translate(-(x + w / 2), -(y + h / 2)); }
  const [c1, c2] = opts.grad || ['rgba(150,140,255,0.30)', 'rgba(90,80,200,0.30)'];
  rr(x, y + 3, w, h, r); ctx.fillStyle = 'rgba(10,4,40,0.35)'; ctx.fill();
  const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, c1); g.addColorStop(1, c2);
  rr(x, y, w, h, r); ctx.fillStyle = g; ctx.fill();
  ctx.save(); ctx.clip();
  const gl = ctx.createLinearGradient(0, y, 0, y + h * 0.55);
  gl.addColorStop(0, 'rgba(255,255,255,0.32)'); gl.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gl; ctx.fillRect(x, y, w, h * 0.55);
  ctx.restore();
  rr(x + 0.75, y + 0.75, w - 1.5, h - 1.5, r); ctx.strokeStyle = opts.stroke || 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1.5; ctx.stroke();
  draw && draw(x + w / 2, y + h / 2, Math.min(w, h));
  ctx.restore();
}
// Round glossy "gem" icon button.
function gem(cx, cy, r, c1, c2, fn, drawIcon, id) {
  S.buttons.push({ x: cx - r, y: cy - r, w: r * 2, h: r * 2, fn, id });
  const pressed = S.press && S.press.id === id && S.t - S.press.t < 0.14;
  ctx.save(); ctx.translate(cx, cy); if (pressed) ctx.scale(0.9, 0.9);
  ctx.fillStyle = 'rgba(15,5,45,0.45)'; ctx.beginPath(); ctx.arc(0, r * 0.12, r, 0, Math.PI * 2); ctx.fill();
  const g = ctx.createLinearGradient(0, -r, 0, r); g.addColorStop(0, c1); g.addColorStop(1, c2);
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = Math.max(1.5, r * 0.07);
  ctx.beginPath(); ctx.arc(0, 0, r * 0.93, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.beginPath(); ctx.ellipse(0, -r * 0.42, r * 0.6, r * 0.3, 0, 0, Math.PI * 2); ctx.fill();
  ctx.shadowColor = 'rgba(40,0,60,0.45)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 1.5;
  drawIcon(0, 0, r * 2);
  ctx.restore();
}
function toast(msg) { S.toast = { msg, t: 0 }; }
const worldOf = (n) => Math.min(WORLDS.length - 1, Math.floor((n - 1) / WORLD_SIZE));

// ---------- icons ----------
const icon = {
  grid(cx, cy, s) {
    const q = s * 0.14, g = s * 0.05;
    ctx.fillStyle = '#ffffff';
    for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { rr(cx + (i < 0 ? -q - g : g), cy + (j < 0 ? -q - g : g), q, q, 2); ctx.fill(); }
  },
  restart(cx, cy, s) {
    const r = s * 0.2;
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = s * 0.07; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(cx, cy, r, -Math.PI * 0.25, Math.PI * 1.45); ctx.stroke();
    const a = -Math.PI * 0.25, ex = cx + Math.cos(a) * r, ey = cy + Math.sin(a) * r;
    ctx.fillStyle = '#ffffff'; ctx.beginPath();
    ctx.moveTo(ex + s * 0.1, ey - s * 0.02); ctx.lineTo(ex - s * 0.04, ey - s * 0.1); ctx.lineTo(ex - s * 0.03, ey + s * 0.07); ctx.fill();
  },
  sound(cx, cy, s, muted) {
    ctx.fillStyle = '#ffffff'; ctx.beginPath();
    ctx.moveTo(cx - s * 0.22, cy - s * 0.08); ctx.lineTo(cx - s * 0.12, cy - s * 0.08); ctx.lineTo(cx, cy - s * 0.2);
    ctx.lineTo(cx, cy + s * 0.2); ctx.lineTo(cx - s * 0.12, cy + s * 0.08); ctx.lineTo(cx - s * 0.22, cy + s * 0.08); ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = s * 0.055; ctx.lineCap = 'round';
    if (muted) {
      ctx.beginPath(); ctx.moveTo(cx + s * 0.07, cy - s * 0.1); ctx.lineTo(cx + s * 0.25, cy + s * 0.1);
      ctx.moveTo(cx + s * 0.25, cy - s * 0.1); ctx.lineTo(cx + s * 0.07, cy + s * 0.1); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.arc(cx + s * 0.02, cy, s * 0.12, -0.9, 0.9); ctx.stroke();
      ctx.beginPath(); ctx.arc(cx + s * 0.02, cy, s * 0.22, -0.9, 0.9); ctx.stroke();
    }
  },
  bulb(cx, cy, s) {
    const g = ctx.createRadialGradient(cx, cy - s * 0.06, 0, cx, cy - s * 0.06, s * 0.22);
    g.addColorStop(0, '#fff7c8'); g.addColorStop(1, '#ffc23d');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy - s * 0.06, s * 0.16, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#c9cfee'; rr(cx - s * 0.08, cy + s * 0.1, s * 0.16, s * 0.1, 2); ctx.fill();
  },
  bulbW(cx, cy, s) {
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(cx, cy - s * 0.06, s * 0.15, 0, Math.PI * 2); ctx.fill();
    rr(cx - s * 0.075, cy + s * 0.06, s * 0.15, s * 0.07, 2); ctx.fill();
    rr(cx - s * 0.055, cy + s * 0.15, s * 0.11, s * 0.045, 2); ctx.fill();
    ctx.strokeStyle = 'rgba(200,120,0,0.8)'; ctx.lineWidth = s * 0.03; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(cx - s * 0.05, cy - s * 0.02); ctx.lineTo(cx, cy - s * 0.09); ctx.lineTo(cx + s * 0.05, cy - s * 0.02); ctx.stroke();
  },
  video(cx, cy, s) {
    ctx.fillStyle = '#fff'; rr(cx - s * 0.2, cy - s * 0.12, s * 0.26, s * 0.24, 3); ctx.fill();
    ctx.beginPath(); ctx.moveTo(cx + s * 0.08, cy); ctx.lineTo(cx + s * 0.22, cy - s * 0.1); ctx.lineTo(cx + s * 0.22, cy + s * 0.1); ctx.fill();
  },
  spark(cx, cy, r, color = '#ffd36b') {
    ctx.fillStyle = color; ctx.beginPath();
    for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, q = i % 2 ? r * 0.38 : r; ctx.lineTo(cx + Math.cos(a - Math.PI / 2) * q, cy + Math.sin(a - Math.PI / 2) * q); }
    ctx.closePath(); ctx.fill();
  },
};

// Wick — the original candle-flame mascot.
function drawWick(cx, cy, s, t) {
  const sway = Math.sin(t * 3) * s * 0.06;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, s * 1.1);
  glow.addColorStop(0, 'rgba(255,170,60,0.35)'); glow.addColorStop(1, 'rgba(255,120,40,0)');
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(cx, cy, s * 1.1, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  const g = ctx.createRadialGradient(cx, cy + s * 0.15, s * 0.05, cx, cy, s * 0.75);
  g.addColorStop(0, '#fffbe0'); g.addColorStop(0.45, '#ffcc4a'); g.addColorStop(1, '#ff6b2c');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(cx + sway, cy - s * 0.8);
  ctx.bezierCurveTo(cx + s * 0.25 + sway, cy - s * 0.45, cx + s * 0.55, cy - s * 0.1, cx + s * 0.5, cy + s * 0.22);
  ctx.arc(cx, cy + s * 0.22, s * 0.5, 0, Math.PI);
  ctx.bezierCurveTo(cx - s * 0.55, cy - s * 0.1, cx - s * 0.25 + sway, cy - s * 0.45, cx + sway, cy - s * 0.8);
  ctx.fill();
  const blink = (t % 3.4) > 3.25 ? 0.15 : 1;
  ctx.fillStyle = '#2b1440';
  for (const ex of [-0.17, 0.17]) { ctx.beginPath(); ctx.ellipse(cx + ex * s, cy + s * 0.15, s * 0.07, s * 0.11 * blink, 0, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = '#fff';
  for (const ex of [-0.15, 0.19]) { ctx.beginPath(); ctx.arc(cx + ex * s, cy + s * 0.11, s * 0.025 * blink, 0, Math.PI * 2); ctx.fill(); }
  ctx.strokeStyle = '#2b1440'; ctx.lineWidth = s * 0.04; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(cx, cy + s * 0.3, s * 0.08, 0.2, Math.PI - 0.2); ctx.stroke();
}

// ---------- layout ----------
function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  W = canvas.clientWidth || window.innerWidth; H = canvas.clientHeight || window.innerHeight;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
  slabCache.clear();
  layout();
  if (S.screen === 'levels') showBanner();
}
function layout() {
  const top = Math.round(Math.min(72, Math.max(54, H * 0.095)));
  S.L = { top };
  if (S.lvl) {
    const pad = Math.max(10, Math.min(W, H) * 0.03);
    const bottom = Math.max(54, H * 0.1);
    const aw = W - pad * 2, ah = H - top - 40 - pad - bottom;
    const ts = Math.max(20, Math.floor(Math.min(aw / (S.lvl.w + 0.3), ah / (S.lvl.h + 0.3), 108)));
    Object.assign(S.L, { ts, bx: Math.round((W - ts * S.lvl.w) / 2), by: Math.round(top + 40 + ts * 0.15 + (ah - ts * (S.lvl.h + 0.3)) / 2), bottom });
  }
}

// ---------- game flow ----------
function startLevel(n) {
  hideBanner();
  if (n === 'daily') { S.lvl = getDaily(today()); S.isDaily = true; S.levelNum = 0; }
  else { S.lvl = getLevel(n); S.isDaily = false; S.levelNum = n; }
  Object.assign(S, { moves: 0, hints: 0, solved: false, winT: 0, levelTime: 0, result: null, screen: 'play', tapped: false, tutFade: 1, starSnd0: false, starSnd1: false, starSnd2: false, introT: 0 });
  S.pop.clear(); S.rings = []; S.floats = []; S.confetti = [];
  S.anim.clear(); S.particles = []; S.risers = [];
  S.ev = evaluate(S.lvl);
  S.prevOk = new Set(S.ev.lanterns.filter((l) => l.ok).map((l) => l.c));
  layout();
  SDK.context({ level: S.isDaily ? 'daily-' + today() : n });
  SDK.gameplayStart();
}
function restart() {
  if (S.solved) return;
  resetLevel(S.lvl);
  S.moves = 0; S.hints = 0;
  S.lvl.cells.forEach((c, i) => { if (c && c.k === 'tile') S.anim.set(i, { a: -Math.PI * 2 }); });
  afterChange(true);
}
function openLevels() {
  SDK.gameplayStop(); SDK.clearContext();
  S.screen = 'levels';
  S.page = worldOf(Math.min(save.unlocked, LEVEL_COUNT));
  showBanner();
}
function showBanner() {
  if (!CONFIG.ADS) return;
  const big = W >= 760 && H >= 600;
  bannerEl.style.width = (big ? 728 : 320) + 'px';
  bannerEl.style.height = (big ? 90 : 50) + 'px';
  bannerEl.style.display = 'block';
  SDK.banner('banner');
}
function hideBanner() { if (bannerEl.style.display !== 'none') { bannerEl.style.display = 'none'; SDK.clearBanners(); } }

function twinMembers(t) {
  const out = [];
  S.lvl.cells.forEach((c, i) => { if (c && c.k === 'tile' && c.twin === t.twin) out.push(i); });
  return out;
}
function tapTile(c, dir) {
  const t = S.lvl.cells[c];
  if (!t || t.k !== 'tile' || t.hinted) return;
  if ((t.m & 15) === 15 && t.twin < 0) return; // cross-junction: rotation does nothing
  const members = t.twin >= 0 ? twinMembers(t) : [c];
  for (const i of members) {
    const m = S.lvl.cells[i];
    m.r = (m.r + dir + 4) & 3;
    const prev = S.anim.get(i);
    S.anim.set(i, { a: (prev ? prev.a : 0) - dir * (Math.PI / 2) });
    S.pop.set(i, S.t);
  }
  ring(c, 0, 0.35);
  S.moves++; S.tapped = true;
  Audio.tap(c);
  afterChange();
}
function afterChange(silent) {
  S.ev = evaluate(S.lvl);
  const okNow = new Set(S.ev.lanterns.filter((l) => l.ok).map((l) => l.c));
  let k = 0;
  for (const c of okNow) if (!S.prevOk.has(c)) {
    if (!silent) Audio.bell(k++);
    burst(c, S.lvl.cells[c].need); ring(c, S.lvl.cells[c].need, 0.6);
    const combo = S.t - (S.lastLit || -9) < 2.5 ? (S.combo || 1) + 1 : 1;
    S.combo = combo; S.lastLit = S.t;
    floatText(c, combo > 1 ? `Combo x${combo}!` : ['Lit!', 'Glow!', 'Bright!', 'Nice!'][Math.floor(Math.random() * 4)], S.lvl.cells[c].need);
  }
  S.prevOk = okNow;
  if (S.ev.solved && !S.solved) onSolved(false);
}
function cellCenter(c) {
  const { ts, bx, by } = S.L, w = S.lvl.w;
  return [bx + (c % w + 0.5) * ts, by + (Math.floor(c / w) + 0.5) * ts];
}
function ring(c, bits, life) { const [x, y] = cellCenter(c); S.rings.push({ x, y, bits, t: 0, life }); }
function floatText(c, msg, bits) { const [x, y] = cellCenter(c); S.floats.push({ x, y, msg, bits, t: 0 }); }
function confetti() {
  const cols = ['#ff5f7e', '#ffd45e', '#5ee6a8', '#5fb8ff', '#c77dff', '#ff9f43'];
  for (let i = 0; i < 140; i++) S.confetti.push({ x: Math.random() * W, y: -20 - Math.random() * H * 0.5, vx: (Math.random() - 0.5) * 80, vy: 80 + Math.random() * 140,
    r: Math.random() * 6, vr: (Math.random() - 0.5) * 12, w: 5 + Math.random() * 6, h: 8 + Math.random() * 8, c: cols[i % cols.length], t: 0 });
}
function burst(c, bits) {
  const { ts, bx, by } = S.L, w = S.lvl.w;
  const x = bx + (c % w + 0.5) * ts, y = by + (Math.floor(c / w) + 0.5) * ts;
  for (let i = 0; i < 26; i++) {
    const a = Math.random() * Math.PI * 2, v = 60 + Math.random() * 160;
    S.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30, life: 0.6 + Math.random() * 0.5, t: 0, bits });
  }
}

function onSolved(skipped) {
  S.solved = true; S.winT = 0;
  SDK.gameplayStop();
  if (!skipped) Audio.win();
  const par = S.lvl.par;
  let stars = skipped ? 0 : S.moves <= par ? 3 : S.moves <= Math.ceil(par * 1.5) + 2 ? 2 : 1;
  if (S.hints > 0) stars = Math.min(stars, 2);
  let sparks = 0, streak = 0;
  if (S.isDaily) {
    if (save.daily.done !== today()) {
      save.daily.streak = save.daily.done === yesterday() ? save.daily.streak + 1 : 1;
      save.daily.done = today();
      sparks = 5; save.released += S.lvl.lanternCount;
      SDK.happytime();
    }
    streak = save.daily.streak;
  } else {
    const n = S.levelNum, prev = save.stars[n];
    if (prev === undefined) save.released += S.lvl.lanternCount;
    if (stars > (prev || 0)) sparks = stars - (prev || 0);
    if (prev === undefined || stars > prev) save.stars[n] = stars;
    if (!skipped) save.best[n] = Math.min(save.best[n] || 999, S.moves);
    const firstClear = prev === undefined;
    save.unlocked = Math.max(save.unlocked, Math.min(LEVEL_COUNT + 1, n + 1));
    if (firstClear && n % WORLD_SIZE === 0) SDK.happytime();
    SDK.completion((clearedCount() / LEVEL_COUNT) * 100);
  }
  save.sparks += sparks;
  persist();
  S.result = { stars, sparks, streak, skipped };
  if (!skipped) confetti();
  // release this level's lanterns into the sky
  const { ts, bx, by } = S.L, w = S.lvl.w;
  S.ev.lanterns.forEach((l, i) => {
    S.risers.push({ x: bx + (l.c % w + 0.5) * ts, y: by + (Math.floor(l.c / w) + 0.5) * ts, bits: S.lvl.cells[l.c].need, delay: 0.45 + i * 0.12, t: 0, s: ts, p: Math.random() * 6 });
  });
}

async function runAd(type) {
  S.busy = true;
  const wasPlaying = SDK.playing;
  SDK.gameplayStop(); // pause during the ad
  const ok = await SDK.ad(type, { start: () => Audio.setMute('ad', true), end: () => Audio.setMute('ad', false) });
  S.busy = false;
  if (wasPlaying && S.screen === 'play' && !S.solved) SDK.gameplayStart();
  return ok;
}
async function goNext() {
  if (S.busy) return;
  const next = S.levelNum + 1;
  if (CONFIG.ADS && !S.isDaily && S.levelNum >= CONFIG.FIRST_MIDGAME_LEVEL) await runAd('midgame');
  if (S.isDaily || next > LEVEL_COUNT) openLevels(); else startLevel(next);
}
function hintTarget() {
  const cand = [];
  S.lvl.cells.forEach((t, i) => { if (t && t.k === 'tile' && t.sol && !t.hinted && curMask(t) !== t.m) cand.push(i); });
  return cand.length ? cand[Math.floor(Math.random() * cand.length)] : -1;
}
function applyHint(c) {
  const t = S.lvl.cells[c];
  const members = t.twin >= 0 ? twinMembers(t) : [c];
  for (const i of members) {
    const m = S.lvl.cells[i];
    let k = 0; while (rotMask(m.m, m.r + k) !== m.m && k < 4) k++;
    m.r = 0; m.hinted = true;
    S.anim.set(i, { a: -k * (Math.PI / 2) });
  }
  S.hints++;
  Audio.hint();
  afterChange();
}
async function useHint() {
  if (S.solved || S.busy) return;
  const c = hintTarget();
  if (c < 0) { toast('All tiles are in place — check the lantern colours!'); return; }
  if (save.sparks >= CONFIG.HINT_COST) { save.sparks -= CONFIG.HINT_COST; persist(); applyHint(c); return; }
  if (CONFIG.ADS) {
    const ok = await runAd('rewarded');
    if (ok) applyHint(c); else toast('No video available right now. Try again later.');
    return;
  }
  toast(`You need ${CONFIG.HINT_COST} sparks. Earn them by finishing levels!`);
}
async function skipLevel() {
  if (S.solved || S.busy) return;
  const ok = await runAd('rewarded');
  if (ok) onSolved(true); else toast('No video available right now. Try again later.');
}
function toggleSound() {
  save.muted = !save.muted; Audio.setMute('user', save.muted); persist();
}

// ---------- update ----------
function update(dt) {
  S.t += dt;
  const sp = (Math.PI / 2) / 0.11;
  for (const [i, a] of S.anim) {
    const step = sp * dt * (1 + Math.abs(a.a) / Math.PI);
    if (Math.abs(a.a) <= step) S.anim.delete(i); else a.a -= Math.sign(a.a) * step;
  }
  if (S.screen === 'play') {
    if (!S.solved && !S.busy) S.levelTime += dt;
    if (S.solved) S.winT += dt;
  }
  for (const p of S.particles) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 120 * dt; p.vx *= 0.98; }
  S.particles = S.particles.filter((p) => p.t < p.life);
  for (const r of S.risers) r.t += dt;
  S.introT += dt;
  for (const r of S.rings) r.t += dt; S.rings = S.rings.filter((r) => r.t < r.life);
  for (const f of S.floats) f.t += dt; S.floats = S.floats.filter((f) => f.t < 1.1);
  for (const q of S.confetti) { q.t += dt; q.x += (q.vx + Math.sin(q.t * 3 + q.r) * 40) * dt; q.y += q.vy * dt; q.r += q.vr * dt; }
  S.confetti = S.confetti.filter((q) => q.y < H + 30);
  if (S.toast) { S.toast.t += dt; if (S.toast.t > 2.8) S.toast = null; }
}

// ---------- drawing: background ----------
// Static scenery is painted once into an offscreen canvas (re-made on resize / world change).
let bgCache = null, bgKey = '';
function sceneLayer(hue) {
  const key = `${W}x${H}:${hue}:${DPR}`;
  if (bgKey === key && bgCache) return bgCache;
  const c = document.createElement('canvas');
  c.width = Math.ceil(W * DPR); c.height = Math.ceil(H * DPR);
  const g2 = c.getContext('2d');
  g2.setTransform(DPR, 0, 0, DPR, 0, 0);
  const sky = g2.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, `hsl(${hue},55%,13%)`); sky.addColorStop(0.45, `hsl(${hue + 25},50%,27%)`); sky.addColorStop(0.78, `hsl(${hue + 70},60%,52%)`); sky.addColorStop(1, `hsl(${hue + 95},70%,62%)`);
  g2.fillStyle = sky; g2.fillRect(0, 0, W, H);
  // soft nebula clouds
  const r0 = mulberry(hue * 31 + 7);
  for (let i = 0; i < 7; i++) {
    const x = r0() * W, y = r0() * H * 0.6, rad = (0.25 + r0() * 0.35) * Math.max(W, H);
    const ng = g2.createRadialGradient(x, y, 0, x, y, rad);
    const hh = hue + (r0() - 0.5) * 80;
    ng.addColorStop(0, `hsla(${hh},70%,45%,0.10)`); ng.addColorStop(1, `hsla(${hh},70%,45%,0)`);
    g2.fillStyle = ng; g2.fillRect(0, 0, W, H);
  }
  // moon
  const mx = W * 0.82, my = H * 0.13, mr = Math.max(18, Math.min(W, H) * 0.045);
  const halo = g2.createRadialGradient(mx, my, mr * 0.8, mx, my, mr * 6);
  halo.addColorStop(0, 'rgba(255,244,214,0.22)'); halo.addColorStop(1, 'rgba(255,244,214,0)');
  g2.fillStyle = halo; g2.beginPath(); g2.arc(mx, my, mr * 6, 0, Math.PI * 2); g2.fill();
  const mg = g2.createRadialGradient(mx - mr * 0.3, my - mr * 0.3, mr * 0.1, mx, my, mr);
  mg.addColorStop(0, '#fffaf0'); mg.addColorStop(1, '#e9dcc0');
  g2.fillStyle = mg; g2.beginPath(); g2.arc(mx, my, mr, 0, Math.PI * 2); g2.fill();
  g2.fillStyle = 'rgba(180,165,140,0.25)';
  for (const [dx, dy, rr2] of [[-0.3, -0.2, 0.18], [0.25, 0.15, 0.22], [-0.05, 0.4, 0.12]]) { g2.beginPath(); g2.arc(mx + dx * mr, my + dy * mr, rr2 * mr, 0, Math.PI * 2); g2.fill(); }
  // distant mountains
  g2.fillStyle = `hsl(${hue + 30},35%,30%)`;
  g2.beginPath(); g2.moveTo(0, H);
  for (let x = 0; x <= W + 40; x += 40) g2.lineTo(x, H * 0.7 - Math.abs(Math.sin(x * 0.004 + hue)) * H * 0.12 - Math.sin(x * 0.011) * H * 0.02);
  g2.lineTo(W, H); g2.fill();
  // mist band
  const mist = g2.createLinearGradient(0, H * 0.62, 0, H * 0.82);
  mist.addColorStop(0, `hsla(${hue},40%,60%,0)`); mist.addColorStop(0.5, `hsla(${hue},40%,60%,0.08)`); mist.addColorStop(1, `hsla(${hue},40%,60%,0)`);
  g2.fillStyle = mist; g2.fillRect(0, H * 0.62, W, H * 0.2);
  // hills with tree silhouettes
  const hill = (k, light, trees) => {
    g2.fillStyle = `hsl(${hue + 10},40%,${light}%)`;
    const yAt = (x) => H * k + Math.sin(x * 0.006 + k * 9) * H * 0.03 + Math.sin(x * 0.017) * H * 0.012;
    g2.beginPath(); g2.moveTo(0, H);
    for (let x = 0; x <= W + 20; x += 20) g2.lineTo(x, yAt(x));
    g2.lineTo(W, H); g2.fill();
    const rt = mulberry(Math.round(k * 1000) + hue);
    for (let i = 0; i < trees; i++) {
      const x = rt() * W, base = yAt(x) + 4, th = (0.04 + rt() * 0.05) * H, tw = th * 0.35;
      g2.beginPath(); g2.moveTo(x, base - th);
      g2.lineTo(x + tw, base); g2.lineTo(x - tw, base); g2.closePath(); g2.fill();
      g2.beginPath(); g2.moveTo(x, base - th * 1.25); g2.lineTo(x + tw * 0.7, base - th * 0.45); g2.lineTo(x - tw * 0.7, base - th * 0.45); g2.closePath(); g2.fill();
    }
  };
  hill(0.78, 18, Math.round(W / 70));
  hill(0.87, 11, Math.round(W / 50));
  bgCache = c; bgKey = key;
  return c;
}
let vigCache = null, vigKey = '';
function vignette() {
  const key = `${W}x${H}:${DPR}`;
  if (vigKey !== key) {
    const c = document.createElement('canvas');
    c.width = Math.ceil(W * DPR); c.height = Math.ceil(H * DPR);
    const g2 = c.getContext('2d'); g2.setTransform(DPR, 0, 0, DPR, 0, 0);
    const v = g2.createRadialGradient(W / 2, H * 0.48, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.78);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(20,0,40,0.35)');
    g2.fillStyle = v; g2.fillRect(0, 0, W, H);
    vigCache = c; vigKey = key;
  }
  ctx.drawImage(vigCache, 0, 0, W, H);
}
function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function drawBg() {
  const hue = S.screen === 'play' && !S.isDaily ? WORLDS[worldOf(S.levelNum)][1] : 240;
  ctx.drawImage(sceneLayer(hue), 0, 0, W, H);
  for (const s of STARS) {
    const tw = 0.5 + 0.5 * Math.sin(S.t * 1.3 + s.p);
    ctx.globalAlpha = 0.3 + 0.7 * tw;
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(s.x * W, s.y * H, s.r, 0, Math.PI * 2); ctx.fill();
    if (s.r > 1.45 && tw > 0.8) { ctx.fillRect(s.x * W - s.r * 3, s.y * H - 0.4, s.r * 6, 0.8); ctx.fillRect(s.x * W - 0.4, s.y * H - s.r * 3, 0.8, s.r * 6); }
  }
  ctx.globalAlpha = 1;
  // lanterns the player has released drift across the sky
  const n = Math.min(save.released, SKY.length);
  ctx.save();
  for (let i = 0; i < n; i++) {
    const L = SKY[i], ph = (L.p + S.t * L.s) % 1;
    const x = (L.x + Math.sin(S.t * 0.2 + i) * 0.02) * W, y = H * (0.85 - ph * 0.95), sz = 5 * L.z * Math.max(1, Math.min(W, H) / 600);
    ctx.globalAlpha = Math.min(1, ph * 6) * Math.min(1, (1 - ph) * 4) * 0.85;
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(glowSprite(L.c), x - sz * 3, y - sz * 3, sz * 6, sz * 6);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = rgba(L.c, 0.95); rr(x - sz * 0.6, y - sz * 0.8, sz * 1.2, sz * 1.6, sz * 0.45); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,240,0.8)'; rr(x - sz * 0.25, y - sz * 0.3, sz * 0.5, sz * 0.7, sz * 0.25); ctx.fill();
  }
  ctx.restore(); ctx.globalAlpha = 1;
  // fireflies
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const f of FLIES) {
    const x = (f.x + Math.sin(S.t * 0.3 * f.s + f.p) * 0.05) * W, y = (f.y + Math.cos(S.t * 0.4 * f.s + f.p) * 0.04) * H;
    const a = 0.3 + 0.7 * Math.max(0, Math.sin(S.t * 2 * f.s + f.p));
    ctx.globalAlpha = a;
    ctx.drawImage(glowSprite(8), x - 9, y - 9, 18, 18);
    ctx.fillStyle = 'rgba(245,255,190,0.95)'; ctx.beginPath(); ctx.arc(x, y, 1.5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore(); ctx.globalAlpha = 1;
}

// Cached radial glow sprites per colour (8 = firefly green-yellow).
const glowCache = new Map();
function glowSprite(bits) {
  if (glowCache.has(bits)) return glowCache.get(bits);
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g2 = c.getContext('2d');
  const col = bits === 8 ? [215, 255, 140] : COL[bits] || [255, 255, 255];
  const gr = g2.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, `rgba(${col},0.55)`); gr.addColorStop(0.35, `rgba(${col},0.22)`); gr.addColorStop(1, `rgba(${col},0)`);
  g2.fillStyle = gr; g2.fillRect(0, 0, 128, 128);
  glowCache.set(bits, c);
  return c;
}

// ---------- drawing: board ----------
function pipe(mask, s, bits, lit) {
  // mask relative to current transform centred at the tile
  const len = s * 0.5;
  ctx.beginPath();
  for (let d = 0; d < 4; d++) if (mask & (1 << d)) { ctx.moveTo(0, 0); ctx.lineTo(DX[d] * len, DY[d] * len); }
  ctx.lineCap = 'butt';
  ctx.strokeStyle = '#23205a'; ctx.lineWidth = s * 0.24; ctx.stroke();
  if (lit && bits) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = rgba(bits, 0.22); ctx.lineWidth = s * 0.34; ctx.stroke();
    ctx.strokeStyle = rgba(bits, 0.95); ctx.lineWidth = s * 0.11; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = s * 0.035; ctx.stroke();
    // flowing light pulses
    ctx.setLineDash([s * 0.07, s * 0.2]); ctx.lineDashOffset = -S.t * s * 0.9;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = s * 0.06; ctx.lineCap = 'round'; ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  } else {
    ctx.strokeStyle = '#8f94d8'; ctx.lineWidth = s * 0.1; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = s * 0.03; ctx.stroke();
  }
  // hub
  ctx.beginPath(); ctx.arc(0, 0, s * 0.12, 0, Math.PI * 2);
  ctx.fillStyle = '#23205a'; ctx.fill();
  ctx.beginPath(); ctx.arc(0, 0, s * 0.075, 0, Math.PI * 2);
  ctx.fillStyle = lit && bits ? '#fff' : '#a3a8e6'; ctx.fill();
}
const slabCache = new Map();
function slabSprite(s, kind) {
  const key = `${kind}:${s}:${DPR}`;
  if (slabCache.has(key)) return slabCache.get(key);
  if (slabCache.size > 60) slabCache.clear();
  const px = Math.ceil(s * DPR);
  const c = document.createElement('canvas'); c.width = c.height = px;
  const g = c.getContext('2d'); g.scale(DPR, DPR);
  const P = {
    tile: ['#6a6fc2', '#4f54a6', '#3a3e86', 'rgba(255,255,255,0.55)'],
    term: ['#53448f', '#40337a', '#2e2463', 'rgba(255,230,255,0.45)'],
  }[kind];
  const inset = s * 0.045, sz = s * 0.91, rad = s * 0.17;
  const path = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  // drop shadow
  path(inset, inset + s * 0.05, sz, sz, rad); g.fillStyle = 'rgba(20,8,50,0.55)'; g.fill();
  // body
  const bg = g.createLinearGradient(0, inset, 0, inset + sz);
  bg.addColorStop(0, P[0]); bg.addColorStop(0.5, P[1]); bg.addColorStop(1, P[2]);
  path(inset, inset, sz, sz, rad); g.fillStyle = bg; g.fill();
  // speckle texture
  g.save(); g.clip();
  const r = mulberry(Math.round(s) * 13 + kind.length);
  for (let i = 0; i < s * 0.9; i++) {
    g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.07)';
    g.fillRect(inset + r() * sz, inset + r() * sz, 1 + r() * 1.5, 1 + r() * 1.5);
  }
  // top gloss
  const gl = g.createLinearGradient(0, inset, 0, inset + sz * 0.5);
  gl.addColorStop(0, 'rgba(255,255,255,0.10)'); gl.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gl; g.fillRect(inset, inset, sz, sz * 0.5);
  g.restore();
  // bevel: light top edge, dark bottom edge
  path(inset + 1, inset + 1, sz - 2, sz - 2, rad);
  const be = g.createLinearGradient(0, inset, 0, inset + sz);
  be.addColorStop(0, P[3]); be.addColorStop(0.45, 'rgba(255,255,255,0.03)'); be.addColorStop(1, 'rgba(0,0,0,0.5)');
  g.strokeStyle = be; g.lineWidth = Math.max(1.2, s * 0.028); g.stroke();
  slabCache.set(key, c);
  return c;
}
function slab(x, y, s, kind, ring, bits) {
  ctx.drawImage(slabSprite(s, kind), x, y, s, s);
  if (bits) { // coloured light spilling onto the stone
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.5;
    ctx.drawImage(glowSprite(bits), x - s * 0.1, y - s * 0.1, s * 1.2, s * 1.2);
    ctx.restore();
  }
  if (ring) {
    rr(x + s * 0.06, y + s * 0.06, s * 0.88, s * 0.88, s * 0.16);
    ctx.strokeStyle = ring; ctx.lineWidth = Math.max(1.5, s * 0.03); ctx.stroke();
  }
}
function drawBoard() {
  const { ts: s, bx, by } = S.L, { w, h, cells } = S.lvl, ev = S.ev;
  const fx = bx - s * 0.14, fy = by - s * 0.14, fw = w * s + s * 0.28, fh = h * s + s * 0.28;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 10;
  rr(fx, fy, fw, fh, s * 0.32); ctx.fillStyle = 'rgba(30,20,80,0.55)'; ctx.fill();
  ctx.restore();
  const fg = ctx.createLinearGradient(fx, fy, fx + fw, fy + fh);
  fg.addColorStop(0, 'rgba(255,214,140,0.55)'); fg.addColorStop(0.5, 'rgba(255,214,140,0.12)'); fg.addColorStop(1, 'rgba(255,214,140,0.45)');
  rr(fx, fy, fw, fh, s * 0.32); ctx.strokeStyle = fg; ctx.lineWidth = 2; ctx.stroke();
  rr(fx + 5, fy + 5, fw - 10, fh - 10, s * 0.28); ctx.strokeStyle = 'rgba(255,255,255,0.05)'; ctx.lineWidth = 1; ctx.stroke();
  for (let c = 0; c < w * h; c++) {
    const t = cells[c];
    const x = bx + (c % w) * s, y = by + Math.floor(c / w) * s, cx = x + s / 2, cy = y + s / 2;
    if (!t) {
      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      ctx.beginPath(); ctx.arc(cx, cy, s * 0.06, 0, Math.PI * 2); ctx.fill();
      continue;
    }
    const col = c % w, row = Math.floor(c / w);
    const ik = Math.max(0, Math.min(1, (S.introT - (col + row) * 0.035) / 0.38));
    const back = ik === 1 ? 1 : 1 + 2.2 * Math.pow(ik - 1, 3) + 1.2 * Math.pow(ik - 1, 2);
    const pt = S.pop.has(c) ? S.t - S.pop.get(c) : 9;
    const sc = back * (pt < 0.25 ? 1 + 0.1 * Math.sin((pt / 0.25) * Math.PI) : 1);
    if (ik <= 0) continue;
    ctx.save(); ctx.globalAlpha = Math.min(1, ik * 2);
    ctx.translate(cx, cy); ctx.scale(sc, sc); ctx.translate(-cx, -cy);
    if (t.k === 'tile') {
      const a = S.anim.get(c);
      slab(x, y, s, 'tile', t.hinted ? 'rgba(255,214,120,0.8)' : null, ev.color[c * 2]);
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(a ? a.a : 0);
      const bits = ev.color[c * 2];
      pipe(curMask(t), s, bits, true);
      ctx.restore();
      if (t.twin >= 0) twinGlyph(x + s * 0.21, y + s * 0.21, s * 0.11, t.twin);
      if (t.hinted) { ctx.fillStyle = 'rgba(255,214,120,0.9)'; ctx.beginPath(); ctx.arc(x + s * 0.8, y + s * 0.2, s * 0.045, 0, Math.PI * 2); ctx.fill(); }
    } else if (t.k === 'bridge') {
      slab(x, y, s, 'tile', null, ev.color[c * 2] | ev.color[c * 2 + 1]);
      ctx.save(); ctx.translate(cx, cy);
      bridgeBeam(0, s, ev.color[c * 2]);
      // raised plank: the vertical beam passes over the horizontal one
      ctx.fillStyle = 'rgba(0,0,0,0.45)'; rr(-s * 0.2, -s * 0.46, s * 0.4, s * 0.92, s * 0.08); ctx.fill();
      const pg = ctx.createLinearGradient(-s * 0.18, 0, s * 0.18, 0);
      pg.addColorStop(0, '#7b80cf'); pg.addColorStop(0.5, '#9aa0ea'); pg.addColorStop(1, '#7b80cf');
      ctx.fillStyle = pg; rr(-s * 0.17, -s * 0.46, s * 0.34, s * 0.92, s * 0.07); ctx.fill();
      bridgeBeam(1, s, ev.color[c * 2 + 1]);
      ctx.restore();
    } else if (t.k === 'src') {
      slab(x, y, s, 'term', rgba(t.color, 0.4), 0);
      ctx.save(); ctx.translate(cx, cy);
      pipe(t.m, s, t.color, true);
      const pulse = 1 + Math.sin(S.t * 3 + c) * 0.06;
      ctx.globalCompositeOperation = 'lighter';
      const gl = ctx.createRadialGradient(0, 0, 0, 0, 0, s * 0.55);
      gl.addColorStop(0, rgba(t.color, 0.55)); gl.addColorStop(1, rgba(t.color, 0));
      ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(0, 0, s * 0.55, 0, Math.PI * 2); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      const r = s * 0.24 * pulse;
      const cg = ctx.createLinearGradient(0, -r, 0, r);
      cg.addColorStop(0, '#fff'); cg.addColorStop(0.4, rgba(t.color, 1)); cg.addColorStop(1, rgba(t.color, 0.7));
      ctx.fillStyle = cg;
      ctx.beginPath(); ctx.moveTo(0, -r); ctx.lineTo(r * 0.7, -r * 0.1); ctx.lineTo(0, r); ctx.lineTo(-r * 0.7, -r * 0.1); ctx.closePath(); ctx.fill();
      // facets
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath(); ctx.moveTo(0, -r); ctx.lineTo(-r * 0.7, -r * 0.1); ctx.lineTo(0, r * 0.05); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,30,0.25)';
      ctx.beginPath(); ctx.moveTo(0, r * 0.05); ctx.lineTo(r * 0.7, -r * 0.1); ctx.lineTo(0, r); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = s * 0.018;
      ctx.beginPath(); ctx.moveTo(0, -r); ctx.lineTo(r * 0.7, -r * 0.1); ctx.lineTo(0, r); ctx.lineTo(-r * 0.7, -r * 0.1); ctx.closePath(); ctx.stroke();
      // sparkle
      const sp = (S.t * 0.8 + c * 0.37) % 2.2;
      if (sp < 0.6) {
        const k = Math.sin((sp / 0.6) * Math.PI), q = s * 0.18 * k;
        ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = 'rgba(255,255,255,0.95)';
        const sx = -r * 0.25, sy = -r * 0.45;
        ctx.beginPath(); ctx.moveTo(sx, sy - q); ctx.lineTo(sx + q * 0.15, sy); ctx.lineTo(sx, sy + q); ctx.lineTo(sx - q * 0.15, sy); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(sx - q, sy); ctx.lineTo(sx, sy + q * 0.15); ctx.lineTo(sx + q, sy); ctx.lineTo(sx, sy - q * 0.15); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    } else if (t.k === 'lan') {
      drawLantern(c, t, x, y, s);
    }
    ctx.restore();
  }
}
function bridgeBeam(vertical, s, bits) {
  ctx.save(); if (vertical) ctx.rotate(Math.PI / 2);
  ctx.beginPath(); ctx.moveTo(-s * 0.5, 0); ctx.lineTo(s * 0.5, 0); ctx.lineCap = 'butt';
  ctx.strokeStyle = '#23205a'; ctx.lineWidth = s * 0.2; ctx.stroke();
  if (bits) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = rgba(bits, 0.22); ctx.lineWidth = s * 0.3; ctx.stroke();
    ctx.strokeStyle = rgba(bits, 0.95); ctx.lineWidth = s * 0.1; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = s * 0.03; ctx.stroke();
  } else { ctx.strokeStyle = '#8f94d8'; ctx.lineWidth = s * 0.09; ctx.stroke(); }
  ctx.restore();
}
function chevron(cx, cy, s, dir) {
  ctx.strokeStyle = '#fff'; ctx.lineWidth = s * 0.1; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(cx - dir * s * 0.1, cy - s * 0.2); ctx.lineTo(cx + dir * s * 0.1, cy); ctx.lineTo(cx - dir * s * 0.1, cy + s * 0.2); ctx.stroke();
}
function twinGlyph(x, y, r, id) {
  ctx.strokeStyle = 'rgba(10,10,30,0.9)'; ctx.lineWidth = r * 0.45;
  ctx.fillStyle = TWIN_COL[id % 4];
  ctx.beginPath();
  if (id % 4 === 0) { ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); }
  else if (id % 4 === 1) ctx.arc(x, y, r * 0.85, 0, Math.PI * 2);
  else if (id % 4 === 2) { ctx.moveTo(x, y - r); ctx.lineTo(x + r, y + r * 0.8); ctx.lineTo(x - r, y + r * 0.8); }
  else ctx.rect(x - r * 0.75, y - r * 0.75, r * 1.5, r * 1.5);
  ctx.closePath(); ctx.stroke(); ctx.fill();
}
function drawLantern(c, t, x, y, s) {
  const lit = S.ev.color[c * 2], ok = lit === t.need;
  slab(x, y, s, 'term', ok ? rgba(t.need, 0.7) : null, 0);
  const cx = x + s / 2, cy = y + s / 2;
  ctx.save(); ctx.translate(cx, cy);
  pipe(t.m, s, lit, true);
  ctx.restore();
  const rise = S.solved ? riserOffset(c) : 0;
  if (rise === null) return; // already flown away
  const bob = ok ? Math.sin(S.t * 3 + c) * s * 0.03 : 0;
  const bw = s * 0.46, bh = s * 0.54, ly = cy + bob - rise;
  if (ok) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const gl = ctx.createRadialGradient(cx, ly, 0, cx, ly, s * 0.95);
    gl.addColorStop(0, rgba(t.need, 0.5)); gl.addColorStop(1, rgba(t.need, 0));
    ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(cx, ly, s * 0.95, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  // handle + gold caps
  ctx.strokeStyle = '#b8893c'; ctx.lineWidth = s * 0.025;
  ctx.beginPath(); ctx.arc(cx, ly - bh / 2 - s * 0.05, s * 0.07, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
  const gold = ctx.createLinearGradient(0, ly - bh / 2 - s * 0.06, 0, ly - bh / 2 + s * 0.04);
  gold.addColorStop(0, '#ffe3a0'); gold.addColorStop(0.5, '#c9953f'); gold.addColorStop(1, '#7a5420');
  ctx.fillStyle = gold;
  rr(cx - bw * 0.38, ly - bh / 2 - s * 0.055, bw * 0.76, s * 0.09, s * 0.035); ctx.fill();
  rr(cx - bw * 0.38, ly + bh / 2 - s * 0.035, bw * 0.76, s * 0.09, s * 0.035); ctx.fill();
  rr(cx - bw / 2, ly - bh / 2, bw, bh, s * 0.16);
  if (ok) {
    const bg = ctx.createRadialGradient(cx, ly - bh * 0.1, 0, cx, ly, bh * 0.7);
    bg.addColorStop(0, '#fffef5'); bg.addColorStop(0.5, rgba(t.need, 1)); bg.addColorStop(1, rgba(t.need, 0.75));
    ctx.fillStyle = bg; ctx.fill();
    // little flame inside
    const fl = Math.sin(S.t * 9 + c) * s * 0.01;
    ctx.fillStyle = 'rgba(255,255,245,0.95)';
    ctx.beginPath(); ctx.moveTo(cx + fl, ly - bh * 0.28); ctx.quadraticCurveTo(cx + s * 0.06, ly - bh * 0.05, cx, ly + bh * 0.0);
    ctx.quadraticCurveTo(cx - s * 0.06, ly - bh * 0.05, cx + fl, ly - bh * 0.28); ctx.fill();
  } else if (lit) {
    ctx.fillStyle = rgba(lit, 0.28 + 0.14 * Math.sin(S.t * 18 + c)); ctx.fill();
    ctx.strokeStyle = rgba(t.need, 0.85); ctx.lineWidth = s * 0.035; ctx.stroke();
  } else {
    ctx.fillStyle = '#3b3577'; ctx.fill();
    ctx.strokeStyle = rgba(t.need, 0.85); ctx.lineWidth = s * 0.035; ctx.stroke();
  }
  // ribs
  ctx.strokeStyle = ok ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.06)'; ctx.lineWidth = s * 0.015;
  for (const k of [-0.22, 0.22]) { ctx.beginPath(); ctx.moveTo(cx + bw * k, ly - bh * 0.45); ctx.quadraticCurveTo(cx + bw * k * 1.4, ly, cx + bw * k, ly + bh * 0.45); ctx.stroke(); }
  // ingredient dots: which lights this lantern needs
  const parts = [1, 2, 4].filter((b) => t.need & b);
  const gap = s * 0.12, r = s * 0.048;
  parts.forEach((b, i) => {
    const dx = cx + (i - (parts.length - 1) / 2) * gap, dy = ly + bh * 0.22;
    ctx.beginPath(); ctx.arc(dx, dy, r, 0, Math.PI * 2);
    if (lit & b) { ctx.fillStyle = rgba(b, 1); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.9)'; }
    else { ctx.fillStyle = 'rgba(10,12,28,0.85)'; ctx.fill(); ctx.strokeStyle = rgba(b, 1); }
    ctx.lineWidth = s * 0.018; ctx.stroke();
  });
}
function riserOffset(c) {
  const r = S.risers.find((q) => Math.abs(q.x - (S.L.bx + (c % S.lvl.w + 0.5) * S.L.ts)) < 1 && Math.abs(q.y - (S.L.by + (Math.floor(c / S.lvl.w) + 0.5) * S.L.ts)) < 1);
  if (!r) return 0;
  const tt = Math.max(0, r.t - r.delay);
  const off = tt * tt * 520;
  return off > r.y + 200 ? null : off;
}
function drawParticles() {
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const p of S.particles) {
    const a = 1 - p.t / p.life;
    ctx.fillStyle = rgba(p.bits, a); ctx.beginPath(); ctx.arc(p.x, p.y, 3 * a + 1, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = `rgba(255,255,255,${a})`; ctx.beginPath(); ctx.arc(p.x, p.y, 1.2 * a, 0, Math.PI * 2); ctx.fill();
  }
  for (const r of S.rings) {
    const k = r.t / r.life, rad = S.L.ts * (0.45 + k * 0.7);
    ctx.strokeStyle = r.bits ? rgba(r.bits, 1 - k) : `rgba(255,255,255,${0.7 * (1 - k)})`;
    ctx.lineWidth = 3 * (1 - k) + 1; ctx.beginPath(); ctx.arc(r.x, r.y, rad, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
  for (const f of S.floats) {
    const k = f.t / 1.1, a = Math.min(1, (1 - k) * 3), sc = Math.min(1, f.t * 8) * (1 + 0.2 * Math.max(0, 1 - f.t * 5));
    const px = Math.max(16, S.L.ts * 0.32) * sc, y = f.y - S.L.ts * 0.5 - k * 40;
    ctx.globalAlpha = a; ctx.font = FONT(px); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = px * 0.22; ctx.strokeStyle = 'rgba(40,10,70,0.85)'; ctx.lineJoin = 'round'; ctx.strokeText(f.msg, f.x, y);
    ctx.fillStyle = '#fff'; ctx.fillText(f.msg, f.x, y);
    ctx.fillStyle = rgba(f.bits || 7, 0.55); ctx.fillText(f.msg, f.x, y);
    ctx.globalAlpha = 1;
  }
}
function drawConfetti() {
  for (const q of S.confetti) {
    ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(q.r); ctx.scale(Math.cos(q.t * 6 + q.r), 1);
    ctx.fillStyle = q.c; ctx.fillRect(-q.w / 2, -q.h / 2, q.w, q.h);
    ctx.restore();
  }
}

// ---------- drawing: play HUD ----------
function pill(x, y, w, h, c1, c2) {
  rr(x, y + 2, w, h, h / 2); ctx.fillStyle = 'rgba(20,6,50,0.35)'; ctx.fill();
  const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, c1); g.addColorStop(1, c2);
  rr(x, y, w, h, h / 2); ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 1.2; ctx.stroke();
}
function drawHud() {
  const top = S.L.top, r = Math.round(top * 0.36), m = Math.round(top * 0.14), cy = m + r;
  gem(m + r, cy, r, '#b68cff', '#6b3fd6', openLevels, (x, y, s) => icon.grid(x, y, s), 'grid');
  let rx = W - m - r;
  gem(rx, cy, r, '#ff8fc2', '#d6407e', toggleSound, (x, y, s) => icon.sound(x, y, s, save.muted), 'snd');
  rx -= r * 2 + m;
  gem(rx, cy, r, '#7fd4ff', '#2f7fe0', restart, (x, y, s) => icon.restart(x, y, s), 'rst');
  rx -= r * 2 + m;
  const canPay = save.sparks >= CONFIG.HINT_COST;
  gem(rx, cy, r, '#ffe48a', '#ff9f1c', useHint, (x, y, s) => icon.bulbW(x, y, s), 'hint');
  // cost badge
  const bx2 = rx + r * 0.62, by2 = cy + r * 0.62, br = Math.max(9, r * 0.42);
  ctx.fillStyle = canPay || !CONFIG.ADS ? '#ff5f7e' : '#3fbf6f'; ctx.beginPath(); ctx.arc(bx2, by2, br, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
  if (canPay || !CONFIG.ADS) text(String(CONFIG.HINT_COST), bx2, by2 + 1, br * 1.15, '#fff');
  else icon.video(bx2, by2, br * 1.7);
  // centre title
  const leftEdge = m * 2 + r * 2, rightEdge = rx - r - m, cxm = (leftEdge + rightEdge) / 2, avail = rightEdge - leftEdge;
  const title = S.isDaily ? 'Daily Glow' : `Level ${S.levelNum}`;
  const wname = S.isDaily ? 'New puzzle every day' : WORLDS[worldOf(S.levelNum)][0];
  ctx.save(); ctx.shadowColor = 'rgba(40,0,80,0.6)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2;
  text(title, cxm, top * 0.4, Math.min(top * 0.36, avail / 5), '#fff');
  ctx.restore();
  text(wname, cxm, top * 0.78, Math.min(top * 0.2, avail / 10), '#ffe2b8', 'center', 600);
  // info pills: sparks · moves/target · lanterns lit
  const ph = 24, py = top + 2, fs = 13;
  const lit = S.ev.lanterns.filter((l) => l.ok).length, tot = S.ev.lanterns.length;
  const pw = Math.min(110, (W - m * 4) / 3);
  const xs = [W / 2 - pw * 1.5 - m, W / 2 - pw / 2, W / 2 + pw / 2 + m];
  pill(xs[0], py, pw, ph, 'rgba(255,190,80,0.55)', 'rgba(200,110,20,0.55)');
  icon.spark(xs[0] + 16, py + ph / 2, 7, '#fff3c4'); text(`${save.sparks}`, xs[0] + 28, py + ph / 2 + 1, fs, '#fff', 'left');
  const good = S.moves <= S.lvl.par;
  pill(xs[1], py, pw, ph, good ? 'rgba(120,220,140,0.55)' : 'rgba(150,150,190,0.45)', good ? 'rgba(30,140,80,0.55)' : 'rgba(80,80,120,0.45)');
  text(`${S.moves}`, xs[1] + pw / 2 - 10, py + ph / 2 + 1, fs, '#fff', 'right');
  starPath(xs[1] + pw / 2 + 2, py + ph / 2, 6); ctx.fillStyle = good ? '#ffe066' : '#c9c9e0'; ctx.fill();
  text(`${S.lvl.par}`, xs[1] + pw / 2 + 12, py + ph / 2 + 1, fs, '#fff', 'left');
  pill(xs[2], py, pw, ph, 'rgba(255,120,170,0.55)', 'rgba(170,40,110,0.55)');
  ctx.fillStyle = '#fff'; rr(xs[2] + 11, py + 6, 9, 12, 4); ctx.fill();
  text(`${lit}/${tot}`, xs[2] + 28, py + ph / 2 + 1, fs, '#fff', 'left');
  // lantern progress bar under the pills
  const barW = pw * 3 + m * 2, barX = W / 2 - barW / 2, barY = py + ph + 6;
  rr(barX, barY, barW, 5, 2.5); ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.fill();
  S.barK = (S.barK ?? 0) + ((tot ? lit / tot : 0) - (S.barK ?? 0)) * 0.15;
  if (S.barK > 0.01) { const bg = ctx.createLinearGradient(barX, 0, barX + barW, 0); bg.addColorStop(0, '#ffd45e'); bg.addColorStop(0.5, '#ff7eb6'); bg.addColorStop(1, '#7fd4ff');
    rr(barX, barY, Math.max(5, barW * S.barK), 5, 2.5); ctx.fillStyle = bg; ctx.fill(); }

  // tutorial bubble
  const msg = !S.isDaily && TUTORIAL[S.levelNum];
  if (msg && !S.solved) {
    if (S.levelNum === 1 ? S.tapped : S.levelTime > 9) S.tutFade = Math.max(0, S.tutFade - 0.02);
    if (S.tutFade > 0) drawTutorial(msg);
    if (S.levelNum === 1 && !S.tapped) drawHand();
  }
  // skip (Full Launch only)
  if (CONFIG.ADS && !S.solved && S.levelTime > CONFIG.SKIP_AFTER_SEC && !S.isDaily) {
    const bw = 150, bh = 40, x = W - bw - 14, y = H - bh - 14;
    button(x, y, bw, bh, skipLevel, (cx, cy, s) => { text('Skip level', cx - 12, cy, 15, '#fff', 'center', 700); icon.video(cx + 50, cy, 26); }, { grad: ['#7ee08a', '#2fa65a'] });
  }
  if (S.toast) {
    const a = Math.min(1, (2.8 - S.toast.t) * 3);
    ctx.globalAlpha = a;
    const tw = Math.min(W - 30, 460);
    const lines = wrapText(S.toast.msg, tw - 30, 15);
    const th = 20 + lines.length * 20;
    rr((W - tw) / 2, top + 40, tw, th, 14); ctx.fillStyle = 'rgba(70,30,140,0.95)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1.5; ctx.stroke();
    lines.forEach((l, i) => text(l, W / 2, top + 40 + 20 + i * 20, 15, '#fff', 'center', 600));
    ctx.globalAlpha = 1;
  }
}
function drawTutorial(msg) {
  ctx.globalAlpha = S.tutFade;
  const bw = Math.min(W - 24, 520), px = Math.max(14, Math.min(17, W / 26));
  const lines = wrapText(msg, bw - 86, px);
  const bh = Math.max(56, lines.length * px * 1.35 + 22);
  const x = (W - bw) / 2, y = H - bh - 10;
  const tg = ctx.createLinearGradient(0, y, 0, y + bh); tg.addColorStop(0, 'rgba(110,60,200,0.95)'); tg.addColorStop(1, 'rgba(60,30,130,0.95)');
  rr(x, y, bw, bh, 18); ctx.fillStyle = tg; ctx.fill();
  ctx.strokeStyle = 'rgba(255,220,150,0.8)'; ctx.lineWidth = 2; ctx.stroke();
  drawWick(x + 36, y + bh / 2 + 2, 22, S.t);
  lines.forEach((l, i) => text(l, x + 70, y + bh / 2 + (i - (lines.length - 1) / 2) * px * 1.35, px, '#fff', 'left', 600));
  ctx.globalAlpha = 1;
}
function drawHand() {
  const idx = S.lvl.cells.findIndex((t) => t && t.k === 'tile' && t.sol && curMask(t) !== t.m);
  if (idx < 0) return;
  const { ts, bx, by } = S.L, w = S.lvl.w;
  const x = bx + (idx % w + 0.6) * ts, y = by + (Math.floor(idx / w) + 0.65) * ts + Math.sin(S.t * 5) * ts * 0.06;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = `rgba(255,220,140,${0.5 + 0.4 * Math.sin(S.t * 5)})`; ctx.lineWidth = 3;
  rr(bx + (idx % w) * ts + 3, by + Math.floor(idx / w) * ts + 3, ts - 6, ts - 6, ts * 0.17); ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#1a1d3a'; ctx.lineWidth = 2;
  const k = ts * 0.012;
  ctx.beginPath();
  ctx.moveTo(x, y); ctx.lineTo(x + 6 * k, y + 22 * k); ctx.lineTo(x + 11 * k, y + 17 * k); ctx.lineTo(x + 19 * k, y + 27 * k);
  ctx.lineTo(x + 23 * k, y + 24 * k); ctx.lineTo(x + 15 * k, y + 14 * k); ctx.lineTo(x + 22 * k, y + 11 * k); ctx.closePath();
  ctx.fill(); ctx.stroke();
}

// ---------- drawing: risers + win panel ----------
function drawRisers() {
  ctx.save();
  for (const r of S.risers) {
    const tt = r.t - r.delay;
    if (tt <= 0) continue;
    const y = r.y - tt * tt * 520, x = r.x + Math.sin(tt * 3 + r.p) * r.s * 0.1;
    if (y < -60) continue;
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = rgba(r.bits, 0.3); ctx.beginPath(); ctx.arc(x, y, r.s * 0.5, 0, Math.PI * 2); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = rgba(r.bits, 1); rr(x - r.s * 0.23, y - r.s * 0.27, r.s * 0.46, r.s * 0.54, r.s * 0.16); ctx.fill();
  }
  ctx.restore();
}
function drawWin() {
  const t = S.winT - 1.3;
  if (t < 0) return;
  S.buttons = []; // modal
  const k = Math.min(1, t * 4), ease = 1 - Math.pow(1 - k, 3);
  ctx.fillStyle = `rgba(3,4,14,${0.55 * ease})`; ctx.fillRect(0, 0, W, H);
  const pw = Math.min(380, W - 32), ph = Math.min(330, H - 40);
  const x = (W - pw) / 2, y = (H - ph) / 2 + (1 - ease) * 40;
  ctx.globalAlpha = ease;
  // rotating light rays behind the panel
  ctx.save(); ctx.translate(W / 2, y + 104); ctx.rotate(S.t * 0.4); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 12; i++) { ctx.rotate(Math.PI / 6); ctx.fillStyle = 'rgba(255,220,140,0.07)'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-30, -Math.max(W, H)); ctx.lineTo(30, -Math.max(W, H)); ctx.fill(); }
  ctx.restore();
  const pg = ctx.createLinearGradient(0, y, 0, y + ph); pg.addColorStop(0, '#7b4fe0'); pg.addColorStop(1, '#3d2194');
  rr(x, y + 6, pw, ph, 26); ctx.fillStyle = 'rgba(20,5,50,0.5)'; ctx.fill();
  rr(x, y, pw, ph, 26); ctx.fillStyle = pg; ctx.fill();
  ctx.strokeStyle = '#ffd98a'; ctx.lineWidth = 3; ctx.stroke();
  rr(x + 7, y + 7, pw - 14, ph - 14, 20); ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 1.5; ctx.stroke();
  const res = S.result;
  // ribbon
  const rw = Math.min(pw + 30, W - 10), rh = 46, rx0 = W / 2 - rw / 2, ry0 = y - rh / 2 + 10;
  ctx.fillStyle = '#c0306a';
  ctx.beginPath(); ctx.moveTo(rx0 - 4, ry0 + 10); ctx.lineTo(rx0 + 24, ry0 + 10); ctx.lineTo(rx0 + 24, ry0 + rh + 8); ctx.lineTo(rx0 - 4, ry0 + rh + 8); ctx.lineTo(rx0 + 8, ry0 + rh / 2 + 9); ctx.fill();
  ctx.beginPath(); ctx.moveTo(rx0 + rw + 4, ry0 + 10); ctx.lineTo(rx0 + rw - 24, ry0 + 10); ctx.lineTo(rx0 + rw - 24, ry0 + rh + 8); ctx.lineTo(rx0 + rw + 4, ry0 + rh + 8); ctx.lineTo(rx0 + rw - 8, ry0 + rh / 2 + 9); ctx.fill();
  const rg = ctx.createLinearGradient(0, ry0, 0, ry0 + rh); rg.addColorStop(0, '#ff7eb0'); rg.addColorStop(1, '#e0407e');
  rr(rx0 + 14, ry0, rw - 28, rh, 10); ctx.fillStyle = rg; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1.5; ctx.stroke();
  const title = res.skipped ? 'Level skipped' : S.isDaily ? 'Daily Glow complete!' : 'All lanterns lit!';
  ctx.save(); ctx.shadowColor = 'rgba(90,0,40,0.7)'; ctx.shadowOffsetY = 2; ctx.shadowBlur = 3;
  text(title, W / 2, ry0 + rh / 2 + 1, Math.min(24, (rw - 60) / 11), '#fff');
  ctx.restore();
  // stars
  for (let i = 0; i < 3; i++) {
    const st = t - 0.3 - i * 0.25;
    const earned = i < res.stars, shown = st > 0;
    if (earned && shown && !S[`starSnd${i}`]) { S[`starSnd${i}`] = true; Audio.star(i); }
    const sc = earned && shown ? Math.min(1, st * 5) * (1 + 0.25 * Math.max(0, 1 - st * 3)) : 1;
    const sx = x + pw / 2 + (i - 1) * 64, sy = y + 104 - (i === 1 ? 8 : 0);
    starPath(sx, sy, 26 * (earned && shown ? sc : 1));
    if (earned && shown) {
      const sg = ctx.createLinearGradient(0, sy - 26, 0, sy + 26); sg.addColorStop(0, '#fff3a0'); sg.addColorStop(1, '#ffb21e');
      ctx.fillStyle = sg; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke();
    } else { ctx.fillStyle = 'rgba(20,5,60,0.45)'; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 2; ctx.stroke(); }
  }
  let ly = y + 154;
  if (!res.skipped) { text(`Moves ${S.moves}   ·   Target ${S.lvl.par}`, x + pw / 2, ly, 15, '#e6dcff', 'center', 600); ly += 26; }
  if (res.sparks) { icon.spark(x + pw / 2 - 28, ly, 9); text(`+${res.sparks} sparks`, x + pw / 2 - 14, ly, 16, '#ffe39a', 'left'); ly += 24; }
  if (S.isDaily) { text(`Streak: ${res.streak} day${res.streak === 1 ? '' : 's'}`, x + pw / 2, ly, 15, '#ffb27a', 'center', 600); }
  const bh = 50, by2 = y + ph - bh * 2 - 26;
  const allDone = !S.isDaily && S.levelNum >= LEVEL_COUNT;
  button(x + 24, by2, pw - 48, bh, goNext, (cx, cy) => text(S.isDaily || allDone ? 'Continue' : 'Next level  ▶', cx, cy, 20, '#5a2a00'),
    { grad: ['#ffe48a', '#ffa928'], stroke: '#fff4c4', r: 18, id: 'next' });
  const half = (pw - 48 - 12) / 2;
  button(x + 24, by2 + bh + 12, half, bh - 8, () => startLevel(S.isDaily ? 'daily' : S.levelNum), (cx, cy) => text('Replay', cx, cy, 16, '#fff', 'center', 700), { grad: ['#7fd4ff', '#2f7fe0'], id: 'replay' });
  button(x + 24 + half + 12, by2 + bh + 12, half, bh - 8, openLevels, (cx, cy) => text('Levels', cx, cy, 16, '#fff', 'center', 700), { grad: ['#c79bff', '#7b46e0'], id: 'lvls' });
  ctx.globalAlpha = 1;
}

// ---------- drawing: level select ----------
function drawLevels() {
  const reserve = CONFIG.ADS ? (W >= 760 && H >= 600 ? 104 : 64) : 12;
  const avH = H - reserve;
  const cw = Math.min(W - 24, 560);
  const x0 = (W - cw) / 2;
  const unit = Math.min(avH / 12, 64);
  let y = unit * 0.5;
  const tpx = Math.min(unit * 0.9, cw / 6);
  ctx.font = FONT(tpx); const tw = ctx.measureText(CONFIG.TITLE).width;
  drawWick(x0 + cw / 2 - tw / 2 - tpx * 0.3, y + unit * 0.75, tpx * 0.42, S.t);
  ctx.save(); ctx.font = FONT(tpx); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.lineWidth = tpx * 0.2; ctx.strokeStyle = '#5a1f9a'; ctx.strokeText(CONFIG.TITLE, x0 + cw / 2 + tpx * 0.35, y + unit * 0.8);
  const tgr = ctx.createLinearGradient(0, y + unit * 0.8 - tpx / 2, 0, y + unit * 0.8 + tpx / 2); tgr.addColorStop(0, '#fff6b0'); tgr.addColorStop(0.5, '#ffc94a'); tgr.addColorStop(1, '#ff7e5f');
  ctx.fillStyle = tgr; ctx.fillText(CONFIG.TITLE, x0 + cw / 2 + tpx * 0.35, y + unit * 0.8); ctx.restore();
  y += unit * 1.7;
  // daily
  const doneToday = save.daily.done === today();
  button(x0, y, cw, unit * 1.15, () => startLevel('daily'), (cx, cy, s) => {
    text('Daily Glow', x0 + 20, cy - s * 0.17, Math.min(s * 0.34, cw / 14), '#fff', 'left');
    text(doneToday ? 'Done today ✓ Back tomorrow!' : 'New puzzle daily · +5 sparks', x0 + 20, cy + s * 0.2, Math.min(s * 0.22, cw / 24), '#ffe9e0', 'left', 600);
    ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.beginPath(); ctx.arc(x0 + cw - 50, cy, s * 0.4, 0, Math.PI * 2); ctx.fill();
    text(`${save.daily.streak || 0}`, x0 + cw - 50, cy - s * 0.05, s * 0.36, '#fff');
    text('streak', x0 + cw - 50, cy + s * 0.22, s * 0.14, '#fff', 'center', 700);
  }, { grad: ['#ff9a6b', '#e0457e'], stroke: 'rgba(255,240,200,0.7)', r: 20, id: 'daily' });
  y += unit * 1.5;
  // world pager
  const wi = S.page, [wname] = WORLDS[wi];
  const ab = unit * 0.8;
  if (wi > 0) gem(x0 + ab / 2, y + ab / 2, ab / 2, '#b68cff', '#6b3fd6', () => { S.page--; }, (cx, cy, s) => chevron(cx, cy, s, -1), 'pgL');
  if (wi < WORLDS.length - 1) gem(x0 + cw - ab / 2, y + ab / 2, ab / 2, '#b68cff', '#6b3fd6', () => { S.page++; }, (cx, cy, s) => chevron(cx, cy, s, 1), 'pgR');
  text(`World ${wi + 1}: ${wname}`, x0 + cw / 2, y + ab / 2, Math.min(unit * 0.36, (cw - ab * 2) / 15), '#fff');
  y += ab + unit * 0.3;
  // grid
  const cols = 5, rows = 3, gap = unit * 0.18;
  const bsz = Math.min((cw - gap * (cols - 1)) / cols, (avH - y - unit * 2.6 - gap * (rows - 1)) / rows);
  const gx = x0 + (cw - (bsz * cols + gap * (cols - 1))) / 2;
  for (let i = 0; i < WORLD_SIZE; i++) {
    const n = wi * WORLD_SIZE + i + 1, cx = gx + (i % cols) * (bsz + gap), cy = y + Math.floor(i / cols) * (bsz + gap);
    const open = n <= save.unlocked, st = save.stars[n];
    if (open) {
      button(cx, cy, bsz, bsz, () => startLevel(n), (mx, my, s) => {
        text(String(n), mx, my - s * 0.1, s * 0.36, '#fff');
        for (let k = 0; k < 3; k++) { starPath(mx + (k - 1) * s * 0.21, my + s * 0.25, s * 0.09); ctx.fillStyle = st > k ? '#ffe066' : 'rgba(0,0,40,0.3)'; ctx.fill(); if (st > k) { ctx.strokeStyle = '#a0500a'; ctx.lineWidth = 1; ctx.stroke(); } }
      }, { grad: n === Math.min(save.unlocked, LEVEL_COUNT) ? ['#ffe48a', '#ffa928'] : [`hsl(${WORLDS[wi][1] + 20},75%,66%)`, `hsl(${WORLDS[wi][1]},65%,44%)`], r: bsz * 0.24, id: 'lv' + n });
    } else {
      rr(cx, cy, bsz, bsz, bsz * 0.24); ctx.fillStyle = 'rgba(255,255,255,0.10)'; ctx.fill();
      ctx.fillStyle = 'rgba(200,205,240,0.35)'; rr(cx + bsz * 0.36, cy + bsz * 0.45, bsz * 0.28, bsz * 0.22, 3); ctx.fill();
      ctx.strokeStyle = 'rgba(200,205,240,0.35)'; ctx.lineWidth = bsz * 0.05;
      ctx.beginPath(); ctx.arc(cx + bsz / 2, cy + bsz * 0.45, bsz * 0.09, Math.PI, 0); ctx.stroke();
    }
  }
  y += rows * bsz + (rows - 1) * gap + unit * 0.35;
  // stats + play
  {
    const ph = unit * 0.5, pw = cw * 0.44, py = y;
    pill(x0 + cw * 0.04, py, pw, ph, 'rgba(255,190,80,0.6)', 'rgba(200,110,20,0.6)');
    icon.spark(x0 + cw * 0.04 + ph * 0.6, py + ph / 2, ph * 0.28, '#fff3c4');
    text(`${save.sparks} sparks`, x0 + cw * 0.04 + pw / 2 + ph * 0.2, py + ph / 2 + 1, Math.min(ph * 0.5, pw / 9), '#fff', 'center', 700);
    pill(x0 + cw * 0.52, py, pw, ph, 'rgba(255,120,170,0.6)', 'rgba(170,40,110,0.6)');
    ctx.fillStyle = '#fff'; rr(x0 + cw * 0.52 + ph * 0.42, py + ph * 0.24, ph * 0.36, ph * 0.52, ph * 0.15); ctx.fill();
    text(`${save.released} in your sky`, x0 + cw * 0.52 + pw / 2 + ph * 0.2, py + ph / 2 + 1, Math.min(ph * 0.5, pw / 9), '#fff', 'center', 700);
  }
  y += unit * 0.7;
  const next = Math.min(save.unlocked, LEVEL_COUNT);
  const pulse = 1 + Math.sin(S.t * 4) * 0.025;
  ctx.save(); ctx.translate(W / 2, y + unit * 0.5); ctx.scale(pulse, pulse); ctx.translate(-W / 2, -(y + unit * 0.5));
  button(x0 + cw * 0.15, y, cw * 0.7, unit * 1.0, () => startLevel(next), (cx, cy, s) => text(`Play level ${next}  ▶`, cx, cy, s * 0.4, '#5a2a00'),
    { grad: ['#ffe48a', '#ffa928'], stroke: '#fff4c4', r: 22, id: 'play' });
  ctx.restore();
}

function drawLoading() {
  drawWick(W / 2, H / 2 - 20, 40, S.t);
  text('Lighting the lanterns…', W / 2, H / 2 + 50, 16, '#c6cbf0', 'center', 600);
}


// ---------- promo renders (covers + preview videos) ----------
function drawLogo(cx, cy, px) {
  ctx.save(); ctx.font = FONT(px); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.shadowColor = 'rgba(255,170,60,0.55)'; ctx.shadowBlur = px * 0.5;
  ctx.lineWidth = px * 0.22; ctx.strokeStyle = '#5a1f9a'; ctx.strokeText(CONFIG.TITLE, cx, cy);
  ctx.shadowBlur = 0;
  const g = ctx.createLinearGradient(0, cy - px / 2, 0, cy + px / 2);
  g.addColorStop(0, '#fff6b0'); g.addColorStop(0.5, '#ffc94a'); g.addColorStop(1, '#ff7e5f');
  ctx.fillStyle = g; ctx.fillText(CONFIG.TITLE, cx, cy);
  ctx.restore();
}
function coverLevel() {
  const L = getLevel(22);
  for (const t of L.cells) if (t && t.k === 'tile' && t.sol) t.r = 0;
  return L;
}
function drawCover() {
  const land = W / H > 1.3, port = W / H < 0.8;
  if (!S.lvl || S.screen !== 'cover') { S.lvl = coverLevel(); S.ev = evaluate(S.lvl); S.screen = 'cover'; S.solved = false; S.introT = 9; }
  const { w, h } = S.lvl;
  // board: the single focal point
  let ts, bx, by, lx, ly, lpx;
  if (land) { ts = Math.floor(Math.min(H * 0.8 / h, W * 0.42 / w)); bx = W * 0.7 - (ts * w) / 2; by = (H - ts * h) / 2 + H * 0.02; lx = W * 0.3; ly = H * 0.5; lpx = W * 0.085; }
  else if (port) { ts = Math.floor(Math.min(H * 0.62 / h, W * 0.8 / w)); bx = (W - ts * w) / 2; by = H * 0.33; lx = W / 2; ly = H * 0.17; lpx = W * 0.18; }
  else { ts = Math.floor(Math.min(H * 0.6 / h, W * 0.7 / w)); bx = (W - ts * w) / 2; by = H * 0.33; lx = W / 2; ly = H * 0.16; lpx = W * 0.15; }
  S.L = { top: 0, ts, bx: Math.round(bx), by: Math.round(by) };
  // warm glow behind the board
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const gx = bx + (ts * w) / 2, gy = by + (ts * h) / 2, gr = Math.max(ts * w, ts * h) * 0.9;
  const glow = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
  glow.addColorStop(0, 'rgba(255,180,90,0.35)'); glow.addColorStop(1, 'rgba(255,120,160,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H); ctx.restore();
  drawBoard(); drawParticles();
  // mascot + title
  const wickY = land ? ly - lpx * 1.25 : ly - lpx * 0.05;
  if (land) { drawWick(lx, wickY, lpx * 0.55, S.t); drawLogo(lx, ly + lpx * 0.15, lpx); }
  else { drawLogo(lx + lpx * 0.3, ly, lpx); ctx.font = FONT(lpx); const tw = ctx.measureText(CONFIG.TITLE).width; drawWick(lx + lpx * 0.3 - tw / 2 - lpx * 0.45, ly - lpx * 0.05, lpx * 0.42, S.t); }
}
// Video: cover → a level solved tap by tap → lanterns fly + confetti.
const VID = { t: 0, taps: null, next: 3.0, level: 18 };
function promoTick(dt) {
  if (PROMO !== 'video') return;
  VID.t += dt;
  if (VID.t >= 1.8 && S.screen === 'cover') {
    startLevel(VID.level);
    const L = S.lvl, taps = [];
    // tap tiles nearest the sources first so light visibly spreads
    const srcs = L.cells.map((t, i) => (t && t.k === 'src' ? i : -1)).filter((i) => i >= 0);
    const dist = (i) => Math.min(...srcs.map((q) => Math.abs((q % L.w) - (i % L.w)) + Math.abs(Math.floor(q / L.w) - Math.floor(i / L.w))));
    L.cells.forEach((t, i) => { if (t && t.k === 'tile' && t.sol) { const k = (4 - t.r) % 4; if (k === 3) taps.push([i, -1]); else for (let j = 0; j < k; j++) taps.push([i, 1]); } });
    taps.sort((a, b) => dist(a[0]) - dist(b[0]));
    VID.taps = taps; VID.next = VID.t + 1.1;
  }
  if (VID.taps && VID.taps.length && VID.t >= VID.next && !S.solved) {
    const [c, d] = VID.taps.shift(); tapTile(c, d);
    VID.next = VID.t + Math.max(0.24, 9.5 / (S.lvl.par + 2));
  }
}
function promoRender() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  S.buttons = [];
  drawBg();
  if (S.screen === 'cover') { vignette(); drawCover(); }
  else { drawBoard(); drawParticles(); drawRisers(); vignette(); drawHud(); if (S.solved) drawWin(); drawConfetti(); }
}
function promoBoot() {
  resize();
  save.released = 60; save.sparks = 12; save.unlocked = 30;
  S.screen = 'cover'; S.t = 2;
  window.__promo = { step(dt) { promoTick(dt); update(dt); promoRender(); }, ready: true };
  window.__promo.step(0.016);
}

// ---------- main loop ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  update(dt);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  S.buttons = [];
  drawBg();
  if (S.screen === 'loading') drawLoading();
  else if (S.screen === 'levels') { vignette(); drawLevels(); }
  else if (S.screen === 'play') {
    drawBoard(); drawParticles(); drawRisers(); vignette(); drawHud();
    if (S.solved) drawWin();
    drawConfetti();
  }
  if (S.busy) { ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(0, 0, W, H); }
  requestAnimationFrame(frame);
}

// ---------- input ----------
function cellAt(x, y) {
  const { ts, bx, by } = S.L;
  const cx = Math.floor((x - bx) / ts), cy = Math.floor((y - by) / ts);
  if (cx < 0 || cy < 0 || cx >= S.lvl.w || cy >= S.lvl.h) return -1;
  return cy * S.lvl.w + cx;
}
canvas.addEventListener('pointerdown', (e) => {
  Audio.unlock();
  if (S.busy || S.screen === 'loading') return;
  const rc = canvas.getBoundingClientRect(), x = e.clientX - rc.left, y = e.clientY - rc.top;
  for (let i = S.buttons.length - 1; i >= 0; i--) {
    const b = S.buttons[i];
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
      S.press = { id: b.id, t: S.t }; Audio.click(); b.fn(); return;
    }
  }
  if (S.screen === 'play' && !S.solved) {
    const c = cellAt(x, y);
    if (c >= 0) tapTile(c, e.button === 2 ? -1 : 1);
  }
});
window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', ' ', 'Spacebar'].includes(e.key)) e.preventDefault();
  if (S.screen !== 'play' || S.solved) return;
  if (e.key === 'r' || e.key === 'R') restart();
  if (e.key === 'h' || e.key === 'H') useHint();
});
window.addEventListener('wheel', (e) => e.preventDefault(), { passive: false });
document.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('resize', resize);

// ---------- boot ----------
async function boot() {
  if (PROMO) { promoBoot(); return; }
  resize();
  requestAnimationFrame(frame);
  await SDK.init();
  SDK.loadingStart();
  loadSave();
  Audio.setMute('user', !!save.muted);
  Audio.setMute('sdk', SDK.muteSetting);
  SDK.onSettings((s) => Audio.setMute('sdk', !!(s && s.muteAudio)));
  SDK.completion((clearedCount() / LEVEL_COUNT) * 100);
  SDK.loadingStop();
  // Land players straight in gameplay at their next level.
  startLevel(Math.min(save.unlocked, LEVEL_COUNT));
}
window.__glowmix = { S, save, startLevel };
boot();
