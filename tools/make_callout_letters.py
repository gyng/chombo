"""Turn the callout words into outlines, so the app does not have to ship a whole Japanese font.

    python tools/make_callout_letters.py ReggaeOne-Regular.ttf
"""
import json
import sys
from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.ttLib import TTFont

WORDS = "ロンツモ満貫跳倍三役胡自摸"

font = TTFont(sys.argv[1])
glyphs, names = font.getGlyphSet(), font.getBestCmap()
letters = {}
for letter in WORDS:
    pen = SVGPathPen(glyphs, ntos=lambda value: str(round(value)))
    glyphs[names[ord(letter)]].draw(pen)
    letters[letter] = pen.getCommands()
out = {"unitsPerEm": font["head"].unitsPerEm, "letters": letters}
path = Path(__file__).parent.parent / "src/callout/letters.json"
path.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
print(f"{len(letters)} letters, {path.stat().st_size // 1024} KB")
