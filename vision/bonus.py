"""Draw flowers, seasons, animals and jokers in invented designs.

The picture on a real flower tile can be almost anything. What says which one it is, is a character
such as 春, a number, or both, so those are always there and the picture varies.
"""
import math

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

import faces
from faces import DATA, H, W, glyph

LABELS = [f"f{i}" for i in range(1, 9)] + [f"a{i}" for i in range(1, 5)] + ["jk"]
EMOJI = DATA / "fonts" / "NotoEmoji.ttf"
CHARACTERS = "梅蘭菊竹春夏秋冬"
ANIMALS = ["猫", "鼠", "鶏", "蜈"]
PICTURES = {"a1": "🐈🐱", "a2": "🐀🐁🐭", "a3": "🐓🐔"}


def fonts_for(char):
    if char not in faces.BY_CHARACTER:
        from fontTools.ttLib import TTFont
        faces.BY_CHARACTER[char] = [
            p for p in sorted((DATA / "fonts").glob("*.ttf"))
            if "Symbols" not in p.name and "Emoji" not in p.name and ord(char) in TTFont(p, lazy=True).getBestCmap()]
    return faces.BY_CHARACTER[char]


def picture(char, box, line, fill, rng):
    """A line drawing, sometimes filled with a second color."""
    art = glyph(EMOJI, char, box, line, rng, wild=rng.choice([0, .15, .3]))
    if rng.random() < .5:
        art = art.transpose(Image.FLIP_LEFT_RIGHT)
    if rng.random() < .65:
        mask = np.asarray(art.getchannel("A")).copy()
        outline, _ = cv2.findContours((mask > 90).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        inside = np.zeros_like(mask)
        cv2.drawContours(inside, outline, -1, 255, -1)
        under = Image.new("RGBA", (W, H))
        under.paste(Image.new("RGBA", (W, H), fill + (255,)), (0, 0), Image.fromarray(inside))
        under.alpha_composite(art)
        return under
    return art


def bloom(d, x, y, r, petals, color, heart, solid):
    for p in range(petals):
        t = 2 * math.pi * p / petals
        u, v, q = x + math.cos(t) * r * .62, y + math.sin(t) * r * .62, max(3, r * 2.1 / max(4, petals))
        box = (u - q, v - q, u + q, v + q)
        if solid:
            d.ellipse(box, fill=color)
        else:
            d.ellipse(box, outline=color, width=5)
    d.ellipse((x - r * .28, y - r * .28, x + r * .28, y + r * .28), fill=heart)


def plant(kind, colors, rng):
    """Roughly the right plant for the four flowers, and any arrangement for the seasons."""
    face = Image.new("RGBA", (W * 2, H * 2))
    d = ImageDraw.Draw(face)
    u, pick = rng.uniform, lambda: rng.choice(colors) + (255,)
    leaf, petal, heart = (rng.choice(colors[:2]) + (255,) if rng.random() < .8 else pick()), pick(), pick()
    ox, oy = W * u(.8, 1.2), H * u(1.65, 1.85)

    def branch(x, y, a, steps, step, width, leaves):
        for _ in range(steps):
            nx, ny = x + math.cos(a) * step, y + math.sin(a) * step
            d.line((x, y, nx, ny), fill=leaf, width=width)
            if leaves and rng.random() < .75:
                t, l = a + rng.choice([-1, 1]) * u(.5, 1.2), u(18, 44)
                tx, ty = nx + math.cos(t) * l, ny + math.sin(t) * l
                n = (math.cos(t + 1.57) * l * .25, math.sin(t + 1.57) * l * .25)
                d.polygon([(nx, ny), ((nx + tx) / 2 + n[0], (ny + ty) / 2 + n[1]), (tx, ty), ((nx + tx) / 2 - n[0], (ny + ty) / 2 - n[1])], fill=leaf)
            x, y, a = nx, ny, a + u(-.35, .35)
        return x, y

    if kind == 3:  # Bamboo: jointed stalks with narrow leaves.
        for _ in range(rng.randint(1, 3)):
            x, joints, top = ox + u(-80, 80), rng.randint(3, 5), H * u(.65, .95)
            wide, lean = u(8, 22), u(-20, 20)
            for j in range(joints):
                a, b = oy + (top - oy) * j / joints, oy + (top - oy) * (j + .9) / joints
                d.line((x + lean * j / joints, a, x + lean * (j + .9) / joints, b), fill=leaf, width=int(wide))
                for _ in range(rng.randint(0, 3)):
                    t, l = u(-.6, 1.2) + rng.choice([0, math.pi - .6]), u(40, 80)
                    d.line((x, b, x + math.cos(t) * l, b + math.sin(t) * l), fill=pick() if rng.random() < .2 else leaf, width=rng.randint(6, 14))
    elif kind == 1:  # Orchid: long bending leaves.
        for _ in range(rng.randint(5, 11)):
            branch(ox + u(-15, 15), oy, u(-2.6, -.5), rng.randint(5, 8), u(24, 40), rng.randint(5, 13), False)
        for _ in range(rng.randint(1, 4)):
            bloom(d, ox + u(-90, 90), oy - u(60, 230), u(12, 26), rng.randint(3, 5), petal, heart, rng.random() < .7)
    else:
        for _ in range(rng.randint(2, 6)):
            x, y = branch(ox + u(-30, 30), oy, u(-2.4, -.7), rng.randint(3, 7), u(26, 46), rng.randint(5, 12), True)
            if rng.random() < .5:
                bloom(d, x, y, u(10, 24), 5, petal, heart, rng.random() < .6)
        petals = {0: 5, 2: rng.randint(9, 14)}.get(kind, rng.randint(4, 10))
        for _ in range(rng.randint(1, 3)):
            bloom(d, ox + u(-70, 70), oy - u(50, 220), u(28, 62), petals, petal, heart, rng.random() < .6)
    if kind >= 4 and rng.random() < .45:
        x0, w = W * u(.55, .8), W * u(.5, .9)
        shape = [(x0, H * 1.6), (x0 + w, H * 1.6), (x0 + w * .85, H * 1.9), (x0 + w * .15, H * 1.9)]
        d.polygon(shape, **({"fill": pick()} if rng.random() < .4 else {"outline": pick(), "width": 9}))
    if rng.random() < .25:
        for _ in range(rng.randint(2, 6)):
            x, y, q = W * u(.4, 1.6), H * u(.7, 1.7), u(4, 9)
            d.ellipse((x - q, y - q, x + q, y + q), fill=pick())
    return face.resize((W, H), Image.LANCZOS)


def centipede(colors, rng):
    face = Image.new("RGBA", (W * 2, H * 2))
    d, u = ImageDraw.Draw(face), rng.uniform
    body, legs = rng.choice(colors) + (255,), rng.choice(colors) + (255,)
    n, wave, turns, fat = rng.randint(9, 17), u(20, 90), u(.6, 1.6), u(11, 22)
    spots = [(W + math.sin(i / n * turns * 6.28) * wave, H * (.42 + 1.2 * i / n)) for i in range(n)]
    for i, (x, y) in enumerate(spots):
        for side in (-1, 1):
            l = fat * u(1.7, 2.6)
            d.line((x, y, x + side * l * .6, y - 6, x + side * l, y + l * .3), fill=legs, width=rng.randint(4, 7))
    for x, y in spots:
        d.ellipse((x - fat, y - fat * .8, x + fat, y + fat * .8), fill=body)
    x, y = spots[0]
    for side in (-1, 1):
        d.line((x, y, x + side * fat * 1.4, y - fat * 2.6), fill=legs, width=5)
    d.ellipse((x - fat * 1.1, y - fat * 1.1, x + fat * 1.1, y + fat * 1.1), fill=rng.choice(colors) + (255,))
    return face.resize((W, H), Image.LANCZOS).rotate(rng.uniform(-60, 60), Image.BICUBIC)


def bonus_style(style, rng):
    """What the whole set has in common."""
    captions = [("char", "digit"), ("char",), ("char", "digit"), ("digit",)]
    flowers = rng.choice(captions)
    # Told apart only by the kind of number, seasons are the ones in Chinese.
    seasons = ("numeral",) if flowers == ("digit",) else rng.choice([("char", "digit"), ("char",), ("char",), ("numeral",)])
    corner = rng.choice([(.24, .2), (.76, .2)])
    colors = [style["green"], style["ink"], style["red"], style["pin"]]
    if rng.random() < .15:
        colors.append((225, 170, 20))
    return {
        "captions": (flowers, seasons), "corner": corner, "colors": colors, "size": rng.uniform(.26, .4),
        "caption_colors": (rng.choice(colors), rng.choice(colors)), "digit_font": rng.choice(faces.FONTS)[0],
        "font": {c: rng.choice(fonts_for(c)) for c in CHARACTERS + "".join(ANIMALS) + "一二三四百搭"}, "animal_char": rng.random() < .35,
    }


def draw_bonus(style, bonus, label, rng):
    u, colors = rng.uniform, bonus["colors"]
    face = Image.new("RGBA", (W, H))
    d = ImageDraw.Draw(face)
    if label == "jk":
        if rng.random() < .25:
            for i, c in enumerate("百搭"):
                face.alpha_composite(glyph(bonus["font"][c], c, (W / 2, H * (.28 + .44 * i), W * .6, H * .36), rng.choice(colors), rng, wild=.3))
            return face
        if rng.random() < .85:
            face.alpha_composite(picture(rng.choice("🃏🤡"), (W / 2, H * u(.55, .65), W * u(.5, .8), H * u(.4, .6)), rng.choice(colors), rng.choice(colors), rng))
        font = ImageFont.truetype(str(bonus["digit_font"]), rng.randint(34, 52))
        text, color = rng.choice(["JOKER", "JOKER", "Joker"]), rng.choice(colors) + (255,)
        if rng.random() < .3:
            for i, c in enumerate(text):
                d.text((W * .16, H * (.14 + .18 * i)), c, font=font, fill=color, anchor="mm")
        else:
            word = Image.new("RGBA", (W, 80))
            ImageDraw.Draw(word).text((W / 2, 40), text, font=font, fill=color, anchor="mm")
            word = word.rotate(rng.choice([0, 0, u(-12, 12)]), Image.BICUBIC)
            face.alpha_composite(word, (0, rng.choice([8, 8, H - 88])))
        return face
    index = int(label[1]) - 1
    if label[0] == "a":
        box = (W / 2, H * u(.5, .6), W * u(.62, .85), H * u(.45, .66))
        face.alpha_composite(centipede(colors, rng) if index == 3 else picture(rng.choice(PICTURES[label]), box, rng.choice(colors), rng.choice(colors), rng))
        if bonus["animal_char"]:
            size = W * bonus["size"]
            face.alpha_composite(glyph(bonus["font"][ANIMALS[index]], ANIMALS[index], (W * bonus["corner"][0], H * .17, size, size), bonus["caption_colors"][0], rng, wild=.3))
        return face
    art = plant(index, colors, rng)
    shift = u(.76, 1)
    small = art.resize((int(W * shift), int(H * shift)), Image.LANCZOS)
    face.alpha_composite(small, ((W - small.width) // 2, H - small.height))
    captions, color = bonus["captions"][index // 4], bonus["caption_colors"][index // 4]
    x, y = bonus["corner"]
    size = W * bonus["size"]
    for i, caption in enumerate(captions):
        at = (W * (x if i == 0 else 1 - x), H * y)
        if caption == "digit":
            font = ImageFont.truetype(str(bonus["digit_font"]), int(size * u(1, 1.4) * (.75 if i else 1.1)))
            d.text(at, str(index % 4 + 1), font=font, fill=color + (255,), anchor="mm")
        else:
            c = CHARACTERS[index] if caption == "char" else "一二三四"[index % 4]
            face.alpha_composite(glyph(bonus["font"][c], c, (*at, size * 1.15, size * 1.15), color, rng, wild=.45))
    return face


def bonus_faces(style, rng):
    bonus = bonus_style(style, rng)
    out = {}
    for label in LABELS:
        paper = Image.new("RGBA", (W, H), style["paper"] + (255,))
        paper.alpha_composite(draw_bonus(style, bonus, label, rng))
        out[label] = paper.convert("RGB")
    return out
