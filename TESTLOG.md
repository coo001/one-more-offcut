# Verification notes

Run from this directory. The page itself requires no dependency installation. The tests use Node.js 24, fast-check 5.0.1 and pure-rand 8.4.2. Python 3 checks the example boundaries independently.

```sh
npm install --ignore-scripts --no-audit --no-fund
OMO_RUNS=5000 npm test
python3 sim/check_stock.py
npm run bench
node sim/simulate.mjs 10000 20261225 1
node sim/simulate.mjs 10000 20261225 3
sh sim/mutate.sh "$PWD" "$PWD/node_modules"
npm run offline
```

- [Before the fix](logs/before.txt) the previous model failed three of ten state checks. Try adding I at 17⅜, choose four boxes, replace I with 68¼ and return to three. The second proposal used to inherit the first as inventory. Two swaps of C also lost its original length. Clearing or changing a trial tag could report a false success. The log retains the assertions with machine paths removed.
- [After the fix](logs/tests.txt) all 50 tests passed, including six curriculum cases, three nested proposal regressions, duplicate lengths and the batch-size control. The older tests for a confirmed bin now explicitly mark the original boards measured. The standalone and modular pages share the implementation.
- The smaller random checks use a separate subset-mask oracle for up to eight parts on four boards. The main properties run 5,000 times each with seed 20261225. The larger comparison generated 1,666 jobs. Branch and bound was inconclusive on 9, leaving 1,657 comparisons. Of 41 jobs at eight boards and four boxes, 35 were compared. No unresolved job was counted as agreement.
- [Stock checks](logs/stock.json) use eighths and a separate Python recursion. It places the longest remaining part into each distinct free capacity, charging for each non-final cut. All nine cases matched, including success at the quoted repair lengths and failure one eighth lower. The JavaScript fixtures additionally check the equal-board swaps of 35⅛, 34⅜ and 34⅛ for two, five and eight scraps respectively.
- [Mutation run](logs/mutation.txt) detected 14 of 15 changes with the default short test run. The survivor replaced “zero remainder or at least one eighth” with “nonnegative remainder,” equivalent for integer eighths and a one-unit kerf.
- [Node timing](logs/bench.json) covers the solver check and, on failure, the fix table. On 1,000 seeded eight-board, four-box jobs with lengths uniform from 4–48 in, 376 fit and 624 failed. All 5,616 fix rows resolved. Median 6.9 ms, p95 14.2 ms and max 17.9 ms on this run. Timing varies by machine and load. This excludes drawing, user input and the separate batch-size calculation.

## Browser checks

Optional dependencies for [the automation](test/browser.cjs) are Playwright 1.66.1, Chromium and axe-core 4.14.1. With those installed, run `npm run browser` for the file and `npm run browser -- http://127.0.0.1:8137/` with `npm run serve` running for HTTP. Use `npx playwright install chromium` if your Playwright setup lacks its browser.

The recorded runs used a locally available headless Chromium 159.0.8154.6 in single-process mode. Each exercised 23 checks including the original failure sequence, source changes, stale proof and log invalidation, invalid fractions, smaller batches and 375 px layouts. Five axe scans in each mode reported zero violations. These are automated checks, with no claim of full accessibility or human testing. See [offline](logs/browser-offline.json) and [HTTP](logs/browser-http.json).
