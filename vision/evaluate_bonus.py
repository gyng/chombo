"""How well does the reader name flowers on photos of real sets it never trained on?

    python vision/evaluate_bonus.py

The photos are from Wikimedia Commons, by file name in SOURCES. They are for testing only.
"""
from pathlib import Path

import cv2
import numpy as np
import torch

from geometry import find, read
from models import LABELS, NOT_A_TILE, Finder, Reader

ROOT = Path(__file__).resolve().parent.parent
FLOWERS, SEASONS = "f1 f2 f3 f4", "f5 f6 f7 f8"
# Rows as they lie in the photo. "?1" has a theme we don't know, so only its number counts.
SOURCES = {
    "canton": ("Canton Mahjong flower.jpg", [SEASONS, FLOWERS]),
    "hongkong": ("Hong Kong Mahjong flower.jpg", [SEASONS, FLOWERS]),
    "japan": ("Flower Tiles in Japan 1.jpg", [SEASONS]),
    "jp": ("Mahjong eg JP flower.jpg", [
        " ".join(f"{r}p" for r in range(1, 10)), " ".join(f"{r}s" for r in range(1, 10)), " ".join(f"{r}m" for r in range(1, 10)),
        " ".join(f"{r}z" for r in range(1, 8)), f"{SEASONS} {FLOWERS}"]),
    "american2": ("American Mahjong flowers.jpg", [SEASONS, FLOWERS, SEASONS, "?1 ?2 ?3 ?4"]),
    "jp-a": ("Mahjong eg JP A.jpg", [
        " ".join(f"{r}p" for r in range(1, 10)), " ".join(f"{r}s" for r in range(1, 10)), " ".join(f"{r}m" for r in range(1, 10)),
        " ".join(f"{r}z" for r in range(1, 8)), f"{SEASONS} 0p 0s 0m"]),
    "tsingtao": ("Mahjong eg Tsingtao.jpg", [
        " ".join(f"{r}p" for r in range(1, 10)), " ".join(f"{r}s" for r in range(1, 10)), " ".join(f"{r}m" for r in range(1, 10)),
        "1z 2z 3z 4z 7z 6z 5z", f"{SEASONS} {FLOWERS}"]),
    "extra": ("Extra flower quartets.jpg", ["?1 ?2 ?3 ?4", "?1 ?2 ?3 ?4"]),
}


def rows_of(quads):
    """Group tiles into rows from top to bottom, each left to right."""
    rows = []
    for i in sorted(range(len(quads)), key=lambda i: quads[i][:, 1].mean()):
        y, tall = quads[i][:, 1].mean(), np.ptp(quads[i][:, 1])
        if rows and y - np.mean([quads[j][:, 1].mean() for j in rows[-1]]) < tall * .5:
            rows[-1].append(i)
        else:
            rows.append([i])
    return [sorted(row, key=lambda i: quads[i][:, 0].mean()) for row in rows]


if __name__ == "__main__":
    finder, reader = Finder(False).cuda().eval(), Reader(False).cuda().eval()
    finder.load_state_dict(torch.load(ROOT / "runs/finder.pt")); reader.load_state_dict(torch.load(ROOT / "runs/reader.pt"))
    same = lambda want, got: got[0] == "f" and (int(got[1]) - 1) % 4 == (int(want[1]) - 1) % 4
    unthemed = n = right = number = kind = sure_wrong = others = others_right = 0
    for name, (_, layout) in SOURCES.items():
        image = cv2.imread(str(ROOT / f"data/real-flowers/{name}.jpg"))[..., ::-1]
        image = cv2.copyMakeBorder(image, 150, 150, 150, 150, cv2.BORDER_CONSTANT, value=(40, 70, 50))
        quads = [q for _, q in find(finder, image)]
        probs = read(reader, image, quads)
        want = [row.split() for row in layout]
        rows = rows_of(quads)
        if [len(r) for r in rows] != [len(r) for r in want]:
            print(f"{name}: found rows of {[len(r) for r in rows]}, expected {[len(r) for r in want]}")
            continue
        said = []
        for label, i in zip(sum(want, []), sum(rows, [])):
            best = probs[i].argmax()
            got, sure = "none" if best == NOT_A_TILE else LABELS[best], probs[i].max()
            if label[0] not in "f?":
                others += 1; others_right += got == label
                if got != label: said.append(f"{label}>{got}({sure:.2f})")
                continue
            n += label[0] == "f"; unthemed += label[0] == "?"; right += got == label
            kind += got[0] == "f"; number += same(label, got)
            wrong = not same(label, got) if label[0] == "?" else got != label
            sure_wrong += sure > .8 and wrong
            if wrong: said.append(f"{label}>{got}({sure:.2f})")
        print(f"{name}: {' '.join(said) or 'all right'}")
    total = n + unthemed
    print(f"flowers: named exactly {right} of {n} | right number {number} of {total} | known to be flowers {kind} of {total} | sure but wrong {sure_wrong}")
    # Cut-outs of designs kept out of training, among them the only real animals we have.
    quads, tiles, files = [], [], sorted((ROOT / "data/art-held").glob("*.png"))
    for file in files:
        tiles.append(cv2.copyMakeBorder(cv2.imread(str(file))[..., ::-1], 40, 40, 40, 40, cv2.BORDER_REPLICATE))
    probs = np.concatenate([read(reader, tile, [np.float32([[40, 40], [232, 40], [232, 296], [40, 296]])]) for tile in tiles])
    for group in ("q", "sg"):
        pick = [i for i, f in enumerate(files) if f.stem.startswith(group)]
        got = ["none" if probs[i].argmax() == NOT_A_TILE else LABELS[probs[i].argmax()] for i in pick]
        want = [files[i].stem.split("-")[1] for i in pick]
        wrong = " ".join(f"{files[i].stem}>{g}({probs[i].max():.2f})" for i, g, w in zip(pick, got, want) if g != w)
        print(f"held-out {'flowers' if group == 'q' else 'animals'}: {sum(g == w for g, w in zip(got, want))} of {len(pick)} {wrong}")
    print(f"ordinary tiles in the same photos: {others_right} of {others}")
