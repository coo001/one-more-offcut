// SIMULATED offcut piles (not real piles). NestWatch birdhouses per pile: 1 by default.
// Pile: 3 to 6 boards (1 box) or 3 to 8 boards (more boxes), each 4 to 36 in, uniform, 1/8 in steps. Fixed seed.
// Usage: node sim/simulate.mjs [trials] [seed] [boxes]
import { solve, fixTable, NESTWATCH, fmt, boxes } from '../src/packer.js';
import { rng } from './rng.mjs';

const trials = Number(process.argv[2] || 10000);
const seed = Number(process.argv[3] || 20261225);
const nBoxes = Number(process.argv[4] || 1);
const r = rng(seed);
const parts = boxes(NESTWATCH, nBoxes);
const maxBoards = nBoxes === 1 ? 6 : 8;
const onePartLens = new Set(NESTWATCH.map((p) => p.len));
let bestIsOnePart = 0;
const rawSum = parts.reduce((a, p) => a + p.len, 0); // 52 3/4 in per box, no kerf

let enough = 0, fits = 0, blocked = 0, undecided = 0;
let fixedBySwap = 0, fixedByAdd = 0, fixedByEither = 0;
const bestLens = [];
const swapBeatsAdd = { swapShorter: 0, same: 0, addShorter: 0 };
const examples = [];
for (let k = 0; k < trials; k++) {
  const n = 3 + Math.floor(r() * (maxBoards - 2));
  const boards = Array.from({ length: n }, () => 32 + Math.floor(r() * (288 - 32 + 1)));
  const total = boards.reduce((a, b) => a + b, 0);
  if (total < rawSum) continue;
  enough++;
  const s = solve(boards, parts);
  if (s.status === 'possible') { fits++; continue; }
  if (s.status === 'undecided') { undecided++; continue; }
  blocked++;
  const t = fixTable(boards, parts);
  const swaps = t.rows.filter((x) => x.kind === 'swap' && x.status === 'min').map((x) => x.L);
  const add = t.rows.find((x) => x.kind === 'add');
  const bestSwap = swaps.length ? Math.min(...swaps) : null;
  const addL = add && add.status === 'min' ? add.L : null;
  if (bestSwap !== null) fixedBySwap++;
  if (addL !== null) fixedByAdd++;
  if (t.best !== null) { fixedByEither++; bestLens.push(t.best); if (onePartLens.has(t.best)) bestIsOnePart++; }
  if (bestSwap !== null && addL !== null) {
    if (bestSwap < addL) swapBeatsAdd.swapShorter++;
    else if (bestSwap === addL) swapBeatsAdd.same++;
    else swapBeatsAdd.addShorter++;
  }
  if (examples.length < 5) examples.push({ boards: boards.map(fmt), best: t.best === null ? null : fmt(t.best) });
}
bestLens.sort((a, b) => a - b);
const pct = (a, b) => (b ? +((100 * a) / b).toFixed(1) : null);
console.log(JSON.stringify({
  label: 'simulated', trials, seed, birdhouses: nBoxes,
  distribution: `boards per pile uniform 3..${maxBoards}; each board uniform 4..36 in in 1/8 in steps; parts = ${nBoxes} x NestWatch 3/4 in birdhouse (6 parts, 52 3/4 in each); kerf 1/8 in`,
  pilesWithEnoughTotalLength: enough,
  fitAsIs: fits, blockedDespiteEnoughLength: blocked, blockedPct: pct(blocked, enough), undecided,
  blockedFixedByOneBoard: fixedByEither, fixedPct: pct(fixedByEither, blocked),
  shortestFixIsOnePartLength: bestIsOnePart, shortestFixIsOnePartPct: pct(bestIsOnePart, fixedByEither),
  fixedBySwap, fixedByAdd, swapVsAdd: swapBeatsAdd,
  bestBoardIn: bestLens.length ? { min: fmt(bestLens[0]), median: fmt(bestLens[Math.floor(bestLens.length / 2)]), max: fmt(bestLens[bestLens.length - 1]) } : null,
  examples,
}, null, 1));
