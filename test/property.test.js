// Random cross-check of src/packer.js against the subset-DP oracle in test/oracle.js.
// Run counts come from env so the same file serves quick runs and the long log run.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { solve, solveBB, solveDP, fixTable, explain, fitsOn, boxes, NESTWATCH, MAX_LEN, greedyFit } from '../src/packer.js';
import { feasible, oracleAdd, oracleSwap } from './oracle.js';

const RUNS = Number(process.env.OMO_RUNS || 300);
const SEED = Number(process.env.OMO_SEED || 20261225);

// Lengths in eighths. Parts 1 to 36 in, boards 1 to 48 in. Up to 8 parts, up to 4 boards.
const partLen = fc.integer({ min: 8, max: 288 });
const boardLen = fc.integer({ min: 8, max: 384 });
const instance = fc.record({
  parts: fc.array(partLen, { minLength: 1, maxLength: 8 }),
  boards: fc.array(boardLen, { minLength: 1, maxLength: 4 }),
});
// Lengths drawn near each other so that 1/8 in boundaries come up often.
const tight = fc
  .record({
    parts: fc.array(fc.integer({ min: 24, max: 120 }), { minLength: 2, maxLength: 7 }),
    slack: fc.array(fc.integer({ min: -6, max: 6 }), { minLength: 1, maxLength: 3 }),
  })
  .map(({ parts, slack }) => {
    const total = parts.reduce((a, b) => a + b, 0) + parts.length;
    const per = Math.max(8, Math.round(total / (slack.length + 0.5)));
    return { parts, boards: slack.map((d) => Math.min(MAX_LEN, Math.max(8, per + d))) };
  });

const asParts = (lens) => lens.map((len, i) => ({ name: 'p' + i, len }));

function validLayout(boards, parts, layout) {
  const seen = new Array(parts.length).fill(0);
  layout.forEach((ids, b) => {
    for (const i of ids) seen[i]++;
    assert.ok(fitsOn(boards[b], ids.map((i) => parts[i].len)), 'board ' + b + ' overfilled');
  });
  assert.ok(seen.every((c) => c === 1), 'part missing or used twice');
}

const cfg = { numRuns: RUNS, seed: SEED };

const ENGINES = [['dp', {}], ['bb', { forceBB: true, noGreedy: true }]];
for (const [label, arb] of [['wide', instance], ['tight', tight]]) for (const [eng, opt] of ENGINES) {
  test(`check() agrees with oracle and layouts are valid (${label}, ${eng})`, async () => {
    await fc.assert(
      fc.property(arb, ({ parts: lens, boards }) => {
        const parts = asParts(lens);
        const r = solve(boards, parts, opt);
        const truth = feasible(boards, lens);
        assert.notEqual(r.status, 'undecided');
        assert.equal(r.status === 'possible', truth);
        if (r.status === 'possible') validLayout(boards, parts, r.layout);
      }),
      cfg,
    );
  });

  if (eng === 'dp') test(`reason sentences are only given for impossible stock, and their numbers hold (${label})`, async () => {
    await fc.assert(
      fc.property(arb, ({ parts: lens, boards }) => {
        const parts = asParts(lens);
        const why = explain(boards, parts);
        if (!why) return;
        assert.equal(feasible(boards, lens), false, 'reason given for a stock that works');
        const sum = (xs) => xs.reduce((a, b) => a + b, 0);
        if (why.rule === 'a') assert.ok(why.check.part > Math.max(...boards));
        if (why.rule === 'b') assert.ok(sum(lens) > sum(boards));
        if (why.rule === 'c') {
          const { t, big, longBoards, shortBoards, bigSum, longSum } = why.check;
          assert.deepEqual([...big].sort(), lens.filter((l) => l >= t).sort());
          assert.equal(sum(big), bigSum);
          assert.equal(sum(longBoards), longSum);
          assert.ok(bigSum > longSum);
          assert.ok(shortBoards.every((b) => b < Math.min(...big)));
          assert.deepEqual([...longBoards, ...shortBoards].sort(), [...boards].sort());
        }
      }),
      cfg,
    );
  });

  test(`fix table minimums equal oracle for add and swap (${label}, ${eng})`, async () => {
    await fc.assert(
      fc.property(arb, ({ parts: lens, boards }) => {
        const parts = asParts(lens);
        fc.pre(!feasible(boards, lens));
        const t = fixTable(boards, parts, opt);
        for (const row of t.rows) {
          const want = row.kind === 'add' ? oracleAdd(boards, lens) : oracleSwap(boards, lens, row.slot);
          if (want === Infinity) assert.equal(row.status, 'none', JSON.stringify(row));
          else {
            assert.equal(row.status, 'min', JSON.stringify(row));
            assert.equal(row.L, want);
            validLayout(row.boards, parts, row.layout);
            const shorter = row.kind === 'add' ? [...boards, row.L - 1] : boards.map((b, i) => (i === row.slot ? row.L - 1 : b));
            if (row.L - 1 > 0) assert.equal(feasible(shorter, lens), false, '1/8 shorter should fail');
          }
        }
      }),
      cfg,
    );
  });
}

test('greedy pre-check: any layout it returns is valid and real', async () => {
  await fc.assert(
    fc.property(instance, ({ parts: lens, boards }) => {
      const parts = asParts(lens);
      const g = greedyFit(boards, parts);
      if (g) {
        assert.ok(feasible(boards, lens));
        validLayout(boards, parts, g);
      }
    }),
    cfg,
  );
});

test('monotone: if a board of L works, L + 1/8 works too', async () => {
  await fc.assert(
    fc.property(instance, fc.integer({ min: 8, max: MAX_LEN - 1 }), ({ parts: lens, boards }, L) => {
      const parts = asParts(lens);
      const a = solve([...boards, L], parts).status;
      const b = solve([...boards, L + 1], parts).status;
      if (a === 'possible') assert.equal(b, 'possible');
    }),
    cfg,
  );
});

test('search limit: undecided rows never show a minimum, brackets contain the truth', async () => {
  let ranges = 0;
  await fc.assert(
    fc.property(instance, fc.integer({ min: 1, max: 40 }), ({ parts: lens, boards }, limit) => {
      const parts = asParts(lens);
      fc.pre(!feasible(boards, lens));
      const t = fixTable(boards, parts, { nodeLimit: limit, forceBB: true });
      for (const row of t.rows) {
        const want = row.kind === 'add' ? oracleAdd(boards, lens) : oracleSwap(boards, lens, row.slot);
        if (row.status === 'min') assert.equal(row.L, want);
        if (row.status === 'none') assert.equal(want, Infinity);
        if (row.status === 'range') {
          ranges++;
          assert.ok(want > row.lo, 'truth below proven-impossible end');
          if (row.hi !== null && want !== Infinity) assert.ok(want <= row.hi, 'truth above proven-possible end');
          assert.equal(row.best, false);
        }
      }
      if (t.anyRange) assert.equal(t.best, null);
    }),
    cfg,
  );
  assert.ok(ranges > 0, 'low limits should produce some undecided rows');
});

// Full page size (8 boards, up to 4 NestWatch boxes = 24 parts) is past the oracle, so the two
// engines check each other: whenever branch and bound gives a definite answer, it must match.
test('dp and branch and bound agree on full-size NestWatch jobs', async (t) => {
  let compared = 0, generated = 0, skipped = 0, full = 0, fullCompared = 0;
  await fc.assert(
    fc.property(
      fc.integer({ min: 1, max: 4 }),
      fc.array(fc.integer({ min: 32, max: 384 }), { minLength: 1, maxLength: 8 }),
      (n, boards) => {
        const parts = boxes(NESTWATCH, n);
        const a = solveDP(boards, parts);
        const b = solveBB(boards, parts, { nodeLimit: 20000 });
        generated++;
        const isFull = n === 4 && boards.length === 8;
        if (isFull) full++;
        validLayoutIf(boards, parts, a);
        if (b.status === 'undecided') { skipped++; return; }
        compared++;
        if (isFull) fullCompared++;
        assert.equal(a.status, b.status);
        validLayoutIf(boards, parts, b);
      },
    ),
    { numRuns: Math.max(50, Math.floor(RUNS / 3)), seed: SEED },
  );
  // Counts include fast-check's shrink runs if a property ever fails; on a pass they are the
  // generated jobs. Jobs where branch and bound hit its 20,000-node limit are not compared.
  t.diagnostic(`engine comparison: ${generated} jobs, ${skipped} skipped (branch and bound undecided), ${compared} compared; 8 boards x 4 birdhouses: ${full} jobs, ${fullCompared} compared`);
  assert.ok(compared > 0);
});

function validLayoutIf(boards, parts, r) {
  if (r.status === 'possible') validLayout(boards, parts, r.layout);
}
