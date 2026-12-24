"""Fetch the small previews of the photos in list.json, politely, and lay them out numbered."""
import concurrent.futures as cf, hashlib, io, json, re, time, urllib.request
from pathlib import Path
from PIL import Image, ImageDraw
rows = json.load(open("list.json", encoding="utf-8")); Path("thumbs").mkdir(exist_ok=True)
rows = [r for r in rows if not re.search(r"IA |djvu|dance|KITLV|rules for", r["id"] or "", re.I)]
def fetch(r):
    p = Path("thumbs") / (hashlib.md5(r["url"].encode()).hexdigest() + ".jpg")
    if not p.exists():
        try:
            time.sleep(.4)
            d = urllib.request.urlopen(urllib.request.Request(r["thumb"] or r["url"], headers={"User-Agent": "tile-research/1.0"}), timeout=20).read()
            im = Image.open(io.BytesIO(d)).convert("RGB"); im.thumbnail((240, 180)); im.save(p)
        except Exception: return None
    return p
with cf.ThreadPoolExecutor(3) as pool: paths = list(pool.map(fetch, rows))
ok = [(r, p) for r, p in zip(rows, paths) if p]
for s in range(0, len(ok), 70):
    o = Image.new("RGB", (10 * 200, 7 * 165)); d = ImageDraw.Draw(o)
    for i, (r, p) in enumerate(ok[s:s + 70]):
        im = Image.open(p); im.thumbnail((196, 150)); o.paste(im, (i % 10 * 200, i // 10 * 165)); d.text((i % 10 * 200 + 3, i // 10 * 165 + 150), str(s + i), fill=(255, 255, 0))
    o.save(f"sheet{s // 70}.jpg")
json.dump([r for r, _ in ok], open("ok.json", "w", encoding="utf-8"), ensure_ascii=False, indent=0)
print(len(rows), len(ok))
