"""python vision/train_finder.py [epochs] [scenes folder]"""
import json, random, sys, time
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import cv2
import numpy as np
import torch
import torch.nn.functional as F

from models import OFFSET, STRIDE, Finder
from progress import Progress, be_gentle

ROOT = Path(__file__).resolve().parent.parent
SIZE = 640
cv2.setNumThreads(0)


def photo_noise(image, rng):
    """What phones and rooms do to a picture."""
    x = image.astype(np.float32)
    x *= np.float32([rng.uniform(.8, 1.2) for _ in range(3)]) * rng.uniform(.6, 1.35)
    mean = x.mean()
    x = (x - mean) * rng.uniform(.6, 1.4) + mean
    if rng.random() < .15:
        x = x * .3 + x.mean(2, keepdims=True) * .7
    if rng.random() < .35:  # A shadow or bright patch across part of the frame.
        h, w = x.shape[:2]
        gx, gy = np.meshgrid(np.linspace(-1, 1, w), np.linspace(-1, 1, h))
        a, soft = rng.uniform(0, 6.3), rng.uniform(1, 15)
        edge = 1 / (1 + np.exp(-soft * (gx * np.cos(a) + gy * np.sin(a) - rng.uniform(-.6, .6))))
        x *= (1 + rng.uniform(-.55, .5) * edge)[..., None].astype(np.float32)
    if rng.random() < .35:
        k = rng.choice([3, 3, 5])
        x = cv2.GaussianBlur(x, (k, k), 0)
    elif rng.random() < .15:  # Hand shake.
        k = rng.choice([5, 7]); m = np.zeros((k, k), np.float32); m[k // 2] = 1 / k
        m = cv2.warpAffine(m, cv2.getRotationMatrix2D((k / 2 - .5, k / 2 - .5), rng.uniform(0, 180), 1), (k, k))
        x = cv2.filter2D(x, -1, m / max(m.sum(), 1e-3))
    if rng.random() < .5:
        x += np.random.default_rng(rng.getrandbits(32)).normal(0, rng.uniform(1, 12), x.shape).astype(np.float32)
    x = np.clip(x, 0, 255).astype(np.uint8)
    if rng.random() < .4:
        x = cv2.imdecode(cv2.imencode(".jpg", x, [1, rng.randint(35, 90)])[1], 1)
    return x


class Scenes:
    def __init__(self, folder, train):
        self.files = sorted(Path(folder).glob("*.json"))
        self.train = train

    def __len__(self):
        return len(self.files)

    def __getitem__(self, index):
        file = self.files[index]
        label = json.loads(file.read_text())
        image = cv2.imread(str(file.with_suffix(".jpg")))[..., ::-1]
        rng = random.Random() if self.train else random.Random(index)
        h, w = image.shape[:2]
        quads = np.float32([t["quad"] for t in label["tiles"]]).reshape(-1, 4, 2)
        visible = np.float32([t["visible"] for t in label["tiles"]])
        # Turn, zoom and slightly tilt the picture, then cut out a square around some tile.
        turn = rng.uniform(0, 360) if rng.random() < .15 else rng.gauss(0, 10)
        zoom = np.exp(rng.uniform(np.log(.45), np.log(1.6))) if self.train else .75
        focus = quads[rng.randrange(len(quads))].mean(0) if len(quads) and rng.random() < .9 else np.float32([w / 2, h / 2])
        m = np.eye(3)
        m[:2] = cv2.getRotationMatrix2D(tuple(map(float, focus)), turn if self.train else 0, zoom)
        m[0, 2] += rng.uniform(.15, .85) * SIZE - focus[0]
        m[1, 2] += rng.uniform(.15, .85) * SIZE - focus[1]
        if self.train:
            tilt = np.eye(3); tilt[2, 0], tilt[2, 1] = rng.gauss(0, 1.2e-4), rng.gauss(0, 1.2e-4)
            m = tilt @ m
        fill = [rng.randint(0, 255) for _ in range(3)]
        image = cv2.warpPerspective(image, m, (SIZE, SIZE), flags=cv2.INTER_AREA if zoom < .7 else cv2.INTER_LINEAR,
                                    borderMode=rng.choice([cv2.BORDER_REFLECT, cv2.BORDER_CONSTANT]) if not len(quads) else cv2.BORDER_CONSTANT, borderValue=fill)
        if len(quads):
            quads = cv2.perspectiveTransform(quads.reshape(-1, 1, 2), m).reshape(-1, 4, 2)
        if self.train:
            image = photo_noise(image, rng)

        n = SIZE // STRIDE
        heat, keep = np.zeros((n, n), np.float32), np.ones((n, n), np.float32)
        corners, weight = np.zeros((8, n, n), np.float32), np.zeros((n, n), np.float32)
        gy, gx = np.mgrid[:n, :n] + .5
        for quad, seen in zip(quads, visible):
            center = quad.mean(0) / STRIDE
            if not (0 <= center[0] < n and 0 <= center[1] < n):
                continue
            sides = np.linalg.norm(quad - np.roll(quad, 1, 0), axis=1)
            short = min(sides[0] + sides[2], sides[1] + sides[3]) / 2 / STRIDE
            distance = (gx - center[0]) ** 2 + (gy - center[1]) ** 2
            if seen < .45 or short < 2.5:  # Too hidden or too small to be fair.
                keep[distance < (short * .6 + 1) ** 2] = 0
                continue
            blob = np.exp(-distance / (2 * max(.8, short * .16) ** 2))
            iy, ix = min(n - 1, int(center[1])), min(n - 1, int(center[0]))
            blob[iy, ix] = 1
            heat = np.maximum(heat, blob)
            near = distance <= max(1.2, short * .15) ** 2
            for c in range(4):
                corners[c * 2][near] = (quad[c, 0] - gx[near] * STRIDE) / OFFSET
                corners[c * 2 + 1][near] = (quad[c, 1] - gy[near] * STRIDE) / OFFSET
            weight[near] = OFFSET / (short * STRIDE)
        return (torch.from_numpy(image.copy()).permute(2, 0, 1), torch.from_numpy(heat.astype(np.float32)),
                torch.from_numpy(keep), torch.from_numpy(corners), torch.from_numpy(weight))


class Batches:
    """Loads ahead with threads. Worker processes would each load their own copy of PyTorch."""

    def __init__(self, data, size, threads=4):
        self.data, self.size, self.pool = data, size, ThreadPoolExecutor(threads)

    def __len__(self):
        return len(self.data) // self.size

    def __iter__(self):
        order = list(range(len(self.data)))
        if self.data.train:
            random.shuffle(order)
        groups = iter([order[i * self.size:(i + 1) * self.size] for i in range(len(self))])
        waiting = deque()
        for group in groups:
            waiting.append([self.pool.submit(self.data.__getitem__, i) for i in group])
            if len(waiting) > 2:
                yield self.collect(waiting.popleft())
        while waiting:
            yield self.collect(waiting.popleft())

    @staticmethod
    def collect(jobs):
        return [torch.stack(parts) for parts in zip(*(job.result() for job in jobs))]


def loss_of(out, heat, keep, corners, weight):
    p = out[:, 0].float().sigmoid().clamp(1e-5, 1 - 1e-5)
    hit = heat >= .999
    focal = torch.where(hit, -(1 - p) ** 2 * p.log(), -(1 - heat) ** 4 * p ** 2 * (1 - p).log()) * keep
    focal = focal.sum() / hit.sum().clamp(min=1)
    # Which corner comes first is arbitrary, so score the best of the four orders.
    b, _, h, w = corners.shape
    guess, truth = out[:, 1:].float().view(b, 4, 2, h, w), corners.view(b, 4, 2, h, w)
    errors = torch.stack([F.smooth_l1_loss(guess, truth.roll(k, 1), beta=.05, reduction="none").sum((1, 2)) for k in range(4)])
    corner = (errors.amin(0) * weight).sum() / (weight > 0).sum().clamp(min=1)
    return focal + corner, focal.item(), corner.item()


def main():
    be_gentle()
    cv2.setNumThreads(1)
    epochs = int(sys.argv[1]) if len(sys.argv) > 1 else 12
    data = Scenes(sys.argv[2] if len(sys.argv) > 2 else ROOT / "data/scenes", True)
    val = Scenes(ROOT / "data/scenes-val", False)
    batch = 8
    loader = Batches(data, batch)
    check = Batches(val, batch)
    model = Finder().cuda().to(memory_format=torch.channels_last)
    optimizer = torch.optim.AdamW(model.parameters(), 1.5e-3, weight_decay=.02)
    schedule = torch.optim.lr_scheduler.OneCycleLR(optimizer, 1.5e-3, epochs * len(loader), pct_start=.1)
    scaler = torch.amp.GradScaler()
    progress = Progress("finder", [epochs, batch, len(data)], model=model, optimizer=optimizer, schedule=schedule, scaler=scaler)
    for epoch in range(progress.done, epochs):
        model.train(); start = time.time(); total = np.zeros(3)
        for x, *y in loader:
            x = x.cuda(non_blocking=True).float() / 255
            with torch.autocast("cuda"):
                out = model(x.to(memory_format=torch.channels_last))
            loss, focal, corner = loss_of(out, *[t.cuda(non_blocking=True) for t in y])
            optimizer.zero_grad(); scaler.scale(loss).backward()
            scaler.unscale_(optimizer); torch.nn.utils.clip_grad_norm_(model.parameters(), 5)
            scaler.step(optimizer); scaler.update(); schedule.step()
            total += (loss.item(), focal, corner)
        model.eval(); seen = np.zeros(3)
        with torch.no_grad():
            for x, *y in check:
                loss, focal, corner = loss_of(model(x.cuda().float() / 255), *[t.cuda() for t in y])
                seen += (loss.item(), focal, corner)
        print(f"{epoch + 1}/{epochs} train {np.round(total / len(loader), 3)} val {np.round(seen / len(check), 3)} {time.time() - start:.0f}s", flush=True)
        progress.save(epoch + 1)


if __name__ == "__main__":
    main()
