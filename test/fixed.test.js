// Fixed expectations and boundary cases for the cut planner.
import test from 'node:test';
import assert from 'node:assert/strict';
import { solve, check, fixTable, parseLength, explain, boardReport, boxes, NESTWATCH, fmt, verdictLabel } from '../src/packer.js';

const P = NESTWATCH;
const inch = (s) => {
  const r = parseLength(s);
  assert.ok(r.ok, s);
  return r.value;
};
const B = (...xs) => xs.map(inch);

function fixesOf(boards) {
  const t = fixTable(boards, P);
  const add = t.rows.find((r) => r.kind === 'add');
  const swaps = t.rows.filter((r) => r.kind === 'swap').map((r) => (r.status === 'min' ? fmt(r.L) : r.status));
  return { add: add && add.status === 'min' ? fmt(add.L) : add?.status, swaps, best: t.best === null ? null : fmt(t.best), rows: t.rows };
}

test('72 in board: fits, 18½ in left', () => {
  const r = solve(B('72'), P);
  assert.equal(r.status, 'possible');
  const rep = boardReport(inch('72'), r.layout[0].map((i) => P[i].len));
  assert.equal(fmt(rep.left), '18½');
});

for (const s of [['36', '36'], ['27', '27']]) {
  test(`${s.join(' / ')}: fits`, () => assert.equal(solve(B(...s), P).status, 'possible'));
}

test('24 / 24: no; swap 30⅝ each, add 8¼', () => {
  assert.equal(solve(B('24', '24'), P).status, 'impossible');
  const f = fixesOf(B('24', '24'));
  assert.deepEqual(f.swaps, ['30⅝', '30⅝']);
  assert.equal(f.add, '8¼');
  assert.equal(f.best, '8¼');
});

test('22 / 24: no; swap A 30⅝, B 31⅜, add 9', () => {
  assert.equal(solve(B('22', '24'), P).status, 'impossible');
  const f = fixesOf(B('22', '24'));
  assert.deepEqual(f.swaps, ['30⅝', '31⅜']);
  assert.equal(f.add, '9');
});

test('24 / 24 / 8⅛: no; swap A·B 26½, C 8¼; add 8¼; reason rule c', () => {
  const boards = B('24', '24', '8 1/8');
  assert.equal(solve(boards, P).status, 'impossible');
  const f = fixesOf(boards);
  assert.deepEqual(f.swaps, ['26½', '26½', '8¼']);
  assert.equal(f.add, '8¼');
  assert.equal(f.best, '8¼');
  assert.deepEqual(f.rows.filter((r) => r.best).map((r) => r.kind + r.slot), ['add3', 'swap2']);
  const why = explain(boards, P);
  assert.equal(why.rule, 'c');
  assert.equal(why.check.bigSum, inch('48 3/4'));
  assert.equal(why.check.longSum, inch('48'));
  assert.equal(why.short, '¾');
  assert.match(why.text, /13½ \+ 8¼ \+ 9 \+ 9 \+ 9 = 48¾ in/);
});

test('24 / 24 / 8¼ fits with C used whole; 8⅜ fits with an end cut', () => {
  const a = solve(B('24', '24', '8 1/4'), P);
  assert.equal(a.status, 'possible');
  assert.deepEqual(a.layout[2].map((i) => P[i].name), ['roof']);
  assert.equal(boardReport(inch('8 1/4'), [66]).left, 0);
  assert.equal(boardReport(inch('8 1/4'), [66]).kerf, 0);
  const b = solve(B('24', '24', '8 3/8'), P);
  assert.equal(b.status, 'possible');
  assert.equal(boardReport(inch('8 3/8'), [66]).kerf, 1);
});

test('53⅜ fits with 0 left; 53¼ does not (swap 53⅜, add 4)', () => {
  const a = solve(B('53 3/8'), P);
  assert.equal(a.status, 'possible');
  assert.equal(boardReport(inch('53 3/8'), P.map((p) => p.len)).left, 0);
  assert.equal(solve(B('53 1/4'), P).status, 'impossible');
  const f = fixesOf(B('53 1/4'));
  assert.deepEqual(f.swaps, ['53⅜']);
  assert.equal(f.add, '4');
});

test('18 / 18 / 18: no; swap 18⅛ each, add 9', () => {
  assert.equal(solve(B('18', '18', '18'), P).status, 'impossible');
  const f = fixesOf(B('18', '18', '18'));
  assert.deepEqual(f.swaps, ['18⅛', '18⅛', '18⅛']);
  assert.equal(f.add, '9');
});

test('bad inputs are rejected', () => {
  assert.equal(parseLength('0').ok, false);
  assert.equal(parseLength('8 1/16').ok, false);
  assert.equal(parseLength('73').ok, false);
  assert.equal(parseLength('-3').ok, false);
  assert.equal(parseLength('abc').ok, false);
  assert.equal(parseLength('8⅛').value, 65);
  assert.equal(parseLength('8-1/8').value, 65);
  assert.equal(parseLength('8.125').value, 65);
  assert.equal(parseLength('72 in').value, 576);
});

test('same input gives the same layout', () => {
  const a = solve(B('24', '24', '8 1/4'), P);
  const b = solve(B('24', '24', '8 1/4'), P);
  assert.deepEqual(a.layout, b.layout);
});

test('branch and bound gives the same fix table on every fixed input', () => {
  const inputs = [['24', '24'], ['22', '24'], ['24', '24', '8 1/8'], ['53 1/4'], ['18', '18', '18']];
  for (const s of inputs) {
    const a = fixTable(B(...s), P).rows.map((r) => r.status + ':' + (r.L ?? ''));
    const b = fixTable(B(...s), P, { forceBB: true }).rows.map((r) => r.status + ':' + (r.L ?? ''));
    assert.deepEqual(b, a, s.join('/'));
  }
});

// Regression, found in the 12/25 17:10 browser check: with 8 boards the add row was missing,
// so a 21½ in swap was marked shortest.
test('8 boards, 3 birdhouses: add row is offered and is the shortest', () => {
  const parts = boxes(P, 3);
  const boards = B('30', '30', '24', '24', '18', '12', '9', '8');
  const t = fixTable(boards, parts);
  const add = t.rows.find((r) => r.kind === 'add');
  assert.equal(add.status, 'min');
  const bb = fixTable(boards, parts, { forceBB: true, nodeLimit: 5000000 }).rows.find((r) => r.kind === 'add');
  if (bb.status === 'min') assert.equal(bb.L, add.L);
  for (const r of t.rows) if (r.status === 'min') assert.ok(add.L <= r.L);
  assert.equal(t.best, add.L);
  console.log('8-board add row:', fmt(add.L), 'bb:', bb.status, bb.L ? fmt(bb.L) : '');
});

// Regression, found by the v1 review (12/25 17:34): 22 parts of 8 to 10⅝ in on a 33⅛ in board
// and six 32 in boards. Branch and bound alone said "undecided" (200,001 nodes) when the 33⅛
// came first and "possible" when it came last, and the page printed "Doesn't fit." for undecided.
test('22 different lengths: same pile in either order fits; undecided is never shown as no', () => {
  const parts = Array.from({ length: 22 }, (_, i) => ({ name: 'p' + i, len: 64 + i }));
  const boards = [265, 256, 256, 256, 256, 256, 256];
  for (const b of [boards, [...boards].reverse()]) {
    const r = check(b, parts);
    assert.equal(r.status, 'possible', b.map(fmt).join('/'));
  }
  assert.equal(solve(boards, parts, { noGreedy: true }).status, 'undecided');
  assert.equal(verdictLabel('undecided'), "Can't tell.");
  assert.notEqual(verdictLabel('undecided'), verdictLabel('impossible'));
});

test('search stopped early: a reason rule still proves no; without one the result stays undecided', () => {
  const a = check(B('24', '24', '8 1/8'), P, { forceBB: true, noGreedy: true, nodeLimit: 1 });
  assert.equal(a.reason.rule, 'c');
  assert.equal(a.status, 'impossible');
  const b = check(B('36', '36'), P, { forceBB: true, noGreedy: true, nodeLimit: 1 });
  assert.equal(b.reason, null);
  assert.equal(b.status, 'undecided');
});

test('8 boards, 3 birdhouses: add 17⅜, best swap 21½', () => {
  const t = fixTable(B('30', '30', '24', '24', '18', '12', '9', '8'), boxes(P, 3));
  const add = t.rows.find((r) => r.kind === 'add');
  const swaps = t.rows.filter((r) => r.kind === 'swap' && r.status === 'min').map((r) => r.L);
  assert.equal(fmt(add.L), '17⅜');
  assert.equal(fmt(Math.min(...swaps)), '21½');
});

import { feasible, oracleAdd, oracleSwap } from './oracle.js';

// Derived stock. Each box consumes six parts plus six saw cuts on a 72-inch board.
for (const [count, size, jobs, add, swap] of [
  [1, '72', 1], [2, '18½', 1, '17⅜', '35⅛'], [3, '18½', 1],
  [5, '18½', 2, '16⅝', '34⅜'], [6, '18½', 2], [8, '18½', 3, '16⅝', '34⅛']
]) test(`Derived stock: ${count} × ${size}, ${jobs} box(es), ${add ? 'add '+add+' or swap '+swap : 'fits'}`, () => {
  const stock = Array(count).fill(inch(size)), parts = boxes(P, jobs);
  const lens = parts.map(p => p.len);
  const expected = add ? 'impossible' : 'possible';
  function verify(b, status) {
    assert.equal(solve(b, parts).status, status);
    if (jobs === 1) assert.equal(feasible(b, lens), status === 'possible');
    else assert.equal(solve(b, parts, {forceBB:true, noGreedy:true}).status, status);
  }
  verify(stock, expected);
  if (count === 1) assert.deepEqual(boardReport(stock[0], lens).left, inch('18½'));
  if (!add) return;
  for (const row of fixTable(stock, parts).rows) {
    assert.equal(row.status, 'min');
    assert.equal(fmt(row.L), row.kind === 'add' ? add : swap);
    if (jobs === 1) assert.equal(row.L, row.kind === 'add' ? oracleAdd(stock, lens) : oracleSwap(stock, lens, row.slot));
    verify(row.boards, 'possible');
    const shorter = row.boards.slice();
    shorter[row.slot]--;
    verify(shorter, 'impossible');
  }
});

test('oversized numeric strings cannot produce a NaN length', () => {
  const huge = '9'.repeat(400);
  assert.equal(parseLength(huge + '/' + huge).ok, false);
});
