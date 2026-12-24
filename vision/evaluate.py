"""How well do the models do on photos of real tiles they never trained on?

    python vision/evaluate.py
"""
import json, sys
from pathlib import Path

import cv2
import numpy as np
import torch

from geometry import find, read
from models import LABELS, RIICHI, Finder, Reader

NOT_A_TILE = RIICHI  # Flowers and the rest are not part of a riichi hand, so here they all count as nothing.


def riichi_only(probs):
    return np.c_[probs[:, :RIICHI], probs[:, RIICHI:].sum(1)]

ROOT = Path(__file__).resolve().parent.parent
REFUSE = .8  # As in src/scan/recognize.ts.
HONORS = dict(zip(("east", "south", "west", "north", "white", "green", "red"), (f"{i}z" for i in range(1, 8))))


def boxes_of(source, image):
    """Labeled boxes, from the list or the regular grid in labels.json."""
    trays = json.loads((ROOT / "vision/case_labels.json").read_text(encoding="utf-8")).get(source["id"])
    if trays:
        out = []
        for tray in trays:
            tl, tr, br, bl = np.float32(tray["corners"])
            rows = [row.split() for row in tray["rows"]]
            at = lambda u, v: (tl * (1 - u) + tr * u) * (1 - v) + (bl * (1 - u) + br * u) * v
            for r, row in enumerate(rows):
                for c, label in enumerate(row):
                    a, b = at(c / len(row), r / len(rows)), at((c + 1) / len(row), (r + 1) / len(rows))
                    out.append((label, [*a, *b]))
        return out
    if "crops" in source:
        return [(HONORS.get(c["label"], c["label"]), c["box"]) for c in source["crops"]]
    grid, (h, w) = source["grid"], image.shape[:2]
    return [(HONORS.get(l, l), [c * w / grid["columns"], r * h / grid["rows"], (c + 1) * w / grid["columns"], (r + 1) * h / grid["rows"]])
            for r, row in enumerate(grid["labels"]) for c, l in enumerate(row) if l]


def main():
    finder, reader = Finder(False).cuda().eval(), Reader(False).cuda().eval()
    finder.load_state_dict(torch.load(ROOT / "runs/finder.pt")); reader.load_state_dict(torch.load(ROOT / "runs/reader.pt"))
    totals = np.zeros(6, int)
    flowers = refused = strays = 0
    for source in json.loads((ROOT / "data/real/labels.json").read_text())["sources"]:
        path = ROOT / f"data/real/{source['id']}.jpg"
        if not path.exists():
            continue
        image = cv2.imread(str(path))[..., ::-1].copy()
        # A little table around the grids, which are cropped right to the edge.
        pad = 0 if "crops" in source else 200
        image = cv2.copyMakeBorder(image, pad, pad, pad, pad, cv2.BORDER_CONSTANT, value=(40, 70, 50))
        inner = image[pad:image.shape[0] - pad, pad:image.shape[1] - pad]
        boxes = [(l, np.float32(b) + pad) for l, b in boxes_of(source, inner)]
        tiles = find(finder, image)
        quads = [q for _, q in tiles]
        probs = riichi_only(read(reader, image, quads))
        given = riichi_only(read(reader, image, [np.float32([[a, b], [c, b], [c, d], [a, d]]) for _, (a, b, c, d) in boxes]))
        # Flower and season tiles are not used in riichi, so the reader should refuse them.
        middle = lambda b: (b[:2] + b[2:]) / 2
        near = lambda q, b: (np.abs(q.mean(0) - middle(b)) < (b[2:] - b[:2]) / 2).all()
        names = [NOT_A_TILE if p[NOT_A_TILE] > REFUSE else p[:NOT_A_TILE].argmax() for p in probs]
        for _, b in [x for x in boxes if x[0] == "-"]:
            flowers += 1
            refused += all(k == NOT_A_TILE for q, k in zip(quads, names) if near(q, b))
        if "crops" in source and len(boxes) > 60:  # Only here is every tile in the photo labeled.
            strays += sum(k != NOT_A_TILE and not any(near(q, b) for _, b in boxes) for q, k in zip(quads, names))
        given = [g for g, (l, _) in zip(given, boxes) if l != "-"]
        boxes = [x for x in boxes if x[0] != "-"]
        # Otherwise fall back to the best real tile, as the app does.
        refusals = [p[NOT_A_TILE] > REFUSE for p in probs]
        found = right = sure = sure_wrong = 0
        errors = []
        view = image.copy()
        for label, (x0, y0, x1, y1) in boxes:
            inside = [i for i, q in enumerate(quads) if x0 + (x1 - x0) * .25 < q[:, 0].mean() < x1 - (x1 - x0) * .25
                      and y0 + (y1 - y0) * .25 < q[:, 1].mean() < y1 - (y1 - y0) * .25]
            if not inside:
                errors.append(f"{label}:missed"); continue
            found += 1
            p = probs[inside[0]]
            guess = "none" if refusals[inside[0]] else LABELS[p[:NOT_A_TILE].argmax()]
            top = p[:NOT_A_TILE].max()
            right += guess == label
            sure += top > .8; sure_wrong += top > .8 and guess != label
            if guess != label:
                errors.append(f"{label}>{guess}({top:.2f})")
        alone = sum(LABELS[min(p.argmax(), 36)] == l and p.argmax() < 37 for (l, _), p in zip(boxes, given))
        n = len(boxes)
        print(f"{source['id']:18} {n:3} tiles | found {found} | found and read {right} | reader alone {alone} | sure {sure}, of which wrong {sure_wrong}")
        print("   ", " ".join(errors))
        totals += (n, found, right, alone, sure, sure_wrong)
        for (s, q), p in zip(tiles, probs):
            cv2.polylines(view, [np.int32(q)], True, (0, 220, 0), max(2, view.shape[1] // 400))
            name = "-" if p.argmax() == NOT_A_TILE else LABELS[p.argmax()]
            cv2.putText(view, name, tuple(map(int, q[3] + [4, -4])), 0, view.shape[1] / 1100, (230, 0, 230), max(1, view.shape[1] // 500))
        cv2.imwrite(str(ROOT / f"runs/{source['id']}.jpg"), view[..., ::-1])
    n, found, right, alone, sure, wrong = totals
    print(f"TOTAL {n} | found {found / n:.1%} | found and read {right / n:.1%} | reader alone {alone / n:.1%} | sure {sure / n:.1%}, wrong when sure {wrong}")
    print(f"flower tiles refused {refused} of {flowers}; other objects named as tiles {strays}")


if __name__ == "__main__":
    main()
