"""Turn the words called out in the game into outlines: src/app/calls.json.

    python tools/make_call_letters.py ReggaeOne-Regular.ttf

Reggae One is from Google Fonts, under the SIL Open Font License.
"""
import json
import sys
from pathlib import Path

from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

WORDS = {"chi": "チー", "pon": "ポン", "kan": "カン", "riichi": "リーチ"}
font = TTFont(sys.argv[1])
glyphs, names = font.getGlyphSet(), font.getBestCmap()
out = {}
for call, word in WORDS.items():
    svg, bounds, x = SVGPathPen(glyphs, ntos=lambda value: str(round(value))), BoundsPen(glyphs), 0
    for letter in word:
        name = names[ord(letter)]
        for pen in (svg, bounds):
            # Fonts count upwards, pictures downwards.
            glyphs[name].draw(TransformPen(pen, (1, 0, 0, -1, x, 0)))
        x += round(glyphs[name].width * 0.9)
    left, top, right, bottom = (round(edge) for edge in bounds.bounds)
    out[call] = {"box": [left - 40, top - 40, right - left + 80, bottom - top + 80], "path": svg.getCommands()}
path = Path(__file__).parent.parent / "src/app/calls.json"
path.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
print(path.stat().st_size // 1024, "KB", {call: one["box"] for call, one in out.items()})
