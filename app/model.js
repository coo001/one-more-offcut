// Page state that does not touch the DOM, so the Try / edit / Back paths can be tested in Node.
// A board row is { len: string, tag: string, was?: { len, tag } | null }.
// A row with tag 'proposed' came from the fix table and is not in the bin yet. `was` holds the
// row it replaced (a swap) or null (an add), so the page can always rebuild the pile you own.
import { parseLength, fmt, solve, NESTWATCH, boxes } from '../src/packer.js';

export const LETTERS = 'ABCDEFGHI'; // A to H typed in, I only from a fix that adds a ninth board
export function letter(i) {
  return LETTERS[i] || `#${i + 1}`;
}

const FRAC = { '⅛': '1/8', '¼': '1/4', '⅜': '3/8', '½': '1/2', '⅝': '5/8', '¾': '3/4', '⅞': '7/8' };
export function typed(L) {
  return fmt(L).replace(/([⅛¼⅜½⅝¾⅞])/, (c) => ' ' + FRAC[c]).trim();
}

// Press "Try" on a fix row. Returns the new rows; the old ones are kept by the caller for Back.
export function applyTry(rows, kind, slot, L) {
  const next = rows.map((b) => ({ ...b }));
  if (kind === 'add') next.push({ len: typed(L), tag: 'proposed', was: null });
  else {
    const b = rows[slot];
    next[slot] = { len: typed(L), tag: 'proposed', was: original(b) };
  }
  return next;
}

// A trial has its own immutable baseline, including null for an extra board.
// Retagging it as an example or clearing the tag never commits a suggestion.
function original(b) {
  if (b.tag !== 'measured' && Object.hasOwn(b, 'was')) return b.was;
  if (['proposed','simulated'].includes(b.tag)) return null;
  return { len: b.len, tag: b.tag };
}

export function ownedRows(rows) {
  return rows.map(original).filter(Boolean);
}

export function repeatedBoards(lens) {
  const groups = new Map();
  lens.forEach((len, i) => {
    if (!groups.has(len)) groups.set(len, []);
    groups.get(len).push(letter(i));
  });
  return [...groups].filter(([, ids]) => ids.length > 1)
    .map(([len, ids]) => ids.join('/') + ' · ' + ids.length + ' × ' + fmt(len) + ' in');
}

function lengths(rows) {
  const lens = [];
  for (const b of rows) {
    const r = parseLength(b.len);
    if (!r.ok) return null;
    lens.push(r.value);
  }
  return lens;
}

// Sentence after "Fits." Called only when the rows on screen (proposed ones included) fit.
export function fitsSentence(rows, parts) {
  const n = rows.length;
  const all = `All ${parts.length} parts come out of ${n === 1 ? 'this board' : 'these ' + n + ' boards'}.`;
  const trials = rows.map((b,i) => ({b,i})).filter(({b}) =>
    b.tag !== 'measured' && (Object.hasOwn(b, 'was') || b.tag === 'proposed'));
  const measured = lengths(ownedRows(rows).filter(b => b.tag === 'measured'));
  const confirmed = measured?.length && solve(measured, parts).status === 'possible';
  if (confirmed) return all + (trials.length
    ? ' The measured boards fit everything on their own, so no new board is needed.'
    : ' No new board needed.');
  if (!trials.length) return all + ' Check the dimensions against the actual stock before cutting.';
  const names = trials.map(({ b, i }) => {
    const len = fmt(parseLength(b.len).value);
    return b.was ? `board ${letter(i)} at ${len} in (originally ${fmt(parseLength(b.was.len).value)} in)`
      : `a new ${len} in board ${letter(i)}`;
  });
  return `${all} This layout uses ${names.join(' and ')}. Confirm each trial piece in the bin and mark it measured.`;
}

// Key for the "is L the shortest?" line: only valid for the boards and parts it was tried on.
export function jobKey(lens, parts) {
  return lens.join(',') + '|' + parts.map((p) => p.len).join(',');
}

// The default curriculum uses six pieces per box. The UI supports at most four.
// Monotonicity lets us stop at the first impossible quantity.
export function boxYield(boards) {
  let count = 0;
  while (count < 4 && solve(boards, boxes(NESTWATCH, count+1)).status === 'possible') count++;
  return count;
}
