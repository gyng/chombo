"""Redraw the title's pixel font with as few points as it can do with.

    python tools/make_pixel_font.py <folder with the original GeistPixel-Wordmark.woff2 and GeistPixel-Label.woff2>

The original draws each of about a hundred dots per letter with 26 points. A phone measures every letter
again for each shape it glitches through, which held the page up for over a second. 8 points look the same.
"""
import sys
from pathlib import Path

from fontTools.ttLib import TTFont
from fontTools.ttLib.tables._g_l_y_f import Glyph, GlyphCoordinates
from fontTools.ttLib.tables.TupleVariation import TupleVariation
from fontTools.ttLib.tables import ttProgram
from array import array

FROM, TO = Path(sys.argv[1]), Path(__file__).resolve().parent.parent / "src/ui/fonts"

# A dot from -1 to 1: its corners, and between them a point that bends the side.
def dot(corners, sides):
    return [p for pair in zip(corners, sides) for p in pair]
def straight(corners):
    return dot(corners, [((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) for a, b in zip(corners, corners[1:] + corners[:1])])
def box(l, b, r, t):
    return straight([(l, t), (l, b), (r, b), (r, t)][::-1])
c, k = 0.7071, 1.293
SQUARE = box(-1, -1, 1, 1)
SHAPES = {
    0.2: dot([(c, c), (c, -c), (-c, -c), (-c, c)], [(k, 0), (0, -k), (-k, 0), (0, k)]),
    0.4: box(-15 / 19, -15 / 19, 15 / 19, 15 / 19),
    0.6: straight([(0, 1), (1, -1), (-1, -1), (0, 1)]),
    0.8: box(-1, -1, 1, 0),
}

def centers(font, name):
    glyph = font["glyf"][name]
    if glyph.numberOfContours <= 0:
        return []
    points, ends, _ = glyph.getCoordinates(font["glyf"])
    out, start = [], 0
    for end in ends:
        xs, ys = zip(*points[start:end + 1])
        out.append(((min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2))
        start = end + 1
    return out

def drawn(contours, flags):
    glyph = Glyph()
    glyph.numberOfContours = len(contours)
    glyph.coordinates = GlyphCoordinates([(round(x), round(y)) for contour in contours for x, y in contour])
    glyph.flags = array("B", [flag for contour in contours for flag in flags[:len(contour)]])
    ends, at = [], -1
    for contour in contours:
        at += len(contour)
        ends.append(at)
    glyph.endPtsOfContours = ends
    glyph.program = ttProgram.Program()
    glyph.program.fromBytecode(b"")
    return glyph

def save(font, name):
    path = TO / name
    font.flavor = "woff2"
    font.save(path)
    print(name, path.stat().st_size, "bytes")

R = 19
font = TTFont(FROM / "GeistPixel-Wordmark.woff2")
for name in font.getGlyphOrder():
    dots = centers(font, name)
    if not dots:
        continue
    font["glyf"][name] = drawn([[(x + u * R, y + v * R) for u, v in SQUARE] for x, y in dots], [1, 0] * 4)
    font["glyf"][name].recalcBounds(font["glyf"])
    font["gvar"].variations[name] = [
        TupleVariation({"ELSH": (at - 0.2, at, at + 0.2)}, [
            (round((u - a) * R), round((v - b) * R)) for _ in dots for (u, v), (a, b) in zip(shape, SQUARE)
        ] + [(0, 0)] * 4) for at, shape in SHAPES.items()]
save(font, "GeistPixel-Wordmark.woff2")

# This one never changes shape, so dots side by side become one bar.
font = TTFont(FROM / "GeistPixel-Label.woff2")
for name in font.getGlyphOrder():
    dots = sorted(centers(font, name), key=lambda p: (round(p[1]), p[0]))
    if not dots:
        continue
    bars = []
    for x, y in dots:
        if bars and round(bars[-1][3]) == round(y + R) and abs(bars[-1][2] - (x - R)) < 1.5:
            bars[-1][2] = x + R
        else:
            bars.append([x - R, y - R, x + R, y + R])
    font["glyf"][name] = drawn([[(l, t), (r, t), (r, b), (l, b)] for l, b, r, t in bars], [1] * 4)
    font["glyf"][name].recalcBounds(font["glyf"])
save(font, "GeistPixel-Label.woff2")
