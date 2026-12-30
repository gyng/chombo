"""Lay real tiles out the way people really do, and photograph them badly.

    python tools/make_messy_photos.py [seeds per kind] [series] [folder]   # into data/messy/, with the right answers in truth.json

Every tile is cut from a photo of a real set and placed by itself, so rows can be crooked, spread, split or crowded.
"""
import json
import sys
from multiprocessing import Pool
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / (sys.argv[3] if len(sys.argv) > 3 else "data/messy")
OUT.mkdir(parents=True, exist_ok=True)
SEEDS = int(sys.argv[1]) if len(sys.argv) > 1 else 6
# Another number makes other photos, to test what was tuned on these.
SERIES = int(sys.argv[2]) if len(sys.argv) > 2 else 7
W, H = 144, 192
HONORS = dict(zip(("east", "south", "west", "north", "white", "green", "red"), (f"{i}z" for i in range(1, 8))))


def sprites(name):
    source = next(s for s in json.loads((ROOT / "data/real/labels.json").read_text())["sources"] if s["id"] == name)
    image, grid = cv2.imread(str(ROOT / f"data/real/{name}.jpg")), source["grid"]
    h, w = image.shape[0] / grid["rows"], image.shape[1] / grid["columns"]
    out = {}
    for r, row in enumerate(grid["labels"]):
        for c, label in enumerate(row):
            if label:
                cut = image[round(r * h) + 3:round((r + 1) * h) - 3, round(c * w) + 3:round((c + 1) * w) - 3]
                out[HONORS.get(label, label)] = cv2.resize(cut, (W, H), interpolation=cv2.INTER_AREA)
    return out


# The second set was only ever used for testing, the first also for looks.
SETS = [sprites("mahjong-eg-jp-a"), sprites("mahjong-eg-jp-kantou")]
CORNERS = np.float32([[0, 0], [W, 0], [W, H], [0, H]])
TURNED = lambda a: np.float32([[np.cos(a), np.sin(a)], [-np.sin(a), np.cos(a)]])


def deal(dice, calls=0):
    """A winning hand: called sets, the rest in order, and which tile won."""
    left = {f"{r}{s}": 4 for s in "mps" for r in range(1, 10)} | {f"{r}z": 4 for r in range(1, 8)}
    def take(tiles):
        if any(left[t] < tiles.count(t) for t in tiles):
            return False
        for t in tiles:
            left[t] -= 1
        return True
    sets = []
    while len(sets) < 4:
        if dice.random() < .65:
            s, r = dice.choice(list("mps")), dice.integers(1, 8)
            tiles = [f"{r + i}{s}" for i in range(3)]
        else:
            tiles = [dice.choice(sorted(left))] * 3
        if take(tiles):
            sets.append([str(t) for t in tiles])
    while True:
        pair = [str(dice.choice(sorted(left)))] * 2
        if take(pair):
            break
    order = lambda t: (t[1] == "z", t[1], t[0])
    melds = sets[:calls]
    hand = [t for s in sets[calls:] for t in s] + pair
    # At most one red five of each suit.
    for s in "mps":
        if f"5{s}" in hand and dice.random() < .3:
            hand[hand.index(f"5{s}")] = f"0{s}"
    winner = hand.pop(int(dice.integers(len(hand))))
    hand.sort(key=lambda t: (t[1] == "z", t[1], 5 if t[0] == "0" else int(t[0])))
    rest = [t for t, n in left.items() for _ in range(n)]
    dice.shuffle(rest)
    return hand, winner, melds, [str(t) for t in rest]


class Table:
    """Tiles by place, in tile widths, x right and y down."""
    def __init__(self, dice):
        self.dice, self.tiles = dice, []

    def put(self, label, x, y, turn=0., role="stray"):
        self.tiles.append((label, x, y, turn, role))

    def row(self, labels, x, y, role, gap=.03, jitter=0., crooked=0., drop=0., slope=0.):
        """`jitter` up and down, `crooked` in radians, `gap` between tiles, `drop` the largest extra gap."""
        for label in labels:
            self.put(label, x + .5, y + self.dice.normal(0, 1) * jitter + slope * x, self.dice.normal(0, 1) * crooked, role)
            x += 1 + gap + self.dice.random() * drop
        return x


def lay(kind, dice):
    calls = {"called-messy": 2, "called-close": 1, "called-left": 1, "called-above": 2, "guided-off": 1, "guided-called": 2, "guided-low": 1}.get(kind, 0)
    hand, winner, melds, rest = deal(dice, calls)
    t, dora = Table(dice), []
    def call(meld, x, y, **how):
        """The claimed tile lies on its side."""
        side = int(dice.integers(3))
        for i, label in enumerate(meld):
            if i == side:
                t.put(label, x + .67, y + .16, np.pi / 2, "meld")
                x += 1.37
            else:
                t.put(label, x + .5, y, 0., "meld")
                x += 1.03
        return x
    if kind == "crooked":  # pushed over by hand: every tile a little off
        x = t.row(hand, 0, 0, "hand", jitter=.09, crooked=.07, drop=.12)
        t.put(winner, x + 1.1, dice.normal(0, .15), dice.normal(0, .12), "winner")
    elif kind == "gappy":  # sorted into groups, with gaps between
        cuts, x = sorted(dice.choice(range(2, 12), 2, replace=False)), 0
        for part in (hand[:cuts[0]], hand[cuts[0]:cuts[1]], hand[cuts[1]:]):
            x = t.row(part, x, dice.normal(0, .08), "hand", crooked=.02) + .4 + dice.random() * .5
        t.put(winner, x + 1.3, dice.normal(0, .2), dice.normal(0, .1), "winner")
    elif kind == "curved":  # an arc, as an arm sweeps them
        bend = dice.choice([-1, 1]) * (.006 + dice.random() * .008)
        for i, label in enumerate(hand):
            d = i - 6
            t.put(label, d * 1.05 + 6, bend * d * d, np.arctan(2 * bend * d), "hand")
        t.put(winner, 14.6, bend * 64, np.arctan(16 * bend), "winner")
    elif kind == "two-rows":  # too wide for the space
        t.row(hand[:7], 0, 0, "hand", crooked=.02)
        x = t.row(hand[7:], dice.random() * .6, 1.42 + dice.random() * .2, "hand", crooked=.02)
        t.put(winner, x + 1.2, 1.5, dice.normal(0, .1), "winner")
    elif kind == "winner-left":
        t.row(hand, 0, 0, "hand", crooked=.02, jitter=.03)
        t.put(winner, -1.6 - dice.random() * .6, dice.normal(0, .2), dice.normal(0, .1), "winner")
    elif kind == "winner-above":  # on top of the row, as many put it
        t.row(hand, 0, 0, "hand", crooked=.02, jitter=.03)
        t.put(winner, 9 + dice.random() * 4, -1.5 - dice.random() * .3, dice.normal(0, .1), "winner")
    elif kind == "winner-sideways":
        x = t.row(hand, 0, 0, "hand", crooked=.02)
        t.put(winner, x + 1.2, .1, np.pi / 2 + dice.normal(0, .06), "winner")
    elif kind == "winner-in":  # just added to the end
        t.row([*hand, winner], 0, 0, "hand", crooked=.02, jitter=.02)
    elif kind == "discards":  # the river is in the picture as well
        x = t.row(hand, 0, 0, "hand", crooked=.02, jitter=.03)
        t.put(winner, x + 1., dice.normal(0, .1), dice.normal(0, .08), "winner")
        for r in range(int(dice.integers(1, 4))):
            t.row(rest[r * 6:r * 6 + 6], 3 + dice.normal(0, .3), -3.4 - r * 1.45, "stray", crooked=.05, jitter=.04)
    elif kind == "strays":  # a few loose tiles about
        x = t.row(hand, 0, 0, "hand", crooked=.02, jitter=.03)
        t.put(winner, x + 1., dice.normal(0, .1), dice.normal(0, .08), "winner")
        for i in range(int(dice.integers(1, 4))):
            t.put(rest[i], dice.random() * 14, dice.choice([-1, 1]) * (2.6 + dice.random() * 2), dice.random() * 6.28, "stray")
    elif kind == "dora":  # the dead wall above, one face up
        x = t.row(hand, 0, 0, "hand", crooked=.02, jitter=.03)
        t.put(winner, x + 1., dice.normal(0, .1), dice.normal(0, .08), "winner")
        at, y = dice.random() * 6, -2.6 - dice.random() * .8
        for i in range(5):
            t.put(rest[0] if i == 2 else None, at + i * 1.03, y, dice.normal(0, .02), "dora")
        dora = [rest[0]]
    elif kind == "called-messy":
        x = t.row(hand, 0, 0, "hand", crooked=.03, jitter=.05)
        x = max(t.tiles[-1][1] + 1.5, x)
        t.put(winner, x, dice.normal(0, .15), dice.normal(0, .1), "winner")
        at = 2 + dice.random() * 2
        for meld in melds:
            at = call(meld, at, 2.3 + dice.normal(0, .1)) + .25 + dice.random() * .5
    elif kind == "called-close":  # to the right in the same line
        x = t.row(hand, 0, 0, "hand", crooked=.02, jitter=.03)
        t.put(winner, x + 1., dice.normal(0, .1), dice.normal(0, .08), "winner")
        call(melds[0], x + 2.6 + dice.random() * .6, dice.normal(0, .08))
    elif kind == "called-left":
        call(melds[0], -4.6 - dice.random() * .6, dice.normal(0, .08))
        x = t.row(hand, 0, 0, "hand", crooked=.02, jitter=.03)
        t.put(winner, x + 1., dice.normal(0, .1), dice.normal(0, .08), "winner")
    elif kind == "called-above":
        x = t.row(hand, 0, 0, "hand", crooked=.02, jitter=.03)
        t.put(winner, x + 1., dice.normal(0, .1), dice.normal(0, .08), "winner")
        at = dice.random() * 3
        for meld in melds:
            at = call(meld, at, -2.4) + .3 + dice.random() * .5
    elif kind.startswith("guided"):  # held up to the outlines, more or less
        # Zones as in guide.ts, in tile widths from the top left of them.
        row, gap = 1.9, 1.95
        off = {"guided-off": .45, "guided-tilt": .15, "guided-called": .3, "guided-low": .2, "guided-small": .2}[kind]
        slide = lambda: dice.normal(0, off)
        dy = slide()
        t.row(hand, .35 + dice.random() * .3 + slide() * .5, row / 2 + (row + gap) + dy, "hand", crooked=.02, jitter=.03)
        t.put(winner, 14.3 + .85 + slide() * .6, row / 2 + (row + gap) + slide(), dice.normal(0, .08), "winner")
        t.put(rest[0], .8 + dice.random() * 3, row / 2 + slide(), dice.normal(0, .08), "dora")
        dora, at = [rest[0]], .4 + dice.random() * 1.5
        for meld in melds:
            at = call(meld, at, row / 2 + 2 * (row + gap) + slide()) + .3
    return t.tiles, dict(hand=hand, winner=winner, melds=melds, dora=dora, separate=kind != "winner-in")


def cloth(dice, w, h):
    """Felt, wood or a patterned cloth, with uneven light."""
    look = dice.integers(4)
    noise = lambda sx, sy, k: cv2.resize(dice.normal(0, 1, (max(2, h // sy), max(2, w // sx))).astype(np.float32), (w, h), interpolation=cv2.INTER_CUBIC) * k
    base = [(60, 92, 38), (72, 100, 132), (110, 70, 52), (150, 160, 168)][look]
    grain = noise(3, 3, 7) if look != 1 else noise(90, 4, 9) + noise(20, 2, 4)
    return np.float32(base) + grain[..., None]


def photo(tiles, dice, kind):
    guided = kind.startswith("guided")
    w, h = (1080, 1920) if guided else (4032, 3024) if dice.random() < .6 else (3024, 4032)
    # Down to a tile's size on the table, then the camera.
    if guided:
        unit = min(w / 16.8, h / 9.6)
        a = dice.normal(0, .07 if kind == "guided-tilt" else .025)
        # The outlines are 16 wide and 9.6 or so high, in the middle of the picture.
        origin = np.float32([8, (1.9 * 3 + 1.95 * 2) / 2])
        lean = dice.normal(0, .04, 2)
        size, shift = unit * (1 + dice.normal(0, .05)), np.float32([w / 2, h / 2]) + dice.normal(0, .3, 2) * unit
        if kind == "guided-low":  # everything a row too low or too high
            shift[1] += dice.choice([-1, 1]) * (1.4 + dice.random() * 1.2) * unit
            size *= .95
        if kind == "guided-small":  # held too far away
            size *= .62 + dice.random() * .15
            shift += dice.normal(0, .8, 2) * unit
    else:
        xs, ys = [x for _, x, *_ in tiles], [y for _, _, y, *_ in tiles]
        origin = np.float32([(min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2])
        wide, high = max(xs) - min(xs) + 2, max(ys) - min(ys) + 2.6
        a = dice.normal(0, .12)
        fill = .95 - dice.random() * .4
        size = min(w * fill / wide, h * fill / high)
        lean = np.float32([dice.normal(0, .12), abs(dice.normal(0, .22))])
        shift = np.float32([w * (.5 + dice.normal(0, .02)), h * (.5 + dice.normal(0, .05))])
    span = max(abs(x - origin[0]) + 1 for _, x, *_ in tiles)
    def look(points, lift=0.):
        p = (np.float32(points) - origin) @ TURNED(a)
        # A camera leaning over: the far side, which is up in the picture, is smaller.
        far = 1 - (p[:, 0] * lean[0] + p[:, 1] * lean[1]) / span * .8
        p = p / np.maximum(far, .4)[:, None]
        return p * size + shift + np.float32([0, -lift * size * (.15 + lean[1])])
    if not guided:
        (x0, y0), (x1, y1), (x2, y2), (x3, y3) = look(np.float32([[-1, -2], [1, -2], [-1, 2], [1, 2]]) @ TURNED(-a) + origin)
        assert np.hypot(x1 - x0, y1 - y0) <= np.hypot(x3 - x2, y3 - y2) + 1e-3, "the far row has to be the smaller one"
    image = cloth(dice, w, h)
    sheet = SETS[int(dice.integers(len(SETS)))]
    back = np.uint8([[dice.choice([(70, 130, 40), (150, 90, 30), (40, 160, 200)])]])
    truth, shadow = [], np.zeros((h, w), np.float32)
    outline = lambda x, y, turn: np.float32([[-.5, -.667], [.5, -.667], [.5, .667], [-.5, .667]]) @ TURNED(turn) + [x, y]
    for _, x, y, turn, _ in tiles:
        cv2.fillConvexPoly(shadow, np.int32(look(outline(x + .12, y + .14, turn))), 1.)
    soft = cv2.GaussianBlur(cv2.resize(shadow, (w // 4, h // 4)), (0, 0), max(1, size * .03))
    image *= 1 - .5 * cv2.resize(soft, (w, h))[..., None]
    for label, x, y, turn, role in sorted(tiles, key=lambda t: t[2]):
        low, top = look(outline(x, y, turn)), look(outline(x, y, turn), 1.)
        # Its body, then its face.
        side = np.int32(cv2.convexHull(np.float32([*low, *top])).reshape(-1, 2) * 8)
        cv2.fillConvexPoly(image, side, (185., 200., 205.), cv2.LINE_AA, 3)
        face = np.full((H, W, 3), back[0, 0], np.uint8) if label is None else sheet[label]
        if dice.random() < .5:
            turned_corners = np.roll(top, 2, 0)
        else:
            turned_corners = top
        shape = cv2.getPerspectiveTransform(CORNERS, np.float32(turned_corners))
        if label is not None:
            truth.append(dict(tile=label, role=role, quad=top.round(1).tolist()))
        x0, y0 = np.maximum(np.floor(top.min(0)).astype(int) - 2, 0)
        x1, y1 = np.minimum(np.ceil(top.max(0)).astype(int) + 3, [w, h])
        if x1 <= x0 or y1 <= y0:
            continue
        shape = np.float64([[1, 0, -x0], [0, 1, -y0], [0, 0, 1]]) @ shape
        shrink = size / W
        fine = cv2.GaussianBlur(face, (0, 0), .45 / shrink) if shrink < 1 else face
        put = cv2.warpPerspective(fine, shape, (int(x1 - x0), int(y1 - y0)), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE).astype(np.float32)
        mask = np.zeros((int(y1 - y0), int(x1 - x0)), np.uint8)
        cv2.fillConvexPoly(mask, np.int32((top - [x0, y0]) * 8), 255, cv2.LINE_AA, 3)
        alpha = mask[..., None] / np.float32(255)
        image[y0:y1, x0:x1] = image[y0:y1, x0:x1] * (1 - alpha) + put * alpha
    # Light from one side, a lamp's color, a glare, and the camera's own faults.
    yy, xx = np.mgrid[:h // 8, :w // 8].astype(np.float32) / np.float32([h // 8, w // 8]).reshape(2, 1, 1)
    way = dice.random() * 6.28
    light = 1 + dice.normal(0, .28) * ((xx - .5) * np.cos(way) + (yy - .5) * np.sin(way))
    image *= cv2.resize(light, (w, h))[..., None] * np.float32([1 - dice.random() * .3, 1, 1 + dice.random() * .06]) * (.62 + dice.random() * .42)
    if dice.random() < .3:
        gx, gy = dice.random(2)
        spot = 90 * np.exp(-(((xx - gx) / .09) ** 2 + ((yy - gy) / .07) ** 2))
        image += cv2.resize(spot, (w, h))[..., None]
    image = cv2.GaussianBlur(image, (0, 0), .6 + dice.random() * (w / 4032) * 1.6)
    image += cv2.resize(dice.normal(0, 1 + dice.random() * 4, (h // 2, w // 2, 3)).astype(np.float32), (w, h))
    return np.clip(image, 0, 255).astype(np.uint8), truth


KINDS = ["crooked", "gappy", "curved", "two-rows", "winner-left", "winner-above", "winner-sideways", "winner-in", "discards", "strays",
         "dora", "called-messy", "called-close", "called-left", "called-above", "guided-off", "guided-tilt", "guided-called", "guided-low", "guided-small"]
def make(job):
    k, seed = job
    kind = KINDS[k]
    # Nobody can read a tile that is not in the picture, so try again until all are.
    for again in range(20):
        dice = np.random.default_rng([k, seed, SERIES, again])
        tiles, answer = lay(kind, dice)
        image, truth = photo(tiles, dice, kind)
        h, w = image.shape[:2]
        if all(0 <= x <= w and 0 <= y <= h for one in truth for x, y in one["quad"]):
            break
    else:
        raise RuntimeError(f"{kind} {seed} never fits in the picture")
    cv2.imwrite(str(OUT / f"{kind}-{seed}.jpg"), image, [cv2.IMWRITE_JPEG_QUALITY, 88])
    return f"{kind}-{seed}", dict(kind=kind, guided=kind.startswith("guided"), tiles=truth, **answer)


if __name__ == "__main__":
    with Pool(4) as pool:
        answers = dict(pool.map(make, [(k, seed) for k in range(len(KINDS)) for seed in range(SEEDS)], chunksize=2))
    (OUT / "truth.json").write_text(json.dumps(answers))
    print(len(answers), "photos")
