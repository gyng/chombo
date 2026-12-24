"""Finding tiles in a photo and cutting them out. Shared by training, testing and the app's port."""

import cv2
import numpy as np
import torch

from models import CROP, LABELS, MARGIN, OFFSET, STRIDE


def crop_quad(image, quad, size=CROP, margin=MARGIN):
    """Straighten the four-cornered region into a square."""
    a, b = margin * size, (1 - margin) * size
    target = np.float32([[a, a], [b, a], [b, b], [a, b]])
    m = cv2.getPerspectiveTransform(np.float32(quad), target)
    # Shrinking a large tile in one step would alias, so soften the photo first.
    side = np.sqrt(max(1, cv2.contourArea(np.float32(quad))))
    if side > size * 1.5:
        s = size * 1.2 / side
        x0, y0 = np.maximum(np.min(quad, 0) - side * .3, 0).astype(int)
        x1, y1 = (np.max(quad, 0) + side * .3).astype(int)
        small = cv2.resize(image[y0:y1, x0:x1], None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
        return crop_quad(small, (np.float32(quad) - [x0, y0]) * s, size, margin)
    return cv2.warpPerspective(image, m, (size, size), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)


def upright(quad):
    """Order corners so the long sides run down, starting nearest the top left."""
    q = np.float32(quad)
    across = np.linalg.norm(q[0] - q[1]) + np.linalg.norm(q[2] - q[3])
    down = np.linalg.norm(q[1] - q[2]) + np.linalg.norm(q[3] - q[0])
    if across > down:
        q = np.roll(q, -1, 0)
    flipped = np.roll(q, -2, 0)
    return q if q[0].sum() + q[1].sum() <= flipped[0].sum() + flipped[1].sum() else flipped


def overlap(a, b):
    area, _ = cv2.intersectConvexConvex(np.float32(a), np.float32(b))
    return area / max(1.0, min(cv2.contourArea(np.float32(a)), cv2.contourArea(np.float32(b))))


@torch.no_grad()
def find(finder, image, long_side=1024, threshold=.3, device="cuda"):
    """Tiles in an RGB photo, as [(score, quad)], best first."""
    h, w = image.shape[:2]
    scale = long_side / max(h, w)
    small = cv2.resize(image, (round(w * scale), round(h * scale)),
                       interpolation=cv2.INTER_AREA if scale < 1 else cv2.INTER_LINEAR)
    padded = np.zeros((-(-small.shape[0] // 32) * 32, -(-small.shape[1] // 32) * 32, 3), np.uint8)
    padded[:small.shape[0], :small.shape[1]] = small
    x = torch.from_numpy(padded).to(device).permute(2, 0, 1)[None].float() / 255
    out = finder(x)[0].float()
    score = out[0].sigmoid()
    peak = torch.nn.functional.max_pool2d(score[None, None], 3, 1, 1)[0, 0]
    ys, xs = torch.where((score == peak) & (score > threshold))
    order = score[ys, xs].argsort(descending=True)[:200]
    kept = []
    for y, x_ in zip(ys[order].tolist(), xs[order].tolist()):
        corners = out[1:, y, x_].reshape(4, 2).cpu().numpy() * OFFSET + (np.array([x_, y]) + .5) * STRIDE
        quad = cv2.convexHull(np.float32(corners))[:, 0]
        if len(quad) != 4 or any(overlap(quad, other) > .4 for _, other in kept):
            continue
        kept.append((score[y, x_].item(), quad))
    return [(s, upright(q / scale)) for s, q in kept]


@torch.no_grad()
def read(reader, image, quads, device="cuda"):
    """Class probabilities for each tile, averaged over both ways up."""
    if not len(quads):
        return np.zeros((0, len(LABELS) + 1))
    crops = np.stack([crop_quad(image, q) for q in quads])
    x = torch.from_numpy(crops).to(device).permute(0, 3, 1, 2).float() / 255
    return ((reader(x).softmax(1) + reader(x.flip(2, 3)).softmax(1)) / 2).float().cpu().numpy()
