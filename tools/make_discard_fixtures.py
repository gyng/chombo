"""Random hands with their steps to ready from the `mahjong` library (MIT), which shares no code with ours.

    uv run --with mahjong python tools/make_discard_fixtures.py
"""
import json, random
from mahjong.shanten import Shanten

random.seed(7)
steps, rows = Shanten(), []
name = lambda counts: "".join("".join(str(k % 9 + 1) * counts[k] for k in range(s * 9, min(s * 9 + 9, 34))) + "mpsz"[s] for s in range(4) if any(counts[s * 9:s * 9 + 9]))
for n in range(3000):
    # Mostly few suits, so hands come close to ready and get tangled.
    kinds = [list(range(34)), list(range(9)) + list(range(27, 34)), list(range(18)), list(range(9)), [0, 8, 9, 17, 18, 26, *range(27, 34), 1]][n % 5]
    size = random.choice([13, 14, 13, 14, 10, 11, 7, 8, 4, 5])
    counts = [0] * 34
    for k in random.sample([k for k in kinds for _ in range(4)], size):
        counts[k] += 1
    rows.append([name(counts), steps.calculate_shanten(counts)])
json.dump(rows, open("src/score/reference-steps.json", "w"), separators=(",", ":"))
print(len(rows), {s: sum(r[1] == s for r in rows) for s in range(-1, 7)})
