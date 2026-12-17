// Verifies every level is solvable (solution state solved), starts unsolved, and generates fast.
import { getLevel, getDaily, evaluate, LEVEL_COUNT } from '../src/levels.js';

let fail = 0, maxMs = 0;
const rows = [];
const check = (lvl, label) => {
  if (evaluate(lvl).solved) { console.log('STARTS SOLVED', label); fail++; }
  const sol = { ...lvl, cells: lvl.cells.map((c) => (c ? { ...c, r: c.k === 'tile' && c.sol ? 0 : c.r } : null)) };
  if (!evaluate(sol).solved) { console.log('UNSOLVABLE', label); fail++; }
};
for (let n = 1; n <= LEVEL_COUNT; n++) {
  const t0 = performance.now();
  const lvl = getLevel(n);
  const ms = performance.now() - t0;
  maxMs = Math.max(maxMs, ms);
  check(lvl, 'L' + n);
  const bridges = lvl.cells.filter((c) => c && c.k === 'bridge').length;
  const groups = lvl.params.groups.length;
  if (n <= 10 || n % 15 === 0) rows.push(`L${n} ${lvl.w}x${lvl.h} groups=${groups} lanterns=${lvl.lanternCount} par=${lvl.par} bridges=${bridges} twins=${lvl.twinCount} ${ms.toFixed(0)}ms`);
}
for (let d = 1; d <= 30; d++) check(getDaily(`2026-12-${String(d).padStart(2, '0')}`), 'daily' + d);
console.log(rows.join('\n'));
console.log(`failures=${fail} maxGenMs=${maxMs.toFixed(0)}`);
process.exit(fail ? 1 : 0);
