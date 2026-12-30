"""Make the photos people really take out of a tidy one: far away, turned, dark, blurred, huge.

    python tools/make_hard_photos.py   # from data/hand.jpg into data/hard/, for tools/check-scanner.mjs
"""
from pathlib import Path
import cv2
import numpy as np
from PIL import Image

root = Path(__file__).resolve().parent.parent
out = root / "data/hard"
out.mkdir(exist_ok=True)
hand = cv2.imread(str(root / "data/hand.jpg"))
called = cv2.imread(str(root / "public/examples/called.jpg"))
dice = np.random.default_rng(4)


def on_table(share, size=(4032, 3024), turn=0.0, tilt=0.0, hand=hand):
    """The hand across `share` of a photo of this size, on a plain wooden-ish table."""
    w, h = size
    grain = cv2.resize(dice.normal(0, 1, (h // 8, 40)).astype(np.float32), (w, h), interpolation=cv2.INTER_CUBIC)
    table = np.clip(np.float32([72, 96, 128]) + grain[..., None] * 9, 0, 255).astype(np.uint8)
    hh, hw = hand.shape[:2]
    scale = w * share / hw
    corners = np.float32([[-hw / 2, -hh / 2], [hw / 2, -hh / 2], [hw / 2, hh / 2], [-hw / 2, hh / 2]]) * scale
    corners[:2, 0] *= 1 - tilt
    corners[:, 1] *= 1 - tilt
    a = np.radians(turn)
    corners = corners @ np.float32([[np.cos(a), np.sin(a)], [-np.sin(a), np.cos(a)]]) + [w * .52, h * .47]
    shape = cv2.getPerspectiveTransform(np.float32([[0, 0], [hw, 0], [hw, hh], [0, hh]]), np.float32(corners))
    small = cv2.GaussianBlur(hand, (0, 0), max(.01, .4 / scale)) if scale < 1 else hand
    warped = cv2.warpPerspective(small, shape, (w, h), flags=cv2.INTER_LINEAR)
    mask = cv2.warpPerspective(np.full((hh, hw), 255, np.uint8), shape, (w, h))
    return np.where(mask[..., None] > 127, warped, table)


def noisy(image, amount):
    return np.clip(image + dice.normal(0, amount, image.shape), 0, 255).astype(np.uint8)


def save(name, image, quality=90):
    cv2.imwrite(str(out / f"{name}.jpg"), image, [cv2.IMWRITE_JPEG_QUALITY, quality])


near = on_table(.9)
save("near", near)
save("half", on_table(.5))
save("third", on_table(.33))
save("quarter", on_table(.25))
save("tall-half", on_table(.6, (3024, 4032)))
save("tilted", on_table(.8, turn=17))
save("slanted", on_table(.85, tilt=.3))
save("sideways", cv2.rotate(near, cv2.ROTATE_90_CLOCKWISE))
save("upside-down", cv2.rotate(near, cv2.ROTATE_180))
save("dark", noisy((near * .28).astype(np.uint8), 5))
save("yellow", np.clip(near * np.float32([.55, .85, 1.1]), 0, 255).astype(np.uint8))
save("blurred", cv2.GaussianBlur(near, (0, 0), 9))
kernel = np.zeros((41, 41), np.float32); kernel[20] = 1 / 41
save("shaken", cv2.filter2D(near, -1, kernel))
save("squashed", cv2.resize(near, (1008, 756), interpolation=cv2.INTER_AREA), 35)
save("huge", on_table(.6, (5712, 4284)))
glare = near.astype(np.float32)
yy, xx = np.mgrid[:near.shape[0], :near.shape[1]]
glare += (150 * np.exp(-(((xx - 1500) / 330) ** 2 + ((yy - 1420) / 260) ** 2)))[..., None]
save("glare", np.clip(glare, 0, 255).astype(np.uint8))
# A hand with a called set and a dora indicator, which also have to be told apart.
save("called-near", on_table(.95, hand=called))
save("called-half", on_table(.6, hand=called))
save("called-third", on_table(.4, hand=called))
save("called-tilted", on_table(.8, turn=-14, hand=called))
save("called-slanted", on_table(.9, tilt=.3, hand=called))
save("called-sideways", cv2.rotate(on_table(.9, hand=called), cv2.ROTATE_90_COUNTERCLOCKWISE))
save("called-upside-down", cv2.rotate(on_table(.9, hand=called), cv2.ROTATE_180))
save("called-dark", noisy((on_table(.9, hand=called) * .25).astype(np.uint8), 5))
# As a phone stores a photo taken upright: sideways, with a note to turn it.
exif = Image.Exif(); exif[0x0112] = 6
Image.open(out / "near.jpg").rotate(90, expand=True).save(out / "noted.jpg", exif=exif, quality=90)
