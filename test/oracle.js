// Independent reference: subset DP over part masks. Shares no search code with src/packer.js
// (only the cut rule, restated here). Exponential, so tests keep it to about 10 parts.

const KERF = 1;

function need(lens, mask) {
  let s = 0;
  let c = 0;
  for (let i = 0; i < lens.length; i++) if (mask & (1 << i)) {
    s += lens[i];
    c++;
  }
  return c === 0 ? 0 : s + (c - 1) * KERF;
}

function fits(boardLen, n) {
  if (n === 0) return true;
  const rest = boardLen - n;
  return rest === 0 || rest >= KERF;
}

// Set of part masks that the boards can produce together.
export function reachable(boards, lens) {
  const n = lens.length;
  const full = (1 << n) - 1;
  const needs = new Int32Array(full + 1);
  for (let m = 0; m <= full; m++) needs[m] = need(lens, m);
  let reach = new Uint8Array(full + 1);
  reach[0] = 1;
  for (const B of boards) {
    const next = new Uint8Array(full + 1);
    for (let m = 0; m <= full; m++) {
      if (!reach[m]) continue;
      const free = full & ~m;
      // every subset s of free, including the empty one
      for (let s = free; ; s = (s - 1) & free) {
        if (fits(B, needs[s])) next[m | s] = 1;
        if (s === 0) break;
      }
    }
    reach = next;
  }
  return { reach, needs, full };
}

export function feasible(boards, lens) {
  const { reach, full } = reachable(boards, lens);
  return reach[full] === 1;
}

// Shortest board that, added to `others`, makes everything fit. 0 = not needed.
// Infinity = no board up to maxLen.
export function shortestExtra(others, lens, maxLen = 576) {
  const { reach, needs, full } = reachable(others, lens);
  let best = Infinity;
  for (let m = 0; m <= full; m++) {
    if (!reach[m]) continue;
    const L = needs[full & ~m];
    if (L < best) best = L;
  }
  return best <= maxLen ? best : Infinity;
}

export function oracleAdd(boards, lens) {
  return shortestExtra(boards, lens);
}

export function oracleSwap(boards, lens, slot) {
  const others = boards.filter((_, i) => i !== slot);
  return shortestExtra(others, lens);
}
