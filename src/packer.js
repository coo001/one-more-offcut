// One More Offcut: cut-list check and "one board" fix finder.
// All lengths are integers in eighths of an inch (8 = 1 in).

export const KERF = 1; // 1/8 in saw kerf (tool assumption, not in the plan drawing)
export const MAX_LEN = 576; // 72 in
export const MAX_BOARDS = 8;
export const MAX_PARTS = 24;
export const DEFAULT_NODE_LIMIT = 200000;

const FRAC = ['', '⅛', '¼', '⅜', '½', '⅝', '¾', '⅞'];

export function fmt(e) {
  const whole = Math.floor(e / 8);
  const rest = e % 8;
  if (whole === 0 && rest === 0) return '0';
  if (whole === 0) return FRAC[rest];
  return String(whole) + FRAC[rest];
}

const UNI = { '⅛': 1, '¼': 2, '⅜': 3, '½': 4, '⅝': 5, '¾': 6, '⅞': 7 };

// Accepts "24", "8 1/8", "8-1/8", "8⅛", "8.125", "3/8". Returns {ok, value} or {ok:false, error}.
export function parseLength(raw) {
  const s = String(raw).trim().replace(/\s*(in|inch|inches|")$/i, '').trim();
  if (s === '') return { ok: false, error: 'empty' };
  let num = null;
  let m;
  if ((m = s.match(/^(\d+)?\s*([⅛¼⅜½⅝¾⅞])$/))) {
    num = (m[1] ? Number(m[1]) : 0) + UNI[m[2]] / 8;
  } else if ((m = s.match(/^(?:(\d+)[\s-]+)?(\d+)\/(\d+)$/))) {
    const den = Number(m[3]);
    if (den === 0) return { ok: false, error: 'not a number' };
    num = (m[1] ? Number(m[1]) : 0) + Number(m[2]) / den;
  } else if (/^\d+(\.\d+)?$/.test(s)) {
    num = Number(s);
  } else {
    return { ok: false, error: 'not a number' };
  }
  if (!Number.isFinite(num)) return { ok: false, error: 'not a number' };
  const eighths = num * 8;
  if (Math.abs(eighths - Math.round(eighths)) > 1e-9) return { ok: false, error: 'use 1/8 in steps' };
  const v = Math.round(eighths);
  if (v <= 0) return { ok: false, error: 'must be more than 0' };
  if (v > MAX_LEN) return { ok: false, error: 'max 72 in' };
  return { ok: true, value: v };
}

// Length a board must have to yield these parts. n parts need n-1 kerfs between them.
export function needed(lens) {
  if (lens.length === 0) return 0;
  let s = 0;
  for (const l of lens) s += l;
  return s + (lens.length - 1) * KERF;
}

// A board fits the parts if it is exactly used up, or if there is room for the end cut too.
export function fitsOn(boardLen, lens) {
  const need = needed(lens);
  if (need === 0) return true;
  const rest = boardLen - need;
  return rest === 0 || rest >= KERF;
}

// Per-board breakdown for a layout: parts + kerf + offcut = board length.
export function boardReport(boardLen, lens) {
  const need = needed(lens);
  if (need === 0) return { used: 0, kerf: 0, left: boardLen };
  const between = (lens.length - 1) * KERF;
  const endCut = boardLen > need ? KERF : 0;
  return { used: need - between, kerf: between + endCut, left: boardLen - need - endCut };
}

// Exact branch and bound. parts: [{name, len}], boards: [len].
// Returns {status: 'possible'|'impossible'|'undecided', nodes, layout}
// layout[b] = list of part indexes on board b (only when possible).
// Used when the count DP below would have too many states (many different part lengths).
export function solveBB(boards, parts, opts = {}) {
  const nodeLimit = opts.nodeLimit ?? DEFAULT_NODE_LIMIT;
  const n = parts.length;
  const order = parts
    .map((p, i) => i)
    .sort((a, b) => parts[b].len - parts[a].len || (parts[a].name < parts[b].name ? -1 : parts[a].name > parts[b].name ? 1 : a - b));
  const lens = order.map((i) => parts[i].len);
  const suffix = new Array(n + 1).fill(0);
  for (let i = n - 1; i >= 0; i--) suffix[i] = suffix[i + 1] + lens[i];

  const k = boards.length;
  const used = new Array(k).fill(0);
  const where = new Array(n).fill(-1);
  const failed = new Set();
  let nodes = 0;
  let hitLimit = false;

  const free = (b) => (used[b] === 0 ? boards[b] : boards[b] - used[b] - KERF);

  function key(i) {
    const st = [];
    for (let b = 0; b < k; b++) st.push(boards[b] * 1024 + used[b]);
    st.sort((x, y) => x - y);
    return i + ':' + st.join(',');
  }

  function dfs(i) {
    if (i === n) return true;
    nodes++;
    if (nodes > nodeLimit) {
      hitLimit = true;
      return false;
    }
    // Lower bound: what is left must fit in the free room of boards that can still take
    // at least the shortest remaining part (kerfs ignored, so this never cuts a real answer).
    const shortest = lens[n - 1];
    let room = 0;
    for (let b = 0; b < k; b++) {
      const f = free(b);
      if (f >= shortest) room += f;
    }
    if (room < suffix[i]) return false;

    const kk = key(i);
    if (failed.has(kk)) return false;

    const p = lens[i];
    const tried = new Set();
    for (let b = 0; b < k; b++) {
      const state = boards[b] * 1024 + used[b];
      if (tried.has(state)) continue; // same length, same cuts so far: same subtree
      tried.add(state);
      const next = used[b] === 0 ? p : used[b] + KERF + p;
      if (next > boards[b]) continue;
      const before = used[b];
      used[b] = next;
      where[i] = b;
      if (dfs(i + 1)) return true;
      used[b] = before;
      if (hitLimit) return false;
    }
    if (!hitLimit) failed.add(kk);
    return false;
  }

  const ok = dfs(0);
  if (ok) {
    const layout = boards.map(() => []);
    for (let i = 0; i < n; i++) layout[where[i]].push(order[i]);
    return { status: 'possible', nodes, layout, method: 'bb' };
  }
  return { status: hitLimit ? 'undecided' : 'impossible', nodes, method: 'bb' };
}

// ---- Count DP -------------------------------------------------------------------------
// Parts with the same length are interchangeable, so a "state" is how many of each length
// are already cut. Boards are filled one at a time; every way a board can take a set of
// counts is tried, so the result is exact (no search limit). A NestWatch box has 4 distinct
// lengths (13 1/2, 9 x3, 8 1/4, 4); four boxes give 5*13*5*5 = 1,625 states.
export const DP_STATE_LIMIT = 300000;

function groupTypes(parts) {
  const byLen = new Map();
  parts.forEach((p, i) => {
    if (!byLen.has(p.len)) byLen.set(p.len, []);
    byLen.get(p.len).push(i);
  });
  const types = [...byLen.entries()].sort((a, b) => b[0] - a[0]).map(([len, idx]) => ({ len, idx }));
  const radix = [];
  let size = 1;
  for (const t of types) {
    radix.push(size);
    size *= t.idx.length + 1;
  }
  return { types, radix, size };
}

export function dpSize(parts) {
  return groupTypes(parts).size;
}

// Fills `boards` in order. Returns per-layer parent tables so any reached state can be
// turned back into a layout.
function runDP(boards, g) {
  const { types, radix, size } = g;
  const T = types.length;
  let reach = new Uint8Array(size);
  reach[0] = 1;
  const layers = [];
  let steps = 0;
  const placed = new Array(T).fill(0);
  const add = new Array(T).fill(0);
  for (const B of boards) {
    const next = new Uint8Array(size);
    const from = new Int32Array(size).fill(-1);
    const pat = new Int32Array(size).fill(-1);
    for (let s = 0; s < size; s++) {
      if (!reach[s]) continue;
      let r = s;
      for (let t = T - 1; t >= 0; t--) {
        placed[t] = Math.floor(r / radix[t]);
        r -= placed[t] * radix[t];
      }
      // enumerate how many of each type go on this board
      const rec = (t, sum, cnt, delta) => {
        if (t === T) {
          steps++;
          const ns = s + delta;
          if (!next[ns]) {
            next[ns] = 1;
            from[ns] = s;
            pat[ns] = delta;
          }
          return;
        }
        const left = types[t].idx.length - placed[t];
        for (let a = 0; a <= left; a++) {
          const c = cnt + a;
          const len = sum + a * types[t].len;
          const need = c === 0 ? 0 : len + (c - 1) * KERF;
          if (need > B) break;
          rec(t + 1, len, c, delta + a * radix[t]);
        }
      };
      rec(0, 0, 0, 0);
    }
    layers.push({ from, pat });
    reach = next;
  }
  return { reach, layers, steps };
}

function decode(state, g) {
  const out = new Array(g.types.length);
  let r = state;
  for (let t = g.types.length - 1; t >= 0; t--) {
    out[t] = Math.floor(r / g.radix[t]);
    r -= out[t] * g.radix[t];
  }
  return out;
}

// Turn the reached end state back into part indexes per board (+ the rest, if any).
function layoutFrom(endState, run, g, nBoards) {
  const per = [];
  let s = endState;
  for (let k = nBoards - 1; k >= 0; k--) {
    const { from, pat } = run.layers[k];
    per[k] = decode(pat[s], g);
    s = from[s];
  }
  const used = new Array(g.types.length).fill(0);
  const layout = per.map((counts) => {
    const ids = [];
    counts.forEach((c, t) => {
      for (let j = 0; j < c; j++) ids.push(g.types[t].idx[used[t]++]);
    });
    return ids;
  });
  const rest = [];
  g.types.forEach((t, ti) => {
    for (let j = used[ti]; j < t.idx.length; j++) rest.push(t.idx[j]);
  });
  return { layout, rest };
}

function needOfState(state, g) {
  const placed = decode(state, g);
  let sum = 0;
  let c = 0;
  g.types.forEach((t, i) => {
    const left = t.idx.length - placed[i];
    sum += left * t.len;
    c += left;
  });
  return c === 0 ? 0 : sum + (c - 1) * KERF;
}

export function solveDP(boards, parts) {
  const g = groupTypes(parts);
  const run = runDP(boards, g);
  const full = g.size - 1;
  if (run.reach[full]) {
    const { layout } = layoutFrom(full, run, g, boards.length);
    return { status: 'possible', nodes: run.steps, layout, method: 'dp' };
  }
  return { status: 'impossible', nodes: run.steps, method: 'dp' };
}

// Exact shortest extra board next to `others`: the smallest "what is left" over every
// reachable state. 0 means the others already do the job.
function dpShortestExtra(others, parts, g) {
  const run = runDP(others, g);
  let best = Infinity;
  let bestState = -1;
  for (let s = 0; s < g.size; s++) {
    if (!run.reach[s]) continue;
    const L = needOfState(s, g);
    if (L < best) {
      best = L;
      bestState = s;
    }
  }
  if (best === Infinity || best > MAX_LEN) return { status: 'none', nodes: run.steps };
  const { layout, rest } = layoutFrom(bestState, run, g, others.length);
  return { status: 'min', L: best, layout, rest, nodes: run.steps };
}

// Quick layout attempt for the branch-and-bound path: longest part first, onto the board
// whose free room is smallest but still enough. It can only find layouts, never rule one out,
// so it runs before the search and a miss changes nothing. Board order does not matter here,
// which is what made the search alone give different answers for the same pile.
export function greedyFit(boards, parts) {
  const order = parts.map((p, i) => i).sort((a, b) => parts[b].len - parts[a].len || a - b);
  const used = boards.map(() => 0);
  const layout = boards.map(() => []);
  for (const i of order) {
    const p = parts[i].len;
    let pick = -1;
    let pickFree = Infinity;
    for (let b = 0; b < boards.length; b++) {
      const next = used[b] === 0 ? p : used[b] + KERF + p;
      if (next > boards[b]) continue;
      const freeAfter = boards[b] - next;
      if (freeAfter < pickFree) {
        pick = b;
        pickFree = freeAfter;
      }
    }
    if (pick < 0) return null;
    used[pick] = used[pick] === 0 ? p : used[pick] + KERF + p;
    layout[pick].push(i);
  }
  return layout;
}

export function solve(boards, parts, opts = {}) {
  if (!opts.forceBB && dpSize(parts) <= DP_STATE_LIMIT) return solveDP(boards, parts);
  if (!opts.noGreedy) {
    const g = greedyFit(boards, parts);
    if (g) return { status: 'possible', nodes: 0, layout: g, method: 'greedy' };
  }
  return solveBB(boards, parts, opts);
}

// Headline for a check result. 'undecided' gets its own words: the search stopped without
// finding a layout or ruling one out, which is not the same as "doesn't fit".
export function verdictLabel(status) {
  if (status === 'possible') return 'Fits.';
  if (status === 'impossible') return "Doesn't fit.";
  return "Can't tell.";
}

const sumOf = (xs) => xs.reduce((a, b) => a + b, 0);

function nameList(items) {
  if (items.length === 1) return items[0];
  if (items.length === 2) return items[0] + ' and ' + items[1];
  return items.slice(0, -1).join(', ') + ' and ' + items[items.length - 1];
}

function boardsPhrase(lens) {
  const sorted = [...lens].sort((a, b) => b - a);
  const same = sorted.every((x) => x === sorted[0]);
  if (sorted.length === 1) return 'the ' + fmt(sorted[0]) + ' in board';
  if (same) return 'the ' + (sorted.length === 2 ? 'two' : sorted.length) + ' ' + fmt(sorted[0]) + ' in boards';
  return 'the ' + nameList(sorted.map(fmt)) + ' in boards';
}

// Short reasons a person can check with addition. Kerf is left out, so each one is a
// lower bound that holds with kerf too. Returns null if none applies.
export function explain(boards, parts) {
  if (parts.length === 0 || boards.length === 0) return null;
  const maxBoard = Math.max(...boards);
  const longest = [...parts].sort((a, b) => b.len - a.len)[0];
  if (longest.len > maxBoard) {
    return {
      rule: 'a',
      text: `The ${fmt(longest.len)} in ${longest.name} is longer than every board (longest is ${fmt(maxBoard)} in).`,
      check: { part: longest.len, maxBoard },
    };
  }
  const partSum = sumOf(parts.map((p) => p.len));
  const boardSum = sumOf(boards);
  if (partSum > boardSum) {
    return {
      rule: 'b',
      text: `The parts add up to ${fmt(partSum)} in, but all boards together are ${fmt(boardSum)} in.`,
      check: { partSum, boardSum },
    };
  }
  const thresholds = [...new Set(parts.map((p) => p.len))].sort((a, b) => b - a);
  for (const t of thresholds) {
    const big = parts.filter((p) => p.len >= t);
    const small = parts.filter((p) => p.len < t);
    const shortBoards = boards.filter((b) => b < t);
    const longBoards = boards.filter((b) => b >= t);
    if (shortBoards.length === 0 || longBoards.length === 0) continue;
    const bigSum = sumOf(big.map((p) => p.len));
    const longSum = sumOf(longBoards);
    if (bigSum > longSum) {
      const sp = boardsPhrase(shortBoards);
      const first =
        small.length === 0
          ? `${cap(sp)} ${shortBoards.length === 1 ? 'is' : 'are'} shorter than every part.`
          : `${cap(sp)} ${shortBoards.length === 1 ? 'is' : 'are'} shorter than every part except the ${nameList(small.map((p) => fmt(p.len) + ' in ' + p.name))}.`;
      const sumText = big.map((p) => fmt(p.len)).join(' + ');
      const second =
        small.length === 0
          ? `All parts add up to ${sumText} = ${fmt(bigSum)} in, but ${boardsPhrase(longBoards)} hold ${fmt(longSum)} in.`
          : `The other ${big.length === 1 ? 'part is' : big.length + ' parts add up to'} ${big.length === 1 ? '' : sumText + ' = '}${fmt(bigSum)} in, but ${boardsPhrase(longBoards)} hold${longBoards.length === 1 ? 's' : ''} ${fmt(longSum)} in.`;
      return {
        rule: 'c',
        text: first + ' ' + second,
        short: fmt(bigSum - longSum),
        check: { t, big: big.map((p) => p.len), longBoards, shortBoards, bigSum, longSum },
      };
    }
  }
  return null;
}

function cap(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// Shortest single board L (eighths) that makes the job possible when swapped in at slot s
// (kind 'swap') or added as a new board (kind 'add'). Call only when the original stock is
// proven impossible. L can be shown as a minimum only when L works (layout found) and L-1/8
// is proven impossible. If the search limit is hit, only the proven bracket is returned.
export function shortestBoard(boards, parts, kind, slot, opts = {}) {
  if (!opts.forceBB && dpSize(parts) <= DP_STATE_LIMIT) return dpShortest(boards, parts, kind, slot);
  const make = (L) => {
    if (kind === 'add') return [...boards, L];
    const b = [...boards];
    b[slot] = L;
    return b;
  };
  // Proven impossible lower end: the original length for a swap (that is the original stock),
  // and 0 (no extra board) for an add.
  let lo = kind === 'add' ? 0 : boards[slot];
  let hi = MAX_LEN;
  let solves = 0;
  let nodes = 0;
  if (lo >= hi) return { status: 'none', solves, nodes };
  const top = solveBB(make(hi), parts, opts);
  solves++;
  nodes += top.nodes;
  if (top.status === 'impossible') return { status: 'none', solves, nodes };
  if (top.status === 'undecided') return { status: 'range', lo, hi: null, solves, nodes };
  let best = top;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    const r = solveBB(make(mid), parts, opts);
    solves++;
    nodes += r.nodes;
    if (r.status === 'possible') {
      hi = mid;
      best = r;
    } else if (r.status === 'impossible') {
      lo = mid;
    } else {
      return { status: 'range', lo, hi, solves, nodes };
    }
  }
  return { status: 'min', L: hi, layout: best.layout, boards: make(hi), solves, nodes };
}

function dpShortest(boards, parts, kind, slot) {
  const g = groupTypes(parts);
  const others = kind === 'add' ? boards : boards.filter((_, i) => i !== slot);
  const r = dpShortestExtra(others, parts, g);
  if (r.status === 'none') return { status: 'none', solves: 1, nodes: r.nodes, method: 'dp' };
  // Place the new board at its slot in the layout.
  const at = kind === 'add' ? boards.length : slot;
  const layout = [...r.layout];
  layout.splice(at, 0, r.rest);
  const newBoards = kind === 'add' ? [...boards, r.L] : boards.map((b, i) => (i === slot ? r.L : b));
  return { status: 'min', L: r.L, layout, boards: newBoards, solves: 1, nodes: r.nodes, method: 'dp' };
}

export function check(boards, parts, opts = {}) {
  const t0 = now();
  const r = solve(boards, parts, opts);
  const out = { ...r, ms: 0 };
  if (r.status !== 'possible') out.reason = explain(boards, parts);
  // Each reason rule is a proof on its own (kerf left out), so a search that stopped early
  // is still a proven "no" when one of them applies.
  if (r.status === 'undecided' && out.reason) out.status = 'impossible';
  out.ms = now() - t0;
  return out;
}

// Fix table: an add row plus one swap row per board.
export function fixTable(boards, parts, opts = {}) {
  const t0 = now();
  const rows = [];
  // The add row is offered next to 8 boards too (it is the shortest fix by definition), so a fix
  // can make a ninth board. Past that there is no tenth: with 9 boards only swaps are offered.
  if (boards.length <= MAX_BOARDS) rows.push({ kind: 'add', slot: boards.length, ...shortestBoard(boards, parts, 'add', 0, opts) });
  boards.forEach((_, s) => rows.push({ kind: 'swap', slot: s, ...shortestBoard(boards, parts, 'swap', s, opts) }));
  const mins = rows.filter((r) => r.status === 'min').map((r) => r.L);
  const best = mins.length ? Math.min(...mins) : null;
  // Highlight only when no row is undecided: a bracket could hide something shorter.
  const anyRange = rows.some((r) => r.status === 'range');
  for (const r of rows) r.best = !anyRange && best !== null && r.status === 'min' && r.L === best;
  return { rows, best: anyRange ? null : best, anyRange, ms: now() - t0 };
}

function now() {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

// NestWatch birdhouse, 3/4 in stock (Cornell Lab NestWatch curriculum 2018, p.11 "Nest Box Lumber Cut List": 13½ back, 8¼ roof, 9 front, 9 side, 9 side, 4 floor).
export const NESTWATCH = [
  { name: 'back', len: 108 },
  { name: 'roof', len: 66 },
  { name: 'front', len: 72 },
  { name: 'side', len: 72 },
  { name: 'side', len: 72 },
  { name: 'floor', len: 32 },
];

export function boxes(plan, n) {
  if (n === 1) return plan.map((p) => ({ ...p }));
  const out = [];
  for (let b = 1; b <= n; b++) for (const p of plan) out.push({ name: `${p.name} #${b}`, len: p.len });
  return out;
}
