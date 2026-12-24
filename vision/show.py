"""Draw labels over the first nine scenes in a folder: python vision/show.py data/scenes out.jpg"""
import json, sys
from pathlib import Path
from PIL import Image, ImageDraw
files = sorted(Path(sys.argv[1]).glob("*.jpg"))[:9]
sheet = Image.new("RGB", (640 * 3, 480 * 3))
for i, f in enumerate(files):
    im = Image.open(f); d = ImageDraw.Draw(im)
    for t in json.loads(f.with_suffix(".json").read_text())["tiles"]:
        q = [tuple(p) for p in t["quad"]]
        d.line(q + q[:1], fill=(0, 255, 0) if t["visible"] > .6 else (255, 0, 0), width=3)
        d.line(q[:2], fill=(255, 0, 255), width=5)
        d.text(q[0], t["tile"], fill=(255, 0, 255), font_size=26, stroke_width=2, stroke_fill="white")
    sheet.paste(im.resize((640, 480)), (i % 3 * 640, i // 3 * 480))
sheet.save(sys.argv[2])
