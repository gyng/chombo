"""Draw the other tile styles: public/tiles/<style>/<tile>.svg.

    .venv/Scripts/python tools/make_tiles.py

Midnight is the black set of the classic art (data/art/black, CC0). The rest are drawn here, with letters
from openly licensed fonts (SIL OFL) in data/fonts turned into outlines.
"""
import io
import re
import subprocess
import sys
from pathlib import Path

import resvg_py
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.ttLib import TTFont
from PIL import Image

ROOT = Path(__file__).parent.parent
OUT, ART, FONTS = ROOT / "public/tiles", ROOT / "data/art", ROOT / "data/fonts"
NAMES = [f"{n}{s}" for s in "mps" for n in range(10)] + [f"{n}z" for n in range(1, 8)]
KANJI, SUITS, HONORS = "五一二三四五六七八九", dict(m="萬", p="筒", s="索"), "東南西北白發中"

fonts = {}
def letter(font, char, box, attrs):
    """One character, as large as fits in box (x, y, w, h), in the middle of it."""
    f = fonts.setdefault(font, TTFont(FONTS / font))
    glyphs = f.getGlyphSet()
    glyph = glyphs[f.getBestCmap()[ord(char)]]
    bounds, pen = BoundsPen(glyphs), SVGPathPen(glyphs, lambda v: f"{v:.0f}")
    glyph.draw(bounds); glyph.draw(pen)
    x0, y0, x1, y1 = bounds.bounds
    x, y, w, h = box
    k = min(w / (x1 - x0), h / (y1 - y0))
    return f'<path transform="translate({x + w / 2 - k * (x0 + x1) / 2:.1f} {y + h / 2 + k * (y0 + y1) / 2:.1f}) scale({k:.4f} {-k:.4f})" d="{pen.getCommands()}" {attrs}/>'

def save(style, name, inside):
    (OUT / style).mkdir(parents=True, exist_ok=True)
    (OUT / style / f"{name}.svg").write_text(f'<svg xmlns="http://www.w3.org/2000/svg" width="300" height="400" viewBox="0 0 300 400">{inside}</svg>', encoding="utf-8")

def midnight():
    names = dict(zip([f"{n}z" for n in range(1, 8)], "Ton Nan Shaa Pei Haku Hatsu Chun".split()))
    for s, word in dict(m="Man", p="Pin", s="Sou").items():
        names |= {f"{n}{s}": f"{word}{n}" for n in range(1, 10)} | {f"0{s}": f"{word}5-Dora"}
    (OUT / "midnight").mkdir(parents=True, exist_ok=True)
    for name, art in names.items():
        (OUT / "midnight" / f"{name}.svg").write_text((ART / "black" / f"{art}.svg").read_text(encoding="utf-8"), encoding="utf-8")
    subprocess.run("npx -y svgo@4 -q --multipass -p 2 -f public/tiles/midnight", cwd=ROOT, shell=True, check=True)

def brush():
    font = "YujiBoku-Regular.ttf"
    ink, red, green, blue = "#1b1a1f", "#b3261e", "#1f6b43", "#1d3f8f"
    for name in NAMES:
        n, s = int(name[0]), name[1]
        if s == "z":
            if n == 5: inside = f'<path d="M48 40 254 34 260 362 44 368Z" fill="none" stroke="{blue}" stroke-width="15" stroke-linejoin="round"/>'
            else: inside = letter(font, HONORS[n - 1], (16, 40, 268, 320), f'fill="{ink if n < 5 else green if n == 6 else red}"')
        else:
            color = red if n == 0 else dict(m=ink, p=blue, s=green)[s]
            top = letter(font, KANJI[n], (50, 34, 200, 60 if n == 1 else 140), f'fill="{color}"') if n != 1 else letter(font, KANJI[n], (50, 84, 200, 50), f'fill="{color}"')
            inside = top + letter(font, SUITS[s], (50, 194, 200, 180), f'fill="{red if s == "m" else color}"')
        save("brush", name, inside)

def bamboo(x, y, w, h, color):
    m = y + h / 2
    return f'<g fill="{color}"><rect x="{x}" y="{y}" width="{w}" height="{h / 2 - 3}" rx="{w / 3}"/><rect x="{x}" y="{m + 3}" width="{w}" height="{h / 2 - 3}" rx="{w / 3}"/></g>'

def numbers():
    font = "DelaGothicOne-Regular.ttf"
    ink, red, green, blue = "#17181c", "#d3202a", "#0d7a4a", "#1c4fd0"
    for name in NAMES:
        n, s = int(name[0]), name[1]
        if s == "z":
            if n == 5: inside = f'<rect x="52" y="70" width="196" height="260" rx="22" fill="none" stroke="{blue}" stroke-width="26"/>'
            else: inside = letter(font, HONORS[n - 1], (22, 60, 256, 280), f'fill="{ink if n < 5 else green if n == 6 else red}"')
        else:
            color = red if n == 0 else dict(m=ink, p=blue, s=green)[s]
            inside = letter(font, str(n or 5), (30, 26, 240, 216), f'fill="{color}"')
            if s == "m": inside += letter(font, "萬", (95, 266, 110, 110), f'fill="{color}"')
            elif s == "p": inside += f'<circle cx="150" cy="321" r="40" fill="none" stroke="{color}" stroke-width="22"/><circle cx="150" cy="321" r="11" fill="{color}"/>'
            else: inside += "".join(bamboo(x, 268, 26, 108, color) for x in (95, 137, 179))
        save("numbers", name, inside)

def spots(columns):
    return [(x, y) for x, ys in columns for y in ys]
L, M, R = 78, 150, 222
PINS = {
    1: [(M, 200)], 2: [(M, 110), (M, 290)], 3: [(75, 90), (M, 200), (225, 310)],
    4: spots([(L, (110, 290)), (R, (110, 290))]), 5: spots([(L, (90, 310)), (M, (200,)), (R, (90, 310))]),
    6: spots([(L, (90, 200, 310)), (R, (90, 200, 310))]), 7: [(68, 62), (150, 98), (232, 134)] + spots([(L, (235, 325)), (R, (235, 325))]),
    8: spots([(L, (65, 155, 245, 335)), (R, (65, 155, 245, 335))]), 9: spots([(66, (85, 200, 315)), (M, (85, 200, 315)), (234, (85, 200, 315))]),
}
BARS = {
    2: [(M, 115), (M, 285)], 3: [(M, 115), (L, 285), (R, 285)], 4: spots([(L, (115, 285)), (R, (115, 285))]),
    5: spots([(66, (115, 285)), (M, (200,)), (234, (115, 285))]), 6: spots([(66, (115, 285)), (M, (115, 285)), (234, (115, 285))]),
    7: [(M, 76)] + spots([(66, (200, 320)), (M, (200, 320)), (234, (200, 320))]),
    8: spots([(48, (115, 285)), (116, (115, 285)), (184, (115, 285)), (252, (115, 285))]), 9: spots([(66, (80, 200, 320)), (M, (80, 200, 320)), (234, (80, 200, 320))]),
}

def neon():
    font = "ZenKurenaido-Regular.ttf"
    cyan, pink, green, yellow, red = "#35e6ff", "#ff4fd0", "#4dff9d", "#ffe14d", "#ff4a55"
    def glow(shape, color, width=9):
        """A lit tube: a wide faint line, a narrower one, and a pale heart."""
        return "".join(f'<g fill="none" stroke="{c}" stroke-opacity="{o}" stroke-width="{width * w:g}" stroke-linecap="round" stroke-linejoin="round">{shape}</g>'
                       for c, o, w in ((color, 0.22, 3), (color, 1, 1.15), ("#fff", 0.75, 0.35)))
    def lit(char, box, color):
        return letter(font, char, box, f'fill="none" stroke="{color}" stroke-opacity=".28" stroke-width="{26 * 1000 / 300 / 2:.0f}" stroke-linejoin="round"') + letter(font, char, box, f'fill="{color}" stroke="{color}" stroke-width="22"')
    for name in NAMES:
        n, s = int(name[0]), name[1]
        rank = n or 5
        if s == "z":
            if n == 5: inside = glow('<rect x="56" y="60" width="188" height="280" rx="18"/>', cyan, 13)
            else: inside = lit(HONORS[n - 1], (30, 60, 240, 280), cyan if n < 5 else green if n == 6 else red)
        elif s == "m":
            inside = lit(KANJI[rank], (60, 40, 180, 130) if rank > 1 else (60, 96, 180, 40), red if n == 0 else yellow) + lit("萬", (65, 205, 170, 160), red if n == 0 else pink)
        elif s == "p":
            r = 92 if rank == 1 else 62 if rank == 2 else 48 if rank < 7 else 38 if rank == 9 else 36
            shape = "".join(f'<circle cx="{x}" cy="{y}" r="{r}"/><circle cx="{x}" cy="{y}" r="{r * 0.36:.0f}"/>' for x, y in PINS[rank])
            inside = glow(shape, red if n == 0 else cyan, 10)
        else:
            if rank == 1: shape = '<path d="M150 360V150M150 250C90 240 70 190 74 140 120 150 148 190 150 250ZM150 210C210 200 230 150 226 100 180 110 152 150 150 210ZM150 150C122 118 128 72 150 40 172 72 178 118 150 150Z"/>'
            else:
                h = 58 if rank == 5 and False else (62 if rank < 7 or rank == 8 else 40)
                shape = "".join(f'<rect x="{x - 13}" y="{y - h}" width="26" height="{2 * h}" rx="13"/><path d="M{x - 13} {y}H{x + 13}"/>' for x, y in BARS[rank])
            inside = glow(shape, red if n == 0 else green, 9)
        save("neon", name, inside)

def pixel():
    W, H = 24, 32
    for name in NAMES:
        big = Image.open(io.BytesIO(bytes(resvg_py.svg_to_bytes(svg_string=(OUT / f"{name}.svg").read_text(encoding="utf-8"), width=W * 12)))).convert("RGBA")
        small = big.resize((W, H), Image.BOX)
        # A few inks only, and every dot is on or off.
        inks = [(24, 24, 32), (196, 40, 44), (0, 80, 10), (36, 62, 160), (255, 253, 246)]
        shown = {2: (18, 110, 62)}
        rows = []
        for y in range(H):
            row, x = [], 0
            for x in range(W):
                r, g, b, a = small.getpixel((x, y))
                row.append(min(range(5), key=lambda i: sum((p - q) ** 2 for p, q in zip((r, g, b), inks[i]))) if a > 105 else 4)
            rows.append(row)
        paths = {}
        for y, row in enumerate(rows):
            x = 0
            while x < W:
                end = x
                while end < W and row[end] == row[x]: end += 1
                if row[x] != 4: paths.setdefault(row[x], []).append(f"M{x} {y}h{end - x}v1h-{end - x}z")
                x = end
        inside = "".join(f'<path fill="#{r:02x}{g:02x}{b:02x}" d="{"".join(paths[i])}"/>' for i, (r, g, b) in ((i, shown.get(i, ink)) for i, ink in enumerate(inks)) if i in paths)
        save("pixel", name, f'<g transform="scale(12.5)" shape-rendering="crispEdges">{inside}</g>')

def sheet(style):
    """All 34 faces on one picture, for the dragon. The same grid as tools/make-dragon.mjs."""
    names = [f"{n}{s}" for s in "mps" for n in range(1, 10)] + [f"{n}z" for n in range(1, 8)]
    w, h = 128, 170
    page = Image.new("RGB", (w * 8, h * 5), FACES[style])
    for i, name in enumerate(names):
        art = Image.open(io.BytesIO(bytes(resvg_py.svg_to_bytes(svg_string=(OUT / style / f"{name}.svg").read_text(encoding="utf-8"), width=(w - 20) * 2)))).convert("RGBA")
        art = art.resize((w - 20, h - 24), Image.LANCZOS)
        page.paste(art, (i % 8 * w + 10, i // 8 * h + 12), art)
    page.save(ROOT / f"public/dragon/faces-{style}.webp", quality=82)

# The color of each face, as in src/look/tile-styles.ts.
FACES = dict(midnight="#1d1e24", brush="#fff6e2", numbers="#ffffff", neon="#0d0b1a", pixel="#ffffff")
for make in (midnight, brush, numbers, neon, pixel):
    if len(sys.argv) < 2 or make.__name__ in sys.argv:
        make()
        sheet(make.__name__)
