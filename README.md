# One More Offcut

**Can the scrap bin cover a nest-box class?** Enter the boards once. Compare the shortest addition with the shortest replacement, try a layout and print a cut sheet. If the target is too high, plan a smaller batch from the same stock.

**Open [demo.html](demo.html) in a browser** after downloading it. The single file works offline, including the drawing library and fonts. The modular page runs with `npm run serve` at `http://127.0.0.1:8137/` using Python 3. A static host can serve this directory or just the standalone file renamed to `index.html`. The app sends no inventory data and saves nothing between sessions.

## Try it in a minute

1. **24 / 24 / 8⅛** has 56⅛ in for 52¾ in of parts. Only the floor fits on C. The remaining five parts need 48¾ in on A and B, which hold 48 in. Choose **Try swap C · 8¼**. C now holds the roof. Check the saw cuts and the next shorter length under the cut sheet.
2. **8 boards · 3 boxes** starts 3¼ in short before kerf. Add 17⅜ in or swap the 8 in board H for 21½ in. The added piece takes a 9 in side, a ⅛ in cut and an 8¼ in roof. The solver rules out 17¼ in. **Back to before** restores the job from before the first Try.
3. **5 × 18½** can make one box. Choose **Plan 1 box** to work with those scraps, or try adding 16⅝ in to make two. Choose **6 × 18½** to see a two-box layout using six scraps alone.

For your own bin choose **Blank**. Each row represents a separate physical board. Equivalent lengths such as 8¼ and 8.25 are grouped in a warning without merging the rows. The default cut list intentionally includes two sides. Source tags are self-reported. Only a sufficient set of boards marked measured supports the “No new board needed” message. A trial stays hypothetical through repeated swaps and source changes until confirmed. Check the stock before cutting.

## What the evidence shows

**Measured in the field** — Zero physical bins and zero outside user trials. The Bin log records a plan, a result, whether a piece was found and whether a new board was opened. Copy the line before leaving. There are no measured savings, purchase or carbon figures.

**Derived from the curriculum** — The [Cornell Lab NestWatch curriculum, 2018 edition](https://academics.lmu.edu/media/lmuacademics/cures/urbanecolab/module11/Cornell_Nest_Watch_Curriculum_2018.pdf#page=13) describes adult preparation on printed p. 7 and gives the nominal 1 × 6 × 6 ft stock and dimensions on p. 11. With straight ¾ × 5½ in stock, six parts total 52¾ in. Five cuts between pieces and one to separate the remainder cost ¾ in at the assumed ⅛ in kerf. That leaves 18½ in per 72 in board. Six such remainders can yield two more boxes in the model. The [independent Python check](sim/check_stock.py) verifies this calculation and the example boundaries.

**Simulated** — For each target, draw 10,000 piles with seed 20261225, uniform board counts (3–6 for one box, 3–8 for three), and independent uniform lengths from 4 to 36 in at ⅛ in intervals. Count only piles whose total length covers the raw parts before kerf.

| Target | Enough total | Still blocked | Minimum equals a part length |
|---|---:|---:|---:|
| [One box](logs/sim-10000-1box.json) | 8,953 | 461 | 445 of 461 |
| [Three boxes](logs/sim-10000-3box.json) | 1,392 | 415 | 276 of 415 |

These are earlier seeded runs with the same cutting rules. The eight-board example is hand-picked and falls outside that filter.

## How it works

[src/packer.js](src/packer.js) uses whole eighths. Each board must fit all its assigned parts plus one kerf between neighbors. An exact finish needs no last cut. Any excess must cover an end cut. Parts with equal length share a count in the search and keep separate identities in the cut sheet. For four NestWatch boxes there are 5 × 13 × 5 × 5 = 1,625 count states.

For each possible replacement, remove that board and enumerate what the remaining stock can make. For an addition, keep the entire pile. The least length that can take all unplaced parts in any reachable state gives the minimum. Arithmetic explanations ignore kerf so a shortage remains a proof even before cutting. Other failures rely on the search.

## Scope and verification

Enter up to eight boards of at most 72 in, one to four boxes and at most 24 parts. A trial may add a ninth board. The default whole-box count stops at four. Custom lists above 300,000 states use a greedy attempt and bounded search. A stopped search can yield “Can't tell” or a range. The model assumes square crosscuts and ignores knots, splits, drilling and assembly. Inspect stock and follow the original plans.

See [TESTLOG.md](TESTLOG.md) for reproduction commands, failed cases, timings and limitations. The original code is MIT licensed. Rough.js 4.6.6 and Atkinson Hyperlegible (Fontsource 5.3.1) include their licenses in [app/vendor](app/vendor/).

### Development tools

Claude Code (Claude Opus 5.5) produced the earlier implementation, tests and drafts. OpenAI ChatGPT and Codex assisted with planning, checks and earlier reviews. Codex implemented this revision, tests, browser automation, captions and documentation. Aside assisted with earlier browser checks and source and comparison captures. The planner uses no runtime AI or external API.
