"""New tile designs out of real ones: other colors, other wear, and real pictures under new captions."""
import random
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

import bonus
from faces import DATA, H, W, glyph

FLOWERS = [f"f{i}" for i in range(1, 9)]


def load():
    """Each design as {label: how much each pixel darkens the paper}."""
    designs = {}
    for file in sorted((DATA / "art-real").glob("*.png")):
        design, label = file.stem.split("-")
        image = cv2.imread(str(file))[..., ::-1].astype(np.float32)
        light = image.sum(2)
        paper = np.median(image[light >= np.quantile(light, .6)], 0)
        designs.setdefault(design, {})[label] = np.clip(image / paper / .93, 0, 1)
    return designs


def bend(ink, rng):
    """The same drawing as a slightly different hand would have cut it."""
    u = rng.uniform
    noise = np.random.default_rng(rng.randrange(1 << 30)).normal(size=(2, 5, 4)).astype(np.float32) * u(0, 3.5)
    dx, dy = (cv2.resize(n, (W, H), interpolation=cv2.INTER_CUBIC) for n in noise)
    m = cv2.getRotationMatrix2D((W / 2, H / 2), u(-4, 4), u(.88, 1.05))
    m[:, 2] += u(-7, 7), u(-7, 7)
    y, x = np.mgrid[:H, :W].astype(np.float32)
    ink = cv2.warpAffine(ink, m, (W, H), borderValue=(1, 1, 1))
    ink = cv2.remap(ink, x + dx, y + dy, cv2.INTER_LINEAR, borderValue=(1, 1, 1))
    if rng.random() < .35:
        kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
        ink = (cv2.erode if rng.random() < .6 else cv2.dilate)(ink, kernel)
    return ink


def dye(rng):
    """One change of colors, for a whole design."""
    order = rng.choice([(0, 1, 2)] * 5 + [(0, 2, 1), (1, 0, 2), (2, 1, 0), (1, 2, 0)])
    gray, power = rng.choice([0, 0, 0, rng.uniform(.2, .8)]), rng.uniform(.65, 1.7)

    def apply(ink):
        ink = ink[..., order]
        return np.clip(ink * (1 - gray) + ink.mean(2, keepdims=True) * gray, 0, 1.15) ** power
    return apply


def without_caption(ink, rng):
    ink = ink.copy()
    fade = np.ones((H, W), np.float32)
    cv2.rectangle(fade, (0, 0), (int(W * .45), int(H * .37)), 0, -1)
    cv2.rectangle(fade, (int(W * .56), 0), (W, int(H * .37)), 0, -1)
    fade = cv2.GaussianBlur(fade, (0, 0), 2)[..., None]
    return ink * fade + 1 - fade


def caption(style, extra, label, rng):
    """Only the writing on a flower tile."""
    face = Image.new("RGBA", (W, H))
    d = ImageDraw.Draw(face)
    index = int(label[1]) - 1
    captions, color = extra["captions"][index // 4], extra["caption_colors"][index // 4]
    other = extra["other_color"]
    x, y = extra["corner"]
    if extra["swap"] and index >= 4:
        x = 1 - x
    size = W * extra["size"]
    for i, what in enumerate(captions):
        at = (W * (x if i == 0 else 1 - x), H * y)
        ink = color if i == 0 else other
        if what == "digit":
            font = ImageFont.truetype(str(extra["digit_font"]), int(size * (.95 if i else 1.2)))
            d.text(at, str(index % 4 + 1), font=font, fill=ink + (255,), anchor="mm")
        else:
            c = "梅蘭菊竹春夏秋冬"[index] if what == "char" else "一二三四"[index % 4]
            face.alpha_composite(glyph(extra["font"][c], c, (*at, size * 1.15, size * 1.15), ink, rng, wild=.45))
    return np.asarray(face).astype(np.float32)


def remix(style, designs, rng):
    """{label: picture} for the flowers, and sometimes a joker."""
    names = [d for d in designs if d.startswith("q")]
    paper = np.float32(style["paper"])
    color, out = dye(rng), {}
    whole = rng.random() < .4
    source = rng.choice(names)
    extra = bonus.bonus_style(style, rng)
    extra.update(other_color=rng.choice(extra["colors"]), swap=rng.random() < .5)
    for label in FLOWERS:
        if whole:
            ink = bend(designs[source][label], rng)
        else:
            # The right plant most of the time, but the caption is what counts.
            kind = label if rng.random() < .55 else rng.choice(FLOWERS)
            ink = without_caption(designs[rng.choice(names)][kind], rng)
            if rng.random() < .5:
                ink = ink[:, ::-1]
            ink = bend(ink, rng)
        image = paper * color(ink)
        if not whole:
            over = caption(style, extra, label, rng)
            alpha = over[..., 3:] / 255
            image = image * (1 - alpha) + over[..., :3] * alpha
        out[label] = Image.fromarray(np.clip(image, 0, 255).astype(np.uint8))
    if rng.random() < .4:
        out["jk"] = Image.fromarray(np.clip(paper * color(bend(designs["malay"]["jk"], rng)), 0, 255).astype(np.uint8))
    return out
