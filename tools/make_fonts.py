"""Cut Noto Sans CJK down to the characters the app shows. Run this again after adding any.

    python tools/make_fonts.py

Put NotoSansJP.ttf, NotoSansSC.ttf, NotoSansTC.ttf and OFL.txt from Google Fonts in data/noto first.
They are one design. Japanese, Simplified and Traditional Chinese draw some of the same characters differently.
"""
import re
import shutil
from pathlib import Path

from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parent.parent
FROM, TO = ROOT / "data/noto", ROOT / "src/ui/fonts"
ENGLISH = {chr(c) for c in [*range(0x20, 0x7F), *range(0xA0, 0x180)]} | set("‘’“”–—…•×−→←↑↓")

text = "".join(p.read_text(encoding="utf-8") for p in (ROOT / "src").rglob("*") if p.suffix in (".ts", ".tsx", ".txt", ".json") and p.parent != TO)
used = {c for c in text if ord(c) > 0x7F}
sections = dict(re.findall(r"^\[(\w+)\]\n(.*?)(?=^\[|\Z)", (ROOT / "src/look/regional-names.txt").read_text(encoding="utf-8"), re.S | re.M))
chinese = lambda *names: {c for name in names for c in sections[name] if ord(c) > 0x2E7F}
units = set("東南西北翻符番台分吃碰槓暗")

left = set(used)
css = ["/* Written by tools/make_fonts.py. */"]
for name, wanted in (
    ("JP", ENGLISH | used), ("SC", chinese("singapore", "china") | units), ("TC", chinese("hongkong", "taiwan") | units),
):
    font = TTFont(FROM / f"NotoSans{name}.ttf")
    have = {c for c in wanted if ord(c) in font.getBestCmap()}
    left -= have
    font = instantiateVariableFont(font, {"wght": (400, 700)})
    options = Options(flavor="woff2", layout_features=["kern", "liga", "tnum", "pnum", "locl", "ccmp", "mark"])
    subsetter = Subsetter(options)
    subsetter.populate(text="".join(have))
    subsetter.subset(font)
    font.flavor = "woff2"
    path = TO / f"NotoSans{name}.woff2"
    font.save(path)
    print(path.name, f"{len(have)} characters, {path.stat().st_size / 1000:.0f} kB", "tnum" if any(f.FeatureTag == "tnum" for f in font["GSUB"].table.FeatureList.FeatureRecord) else "no tnum")
    # Noto leaves more room above than below, which makes words sit low in a button.
    css.append(f"""@font-face {{
  font-family: "Noto Sans {name}";
  src: url("./{path.name}") format("woff2");
  font-weight: 400 700;
  font-display: swap;
  ascent-override: 100%;
  descent-override: 27%;
  line-gap-override: 0%;
}}""")
(TO / "noto.css").write_text("\n".join(css) + "\n", encoding="utf-8", newline="\n")
(TO / "characters.txt").write_text("".join(sorted(used - left)) + "\n", encoding="utf-8", newline="\n")
shutil.copy(FROM / "OFL.txt", TO / "NotoSans-LICENSE.txt")
if left:
    print("In none of them:", " ".join(f"{c} U+{ord(c):04X}" for c in sorted(left)))
