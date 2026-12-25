"""Paint the words called out in the game with a heavy brush: src/app/calls.json.

    python tools/make_call_letters.py

No font is used. The letters are painted by brush.py and saved as outlines, one by one so they can land one by one.
"""
import json
from pathlib import Path

import cv2
import numpy as np

from brush import LETTERS, dice, paint, pool, smooth, spatter, traced

WORDS = {"chi": "チー", "pon": "ポン", "kan": "カン", "riichi": "リーチ"}
SIZE, PAD = 720, 380

words = {}
for call, word in WORDS.items():
    x, parts, reach = PAD, [], None
    for i, letter in enumerate(word):
        full, solid, face = (np.zeros((SIZE + PAD * 2, int(SIZE * 1.3) * len(word) + PAD * 2), np.uint8) for _ in range(3))
        size = SIZE * (1.04 if i == 0 else 0.94)
        origin = (x, PAD + (SIZE - size) * 0.6)
        for n, points in enumerate(LETTERS[letter]):
            paint(full, solid, face, points, origin, size, 1.25 + 0.3 * i + 0.1 * n)
        solid, face = pool(full, solid, face)
        # The spatter may fly outside, so it does not count towards the size.
        ys, xs = np.nonzero(solid)
        spans = np.array([xs.min(), ys.min(), -xs.max(), -ys.max()])
        reach = spans if reach is None else np.minimum(reach, spans)
        for n, points in enumerate(LETTERS[letter]):
            if n == len(LETTERS[letter]) - 1 or points[-1][2] > 0.1:
                spatter(solid, face, points, origin, size)
        parts.append({"solid": traced(solid, 1.6, 40), "face": traced(face, 1.5, 55)})
        x += int(size * (1.24 if "ー" in word[i : i + 2] else 1.12))
    left, top, right, bottom = (int(v) for v in (reach[0], reach[1], -reach[2], -reach[3]))
    words[call] = {"box": [left - 40, top - 40, right - left + 80, bottom - top + 80], "letters": parts}
# One fast sweep of black ink with a wide dry brush, for the words to stand on. It is stretched to fit.
sweep = np.zeros((620, 1700), np.uint8)
hairs = 120
edge = smooth(hairs, 9)
for n, hair in enumerate(np.linspace(-1, 1, hairs)):
    begin = 90 + 150 * abs(hair) ** 3 + 110 * edge[n] * dice.random()
    end = 1610 - 260 * abs(hair) ** 2 - 420 * edge[-n - 1] * dice.random()
    xs = np.linspace(begin, end, 160)
    ys = 330 + hair * (170 + 40 * np.sin(xs / 420)) - (xs - 850) * 0.07 + 26 * np.sin(xs / 300 + 1)
    ink, dry = 0.6 * smooth(160, 60) + 0.4 * smooth(160, 14), (np.linspace(0, 1, 160) ** 3) * 0.75 + 0.16 * abs(hair) ** 4
    for k in range(1, 160):
        if ink[k] > dry[k]:
            cv2.line(sweep, (int(xs[k - 1]), int(ys[k - 1])), (int(xs[k]), int(ys[k])), 1, int(3 + 3 * dice.random()))
ys, xs = np.nonzero(sweep)
swash = {"box": [int(xs.min()), int(ys.min()), int(np.ptp(xs)), int(np.ptp(ys))], "face": traced(sweep, 1.8, 90)}
path = Path(__file__).parent.parent / "src/app/calls.json"
path.write_text(json.dumps({"swash": swash, "words": words}, indent=1) + "\n", encoding="utf-8", newline="\n")
print(path.stat().st_size // 1024, "KB", {call: one["box"] for call, one in words.items()})
