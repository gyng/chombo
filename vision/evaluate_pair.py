"""Test two readers together: one names the tiles of a hand, the other says which tiles are flowers and which flower.

    python vision/evaluate_pair.py [runs/reader-2.pt] [runs/reader-flowers.pt]
"""
import sys

import cv2
import numpy as np
import torch

from evaluate_bonus import ROOT, SOURCES, rows_of
from geometry import find, read
from models import LABELS, NOT_A_TILE, RIICHI, Finder, Reader

hand_file, bonus_file = (sys.argv[1:] + ["runs/reader-2.pt", "runs/reader-flowers.pt"])[:2]
finder, hand, extra = Finder(False).cuda().eval(), Reader(False), Reader(False)
finder.load_state_dict(torch.load(ROOT / "runs/finder.pt"))
hand.learn_from(torch.load(ROOT / hand_file, map_location="cpu")), extra.learn_from(torch.load(ROOT / bonus_file, map_location="cpu"))
hand, extra = hand.cuda().eval(), extra.cuda().eval()
seen = []
for name, (_, layout) in SOURCES.items():
    image = cv2.imread(str(ROOT / f"data/real-flowers/{name}.jpg"))[..., ::-1]
    image = cv2.copyMakeBorder(image, 150, 150, 150, 150, cv2.BORDER_CONSTANT, value=(40, 70, 50))
    quads = [q for _, q in find(finder, image)]
    rows, want = rows_of(quads), [r.split() for r in layout]
    a, b = read(hand, image, quads), read(extra, image, quads)
    if name == "japan":
        rows = [max(rows, key=len)]
    if [len(r) for r in rows] == [len(r) for r in want]:
        seen += [(name, w, a[i], b[i]) for w, i in zip(sum(want, []), sum(rows, []))]
for sure, flag in ((.8, .5), (.8, .3), (.9, .5), (2, .5), (2, .8)):
    n = dict(flowers=0, flagged=0, exact=0, exact_sure=0, wrong_sure=0, ordinary=0, ordinary_right=0, ordinary_flagged=0, ordinary_wrong_sure=0)
    for name, want, a, b in seen:
        best = a[:RIICHI].argmax()
        bonus = b[RIICHI:NOT_A_TILE].sum() > flag and a[:RIICHI].max() < sure
        which, how = LABELS[RIICHI + b[RIICHI:NOT_A_TILE].argmax()], b[RIICHI:NOT_A_TILE].max()
        if want[0] in "f?":
            n["flowers"] += 1; n["flagged"] += bonus; n["exact"] += bonus and which == want
            n["exact_sure"] += bonus and which == want and how > .8; n["wrong_sure"] += bonus and which != want and how > .8
        else:
            n["ordinary"] += 1; n["ordinary_flagged"] += bonus; n["ordinary_right"] += not bonus and LABELS[best] == want
            n["ordinary_wrong_sure"] += not bonus and LABELS[best] != want and a[best] > .8
    print(f"hand model sure>{sure}, bonus>{flag}:", " ".join(f"{k}={v}" for k, v in n.items()))
