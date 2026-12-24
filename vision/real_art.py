"""Cut the tiles out of openly licensed photos, to use as artwork. Credits are in vision/CREDITS.md.

    python vision/real_art.py      # data/found/full/*.jpg -> data/art-real/<design>-<label>.png

Designs that also appear in the test photos are saved in data/art-held instead, and are never trained on.
"""
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
W, H = 192, 256
SEASONS_FIRST = ["f5", "f6", "f7", "f8", "f1", "f2", "f3", "f4"]


def save(folder, name, tile):
    out = ROOT / "data" / folder
    out.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(out / f"{name}.png"), cv2.resize(tile, (W, H), interpolation=cv2.INTER_CUBIC if tile.shape[1] < W else cv2.INTER_AREA))


def quartets():
    """Nine designs, one in each row."""
    image = cv2.imread(str(ROOT / "data/found/full/102.jpg"))
    tops = [20, 180, 342, 504, 670, 840, 1010, 1180, 1350]
    # The first, sixth and seventh are the sets in the photos evaluate_bonus.py tests on.
    for row, top in enumerate(tops):
        for column, label in enumerate(SEASONS_FIRST):
            left = 17 + round(column * 121.8)
            save("art-held" if row in (0, 5, 6) else "art-real", f"q{row}-{label}", image[top:top + 142, left:left + 102])


def animals():
    """The right-hand half is a Singapore quartet and other extras. The only real animals found, so for testing."""
    image = cv2.imread(str(ROOT / "data/found/full/13.jpg"))
    for row, label in enumerate(["a1", "a2", "a3", "a4"]):
        top = 6 + round(row * 121.5)
        save("art-held", f"sg-{label}", image[top:top + 110, 472:556])


def joker():
    image = cv2.imread(str(ROOT / "data/found/full/0.jpg"))
    save("art-real", "malay-jk", image[165:285, 1300 + 652:1300 + 740])


if __name__ == "__main__":
    quartets(), animals(), joker()
    for folder in ("art-real", "art-held"):
        files = sorted((ROOT / "data" / folder).glob("*.png"))
        rows = [np.hstack([cv2.imread(str(f)) for f in (files + files[:8])[i:i + 8]]) for i in range(0, len(files), 8)]
        cv2.imwrite(str(ROOT / f"runs/{folder}.jpg"), cv2.resize(np.vstack(rows), None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA))
        print(folder, len(files))
