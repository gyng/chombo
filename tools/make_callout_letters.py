"""Paint the words of the win screens with a heavy brush: src/callout/letters.json.

    python tools/make_callout_letters.py folder-of-kanjivg-files

The path of each stroke comes from KanjiVG (https://kanjivg.tagaini.net, by Ulrich Apel, CC BY-SA 3.0), apart from the
letters drawn in brush.py. The pressure, the lean and the ink are ours. The bigger the win, the heavier and wilder the brush.
"""
import json
import re
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from svgpathtools import parse_path

import brush

# From a small win to a yakuman. Every word that can be shown at that size.
WIN = "ロンツモ胡自摸"
POWERS = [WIN, WIN + "満貫", WIN + "跳満ダブトリプル流局途中", WIN + "倍満", WIN + "三倍満",
          WIN + "役満国士無双四暗刻大元小喜字一色清老頭緑九蓮宝燈槓子天地和"]
EM, SIZE, PAD = 1000, 640, 300
FLICKS = "㇒㇀㇏㇓㇚㇖㇆㇟㇂㇁㇈㇋㇜"


def strokes_of(letter, folder, power):
    if letter in brush.LETTERS:
        grown = 0.72 + 0.075 * power
        return [[(x, y, wide * grown if wide > 0.03 else wide) for x, y, wide in points] for points in brush.LETTERS[letter]]
    text = (folder / f"{ord(letter):05x}.svg").read_text(encoding="utf-8")
    paths = []
    for tag in re.findall(r"<path[^>]*>", text):
        path, kind = parse_path(re.search(r' d="([^"]+)"', tag)[1]), re.search(r'kvg:type="(.)', tag)
        # Evenly spaced along the way, which the parameter of a curve is not.
        fine = np.array([segment.point(t) for segment in path for t in np.linspace(0, 1, 40)])
        far = np.r_[0, np.cumsum(np.abs(np.diff(fine)))]
        even = np.linspace(0, far[-1], max(6, min(26, int(far[-1] / 4))))
        paths.append((np.interp(even, far, fine.real) + 1j * np.interp(even, far, fine.imag), kind[1] if kind else "", far[-1] / 100))
    # The more strokes there are to fit in, the finer they have to be.
    whole = sum(length for *_, length in paths)
    base = min(0.27, (0.46 + 0.05 * power) / whole)
    spots = [np.array([(p.real / 100 - 0.045, p.imag / 100 - 0.045) for p in line]) for line, *_ in paths]
    ways = [np.gradient(at, axis=0) / (np.hypot(*np.gradient(at, axis=0).T)[:, None] + 1e-9) for at in spots]
    out = []
    for own, (_, kind, length) in enumerate(paths):
        at, way = spots[own], ways[own]
        along = np.linspace(0, 1, len(at))
        # Down is heavy and across is light, pressed at both ends.
        steep = np.abs(way[:, 1]) / (np.hypot(*way.T) + 1e-9)
        wide = base * (0.6 + 0.5 * steep) * (0.72 + 0.62 * np.abs(2 * along - 1) ** 2)
        if kind == "㇔":
            wide = base * (0.55 + 0.95 * along)
        elif kind == "㇏":
            wide = base * np.interp(along, [0, 0.3, 0.8, 1], [0.45, 0.7, 1.45, 0.05])
        elif kind and kind in "㇒㇀㇓㇜":
            wide = base * np.interp(along, [0, 0.12, 0.55, 1], [1.4, 1.2, 0.85, 0.05])
        elif kind and kind in FLICKS:
            wide = np.where(along > 0.86, wide * np.interp(along, [0.86, 1], [1.1, 0.04]), wide)
        # No fatter than leaves some paper between it and the strokes that run beside it.
        for other, (there, that) in enumerate(zip(spots, ways)):
            if other != own:
                apart = there[None] - at[:, None]
                beside = np.abs(apart[..., 0] * way[:, None, 1] - apart[..., 1] * way[:, None, 0])
                ahead = np.abs((apart * way[:, None]).sum(-1))
                level = np.abs((way[:, None] * that[None]).sum(-1)) > 0.72
                gap = np.where(level & (ahead < 0.09) & (beside > 0.03), beside, 9).min(1)
                wide = np.minimum(wide, np.maximum(gap * (0.7 + 0.012 * power), 0.035))
        wide = np.convolve(np.pad(wide, 1, mode="edge"), [0.25, 0.5, 0.25], "valid") if kind not in "㇒㇀㇏" else wide
        if kind and kind in FLICKS:
            # A flick flies further the harder it is thrown.
            at = np.vstack([at, at[-1] + (at[-1] - at[-2]) / (np.hypot(*(at[-1] - at[-2])) + 1e-9) * (0.02 + 0.022 * power)])
            wide = np.r_[wide, 0.008]
        out.append([(x, y, w) for (x, y), w in zip(at, wide)])
    return out


def painted(job):
    letter, folder, power = job
    # The same letter always comes out the same.
    brush.dice = np.random.default_rng(ord(letter) * 10 + power)
    page = SIZE + PAD * 2
    full, solid, face = (np.zeros((page, page), np.uint8) for _ in range(3))
    lean, rise = 0.05 + 0.028 * power, 0.03 + 0.011 * power
    strokes = strokes_of(letter, folder, power)
    for points in strokes:
        brush.paint(full, solid, face, points, (PAD, PAD), SIZE, 0.75 + 0.16 * power, lean, rise)
    solid, face = brush.pool(full, solid, face, 7)
    if power >= 2:
        for points in strokes[-1:] if len(strokes) > 1 else strokes:
            brush.spatter(solid, face, points, (PAD, PAD), SIZE, power * 2, lean, rise)
    # Fonts count upward from the line, 0.88 em below the top.
    scale = EM / SIZE
    # Hairs left on their own would be thin blades once the letters are solid.
    kept = brush.cv2.morphologyEx(solid, brush.cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    # Where the brush goes, so the app can write the letter: x, y and width, again and again.
    ways = []
    for points in strokes:
        few = [points[round(i)] for i in np.linspace(0, len(points) - 1, min(len(points), 9))]
        ways.append(" ".join(f"{round((x + (0.5 - y) * lean) * EM)} {round(880 - (y - x * rise) * EM)} {round(wide * EM)}" for x, y, wide in few))
    return outlined(kept, lambda x, y: (round((x - PAD) * scale), round(880 - (y - PAD) * scale))), ways


def outlined(ink, place):
    """Each blot followed by the holes in it, with a space before the next, so nobody has to work out what is a hole."""
    contours, tree = brush.cv2.findContours(ink, brush.cv2.RETR_CCOMP, brush.cv2.CHAIN_APPROX_NONE)
    def drawn(line):
        spots = [place(x, y) for x, y in brush.cv2.approxPolyDP(line, 2.2, True)[:, 0].tolist()]
        spots = [spot for n, spot in enumerate(spots) if spot != spots[n - 1]]
        steps = [f"{c - a} {d - b}" for (a, b), (c, d) in zip(spots, spots[1:])]
        return f"M{spots[0][0]} {spots[0][1]}l{' '.join(steps)}z" if len(spots) > 2 else ""
    size = [brush.cv2.contourArea(line) for line in contours]
    blots = []
    for own, (_, _, hole, parent) in enumerate(tree[0]):
        if parent >= 0 or size[own] < 260:
            continue
        found = drawn(contours[own])
        while hole >= 0:
            found += drawn(contours[hole]) if size[hole] > 200 else ""
            hole = tree[0][hole][0]
        blots.append(found)
    return " ".join(blots)


def swept():
    """The sweep of black ink the words stand on, from make_call_letters.py."""
    calls = json.loads((Path(__file__).parent.parent / "src/app/calls.json").read_text(encoding="utf-8"))["swash"]
    left, top, long, high = calls["box"]
    page = np.zeros((high, long), np.uint8)
    for part in calls["face"].split("z")[:-1]:
        head, rest = part[1:].split("l")
        spots = np.cumsum([list(map(int, head.split())), *(list(map(int, step.split())) for step in re.findall(r"-?\d+ -?\d+", rest))], axis=0)
        line = [np.int32(spots - (left, top))]
        brush.cv2.drawContours(page, line, -1, 0 if page[tuple(line[0][0][::-1].clip(0, (high - 1, long - 1)))] else 1, -1)
    # A thousand across and a thousand high, to be stretched behind any word.
    return outlined(page, lambda x, y: (round(x * EM / long), round(EM - y * EM / high)))


if __name__ == "__main__":
    jobs = [(letter, Path(sys.argv[1]), power) for power, letters in enumerate(POWERS) for letter in dict.fromkeys(letters)]
    powers, strokes = [{} for _ in POWERS], [{} for _ in POWERS]
    with ProcessPoolExecutor(6) as pool:
        for (letter, _, power), (outline, ways) in zip(jobs, pool.map(painted, jobs)):
            powers[power][letter], strokes[power][letter] = outline, ways
    path = Path(__file__).parent.parent / "src/callout/letters.json"
    path.write_text(json.dumps({"unitsPerEm": EM, "swash": swept(), "powers": powers, "strokes": strokes}, ensure_ascii=False, indent=0) + "\n", encoding="utf-8", newline="\n")
    print(sum(map(len, powers)), "letters,", path.stat().st_size // 1024, "KB")
