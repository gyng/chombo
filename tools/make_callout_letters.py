"""Turn the callout words into outlines, so the app does not have to ship whole Japanese fonts.

    python tools/make_callout_letters.py folder-of-fonts

The fonts are from Google Fonts, all under the SIL Open Font License.
"""
import json
import sys
from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.ttLib import TTFont

WORDS = "ロンツモ満貫跳倍三役胡自摸ダブトリプル流局途中"
FONTS = {
    "reggae": "ReggaeOne-Regular", "train": "TrainOne-Regular", "brush": "YujiBoku-Regular", "dance": "YujiMai-Regular",
    "pop": "MochiyPopOne-Regular", "potta": "PottaOne-Regular", "dela": "DelaGothicOne-Regular", "dots": "DotGothic16-Regular",
    "tech": "WDXLLubrifontJPN-Regular", "rock": "RocknRollOne-Regular", "serif": "KaiseiTokumin-ExtraBold", "marker": "YuseiMagic-Regular",
}

for name, file in FONTS.items():
    font = TTFont(Path(sys.argv[1]) / f"{file}.ttf")
    glyphs, names, em = font.getGlyphSet(), font.getBestCmap(), font["head"].unitsPerEm
    letters = {}
    for letter in WORDS:
        pen = SVGPathPen(glyphs, ntos=lambda value: str(round(value)))
        glyphs[names[ord(letter)]].draw(pen)
        letters[letter] = pen.getCommands()
    path = Path(__file__).parent.parent / f"src/callout/letters/{name}.json"
    path.parent.mkdir(exist_ok=True)
    path.write_text(json.dumps({"unitsPerEm": em, "letters": letters}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{name}: {len(letters)} letters, {path.stat().st_size // 1024} KB")
