"""python vision/train_reader.py [epochs]

Learns from tiles cut out of rendered scenes, plus flat pictures of many more designs.
"""
import json, random, sys, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import cv2
import numpy as np
import torch
import torch.nn.functional as F

from geometry import crop_quad
import bonus
from models import CROP, LABELS, NOT_A_TILE, RIICHI, Reader
from progress import Progress, be_gentle, memory_free

ROOT = Path(__file__).resolve().parent.parent
PAD = 112  # Crops are stored with spare border, so training can shift and turn them.
WIDE = .22


def from_scene(file):
    rng = random.Random(str(file))
    data = json.loads(file.read_text())
    image = cv2.imread(str(file.with_suffix(".jpg")))[..., ::-1]
    crops, labels = [], []
    quads = [np.float32(t["quad"]) for t in data["tiles"]]
    for tile, quad in zip(data["tiles"], quads):
        side = np.sqrt(max(0, cv2.contourArea(quad)))
        if tile["visible"] < .75 or side < 16:
            continue
        crops.append(crop_quad(image, quad, PAD, WIDE)); labels.append(LABELS.index(tile["tile"]))
    # Pictures that are not one whole tile: gaps between tiles, bare table, clutter.
    for quad in rng.sample(quads, min(2, len(quads))):
        shift = (quad[1] - quad[0]) * rng.choice([-.5, .5]) + (quad[3] - quad[0]) * rng.choice([-.5, 0, .5])
        x, y = (quad + shift).mean(0)
        # Beside a tile at the edge, the gap can be outside the picture.
        if 0 < x < image.shape[1] - 1 and 0 < y < image.shape[0] - 1:
            crops.append(crop_quad(image, quad + shift, PAD, WIDE)); labels.append(NOT_A_TILE)
    for _ in range(2):
        s, x, y = rng.uniform(40, 160), rng.uniform(100, 1100), rng.uniform(100, 800)
        box = np.float32([[x, y], [x + s * .75, y], [x + s * .75, y + s], [x, y + s]])
        if all(cv2.pointPolygonTest(box, tuple(map(float, q.mean(0))), False) < 0 for q in quads):
            crops.append(crop_quad(image, box, PAD, WIDE)); labels.append(NOT_A_TILE)
    return crops, labels


def from_design(file):
    """Each face alone, on an ivory border and a random table color."""
    rng = np.random.default_rng(int(file.stem))
    atlas = cv2.imread(str(file))[..., ::-1]
    crops = []
    for i in range(42):  # The last five are flowers and dice.
        face = atlas[i // 7 * 256:(i // 7 + 1) * 256, i % 7 * 192:(i % 7 + 1) * 192]
        inner = round(PAD * (1 - 2 * WIDE)) + 2
        canvas = np.full((PAD, PAD, 3), rng.integers(0, 255, 3), np.uint8)
        a = (PAD - inner) // 2
        edge = int(rng.integers(2, 7))
        canvas[a - edge:a + inner + edge, a - edge:a + inner + edge] = np.clip(face[0, 0].astype(int) - rng.integers(0, 50), 0, 255)
        canvas[a:a + inner, a:a + inner] = cv2.resize(face, (inner, inner), interpolation=cv2.INTER_AREA)
        crops.append(canvas)
    return crops, [min(i, NOT_A_TILE) for i in range(42)]


def from_bonus(file):
    """The same, for pictures of only the flowers, animals and joker."""
    rng = np.random.default_rng(int(file.stem))
    atlas = cv2.imread(str(file))[..., ::-1]
    crops = []
    for i in range(len(bonus.LABELS)):
        face = atlas[i // 7 * 256:(i // 7 + 1) * 256, i % 7 * 192:(i % 7 + 1) * 192]
        inner = round(PAD * (1 - 2 * WIDE)) + 2
        canvas = np.full((PAD, PAD, 3), rng.integers(0, 255, 3), np.uint8)
        a, edge = (PAD - inner) // 2, int(rng.integers(2, 7))
        canvas[a - edge:a + inner + edge, a - edge:a + inner + edge] = np.clip(face[0, 0].astype(int) - rng.integers(0, 50), 0, 255)
        canvas[a:a + inner, a:a + inner] = cv2.resize(face, (inner, inner), interpolation=cv2.INTER_AREA)
        crops.append(canvas)
    return crops, [LABELS.index(label) for label in bonus.LABELS]


def gather(name, files, job):
    """Crops live on disk and are read as needed, since there are several gigabytes of them."""
    raw, names = ROOT / f"data/{name}.raw", ROOT / f"data/{name}-labels.npy"
    if not names.exists():
        labels = []
        with ThreadPoolExecutor(4) as pool, open(raw, "wb") as out:
            for i in range(0, len(files), 64):
                for crops, more in pool.map(job, files[i:i + 64]):
                    out.write(np.stack(crops).tobytes())
                    labels += more
        np.save(names, np.int64(labels))
    return Crops(raw), np.load(names)


class Crops:
    """Reads only the crops asked for, so the file never has to sit in memory."""

    def __init__(self, path):
        self.file = open(path, "rb", buffering=0)

    def __getitem__(self, i):
        self.file.seek(int(i) * PAD * PAD * 3)
        return np.frombuffer(self.file.read(PAD * PAD * 3), np.uint8).reshape(PAD, PAD, 3)


def augment(x, y):
    """On the GPU: turn, shift, tilt, relight, blur and add noise. x is 0-1 at PAD size."""
    n, device = len(x), x.device
    r = lambda *s: torch.rand(n, *s, device=device) * 2 - 1
    quarter = torch.randint(0, 4, (n,), device=device) * torch.pi / 2
    angle = quarter + r() * .1
    # Zoom so the tile lands with the same margin the app uses, give or take an imperfect find.
    zoom = (1 - 2 * WIDE) / (1 - 2 * .12) * (1 + r(2) * .1)
    c, s = angle.cos(), angle.sin()
    m = torch.zeros(n, 2, 3, device=device)
    m[:, 0, 0], m[:, 0, 1], m[:, 1, 0], m[:, 1, 1] = c * zoom[:, 0], -s * zoom[:, 1], s * zoom[:, 0], c * zoom[:, 1]
    m[:, :, 2] = r(2) * .07
    grid = F.affine_grid(m, (n, 3, CROP, CROP), align_corners=False)
    grid = grid / (1 + (grid * (r(1, 1, 2) * .07)).sum(-1, keepdim=True))
    x = F.grid_sample(x, grid, padding_mode="border", align_corners=False)
    # Small tiles in the photo arrive blurry.
    small = torch.rand(1).item()
    if small < .6:
        size = int(24 + (CROP - 24) * torch.rand(1).item())
        x = F.interpolate(F.interpolate(x, size=size, mode="area"), size=CROP, mode="bilinear")
    x = x * (1 + r(3, 1, 1) * .18) * (1 + r(1, 1, 1) * .35)
    mean = x.mean((1, 2, 3), keepdim=True)
    x = (x - mean) * (1 + r(1, 1, 1) * .45) + mean
    ramp = torch.linspace(-1, 1, CROP, device=device)
    x = x * (1 + r(1, 1, 1) * .25 * ramp.view(1, 1, 1, -1) + r(1, 1, 1) * .25 * ramp.view(1, 1, -1, 1))
    # Glare: a soft white spot on some tiles.
    cx, cy = r(1, 1, 1), r(1, 1, 1)
    spot = torch.exp(-((ramp.view(1, 1, 1, -1) - cx) ** 2 + (ramp.view(1, 1, -1, 1) - cy) ** 2) / .15)
    x = x + spot * .7 * torch.rand(n, 1, 1, 1, device=device) * (torch.rand(n, 1, 1, 1, device=device) < .2)
    grey = torch.rand(n, 1, 1, 1, device=device) < .05
    # Never grey out fives, or red ones would teach the wrong answer.
    five = ((y % 9 == 4) & (y < 27)) | ((y >= 34) & (y < 37))
    x = torch.where(grey & ~five.view(-1, 1, 1, 1), x.mean(1, keepdim=True).expand_as(x), x)
    x = x + torch.randn_like(x) * .05 * torch.rand(n, 1, 1, 1, device=device)
    return x.clamp(0, 1)


def main():
    be_gentle()
    cv2.setNumThreads(1)
    passes = int(sys.argv[1]) if len(sys.argv) > 1 else 10
    x1, y1 = gather("crops-scenes", sorted((ROOT / "data/scenes").glob("*.json")), from_scene)
    x2, y2 = gather("crops-flat2", sorted((ROOT / "data/sets-flat2").glob("*.png")), from_design)
    xv, yv = gather("crops-val", sorted((ROOT / "data/scenes-val").glob("*.json")), from_scene)
    x3, y3 = gather("crops-bonus-scenes", sorted((ROOT / "data/scenes-bonus").glob("*.json")), from_scene)
    x4, y4 = gather("crops-bonus-flat", sorted((ROOT / "data/bonus-flat").glob("*.png")), from_bonus)
    x5, y5 = gather("crops-bonus-real", sorted((ROOT / "data/bonus-real").glob("*.png")), from_bonus)
    xw, yw = gather("crops-bonus-val", sorted((ROOT / "data/scenes-bonus-val").glob("*.json")), from_scene)
    # These were labeled before there were flowers. The old flat ones have flowers down as nothing.
    y1, yv = (np.where(y == RIICHI, NOT_A_TILE, y) for y in (y1, yv))
    parts = [(x, i) for x, y in ((x1, y1), (x2, y2), (x3, y3), (x4, y4), (x5, y5)) for i in range(len(y)) if not (x is x2 and y[i] == RIICHI)]
    y = np.concatenate([y1, y2[y2 != RIICHI], y3, y4, y5])
    tests = [(xv, i, k) for i, k in enumerate(yv)] + [(xw, i, k) for i, k in enumerate(yw)]
    print(f"{len(y1)} scene crops, {len(y2)} flat, {len(y3)}, {len(y4)} and {len(y5)} with bonus tiles, {len(yv)} and {len(yw)} validation", flush=True)
    odds = 1 / np.bincount(y, minlength=NOT_A_TILE + 1)[y]
    odds /= odds.sum()
    model = Reader()
    model.learn_from(torch.load(ROOT / (sys.argv[2] if len(sys.argv) > 2 else "runs/reader-2.pt"), map_location="cpu"))
    model = model.cuda()
    batch, steps = 128, len(y) // 128
    optimizer = torch.optim.AdamW(model.parameters(), 1e-3, weight_decay=.05)
    schedule = torch.optim.lr_scheduler.OneCycleLR(optimizer, 1e-3, passes * steps, pct_start=.1)
    scaler = torch.amp.GradScaler()
    progress = Progress("reader", [passes, batch, len(y)], model=model, optimizer=optimizer, schedule=schedule, scaler=scaler)
    load = lambda crops: torch.from_numpy(np.stack(crops)).cuda().permute(0, 3, 1, 2).float() / 255

    def validate():
        model.eval()
        edge, right = round(PAD * (WIDE - .12 * (1 - 2 * WIDE) / (1 - .24))), []
        with torch.no_grad():
            for i in range(0, len(tests), 256):
                some = tests[i:i + 256]
                v = load([x[j] for x, j, _ in some])[:, :, edge:-edge, edge:-edge]
                right += (model(F.interpolate(v, size=CROP, mode="area")).argmax(1).cpu().numpy() == [k for *_, k in some]).tolist()
        model.train()
        return f"{np.mean(right[:len(yv)]):.4f} and {np.mean(right[len(yv):]):.4f} with bonus tiles"

    model.train()
    saved = start = time.time()
    total = seen = 0
    short = 0
    for step in range(progress.done, passes * steps):
        # Seeded by step, so a restart carries on with the tiles it would have seen next.
        pick = np.random.default_rng(step).choice(len(y), batch, p=odds)
        target = torch.from_numpy(y[pick]).cuda()
        with torch.autocast("cuda"):
            x = load([parts[i][0][parts[i][1]] for i in pick])
            loss = F.cross_entropy(model(augment(x, target)), target, label_smoothing=.05)
        optimizer.zero_grad(); scaler.scale(loss).backward(); scaler.step(optimizer); scaler.update(); schedule.step()
        total += loss.item(); seen += 1
        if (step + 1) % steps == 0:
            print(f"{(step + 1) // steps}/{passes} loss {total / seen:.3f} validation {validate()} {time.time() - start:.0f}s", flush=True)
            total = seen = 0; start = time.time()
        short = short + 1 if memory_free() < 1.5 else 0
        if time.time() - saved > 45 or step + 1 == passes * steps or short > 10:
            progress.save(step + 1); saved = time.time()
        if short > 10:
            sys.exit(f"Stopped at step {step + 1}, because the computer is almost out of memory. Run it again to continue.")


if __name__ == "__main__":
    main()
