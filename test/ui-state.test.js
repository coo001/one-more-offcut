// Regression tests for the page state after "Try" (app/model.js). Both bugs were found by the
// v2 review, which ran app.js against a stub DOM:
//   1. Try swap C 8¼ on 24 / 24 / 8⅛, then edit A to 24⅛: the page said "No new board needed."
//      while C was still only proposed. The pile you own (24⅛ / 24 / 8⅛) does not fit.
//   2. 8 boards, 3 birdhouses, Try add 17⅜ (board I), then 4 birdhouses: the fix table offered
//      "Add a new board undefined", a tenth board with no letter.
// These run the same functions the page calls, in Node, without a browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { check, fixTable, parseLength, boxes, NESTWATCH, MAX_BOARDS, fmt } from '../src/packer.js';
import { applyTry, ownedRows, fitsSentence, letter, jobKey, repeatedBoards, boxYield } from '../app/model.js';

const rows = (lens, tag = 'example') => lens.map((len) => ({ len, tag }));
const lensOf = (rs) => rs.map((b) => parseLength(b.len).value);
const PILE8 = ['30', '30', '24', '24', '18', '12', '9', '8'];

test('swap C to 8¼, then edit A: no "No new board needed" while C is only proposed', () => {
  const parts = boxes(NESTWATCH, 1);
  let rs = rows(['24', '24', '8 1/8']);
  const t = fixTable(lensOf(rs), parts);
  const swapC = t.rows.find((r) => r.kind === 'swap' && r.slot === 2);
  assert.equal(fmt(swapC.L), '8¼');
  rs = applyTry(rs, 'swap', 2, swapC.L);
  assert.equal(rs[2].tag, 'proposed');
  rs[0].len = '24 1/8'; // the edit from the review
  assert.equal(check(lensOf(rs), parts).status, 'possible');
  assert.equal(check(lensOf(ownedRows(rs)), parts).status, 'impossible', 'the boards you own still do not fit');
  const s = fitsSentence(rs, parts);
  assert.doesNotMatch(s, /No new board needed/);
  assert.doesNotMatch(s, /no new board is needed/);
  assert.match(s, /board C at 8¼ in \(originally 8⅛ in\)/);
});

test('once the proposed board is marked measured, no new board is needed', () => {
  const parts = boxes(NESTWATCH, 1);
  const rs = applyTry(rows(['24', '24', '8 1/8'], 'measured'), 'swap', 2, 66);
  rs[2].tag = 'measured';
  assert.match(fitsSentence(rs, parts), /No new board needed\.$/);
});

test('if the boards you own fit on their own, the proposed board is called unnecessary', () => {
  const parts = boxes(NESTWATCH, 1);
  const rs = applyTry(rows(['24', '24'], 'measured'), 'add', 2, 66);
  rs[0].len = '36'; // now 36 + 24 fits without the added 8¼
  assert.equal(check(lensOf(ownedRows(rs)), parts).status, 'possible');
  assert.match(fitsSentence(rs, parts), /fit everything on their own, so no new board is needed/);
});

test('8 boards, 3 birdhouses: add 17⅜ makes board I; at 4 birdhouses no tenth board is offered', () => {
  const p3 = boxes(NESTWATCH, 3);
  let rs = rows(PILE8);
  const t3 = fixTable(lensOf(rs), p3);
  const add = t3.rows.find((r) => r.kind === 'add');
  assert.equal(fmt(add.L), '17⅜');
  rs = applyTry(rs, 'add', add.slot, add.L);
  assert.equal(rs.length, 9);
  assert.equal(letter(8), 'I');
  const s3 = fitsSentence(rs, p3);
  assert.match(s3, /a new 17⅜ in board I/);

  const p4 = boxes(NESTWATCH, 4);
  assert.equal(check(lensOf(rs), p4).status, 'impossible');
  const t4 = fixTable(lensOf(rs), p4);
  assert.equal(t4.rows.filter((r) => r.kind === 'add').length, 0, 'no add row past the ninth board');
  assert.equal(t4.rows.length, 9);
  for (const r of t4.rows) {
    assert.ok(r.slot < 9);
    assert.notEqual(letter(r.slot), undefined);
    assert.doesNotMatch(letter(r.slot), /undefined/);
  }
  assert.ok(rs.length <= MAX_BOARDS + 1);
});

test('letters never print undefined', () => {
  for (let i = 0; i < 12; i++) assert.doesNotMatch(String(letter(i)), /undefined/);
});

test('the "is L the shortest?" line is tied to the exact job it was tried on', () => {
  const parts = boxes(NESTWATCH, 1);
  const rs = applyTry(rows(['24', '24', '8 1/8']), 'swap', 2, 66);
  const k = jobKey(lensOf(rs), parts);
  const edited = rs.map((b) => ({ ...b }));
  edited[0].len = '24 1/8';
  assert.notEqual(jobKey(lensOf(edited), parts), k);
  assert.notEqual(jobKey(lensOf(rs), boxes(NESTWATCH, 2)), k);
});

test('Try keeps the replaced board so Back and the owned pile can be rebuilt', () => {
  const rs0 = rows(PILE8);
  const rs = applyTry(rs0, 'swap', 7, 172);
  assert.deepEqual(rs[7].was, { len: '8', tag: 'example' });
  assert.deepEqual(ownedRows(rs).map((b) => b.len), PILE8);
  assert.deepEqual(rs0.map((b) => b.len), PILE8, 'the rows before Try are not changed');
});

test('Try add I, switch to four boxes, swap I, then return to three boxes', () => {
  const original = rows(PILE8);
  const added = applyTry(original, 'add', 8, 139);
  const swap = fixTable(lensOf(added), boxes(NESTWATCH, 4)).rows.find(r => r.slot === 8);
  assert.equal(fmt(swap.L), '68¼');
  const replaced = applyTry(added, 'swap', 8, swap.L);
  assert.doesNotMatch(fitsSentence(replaced, boxes(NESTWATCH, 3)), /no new board/i);
  assert.deepEqual(ownedRows(replaced), original);
});

test('two swaps on C preserve the first physical board', () => {
  const original = rows(['24', '24', '8 1/8'], 'measured');
  const once = applyTry(original, 'swap', 2, 66);
  const twice = applyTry(once, 'swap', 2, 72);
  assert.deepEqual(ownedRows(twice), original);
  assert.doesNotMatch(fitsSentence(twice, NESTWATCH), /no new board/i);
});

test('retagging a suggestion cannot confirm it without measurement', () => {
  const original = rows(PILE8);
  const trial = applyTry(original, 'add', 8, 139);
  for (const tag of ['simulated', 'not set', 'example', 'proposed']) {
    trial[8].tag = tag;
    assert.doesNotMatch(fitsSentence(trial, boxes(NESTWATCH, 3)), /no new board/i);
    assert.deepEqual(ownedRows(trial), original);
  }
});

test('alternate spellings flag duplicates without merging physical boards', () => {
  const lengths = lensOf(rows(['8¼','8.25','8 1/4','24','24']));
  assert.deepEqual(repeatedBoards(lengths), ['A/B/C · 3 × 8¼ in','D/E · 2 × 24 in']);
  assert.equal(lengths.length, 5);
});
test('examples and unverified input cannot certify a physical bin', () => {
  for (const tag of ['example','simulated','derived','not set']) {
    assert.doesNotMatch(fitsSentence(rows(['72'], tag), NESTWATCH), /no new board/i);
  }
});

test('yield counts complete boxes and caps the answer at four', () => {
  for (const [n, expected] of [[2,0],[3,1],[5,1],[6,2],[8,2]]) {
    assert.equal(boxYield(Array(n).fill(148)), expected);
  }
  assert.equal(boxYield(Array(8).fill(576)), 4);
  assert.equal(boxYield(lensOf(rows(PILE8))), 2);
});
