"""Download chosen photos from ok.json, with who made them and their licence: fetch_found.py 6 13 88"""
import json, re, sys, time, urllib.request
from pathlib import Path
rows = json.load(open("ok.json", encoding="utf-8")); Path("full").mkdir(exist_ok=True)
try: credits = json.load(open("credits.json", encoding="utf-8"))
except FileNotFoundError: credits = {}
for n in map(int, sys.argv[1:]):
    r = rows[n]; p = Path(f"full/{n}.jpg")
    credits[str(n)] = {k: re.sub("<[^>]+>", "", str(r[k])).strip() for k in ("id", "by", "licence", "page")}
    if p.exists(): continue
    url = r["url"]
    # Commons asks for a scaled copy rather than a huge original.
    if r["thumb"] and "/thumb/" in r["thumb"] and r["w"] > 960: url = re.sub(r"/\d+px-", "/%dpx-" % (1280 if r["w"] > 1280 else 960), r["thumb"])
    for wait in (30,):
        try:
            p.write_bytes(urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "tile-research/1.0"}), timeout=40).read()); break
        except Exception as e: print(n, e); time.sleep(wait)
    time.sleep(12)
    print(n, credits[str(n)]["id"][:60], "|", credits[str(n)]["licence"], "|", r["w"], r["h"], flush=True)
json.dump(credits, open("credits.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
