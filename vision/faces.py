"""Draw tile faces in many invented designs.

Real sets differ in lettering, dot patterns, bamboo shapes, colors and borders. A model that has
only seen one set fails on the next, so each call to `make_set` invents a new one.

    python vision/faces.py data/sets 0 160      # first design, how many
"""

import math
import random
import sys
from pathlib import Path

import cv2
import numpy as np
import resvg_py
from fontTools.ttLib import TTFont
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
W, H = 192, 256
LABELS = [f"{r}{s}" for s in "mps" for r in range(1, 10)] + [f"{r}z" for r in range(1, 8)] + [
    "0m", "0p", "0s"]

NUMERALS = ["一二三四五六七八九", "一二三四伍六七八九"]
WINDS = "東南西北"
MAHJONG_GLYPHS = {"1s": 0x1F010}
_art = {}


def _load_art():
    """The CC0 vector tiles, as RGBA."""
    names = {**{f"{r}{s}": f"{n}{r}" for s, n in zip("mps", ("Man", "Pin", "Sou")) for r in range(1, 10)},
             **{f"0{s}": f"{n}5-Dora" for s, n in zip("mps", ("Man", "Pin", "Sou"))},
             **{f"{i + 1}z": n for i, n in enumerate(
                 ("Ton", "Nan", "Shaa", "Pei", "Haku", "Hatsu", "Chun"))}}
    for variant in ("regular", "black"):
        for label, name in names.items():
            svg = (DATA / "art" / variant / f"{name}.svg").read_text(encoding="utf-8")
            png = bytes(resvg_py.svg_to_bytes(svg_string=svg, width=W * 2))
            import io
            _art[variant, label] = Image.open(io.BytesIO(png)).convert("RGBA").resize((W, H), Image.LANCZOS)


def _fonts():
    needed = set("一二三四五六七八九萬東南西北發中")
    found = []
    for path in sorted((DATA / "fonts").glob("*.ttf")):
        cmap = TTFont(path, lazy=True).getBestCmap()
        if all(ord(c) in cmap for c in needed):
            found.append((path, {c for c in "伍万発" if ord(c) in cmap}))
    return found


def draw_flower(style, rng):
    """A flower or season tile, or sometimes a die: things on the table that are never part of a hand."""
    if rng.random() < .06:
        face = Image.new("RGBA", (W, H))
        d = ImageDraw.Draw(face)
        # Only the two: other die faces look too much like circle tiles.
        spots = [(.3, .3), (.7, .7)]
        r = rng.uniform(.07, .11)
        for x, y in spots:
            d.ellipse((W * (x - r), H * y - W * r, W * (x + r), H * y + W * r),
                      fill=style["ink"] + (255,))
        return face
    face = Image.new("RGBA", (W * 2, H * 2))
    d = ImageDraw.Draw(face)
    colors = [style["green"], style["red"], style["ink"], style["pin"]]
    ox, oy = W * rng.uniform(.7, 1.3), H * rng.uniform(1.5, 1.8)
    for _ in range(rng.randint(4, 14)):
        points, a, step = [(ox + rng.uniform(-60, 60), oy)], rng.uniform(-2.7, -.4), rng.uniform(20, 48)
        for _ in range(rng.randint(3, 7)):
            x, y = points[-1]
            a += rng.uniform(-.4, .4)
            points.append((x + math.cos(a) * step, y + math.sin(a) * step))
        color = rng.choice(colors) + (255,)
        d.line(points, fill=color, width=rng.randint(4, 14), joint="curve")
        if rng.random() < .6:
            x, y = points[-1]
            r, petals = rng.uniform(10, 26), rng.randint(3, 7)
            bloom = rng.choice(colors) + (255,)
            for p in range(petals):
                t = 2 * math.pi * p / petals
                u, v = x + math.cos(t) * r, y + math.sin(t) * r
                d.ellipse((u - r * .6, v - r * .6, u + r * .6, v + r * .6), fill=bloom)
    if rng.random() < .4:
        x0, w = W * rng.uniform(.5, .8), W * rng.uniform(.6, 1)
        d.polygon([(x0, H * 1.5), (x0 + w, H * 1.5), (x0 + w * .8, H * 1.85), (x0 + w * .2, H * 1.85)],
                  outline=rng.choice(colors) + (255,), width=8)
    face = face.resize((W, H), Image.LANCZOS)
    if rng.random() < .85:
        c = rng.choice("春夏秋冬梅蘭菊竹")
        size = rng.uniform(.26, .42)
        face.alpha_composite(glyph(rng.choice(BY_CHARACTER[c]), c,
                                   (W * rng.choice([.28, .72]), H * rng.uniform(.18, .3), W * size, W * size),
                                   rng.choice(colors), rng, wild=.4))
    return face


def _by_character():
    """Honors can borrow any font that has the character, including ones without the full set."""
    out = {c: [] for c in "東南西北發中春夏秋冬梅蘭菊竹"}
    for path in sorted((DATA / "fonts").glob("*.ttf")):
        cmap = TTFont(path, lazy=True).getBestCmap()
        for c in out:
            if ord(c) in cmap and "Symbols" not in path.name:
                out[c].append(path)
    return out


FONTS = None
BY_CHARACTER = {}


def hand_drawn(mask, rng, amount):
    """Bend, slant and thicken a character, as if another hand had written it."""
    a = np.pad(np.asarray(mask, np.float32), 40)
    h, w = a.shape
    noise = np.random.default_rng(rng.getrandbits(32))
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    for size, strength in ((3, 22), (6, 8)):
        for grid in (x, y):
            coarse = noise.normal(0, strength * amount, (size, size)).astype(np.float32)
            grid += cv2.resize(coarse, (w, h), interpolation=cv2.INTER_CUBIC)
    x += (y - h / 2) * rng.uniform(-.18, .18) * amount
    y += (x - w / 2) * rng.uniform(-.22, .12) * amount
    a = cv2.remap(a, x, y, cv2.INTER_LINEAR)
    k = rng.choice([0, 0, 3, 5, 7, 9])
    if k:
        kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))
        a = cv2.dilate(a, kernel) if rng.random() < .65 else cv2.erode(a, kernel[: max(1, k // 2), : max(1, k // 2)])
    out = Image.fromarray(a.astype(np.uint8))
    return out.crop(out.getbbox() or (0, 0, w, h))


def glyph(font_path, char, box, color, rng, squash=(1.0, 1.0), wild=0.0):
    """One character, stretched to fill `box` = (cx, cy, w, h), as an RGBA layer."""
    font = ImageFont.truetype(str(font_path), 220)
    mask = Image.new("L", (400, 400))
    ImageDraw.Draw(mask).text((200, 200), char, font=font, fill=255, anchor="mm")
    bounds = mask.getbbox()
    if bounds is None:
        raise ValueError(f"{font_path.name} draws nothing for {char}")
    mask = mask.crop(bounds)
    if wild:
        mask = hand_drawn(mask, rng, wild)
    cx, cy, w, h = box
    aspect = mask.width / mask.height
    # A flat character such as 一 keeps its shape instead of being stretched to the full height.
    if aspect > 2.2:
        h = w / aspect * 1.1
    mask = mask.resize((max(2, int(w * squash[0])), max(2, int(h * squash[1]))), Image.LANCZOS)
    layer = Image.new("RGBA", (W, H))
    layer.paste(Image.new("RGBA", mask.size, color + (255,)),
                (int(cx - mask.width / 2), int(cy - mask.height / 2)), mask)
    return layer


def shade(color, amount):
    return tuple(int(max(0, min(255, c + amount))) for c in color)


# Dot centers per rank, as fractions of the usable area.
PIN = {
    1: [(.5, .5)],
    2: [(.5, .24), (.5, .76)],
    3: [(.2, .18), (.5, .5), (.8, .82)],
    4: [(.25, .22), (.75, .22), (.25, .78), (.75, .78)],
    5: [(.22, .2), (.78, .2), (.5, .5), (.22, .8), (.78, .8)],
    6: [(.27, .15), (.73, .15), (.27, .55), (.73, .55), (.27, .85), (.73, .85)],
    7: [(.17, .1), (.5, .21), (.83, .32), (.28, .6), (.72, .6), (.28, .87), (.72, .87)],
    8: [(.28, .12), (.72, .12), (.28, .37), (.72, .37), (.28, .63), (.72, .63), (.28, .88), (.72, .88)],
    9: [(x, y) for y in (.15, .5, .85) for x in (.17, .5, .83)],
}
# Which dots are drawn in the second color.
PIN_ACCENT = {1: {0}, 2: {1}, 3: {1}, 5: {2}, 6: {2, 3, 4, 5}, 7: {3, 4, 5, 6}, 9: {3, 4, 5}}


def draw_pin(style, rank, red):
    scale = 3
    image = Image.new("RGBA", (W * scale, H * scale))
    d = ImageDraw.Draw(image)
    mx, my = style["margin"] * W, style["margin"] * H
    radius = {1: .36, 2: .23, 3: .17, 4: .19, 5: .165, 6: .165, 7: .135, 8: .14, 9: .145}[rank]
    radius *= W * style["dot_size"]
    if rank == 1:
        radius *= style["one_size"]
    for index, (x, y) in enumerate(PIN[rank]):
        cx, cy = (mx + x * (W - 2 * mx)) * scale, (my + y * (H - 2 * my)) * scale
        r = radius * scale
        accent = index in PIN_ACCENT.get(rank, ()) and style["accents"]
        first = style["red"] if red or accent else style["ink" if style["two_tone"] and index % 2 else "pin"]
        second = first if red else (style["green"] if accent and style["dot_mix"] else style["red"])
        rings = style["rings"] + (style["one_rings"] if rank == 1 else 0)

        def disc(fraction, color):
            q = r * fraction
            d.ellipse((cx - q, cy - q, cx + q, cy + q), fill=color)

        paper = (0, 0, 0, 0) if style["see_through"] else style["paper"] + (255,)
        disc(1, first + (255,))
        kind = style["dot_kind"]
        if kind == "rings" or rank == 1 and kind == "solid":
            for ring in range(1, rings + 1):
                fraction = 1 - ring * (0.8 / (rings + .5))
                disc(fraction, paper if ring % 2 else (second if ring % 4 == 2 else first) + (255,))
        elif kind == "flower":
            disc(.8, paper)
            petals = style["petals"]
            for p in range(petals):
                a = 2 * math.pi * p / petals + style["petal_turn"]
                q, reach = r * .24, r * .5
                px, py = cx + math.cos(a) * reach, cy + math.sin(a) * reach
                d.ellipse((px - q, py - q, px + q, py + q), fill=first + (255,))
            disc(.24, second + (255,))
        elif kind == "wheel":
            disc(.82, paper)
            for p in range(style["petals"]):
                a = 2 * math.pi * p / style["petals"] + style["petal_turn"]
                d.line((cx, cy, cx + math.cos(a) * r * .8, cy + math.sin(a) * r * .8),
                       fill=first + (255,), width=max(1, int(r * .12)))
            disc(.38, second + (255,))
            disc(.18, paper)
        if rank == 1 and style["one_beads"]:
            for p in range(style["one_beads"]):
                a = 2 * math.pi * p / style["one_beads"]
                q, reach = r * .08, r * .84
                px, py = cx + math.cos(a) * reach, cy + math.sin(a) * reach
                d.ellipse((px - q, py - q, px + q, py + q), fill=paper)
    return image.resize((W, H), Image.LANCZOS)


# Bamboo sticks per rank: x, y, turn in degrees, and whether it is in the accent color.
def sou_layout(rank):
    rows = {2: [(.5,)] * 2, 3: [(.5,), (.25, .75)], 4: [(.25, .75)] * 2, 6: [(.18, .5, .82)] * 2,
            9: [(.18, .5, .82)] * 3}
    if rank in rows:
        count = len(rows[rank])
        return [(x, (i + .5) / count, 0, rank == 9 and x == .5)
                for i, xs in enumerate(rows[rank]) for x in xs], 1 / count
    if rank == 5:
        return [(.2, .25, 0, False), (.8, .25, 0, False), (.5, .5, 0, True), (.2, .75, 0, False),
                (.8, .75, 0, False)], 1 / 2.1
    if rank == 7:
        return [(.5, 1 / 6, 0, True)] + [(x, y, 0, False) for y in (.5, 5 / 6)
                                        for x in (.18, .5, .82)], 1 / 3
    top = [(.1, .25, 0, False), (.36, .25, 38, False), (.64, .25, -38, False), (.9, .25, 0, False)]
    return top + [(x, 1 - y, -a, c) for x, y, a, c in top], 1 / 2.1


def draw_stick(style, length, color, scale):
    width = style["stick_width"] * W * scale
    length *= scale
    size = int(max(length, width) * 1.5)
    layer = Image.new("RGBA", (size, size))
    d = ImageDraw.Draw(layer)
    c, fill = size / 2, color + (255,)
    top, bottom = c - length / 2, c + length / 2
    knob = width * style["knob"]
    kind = style["stick_kind"]
    if kind == "bone":
        d.rounded_rectangle((c - width * .32, top, c + width * .32, bottom), width * .3, fill=fill)
        for y in (top + knob * .3, c, bottom - knob * .3):
            d.ellipse((c - knob / 2, y - knob * .32, c + knob / 2, y + knob * .32), fill=fill)
    elif kind == "double":
        for a, b in ((top, c - length * .03), (c + length * .03, bottom)):
            d.rounded_rectangle((c - width / 2, a, c + width / 2, b), width * .4, fill=fill)
    elif kind == "plain":
        d.rounded_rectangle((c - width / 2, top, c + width / 2, bottom), width * .5, fill=fill)
    else:
        for i in range(3):
            y0, y1 = top + length * i / 3, top + length * (i + 1) / 3
            d.polygon([(c - width * .5, y0), (c + width * .5, y0), (c + width * .3, (y0 + y1) / 2),
                       (c + width * .5, y1), (c - width * .5, y1), (c - width * .3, (y0 + y1) / 2)],
                      fill=fill)
    if style["stick_line"]:
        paper = style["paper"] + (255,)
        d.line((c, top + length * .1, c, c - length * .08), fill=paper, width=max(1, int(width * .16)))
        d.line((c, c + length * .08, c, bottom - length * .1), fill=paper, width=max(1, int(width * .16)))
    return layer


def draw_sou(style, rank, red):
    scale = 3
    image = Image.new("RGBA", (W * scale, H * scale))
    mx, my = style["margin"] * W, style["margin"] * H
    sticks, step = sou_layout(rank)
    length = step * (H - 2 * my) * style["stick_length"]
    for x, y, turn, accent in sticks:
        color = style["red"] if red or accent and style["accents"] else (
            style["ink"] if style["two_tone"] and (x > .5) != (y > .5) else style["sou"])
        reach = 1.06 if turn else 1
        stick = draw_stick(style, length * reach, color, scale).rotate(turn, Image.BICUBIC)
        cx, cy = (mx + x * (W - 2 * mx)) * scale, (my + y * (H - 2 * my)) * scale
        image.alpha_composite(stick, (max(0, int(cx - stick.width / 2)), max(0, int(cy - stick.height / 2)))) \
            if cx > stick.width / 2 and cy > stick.height / 2 else image.paste(
                stick, (int(cx - stick.width / 2), int(cy - stick.height / 2)), stick)
    return image.resize((W, H), Image.LANCZOS)


def draw_bird(style, rng):
    """One of three real drawings, or an invented peacock, recolored and warped."""
    choice = style["bird"]
    if choice in ("regular", "black"):
        bird = _art[choice, "1s"].copy()
    elif choice == "symbol":
        bird = glyph(DATA / "fonts" / "NotoSansSymbols2-Regular.ttf", chr(MAHJONG_GLYPHS["1s"]),
                     (W / 2, H / 2, W * 1.0, H * 1.0), style["sou"], rng)
        # The font draws the tile outline too, so keep only the middle.
        keep = Image.new("L", (W, H))
        ImageDraw.Draw(keep).rectangle((W * .12, H * .1, W * .88, H * .9), fill=255)
        bird.putalpha(ImageChops.multiply(bird.getchannel("A"), keep))
    else:
        scale = 3
        bird = Image.new("RGBA", (W * scale, H * scale))
        d = ImageDraw.Draw(bird)
        s = lambda x, y: (x * W * scale, y * H * scale)
        for i in range(style["feathers"]):
            a = math.radians(style["fan"] * (i / (style["feathers"] - 1) - .5) - 60)
            tip = (.42 + math.cos(a) * .4, .55 + math.sin(a) * .42)
            d.line([s(.45, .6), s(*tip)], fill=style["sou"] + (255,), width=int(W * scale * .035))
            r = .045
            d.ellipse([*s(tip[0] - r, tip[1] - r * .75), *s(tip[0] + r, tip[1] + r * .75)],
                      fill=(style["red"] if i % 2 else style["pin"]) + (255,))
        d.ellipse([*s(.25, .42), *s(.58, .72)], fill=style["sou"] + (255,))
        d.line([s(.32, .5), s(.24, .3)], fill=style["sou"] + (255,), width=int(W * scale * .08))
        d.ellipse([*s(.15, .22), *s(.32, .34)], fill=style["red"] + (255,))
        d.polygon([s(.16, .27), s(.07, .3), s(.17, .31)], fill=style["pin"] + (255,))
        for x in (.36, .46):
            d.line([s(x, .7), s(x - .03, .86)], fill=style["red"] + (255,), width=int(W * scale * .025))
        bird = bird.resize((W, H), Image.LANCZOS)
        if style["flip_bird"]:
            bird = bird.transpose(Image.FLIP_LEFT_RIGHT)
    size = style["bird_size"]
    small = bird.resize((int(W * size), int(H * size)), Image.LANCZOS)
    layer = Image.new("RGBA", (W, H))
    layer.paste(small, ((W - small.width) // 2, (H - small.height) // 2), small)
    return layer


def random_style(rng):
    dark = lambda: tuple(rng.randint(5, 45) for _ in range(3))
    blue = rng.choice([(20, 40, 110), (10, 60, 130), (25, 25, 60), (0, 80, 90)])
    green = rng.choice([(10, 95, 40), (0, 110, 70), (30, 80, 30), (15, 70, 55)])
    red = rng.choice([(190, 25, 25), (165, 15, 35), (210, 50, 30), (150, 30, 25)])
    font, extras = rng.choice(FONTS)
    paper = rng.choice([(252, 250, 242), (246, 242, 228), (255, 255, 255), (238, 232, 214)])
    jitter = lambda c: tuple(max(0, min(255, v + rng.randint(-15, 15))) for v in c)
    return {
        "font": font, "honor_font": font if rng.random() < .5 else rng.choice(FONTS)[0],
        "paper": paper, "ink": dark() if rng.random() < .7 else jitter(blue),
        "red": jitter(red), "green": jitter(green),
        "pin": jitter(rng.choice([blue, blue, green, dark()])),
        "sou": jitter(green), "wind": jitter(rng.choice([blue, dark(), dark()])),
        "wan": red if rng.random() < .85 else dark(),
        "numerals": NUMERALS[1] if "伍" in extras and rng.random() < .5 else NUMERALS[0],
        "wan_char": "万" if "万" in extras and rng.random() < .1 else "萬",
        "hatsu": "発" if "発" in extras and rng.random() < .1 else "發",
        "margin": rng.uniform(.07, .15), "char_size": rng.uniform(.82, 1.05),
        "accents": rng.random() < .9,
        "dot_kind": rng.choice(["rings", "rings", "flower", "wheel", "solid"]),
        "dot_mix": rng.random() < .3, "dot_size": rng.uniform(.88, 1.1),
        "one_size": rng.uniform(.8, 1.15), "one_rings": rng.randint(1, 3),
        "one_beads": rng.choice([0, 0, 12, 16, 20]), "rings": rng.randint(1, 3),
        "petals": rng.randint(5, 8), "petal_turn": rng.random(), "see_through": rng.random() < .7,
        "stick_kind": rng.choice(["bone", "bone", "double", "plain", "waist"]),
        "stick_width": rng.uniform(.085, .13), "stick_length": rng.uniform(.84, .97),
        "stick_line": rng.random() < .5, "knob": rng.uniform(1.0, 1.4),
        "bird": rng.choice(["regular", "regular", "black", "symbol", "invented", "invented"]),
        "bird_size": rng.uniform(.8, 1.0), "feathers": rng.randint(5, 9),
        "fan": rng.uniform(90, 170), "flip_bird": rng.random() < .5,
        "white": rng.choice(["blank", "blank", "blank", "frame", "double_frame", "ornate"]),
        "wild": rng.choice([0, .2, .35, .5, .5]), "honor_size": rng.uniform(.62, 1.0),
        "mixed_honors": rng.random() < .6,
        "index_corner": rng.choice([(.12, .1), (.86, .1), (.86, .1), (.12, .9)]),
        "index_red": rng.random() < .5, "index_letters": rng.choice(["ESWN FC", "ESWNBFC", "ESWNPFC"]),
        "index_font": rng.choice(FONTS)[0], "index_size": rng.randint(24, 42),
        "two_tone": rng.random() < .3,
        "red_mark": rng.random() < .25,
        # Some sets print Arabic numerals or wind letters in a corner.
        "index": rng.random() < .3,
    }


def draw_face(style, label, rng):
    rank, suit = int(label[0]), label[1]
    red = rank == 0
    rank = rank or 5
    size, wild = style["char_size"], style["wild"]
    honor = lambda c: rng.choice(BY_CHARACTER[c]) if style["mixed_honors"] and c in BY_CHARACTER else style["honor_font"]
    grand = style["honor_size"]
    face = Image.new("RGBA", (W, H))
    if suit == "m":
        top = style["red"] if red else style["ink"]
        bottom = style["red"] if red else style["wan"]
        face.alpha_composite(glyph(style["font"], style["numerals"][rank - 1],
                                   (W / 2, H * .27, W * .62 * size, H * .34 * size), top, rng, wild=wild * .6))
        face.alpha_composite(glyph(style["font"], style["wan_char"],
                                   (W / 2, H * .7, W * .66 * size, H * .43 * size), bottom, rng, wild=wild))
    elif suit == "p":
        face.alpha_composite(draw_pin(style, rank, red))
    elif suit == "s":
        face.alpha_composite(draw_bird(style, rng) if rank == 1 else draw_sou(style, rank, red))
    elif rank <= 4:
        face.alpha_composite(glyph(honor(WINDS[rank - 1]), WINDS[rank - 1],
                                   (W / 2, H / 2, W * .82 * grand, H * .76 * grand), style["wind"], rng, wild=wild))
    elif rank == 6:
        face.alpha_composite(glyph(honor(style["hatsu"]) if style["hatsu"] in BY_CHARACTER else style["honor_font"],
                                   style["hatsu"], (W / 2, H / 2, W * .82 * grand, H * .78 * grand),
                                   style["green"] if rng.random() < .8 else style["ink"], rng, wild=wild))
    elif rank == 7:
        face.alpha_composite(glyph(honor("中"), "中",
                                   (W / 2, H / 2, W * .7 * grand, H * .78 * grand), style["red"], rng, wild=wild))
    elif style["white"] != "blank":
        d = ImageDraw.Draw(face)
        color = style["pin"] + (255,)
        d.rounded_rectangle((W * .14, H * .1, W * .86, H * .9), 10, outline=color, width=7)
        if style["white"] == "double_frame":
            d.rounded_rectangle((W * .22, H * .16, W * .78, H * .84), 6, outline=color, width=3)
        if style["white"] == "ornate":
            for x in (.14, .86):
                for y in (.1, .9):
                    d.ellipse((W * x - 14, H * y - 14, W * x + 14, H * y + 14), fill=color)
            for t in range(1, 6):
                for x in (.14, .86):
                    d.line((W * x - 9, H * (.1 + t * .8 / 6), W * x + 9, H * (.1 + t * .8 / 6)), fill=color, width=5)
    d = ImageDraw.Draw(face)
    if red and style["red_mark"]:
        d.ellipse((W * .8, H * .05, W * .9, H * .125), fill=style["red"] + (255,))
    if style["index"]:
        font = ImageFont.truetype(str(style["index_font"]), style["index_size"])
        text = str(rank) if suit != "z" else style["index_letters"][rank - 1]
        spot = (.5, .5) if label == "5z" else style["index_corner"]
        d.text((W * spot[0], H * spot[1]), text, font=font,
               fill=style["red" if style["index_red"] else "ink"] + (255,), anchor="mm")
    return face


def make_set(seed):
    """All 37 faces of one design, as {label: RGB image}, plus the style that made them."""
    global FONTS
    if FONTS is None:
        FONTS = _fonts()
        BY_CHARACTER.update(_by_character())
        _load_art()
    rng = random.Random(seed)
    style = random_style(rng)
    # One design in seven is the CC0 artwork, the closest to common Japanese sets.
    vector = "regular" if rng.random() < .15 else None
    faces = {}
    for label in LABELS:
        face = _art[vector, label] if vector else draw_face(style, label, rng)
        if vector is None and rng.random() < .3:
            face = face.filter(ImageFilter.GaussianBlur(.6))
        paper = Image.new("RGBA", (W, H), style["paper"] + (255,))
        paper.alpha_composite(face)
        faces[label] = paper.convert("RGB")
    for i in range(5):
        paper = Image.new("RGBA", (W, H), style["paper"] + (255,))
        paper.alpha_composite(draw_flower(style, rng))
        faces[f"other{i}"] = paper.convert("RGB")
    return faces, style


def save_atlas(faces, path):
    """Seven by six faces, in LABELS order, then five that are not riichi tiles. Blender reads this."""
    atlas = Image.new("RGB", (W * 7, H * 6), (250, 248, 240))
    for index, label in enumerate(faces):
        atlas.paste(faces[label], (index % 7 * W, index // 7 * H))
    atlas.save(path)


if __name__ == "__main__":
    out, first, count = Path(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3])
    out.mkdir(parents=True, exist_ok=True)
    for seed in range(first, first + count):
        faces, _ = make_set(seed)
        save_atlas(faces, out / f"{seed:03}.png")
    print(f"{count} designs from {len(FONTS)} fonts")
