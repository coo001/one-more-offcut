"""Separate reconstruction of the classroom examples, using only Python's standard library.
One unit = 1/8 inch. Place the longest uncut part on each distinct remaining capacity.
Charge one kerf unless that part finishes the board. Equal capacities are interchangeable.
"""
from functools import lru_cache
import json

@lru_cache(None)
def feasible(stock, parts):
    if not parts:
        return True
    if sum(parts) > sum(stock):
        return False
    piece = parts[0]
    for i, board in enumerate(stock):
        if board < piece or (i and stock[i - 1] == board):
            continue
        left = board - piece - int(board > piece)
        rest = stock[:i] + stock[i + 1:] + (left,)
        if feasible(tuple(sorted(rest)), parts[1:]):
            return True
    return False

plan = (108, 72, 72, 72, 66, 32)
scrap = 576 - sum(plan) - len(plan)
assert scrap == 148
report = []
for stock, n, extra, index in [
    ([576], 1, None, None), ([192,192,65], 1, 66, 2),
    ([240,240,192,192,144,96,72,64], 3, 139, None),
    ([240,240,192,192,144,96,72,64], 3, 172, 7),
    ([scrap]*2, 1, 139, None), ([scrap]*3, 1, None, None),
    ([scrap]*5, 2, 133, None), ([scrap]*6, 2, None, None), ([scrap]*8, 3, 133, None)
]:
    def fits(boards):
        return feasible(tuple(sorted(boards)), tuple(sorted(plan*n, reverse=True)))
    row = dict(stock_eighths=stock, boxes=n, fits=fits(stock))
    assert row['fits'] == (extra is None)
    if extra:
        base = stock if index is None else stock[:index] + stock[index+1:]
        row.update(action='add' if index is None else 'swap '+chr(65+index),
                   length_eighths=extra, at_length=fits(base+[extra]), shorter=fits(base+[extra-1]))
        assert row['at_length'] and not row['shorter']
    report.append(row)
print(json.dumps(report, indent=2))
