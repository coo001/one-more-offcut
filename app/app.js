import rough from './vendor/rough.esm.js';
import { parseLength, fmt, check, fixTable, explain, boardReport, boxes, MAX_BOARDS, MAX_PARTS, solve, verdictLabel, dpSize, DP_STATE_LIMIT } from '../src/packer.js';
import { letter, applyTry, fitsSentence, jobKey, repeatedBoards, boxYield } from './model.js';

const NESTWATCH_TEXT = ['back, 13 1/2', 'roof, 8 1/4', 'front, 9', 'side, 9', 'side, 9', 'floor, 4'].join('\n');
// 'not set' is the default: a typed number is not called measured until someone says so.
// 'proposed' marks a board the fix table suggested; it is not in the pile yet.
const TAGS = ['not set', 'measured', 'example', 'derived', 'simulated', 'proposed'];
const EXAMPLES = {
  ex1: { boards: ['24', '24', '8 1/8'], tag: 'example' },
  source: { boards: ['72'], tag: 'derived' },
  five: { boards: Array(5).fill('18 1/2'), tag: 'derived', boxes: 2 },
  six: { boards: Array(6).fill('18 1/2'), tag: 'derived', boxes: 2 },
  // Eight boards, three birdhouses: the shortest fix (add 17⅜) is not any part's length.
  ex3: { boards: ['30', '30', '24', '24', '18', '12', '9', '8'], tag: 'example', boxes: 3 },
  clear: { boards: ['', ''], tag: 'not set' },
};

const state = {
  boards: EXAMPLES.ex1.boards.map((len) => ({ len, tag: 'example' })),
  planText: NESTWATCH_TEXT,
  boxes: 1,
  before: null, // the pile before the first Try, for Back; kept while you edit
  tried: null, // {kind, slot, L, key}: the "is L the shortest?" line, only for that exact job
};

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function renderInputs() {
  const tb = $('boards');
  tb.innerHTML = '';
  state.boards.forEach((b, i) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<th scope="row">${letter(i)}</th>
      <td><input id="len-${i}" aria-label="Board ${letter(i)} length in inches" inputmode="decimal" autocomplete="off" aria-describedby="err-${i}" value="${esc(b.len)}"><span class="err" id="err-${i}"></span></td>
      <td><select id="tag-${i}" aria-label="Board ${letter(i)} source">${TAGS.map((t) => `<option${t === b.tag ? ' selected' : ''}>${t}</option>`).join('')}</select></td>
      <td>${state.boards.length > 1 ? `<button type="button" class="quiet" data-remove="${i}" aria-label="Remove board ${letter(i)}">×</button>` : ''}</td>`;
    tb.appendChild(tr);
  });
  $('add-board').disabled = state.boards.length >= MAX_BOARDS;
  $('board-cap').textContent = state.boards.length >= MAX_BOARDS ? `${MAX_BOARDS} boards is the most you can enter.` : '';
  $('plan-text').value = state.planText;
  $('box-count').value = String(state.boxes);
}

function readPlan() {
  $('plan-warn').textContent = '';
  const lines = state.planText.split('\n').map((l) => l.trim()).filter(Boolean);
  const plan = [];
  for (const [n, line] of lines.entries()) {
    const m = line.match(/^(.*?)[,\t:]\s*(.+)$/) || line.match(/^(\D*?)\s+(\d.*)$/);
    if (!m) return { error: `Line ${n + 1}: write "name, length"` };
    const r = parseLength(m[2]);
    if (!r.ok) return { error: `Line ${n + 1} (${m[1] || 'part'}): ${r.error}` };
    plan.push({ name: m[1].trim() || 'part ' + (n + 1), len: r.value });
  }
  if (!plan.length) return { error: 'Cut list is empty' };
  const parts = boxes(plan, state.boxes);
  if (parts.length > MAX_PARTS) return { error: `${parts.length} parts; the limit is ${MAX_PARTS}` };
  $('plan-warn').textContent = dpSize(parts) > DP_STATE_LIMIT
    ? 'This cut list has many different lengths. The page falls back to a limited search here and may answer "Can\'t tell" or give a fix as a range.'
    : '';
  return { parts };
}

function readBoards() {
  const lens = [];
  let bad = false;
  state.boards.forEach((b, i) => {
    const r = parseLength(b.len);
    const el = $('len-' + i);
    const err = $('err-' + i);
    if (r.ok) {
      lens.push(r.value);
      el.removeAttribute('aria-invalid');
      err.textContent = '';
    } else {
      bad = true;
      el.setAttribute('aria-invalid', 'true');
      err.textContent = r.error;
    }
  });
  return bad ? null : lens;
}

// ---------- drawing ----------
const PART_STYLE = {
  back: { fillStyle: 'hachure', hachureAngle: -41, fill: '#3b5b7a' },
  roof: { fillStyle: 'cross-hatch', hachureAngle: 60, fill: '#7a4a2e' },
  front: { fillStyle: 'zigzag', hachureAngle: 20, fill: '#4f6b3a' },
  side: { fillStyle: 'hachure', hachureAngle: 41, fill: '#5d5d5d' },
  floor: { fillStyle: 'dots', fill: '#8a6d1f' },
};
const FALLBACK = [
  { fillStyle: 'dashed', fill: '#55436e' },
  { fillStyle: 'hachure', hachureAngle: 80, fill: '#6e3b43' },
  { fillStyle: 'cross-hatch', hachureAngle: 15, fill: '#2f5f5a' },
];
function styleFor(name) {
  const base = name.replace(/ #\d+$/, '').toLowerCase();
  if (Object.hasOwn(PART_STYLE, base)) return PART_STYLE[base];
  let h = 0;
  for (const c of base) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return FALLBACK[h % FALLBACK.length];
}

function svgEl(tag, attrs, text) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text !== undefined) e.textContent = text;
  return e;
}

// boards: eighths, layout: part ids per board or null, extras: [{slot, L, kind}] dashed candidates
// (every row marked shortest), shortage: {partsSum, room, caption} for the "short" bar.
function draw(boards, parts, layout, extras, shortage) {
  extras = extras || [];
  const host = $('drawing');
  host.innerHTML = '';
  const rows = boards.map((len, i) => ({ len, label: letter(i), i }));
  if (extras.some((e) => e.kind === 'add')) rows.push({ len: 0, label: letter(boards.length), i: boards.length, ghost: true });
  // Boards are drawn on their own scale; the parts-vs-room bar below gets a second scale, so a
  // long total (158¼ in) does not squeeze every board into the left edge.
  const maxLen = Math.max(...rows.map((r) => r.len), ...extras.map((e) => e.L));
  const W = 920, x0 = 64, rowH = 46, gap = 18, top = 40;
  const px = (W - x0 - 130) / maxLen; // right margin keeps the 'in short' and candidate labels inside
  const H = top + rows.length * (rowH + gap) + (shortage ? 92 : 10);
  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-labelledby': 'draw-t' });
  svg.appendChild(svgEl('title', { id: 'draw-t' }, describe(boards, parts, layout, extras)));
  const rc = rough.svg(svg);

  // tape measure along the top
  const inchPx = px * 8;
  const labelEvery = [1, 2, 3, 6, 12].find((n) => n * inchPx >= 26) || 12;
  svg.appendChild(svgEl('rect', { x: x0, y: 6, width: maxLen * px, height: 24, fill: '#efd889', stroke: '#6b5a1e', 'stroke-width': 1 }));
  for (let e = 0; e <= maxLen; e++) {
    const x = x0 + e * px;
    const inch = e % 8 === 0;
    if (!inch && px < 2.2) continue;
    const h = inch ? 14 : e % 4 === 0 ? 10 : e % 2 === 0 ? 7 : 4;
    svg.appendChild(svgEl('line', { x1: x, y1: 6, x2: x, y2: 6 + h, stroke: '#2b2410', 'stroke-width': inch ? 1.2 : 0.6 }));
    if (inch && (e / 8) % labelEvery === 0 && e > 0) svg.appendChild(svgEl('text', { x: x - 2, y: 28, 'text-anchor': 'end', class: 'tick' }, String(e / 8)));
  }

  rows.forEach((r, k) => {
    const y = top + k * (rowH + gap);
    svg.appendChild(svgEl('text', { x: x0 - 10, y: y + rowH / 2 + 5, 'text-anchor': 'end', class: 'blabel' }, r.label));
    if (!r.ghost) {
      svg.appendChild(svgEl('rect', { x: x0, y, width: r.len * px, height: rowH, fill: '#ead7b3', stroke: '#5a4526', 'stroke-width': 1.4 }));
      // a few grain lines so it reads as wood, drawn straight, not a texture image
      for (const f of [0.28, 0.55, 0.8]) svg.appendChild(svgEl('line', { x1: x0 + 3, y1: y + rowH * f, x2: x0 + r.len * px - 3, y2: y + rowH * f + (f - 0.5) * 3, stroke: '#cdb487', 'stroke-width': 0.8 }));
    }
    for (const extra of extras.filter((e) => e.slot === r.i)) {
      const grow = extra.kind === 'swap' && extra.L > r.len ? extra.L - r.len : 0;
      if (grow) {
        // the missing length, hatched; at least 7px wide so 1/8 in can be seen
        const gx = x0 + r.len * px;
        svg.appendChild(svgEl('rect', { x: gx, y, width: Math.max(7, grow * px), height: rowH, fill: 'url(#short-hatch)', stroke: '#a3261b', 'stroke-width': 1.2 }));
      }
      const endX = x0 + Math.max(extra.L * px, grow ? r.len * px + 7 : 0);
      svg.appendChild(svgEl('rect', { x: x0, y: y - 4, width: endX - x0, height: rowH + 8, fill: 'none', stroke: '#1d4f91', 'stroke-width': 2, 'stroke-dasharray': '6 4' }));
      const label = extra.kind === 'add' ? `new ${fmt(extra.L)} in` : `swap for ${fmt(extra.L)} in`;
      svg.appendChild(svgEl('text', { x: endX + 6, y: y + rowH / 2 - (grow ? 3 : -5), class: 'cand' }, label));
      if (grow) svg.appendChild(svgEl('text', { x: endX + 6, y: y + rowH / 2 + 14, class: 'short' }, `${fmt(grow)} in short`));
    }
    if (layout && layout[r.i] && !r.ghost) {
      let x = x0;
      const ids = layout[r.i];
      ids.forEach((pid, j) => {
        const p = parts[pid];
        const w = p.len * px;
        const st = styleFor(p.name);
        svg.appendChild(rc.rectangle(x + 1, y + 4, w - 2, rowH - 8, { ...st, stroke: '#1f2a2e', strokeWidth: 1.1, fillWeight: 1.2, hachureGap: 5, roughness: 0.7, seed: 7 + pid }));
        const label = w > Math.max(70, 8 * (p.name.length + 5)) ? `${p.name.replace(/ #(\d+)$/, ' ·$1')} ${fmt(p.len)}` : w > 34 ? fmt(p.len) : '';
        if (label) {
          const t = svgEl('text', { x: x + w / 2, y: y + rowH / 2 + 5, 'text-anchor': 'middle', class: 'plabel' }, label);
          svg.appendChild(t);
        }
        x += w;
        if (j < ids.length - 1) {
          svg.appendChild(svgEl('rect', { x, y: y - 2, width: Math.max(1.5, px), height: rowH + 4, fill: '#1f2a2e' }));
          x += px;
        }
      });
      const rep = boardReport(r.len, ids.map((i) => parts[i].len));
      const need = rep.used + (ids.length ? ids.length - 1 : 0);
      if (ids.length && r.len > need) {
        // end cut: a thin bar right after the last part
        svg.appendChild(svgEl('rect', { x, y: y - 2, width: Math.max(1.5, px), height: rowH + 4, fill: '#1f2a2e' }));
        x += px;
      }
      if (rep.left > 0) svg.appendChild(svgEl('text', { x: x + (x0 + r.len * px - x) / 2, y: y + rowH / 2 + 5, 'text-anchor': 'middle', class: 'left' }, rep.left * px > 60 ? `left ${fmt(rep.left)}` : ''));
    }
  });

  if (shortage) {
    const y = top + rows.length * (rowH + gap) + 18;
    const spx = (W - x0 - 130) / Math.max(shortage.partsSum, shortage.room);
    const roomW = shortage.room * spx;
    const needW = shortage.partsSum * spx;
    svg.appendChild(svgEl('text', { x: x0, y: y - 6, class: 'cap' }, shortage.caption));
    svg.appendChild(svgEl('rect', { x: x0, y, width: needW, height: 18, fill: '#d8cbb0', stroke: '#1f2a2e' }));
    svg.appendChild(svgEl('text', { x: x0 + 6, y: y + 13, class: 'small' }, `parts ${fmt(shortage.partsSum)} in`));
    svg.appendChild(svgEl('rect', { x: x0, y: y + 26, width: roomW, height: 18, fill: '#ead7b3', stroke: '#5a4526' }));
    svg.appendChild(svgEl('text', { x: x0 + 6, y: y + 39, class: 'small' }, `room ${fmt(shortage.room)} in`));
    if (needW > roomW) {
      svg.appendChild(svgEl('rect', { x: x0 + roomW, y: y + 26, width: needW - roomW, height: 18, fill: 'url(#short-hatch)', stroke: '#a3261b', 'stroke-width': 1.5 }));
      svg.appendChild(svgEl('line', { x1: x0 + roomW, y1: y - 2, x2: x0 + roomW, y2: y + 50, stroke: '#a3261b', 'stroke-width': 1.5, 'stroke-dasharray': '3 2' }));
      svg.appendChild(svgEl('text', { x: x0 + needW + 8, y: y + 39, class: 'short' }, `${fmt(shortage.partsSum - shortage.room)} in short`));
    }
  }
  host.appendChild(svg);
}

function describe(boards, parts, layout, extras) {
  const extra = extras && extras[0];
  const b = boards.map((l, i) => `${letter(i)} ${fmt(l)} in`).join(', ');
  if (!layout) return `Boards ${b}. No layout.` + (extra ? ` Candidate: ${extra.kind} ${fmt(extra.L)} in.` : '');
  return `Boards ${b}. ` + layout.map((ids, i) => `${letter(i)}: ${ids.map((p) => parts[p].name).join(', ') || 'unused'}`).join('; ');
}

// ---------- main update ----------
function update() {
  const plan = readPlan();
  $('plan-src').hidden = state.planText.trim() !== NESTWATCH_TEXT;
  $('part-count').textContent = plan.parts ? `${plan.parts.length} parts` : '';
  const boards = readBoards();
  const verdict = $('verdict');
  $('log-out').value = '';
  $('undo').hidden = !state.before;
  $('totals').textContent = '';
  $('yield').replaceChildren();
  $('duplicates').textContent = '';
  $('shorter').textContent = '';
  $('proof-rows').replaceChildren();
  $('fix-rows').replaceChildren();
  $('log-copy').disabled = !!plan.error || !boards;
  const repeated = boards && repeatedBoards(boards);
  if (repeated?.length) $('duplicates').textContent = 'Counted separately. Check these are distinct boards. ' + repeated.join(' · ');
  $('fix-sec').hidden = true;
  $('proof-sec').hidden = true;
  $('drawing').innerHTML = '';
  $('compare').innerHTML = '';
  if (plan.error || !boards) {
    verdict.innerHTML = `<p class="v-wait">${esc(plan.error || 'Fix the marked length to see a result.')}</p>`;
    return;
  }
  const parts = plan.parts;
  const total = boards.reduce((a,b) => a+b,0);
  const need = parts.reduce((a,b) => a+b.len,0);
  const source = [...new Set(state.boards.map(b => b.tag))].join(' + ');
  $('totals').textContent = source + '  /  ' + fmt(total) + ' in stock  ·  ' + fmt(need) + ' in parts  ·  ' + fmt(Math.abs(total-need)) + (total < need ? ' in short' : ' in spare') + ' before kerf';
  if (state.planText.trim() === NESTWATCH_TEXT) {
    const n = boxYield(boards);
    $('yield').textContent = 'Listed boards can supply ' + (n === 4 ? 'at least ' : '') + n + (n === 1 ? ' whole box' : ' whole boxes') + ' · target ' + state.boxes;
    if (n && n < state.boxes) {
      const use = document.createElement('button');
      use.textContent = 'Plan ' + n + (n === 1 ? ' box' : ' boxes');
      use.onclick = () => {
        state.boxes = n;
        $('box-count').value = String(n);
        update();
      };
      $('yield').append(' ', use);
    }
  }
  const r = check(boards, parts);
  if (r.status === 'possible') {
    verdict.innerHTML = `<p class="v-yes"><strong>${verdictLabel('possible')}</strong> ${esc(fitsSentence(state.boards, parts))}</p>`;
    draw(boards, parts, r.layout, [], null);
    showProof(boards, parts, r.layout);
    return;
  }
  if (r.status === 'undecided') {
    verdict.innerHTML = `<p class="v-unknown"><strong>${verdictLabel('undecided')}</strong> The search stopped after ${r.nodes.toLocaleString('en-US')} steps without finding a layout or ruling one out. This cut list has many different part lengths; the exact counting method only covers up to ${DP_STATE_LIMIT.toLocaleString('en-US')} count states.</p>`;
    draw(boards, parts, null, [], null);
    return;
  }
  const why = r.reason || explain(boards, parts);
  const sentence = why ? why.text : `No layout exists. The solver ruled out every allocation of these parts.`;
  verdict.innerHTML = `<p class="v-no"><strong>${verdictLabel('impossible')}</strong> ${esc(sentence)}</p>`;
  let shortage = null;
  if (why && why.rule === 'c') shortage = { partsSum: why.check.bigSum, room: why.check.longSum, caption: `Parts that only fit on ${why.check.longBoards.length === 1 ? 'one board' : why.check.longBoards.map(fmt).join(' + ')} vs. the room on those boards` };
  if (why && why.rule === 'b') shortage = { partsSum: why.check.partSum, room: why.check.boardSum, caption: 'All parts vs. all boards (kerf left out)' };
  const table = r.status === 'impossible' ? fixTable(boards, parts) : null;
  const bests = table ? table.rows.filter((x) => x.best).map((b) => ({ kind: b.kind, slot: b.slot, L: b.L })) : [];
  draw(boards, parts, null, bests, shortage);
  if (table) {
    showCompare(boards, parts, table);
    showFix(boards, parts, table);
  }
}

// The best add and the best swap next to each other: which board you would have to find, what
// goes on it, and what the cut boards leave over. Only rows with a proven minimum are compared.
function showCompare(boards, parts, table) {
  const mins = table.rows.filter((r) => r.status === 'min');
  const add = mins.find((r) => r.kind === 'add');
  const swaps = mins.filter((r) => r.kind === 'swap').sort((a, b) => a.L - b.L || a.slot - b.slot);
  const swap = swaps[0];
  const cards = [];
  for (const row of [add, swap]) {
    if (!row) continue;
    const ids = row.layout[row.slot];
    const nb = row.boards;
    let left = 0;
    nb.forEach((len, i) => {
      const got = row.layout[i] || [];
      if (got.length) left += boardReport(len, got.map((p) => parts[p].len)).left;
    });
    const unused = nb.map((len, i) => ({ len, i })).filter((x) => !(row.layout[x.i] || []).length);
    const head = row.kind === 'add'
      ? `Add one <strong>${fmt(row.L)} in</strong> board`
      : `Swap ${letter(row.slot)} (${fmt(boards[row.slot])} in) for <strong>${fmt(row.L)} in</strong>`;
    const keep = row.kind === 'add'
      ? `Boards ${letter(0)} to ${letter(boards.length - 1)} stay as they are.`
      : `The ${fmt(boards[row.slot])} in ${letter(row.slot)} goes back in the bin.`;
    const spare = unused.length ? ` Not cut: ${unused.map((u) => `${letter(u.i)} ${fmt(u.len)}`).join(', ')}.` : '';
    cards.push(`<div class="opt${row.best ? ' opt-best' : ''}">
      <p class="opt-h">${head}${row.best ? ' <span class="mark">◆ shortest</span>' : ''}</p>
      <div class="opt-draw" data-opt="${row.kind}:${row.slot}"></div>
      <p class="opt-t">${esc(ids.map((p) => parts[p].name).join(' + '))}. ${esc(keep)}</p>
      <p class="opt-t">Left on the cut boards: <strong>${fmt(left)} in</strong>.${esc(spare)}</p>
      <button type="button" data-try="${row.kind}:${row.slot}:${row.L}">${row.kind === 'add' ? 'Try adding' : 'Try swap ' + letter(row.slot)} · ${fmt(row.L)}</button>
    </div>`);
  }
  if (!cards.length) return;
  const host = $('compare');
  host.innerHTML = `<h3 class="cmp-h">${cards.length === 2 ? 'Compare fixes' : 'One-board option'}</h3><div class="opts">${cards.join('')}</div>`;
  for (const row of [add, swap]) {
    if (!row) continue;
    const slotEl = host.querySelector(`[data-opt="${row.kind}:${row.slot}"]`);
    if (slotEl) slotEl.appendChild(boardStrip(row.L, row.layout[row.slot].map((p) => parts[p]), 26 * 8));
  }
}

// One board drawn on its own scale: parts with their pattern, kerf bars, what is left.
function boardStrip(len, ps, scaleTo) {
  const W = 400, H = 56, x0 = 4;
  const px = (W - 12) / Math.max(len, scaleTo);
  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${fmt(len)} in board: ${ps.map((p) => p.name + ' ' + fmt(p.len)).join(', ')}` });
  const rc = rough.svg(svg);
  svg.appendChild(svgEl('rect', { x: x0, y: 8, width: len * px, height: 40, fill: '#ead7b3', stroke: '#5a4526', 'stroke-width': 1.4 }));
  let x = x0;
  ps.forEach((p, j) => {
    const w = p.len * px;
    svg.appendChild(rc.rectangle(x + 1, 11, w - 2, 34, { ...styleFor(p.name), stroke: '#1f2a2e', strokeWidth: 1, hachureGap: 5, roughness: 0.7, seed: 3 + j }));
    svg.appendChild(svgEl('text', { x: x + w / 2, y: 33, 'text-anchor': 'middle', class: 'plabel' }, w > Math.max(70, 8 * (p.name.length + 5)) ? `${p.name.replace(/ #\d+$/, '')} ${fmt(p.len)}` : w > 34 ? fmt(p.len) : ''));
    x += w;
    if (j < ps.length - 1) { svg.appendChild(svgEl('rect', { x, y: 6, width: Math.max(1.5, px), height: 44, fill: '#1f2a2e' })); x += px; }
  });
  return svg;
}

function showFix(boards, parts, table) {
  $('fix-sec').hidden = false;
  const tb = $('fix-rows');
  tb.innerHTML = '';
  for (const row of table.rows) {
    const tr = document.createElement('tr');
    if (row.best) tr.className = 'best';
    const what = row.kind === 'add' ? `Add a new board ${letter(row.slot)}` : `Swap board ${letter(row.slot)} (${fmt(boards[row.slot])} in)`;
    let len = '', goes = '', btn = '';
    if (row.status === 'min') {
      len = `<strong>${fmt(row.L)} in</strong>${row.best ? ' <span class="mark">◆ shortest</span>' : ''}`;
      const ids = row.layout[row.slot];
      goes = esc(ids.map((i) => parts[i].name).join(', '));
      btn = `<button type="button" data-try="${row.kind}:${row.slot}:${row.L}">${row.kind === 'add' ? 'Try adding' : 'Try swap ' + letter(row.slot)} · ${fmt(row.L)}</button>`;
    } else if (row.status === 'none') {
      len = 'none up to 72 in';
    } else {
      len = `between ${fmt(row.lo + 1)} and ${row.hi ? fmt(row.hi) : '72'} in (search limit reached)`;
    }
    tr.innerHTML = `<th scope="row">${what}</th><td>${len}</td><td>${goes}</td><td>${btn}</td>`;
    tb.appendChild(tr);
  }
}

function showProof(boards, parts, layout) {
  $('proof-sec').hidden = false;
  $('proof-step').textContent = $('fix-sec').hidden ? '3' : '4';
  const tb = $('proof-rows');
  tb.innerHTML = '';
  layout.forEach((ids, i) => {
    const rep = boardReport(boards[i], ids.map((p) => parts[p].len));
    const list = ids.length ? ids.map((p) => fmt(parts[p].len)).join(' + ') + ` = ${fmt(rep.used)}` : 'unused';
    const tr = document.createElement('tr');
    tr.innerHTML = `<th scope="row">${letter(i)}</th><td>${esc(list)}<div class="names">${esc(ids.map((p) => parts[p].name).join(', '))}</div></td><td>${fmt(rep.kerf)}</td><td>${fmt(rep.left)}</td><td>${fmt(rep.used)} + ${fmt(rep.kerf)} + ${fmt(rep.left)} = <strong>${fmt(boards[i])}</strong></td>`;
    tb.appendChild(tr);
  });
  const sh = $('shorter');
  $('sheet-context').textContent = state.boxes + ' × cut list · ⅛ in kerf · ' + state.boards.map((b,i) => letter(i) + ' ' + b.tag).join(' · ') +
    (state.boards.some(b => b.tag !== 'measured') ? ' — Preview. Verify stock before cutting.' : ' — User-marked measurements.');
  if (state.tried && state.tried.key === jobKey(boards, parts)) {
    const { slot, L } = state.tried;
    if (L > 1) {
      const shorter = [...boards];
      shorter[slot] = L - 1;
      const r = check(shorter, parts);
      const why = explain(shorter, parts);
      const name = `${letter(slot)} at ${fmt(L - 1)} in`;
      sh.textContent = r.status === 'impossible'
        ? `Is ${fmt(L)} in the shortest? With ${name}: no layout. ${why ? why.text : 'The solver ruled out every allocation at this length.'}`
        : r.status === 'undecided' ? `With ${name}: the search stopped before it could tell.` : `With ${name}: it fits too, so ${fmt(L)} is not the shortest.`;
    }
  }
}

$('back-btn').onclick = () => {
  if (!state.before) return;
  Object.assign(state, state.before, {before:null, tried:null});
  renderInputs();
  update();
};
$('print-sheet').onclick = () => window.print();

// One line for a bench test: the pile, what the page answered, and what the person did.
function logLine() {
  const plan = readPlan();
  const pile = state.boards.map((b, i) => `${letter(i)} ${b.len} (${b.tag})`).join(', ');
  const ans = $('verdict').textContent.replace(/\s+/g, ' ').trim();
  const bestRow = $('fix-sec').hidden ? '' : [...document.querySelectorAll('#fix-rows tr.best th')].map((th) => th.textContent + ' ' + th.nextElementSibling.textContent.replace(' ◆ shortest', '')).join(' / ');
  return [
    new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC',
    `birdhouses ${state.boxes}, ${plan.parts ? plan.parts.length : '?'} parts`,
    'cut list: ' + state.planText.trim().split(/\s*\n\s*/).join(' / '),
    ...(state.before ? ['before Try: ' + state.before.boards.map(b => b.len + ' (' + b.tag + ')').join(', ')] : []),
    `pile: ${pile}`,
    ...($('yield').textContent ? [$('yield').firstChild.textContent.trim()] : []),
    `page said: ${ans}${bestRow ? ' | shortest fix: ' + bestRow : ''}`,
    `planned to cut from: ${$('log-plan').value || '(blank)'}`,
    `found that piece: ${$('log-found').value}; opened a new board: ${$('log-opened').value}`,
  ].join(' · ');
}

// ---------- events ----------
document.addEventListener('input', (e) => {
  if (e.target.id.startsWith('log-')) $('log-out').value = '';
  const m = e.target.id.match(/^(len|tag)-(\d)$/);
  if (m) {
    const row = state.boards[Number(m[2])];
    if (m[1] === 'len') {
      row.len = e.target.value;
      row.tag = Object.hasOwn(row, 'was') ? 'proposed' : 'not set';
      $('tag-' + m[2]).value = row.tag;
    } else {
      row.tag = e.target.value;
      if (row.tag === 'measured') delete row.was;
    }
    update();
  } else if (e.target.id === 'plan-text') {
    state.planText = e.target.value;
    update();
  }
});
document.addEventListener('change', (e) => {
  if (e.target.id === 'box-count') {
    state.boxes = Number(e.target.value);
    update();
  }
});
document.addEventListener('click', (e) => {
  const t = e.target.closest('button');
  if (!t) return;
  if (t.id === 'log-copy') {
    $('log-out').value = logLine();
    return;
  }
  if (t.dataset.example) {
    $('log-plan').value = '';
    $('log-found').selectedIndex = $('log-opened').selectedIndex = 0;
    const ex = EXAMPLES[t.dataset.example];
    state.boards = ex.boards.map((len) => ({ len, tag: ex.tag }));
    state.planText = NESTWATCH_TEXT;
    state.boxes = ex.boxes || 1;
    state.before = null;
    state.tried = null;
    renderInputs();
    update();
  } else if (t.dataset.remove) {
    state.boards.splice(Number(t.dataset.remove), 1);
    renderInputs();
    update();
  } else if (t.id === 'add-board') {
    state.boards.push({ len: '', tag: 'not set' });
    renderInputs();
    update();
    $('len-' + (state.boards.length - 1)).focus();
  } else if (t.dataset.try) {
    const [kind, slotS, LS] = t.dataset.try.split(':');
    const slot = Number(slotS), L = Number(LS);
    if (!state.before) state.before = {boards: state.boards.map(b => ({...b})), boxes: state.boxes, planText: state.planText};
    state.boards = applyTry(state.boards, kind, slot, L);
    const lens = state.boards.map((b) => parseLength(b.len).value);
    const plan = readPlan();
    state.tried = { kind, slot, L, key: plan.parts ? jobKey(lens, plan.parts) : '' };
    renderInputs();
    update();
  }
});

renderInputs();
update();
