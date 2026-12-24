"""Lay real tiles from the test photos out as a winning hand with flowers and animals: data/hand-flowers.jpg"""
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sheet = cv2.imread(str(ROOT / "data/real-flowers/tsingtao.jpg"))
w, h = sheet.shape[1] / 9, sheet.shape[0] / 5
ROWS = ["1p 2p 3p 4p 5p 6p 7p 8p 9p", "1s 2s 3s 4s 5s 6s 7s 8s 9s", "1m 2m 3m 4m 5m 6m 7m 8m 9m", "1z 2z 3z 4z 7z 6z 5z", "f5 f6 f7 f8 f1 f2 f3 f4"]
where = {name: (r, c) for r, row in enumerate(ROWS) for c, name in enumerate(row.split())}


def tile(name):
    r, c = where[name]
    return sheet[round(r * h) + 2:round((r + 1) * h) - 2, round(c * w) + 2:round((c + 1) * w) - 2]


def lay(image, names, x, y):
    for name in names.split():
        t = cv2.imread(str(ROOT / f"data/art-held/sg-{name}.png"))[4:-4, 4:-4] if name[0] == "a" else tile(name)
        t = cv2.resize(t, (100, 134), interpolation=cv2.INTER_AREA)
        image[y:y + 134, x:x + 100] = t
        x += 102
    return x


table = np.full((800, 1800, 3), (70, 105, 60), np.uint8)
table = np.clip(table + np.random.default_rng(1).normal(0, 6, table.shape), 0, 255).astype(np.uint8)
end = lay(table, "2p 3p 4p 6p 7p 8p 3s 4s 5s 7m 8m 9m 5z", 120, 460)
lay(table, "5z", end + 70, 460)
lay(table, "f5 f1 f8 a1 a3", 300, 160)
cv2.imwrite(str(ROOT / "data/hand-flowers.jpg"), table, [cv2.IMWRITE_JPEG_QUALITY, 93])
