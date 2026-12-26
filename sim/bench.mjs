// Timing for the worst size the page allows: 8 boards, 4 NestWatch boxes (24 parts).
// Usage: node sim/bench.mjs [count] [seed] [boardMinIn] [boardMaxIn]
import { check, fixTable, boxes, NESTWATCH } from '../src/packer.js';
import { rng } from './rng.mjs';

const count = Number(process.argv[2] || 1000);
const seed = Number(process.argv[3] || 20261225);
const lo = Number(process.argv[4] || 4) * 8;
const hi = Number(process.argv[5] || 48) * 8;
const r = rng(seed);
const parts = boxes(NESTWATCH, 4);
const opt = process.env.OMO_FORCE_BB ? { forceBB: true } : {};

const times = [];
let possible = 0, impossible = 0, undecidedCheck = 0, tables = 0, tablesWithRange = 0, rowsTotal = 0, rowsRange = 0;
for (let k = 0; k < count; k++) {
  const boards = Array.from({ length: 8 }, () => lo + Math.floor(r() * (hi - lo + 1)));
  const t0 = performance.now();
  const c = check(boards, parts, opt);
  let rowsHere = [];
  if (c.status === 'impossible') {
    const t = fixTable(boards, parts, opt);
    rowsHere = t.rows;
    tables++;
    if (t.anyRange) tablesWithRange++;
  }
  times.push(performance.now() - t0);
  if (c.status === 'possible') possible++;
  else if (c.status === 'impossible') impossible++;
  else undecidedCheck++;
  rowsTotal += rowsHere.length;
  rowsRange += rowsHere.filter((x) => x.status === 'range').length;
}
times.sort((a, b) => a - b);
const q = (p) => times[Math.min(times.length - 1, Math.floor(p * times.length))];
console.log(JSON.stringify({
  engine: opt.forceBB ? 'branch-and-bound' : 'count-dp', count, seed, boardRangeIn: [lo / 8, hi / 8], parts: parts.length, boards: 8, node: process.version,
  check: { possible, impossible, undecided: undecidedCheck },
  fixTables: tables, fixTablesWithUndecidedRow: tablesWithRange, fixRows: rowsTotal, fixRowsUndecided: rowsRange,
  ms: { p50: +q(0.5).toFixed(1), p95: +q(0.95).toFixed(1), max: +times[times.length - 1].toFixed(1) },
}, null, 1));
