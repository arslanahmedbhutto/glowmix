// Glowmix — level model, procedural generator and light evaluation.
// Directions: 0=N 1=E 2=S 3=W. Masks use bit (1<<dir).
export const R = 1, G = 2, B = 4;
export const DX = [0, 1, 0, -1];
export const DY = [-1, 0, 1, 0];
export const OPP = (d) => (d + 2) & 3;
export const LEVEL_COUNT = 150;
export const WORLD_SIZE = 15;

export function rotMask(m, k) {
  k &= 3;
  for (let i = 0; i < k; i++) m = ((m << 1) | (m >> 3)) & 15;
  return m;
}
export function bitCount(m) {
  let c = 0;
  while (m) { c += m & 1; m >>= 1; }
  return c;
}
export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
const shuffle = (a, rng) => {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
const pickColors = (k, rng) => shuffle([R, G, B], rng).slice(0, k);

// ---------- difficulty curve ----------
export function levelParams(n) {
  const rng = mulberry32(n * 977 + 31);
  switch (n) {
    case 1: return { w: 4, h: 3, groups: [{ s: [R], l: 1 }], decoy: 0, scramble: 1 };
    case 2: return { w: 4, h: 4, groups: [{ s: [B], l: 1 }], decoy: 0, scramble: 2 };
    case 3: return { w: 5, h: 4, groups: [{ s: [G], l: 2 }], decoy: 0, scramble: 4 };
    case 4: return { w: 5, h: 5, groups: [{ s: [R], l: 2 }], decoy: 0.5, scramble: 6 };
    case 5: return { w: 5, h: 5, groups: [{ s: [B], l: 1 }, { s: [G], l: 1 }], decoy: 0.6, scramble: null };
    case 6: return { w: 5, h: 5, groups: [{ s: [R, G], l: 1 }], decoy: 0.3, scramble: 4 };
    case 7: return { w: 5, h: 6, groups: [{ s: [G, B], l: 1 }], decoy: 0.8, scramble: null };
    case 8: return { w: 5, h: 6, groups: [{ s: [R, B], l: 2 }], decoy: 0.9, scramble: null };
  }
  const t = Math.min(1, (n - 9) / (LEVEL_COUNT - 9));
  const w = Math.min(8, 5 + Math.floor(t * 3.4 + rng() * 0.8));
  const h = Math.min(9, w + 1 + (rng() < 0.4 ? 1 : 0));
  let gCount = n < 15 ? 2 : n < 30 ? 2 + (rng() < 0.4 ? 1 : 0) : n < 70 ? 3 : n < 110 ? 3 + (rng() < 0.5 ? 1 : 0) : 4;
  const groups = [];
  for (let i = 0; i < gCount; i++) {
    const r = rng();
    let sc = 1;
    if (n >= 9 && r < 0.45 + t * 0.2) sc = 2;
    if (n >= 50 && r < 0.12 + t * 0.15) sc = 3;
    const lc = rng() < 0.25 + t * 0.35 ? 2 : 1;
    groups.push({ s: pickColors(sc, rng), l: lc });
  }
  // make sure at least one mixed lantern
  if (!groups.some((g) => g.s.length > 1)) groups[0].s = pickColors(2, rng);
  return {
    w, h, groups,
    decoy: 1,
    scramble: null,
    bridges: n >= 25,
    twins: n >= 35 ? Math.min(3, 1 + Math.floor((n - 35) / 35)) : 0,
  };
}

export function dailyParams(dateStr) {
  const rng = mulberry32(hashStr('p' + dateStr));
  const groups = [];
  const gc = 3 + (rng() < 0.5 ? 1 : 0);
  for (let i = 0; i < gc; i++) groups.push({ s: pickColors(rng() < 0.55 ? 2 : rng() < 0.3 ? 3 : 1, rng), l: rng() < 0.5 ? 2 : 1 });
  return { w: 7, h: 8, groups, decoy: 1, scramble: null, bridges: true, twins: 2 };
}

// ---------- generator ----------
export function generate(params, seed) {
  for (let attempt = 0; attempt < 400; attempt++) {
    const lvl = tryGen(params, mulberry32((seed + attempt * 7349) >>> 0));
    if (lvl) return lvl;
  }
  // Fallback: drop a group and try again (always terminates at 1 group).
  const g = params.groups.length > 1 ? params.groups.slice(0, -1) : [{ s: params.groups[0].s.slice(0, 1), l: 1 }];
  return generate({ ...params, groups: g, w: Math.max(params.w, 5), h: Math.max(params.h, 5) }, seed + 1);
}

function tryGen(p, rng) {
  const { w, h } = p;
  const N = w * h;
  const cells = new Array(N).fill(null);
  const owner = new Int16Array(N).fill(-1);
  const isTerm = new Uint8Array(N);
  const nb = (c, d) => {
    const x = (c % w) + DX[d], y = Math.floor(c / w) + DY[d];
    return x < 0 || y < 0 || x >= w || y >= h ? -1 : y * w + x;
  };

  // place terminals
  const groups = [];
  for (let gi = 0; gi < p.groups.length; gi++) {
    const spec = p.groups[gi];
    const terms = [];
    const place = (cell) => {
      for (let tries = 0; tries < 80; tries++) {
        const c = Math.floor(rng() * N);
        if (cells[c]) continue;
        let bad = false;
        for (let d = 0; d < 4; d++) { const n = nb(c, d); if (n >= 0 && isTerm[n]) bad = true; }
        if (bad) continue;
        cells[c] = cell; isTerm[c] = 1; owner[c] = gi; terms.push(c);
        return true;
      }
      return false;
    };
    for (const col of spec.s) if (!place({ k: 'src', m: 0, color: col, g: gi })) return null;
    for (let i = 0; i < spec.l; i++) if (!place({ k: 'lan', m: 0, need: 0, g: gi })) return null;
    groups.push({ gi, terms: shuffle(terms, rng) });
  }

  // connect each group
  for (const grp of groups) {
    const gi = grp.gi;
    const [A, Bt, ...rest] = grp.terms;
    if (!connect(A, (c) => c === Bt)) return null;
    for (const T of rest) {
      const ok = connect(T, (c) => owner[c] === gi && !isTerm[c] && cells[c].k === 'tile' && bitCount(cells[c].m) < 4);
      if (!ok) return null;
    }

    function connect(start, isGoal) {
      // Dijkstra over states (cell, dirIn). dirIn 4 = start.
      const S = N * 5;
      const dist = new Float64Array(S).fill(Infinity);
      const prev = new Int32Array(S).fill(-1);
      const done = new Uint8Array(S);
      const s0 = start * 5 + 4;
      dist[s0] = 0;
      let goalState = -1;
      for (;;) {
        let best = -1, bd = Infinity;
        for (let s = 0; s < S; s++) if (!done[s] && dist[s] < bd) { bd = dist[s]; best = s; }
        if (best < 0) break;
        done[best] = 1;
        const c = Math.floor(best / 5), din = best % 5;
        if (c !== start && isGoal(c)) { goalState = best; break; }
        const crossing = c !== start && cells[c] && owner[c] !== gi;
        const dirs = crossing ? [din] : shuffle([0, 1, 2, 3], rng);
        for (const d of dirs) {
          const n = nb(c, d);
          if (n < 0) continue;
          let cost = 1 + rng() * 2.2;
          if (isGoal(n)) {
            // goal ok
          } else if (!cells[n]) {
            // free
          } else if (
            p.bridges && !crossing && cells[n].k === 'tile' && owner[n] !== gi &&
            cells[n].m === ((1 << ((d + 1) & 3)) | (1 << ((d + 3) & 3)))
          ) {
            cost += 1.5; // cross a perpendicular straight
          } else continue;
          const ns = n * 5 + d;
          if (done[ns]) continue;
          if (dist[best] + cost < dist[ns]) { dist[ns] = dist[best] + cost; prev[ns] = best; }
        }
      }
      if (goalState < 0) return false;
      const path = [];
      for (let s = goalState; s >= 0; s = prev[s]) path.push(Math.floor(s / 5));
      path.reverse();
      if (new Set(path).size !== path.length) return false;
      // a crossing cell must not be the last step (goal) – guaranteed by isGoal
      const crossSet = new Set();
      for (let i = 1; i < path.length - 1; i++) {
        const c = path[i];
        if (cells[c] && owner[c] !== gi) crossSet.add(c);
        else if (!cells[c]) { cells[c] = { k: 'tile', m: 0, g: gi, sol: true }; owner[c] = gi; }
      }
      for (let i = 0; i < path.length - 1; i++) {
        const a = path[i], b = path[i + 1];
        let d = 0;
        for (; d < 4; d++) if (nb(a, d) === b) break;
        if (!crossSet.has(a)) cells[a].m |= 1 << d;
        if (!crossSet.has(b)) cells[b].m |= 1 << OPP(d);
      }
      for (const c of crossSet) cells[c] = { k: 'bridge', m: 15, g: -1 };
      return true;
    }
  }

  // lantern needs
  const gColor = p.groups.map((g) => g.s.reduce((a, b) => a | b, 0));
  for (const c of cells) if (c && c.k === 'lan') c.need = gColor[c.g];

  // decoys
  const shapes = [3, 3, 3, 5, 5, 7]; // corner, straight, tee
  for (let c = 0; c < N; c++) {
    if (cells[c]) continue;
    if (rng() < (p.decoy || 0)) cells[c] = { k: 'tile', m: rotMask(shapes[Math.floor(rng() * shapes.length)], Math.floor(rng() * 4)), g: -1, sol: false };
  }

  // scramble
  const solTiles = [];
  for (let c = 0; c < N; c++) {
    const t = cells[c];
    if (!t || t.k !== 'tile') continue;
    t.r = 0; t.twin = -1;
    if (!t.sol) { t.r = Math.floor(rng() * 4); continue; }
    if (bitCount(t.m) < 4) solTiles.push(c);
  }
  shuffle(solTiles, rng);
  const scrambled = p.scramble == null ? solTiles : solTiles.slice(0, p.scramble);
  if (!scrambled.length) return null;
  const goodR = (m) => [1, 2, 3].filter((r) => rotMask(m, r) !== m);
  for (const c of scrambled) { const opts = goodR(cells[c].m); cells[c].r = opts[Math.floor(rng() * opts.length)]; }

  // twin groups (tiles that rotate together)
  let twinCount = 0;
  if (p.twins) {
    const pool = scrambled.slice();
    for (let t = 0; t < p.twins && pool.length >= 2; t++) {
      const size = pool.length >= 3 && rng() < 0.4 ? 3 : 2;
      const members = pool.splice(0, size);
      const r = 1 + Math.floor(rng() * 3);
      if (!members.some((c) => rotMask(cells[c].m, r) !== cells[c].m)) { pool.push(...members); continue; }
      for (const c of members) { cells[c].r = r; cells[c].twin = twinCount; }
      twinCount++;
    }
  }

  const lvl = { w, h, cells, twinCount, params: p };
  if (evaluate(lvl).solved) return null; // must start unsolved
  lvl.par = computePar(lvl);
  lvl.initR = cells.map((c) => (c && c.k === 'tile' ? c.r : 0));
  lvl.lanternCount = cells.filter((c) => c && c.k === 'lan').length;
  return lvl;
}

function computePar(lvl) {
  const minTurns = (t, extra) => {
    for (let k = 0; k < 4; k++) if (rotMask(t.m, t.r + k + extra) === t.m) return k;
    return 0;
  };
  let par = 0;
  const twinDone = new Set();
  for (const t of lvl.cells) {
    if (!t || t.k !== 'tile' || !t.sol) continue;
    if (t.twin >= 0) {
      if (twinDone.has(t.twin)) continue;
      twinDone.add(t.twin);
      const members = lvl.cells.filter((c) => c && c.k === 'tile' && c.twin === t.twin);
      for (let k = 0; k < 4; k++) if (members.every((c) => rotMask(c.m, c.r + k) === c.m)) { par += k; break; }
    } else par += minTurns(t, 0);
  }
  return par;
}

export function curMask(t) {
  return t.k === 'tile' ? rotMask(t.m, t.r) : t.m;
}

// ---------- light evaluation ----------
// Each connected network takes the additive colour of every source in it.
export function evaluate(lvl) {
  const { w, h, cells } = lvl;
  const N = w * h;
  const parent = new Int32Array(N * 2);
  for (let i = 0; i < N * 2; i++) parent[i] = i;
  const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  const union = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[a] = b; };
  const node = (c, d) => c * 2 + (cells[c].k === 'bridge' && (d === 0 || d === 2) ? 1 : 0);
  const masks = cells.map((t) => (t ? curMask(t) : 0));
  const joined = new Uint8Array(N);
  for (let c = 0; c < N; c++) {
    if (!cells[c]) continue;
    const x = c % w, y = Math.floor(c / w);
    for (const d of [1, 2]) {
      if (!(masks[c] & (1 << d))) continue;
      const nx = x + DX[d], ny = y + DY[d];
      if (nx >= w || ny >= h) continue;
      const n = ny * w + nx;
      if (!cells[n] || !(masks[n] & (1 << OPP(d)))) continue;
      union(node(c, d), node(n, OPP(d)));
      joined[c] |= 1 << d; joined[n] |= 1 << OPP(d);
    }
  }
  const rootCol = new Uint8Array(N * 2);
  for (let c = 0; c < N; c++) if (cells[c] && cells[c].k === 'src') rootCol[find(c * 2)] |= cells[c].color;
  const color = new Uint8Array(N * 2);
  for (let i = 0; i < N * 2; i++) color[i] = rootCol[find(i)];
  const lanterns = [];
  for (let c = 0; c < N; c++) {
    const t = cells[c];
    if (t && t.k === 'lan') lanterns.push({ c, lit: color[c * 2], ok: color[c * 2] === t.need });
  }
  return { color, joined, masks, lanterns, solved: lanterns.length > 0 && lanterns.every((l) => l.ok) };
}

// ---------- public API ----------
const cache = new Map();
export function getLevel(n) {
  const key = 'L' + n;
  if (!cache.has(key)) cache.set(key, generate(levelParams(n), n * 7919 + 13));
  return freshCopy(cache.get(key), n);
}
export function getDaily(dateStr) {
  const key = 'D' + dateStr;
  if (!cache.has(key)) cache.set(key, generate(dailyParams(dateStr), hashStr(dateStr)));
  return freshCopy(cache.get(key), 'daily');
}
function freshCopy(src, id) {
  const cells = src.cells.map((c) => (c ? { ...c } : null));
  return { ...src, id, cells };
}
export function resetLevel(lvl) {
  lvl.cells.forEach((c, i) => { if (c && c.k === 'tile') { c.r = lvl.initR[i]; c.hinted = false; } });
}
