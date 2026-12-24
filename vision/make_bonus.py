"""Designs for flowers, seasons, animals and jokers.

    python vision/make_bonus.py sets data/sets-bonus 5000 240     # whole sets, for Blender
    python vision/make_bonus.py flat data/bonus-flat 20000 2400   # only the bonus tiles
    python vision/make_bonus.py real data/bonus-real 40000 3600   # the same, from photos (see real_art.py)
"""
import random
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from PIL import Image

import faces
import remix
from bonus import bonus_faces

W, H = faces.W, faces.H
designs = None


def one(job):
    what, out, seed = job
    path = Path(out) / f"{seed}.png"
    if path.exists():
        return
    if what == "sets":
        kinds, style = faces.make_set(seed)
        kinds = {label: kinds[label] for label in faces.LABELS}
    else:
        if faces.FONTS is None:
            faces.make_set(0)
        kinds, style = {}, faces.random_style(random.Random(seed))
    kinds.update(bonus_faces(style, random.Random(seed + 1)))
    if what == "real":
        global designs
        designs = designs or remix.load()
        kinds.update(remix.remix(style, designs, random.Random(seed + 2)))
    rows = 8 if what == "sets" else 2
    atlas = Image.new("RGB", (W * 7, H * rows), style["paper"])
    for index, face in enumerate(kinds.values()):
        atlas.paste(face, (index % 7 * W, index // 7 * H))
    atlas.save(path)


if __name__ == "__main__":
    what, out, first, count = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
    Path(out).mkdir(parents=True, exist_ok=True)
    with ProcessPoolExecutor(4) as pool:
        for _ in pool.map(one, [(what, out, seed) for seed in range(first, first + count)], chunksize=8):
            pass
    print(count, "designs in", out)
