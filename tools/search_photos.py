"""List openly licensed photos that may show flower, animal or joker tiles. Downloads nothing but the lists."""
import concurrent.futures as cf, json, sys, time, urllib.parse, urllib.request
UA = {"User-Agent": "tile-research/1.0"}
def get(url):
    try:
        return json.load(urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=25))
    except Exception as e:
        return {"error": str(e)}
def commons(q):
    d = get("https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode(dict(action="query", format="json", generator="search", gsrsearch=q, gsrnamespace=6, gsrlimit=50, prop="imageinfo", iiprop="url|size|extmetadata", iiurlwidth=320)))
    if "error" in d: print("commons", q, d["error"], file=sys.stderr)
    for p in d.get("query", {}).get("pages", {}).values():
        i = p["imageinfo"][0]; m = i.get("extmetadata", {})
        yield dict(source="commons", id=p["title"][5:], w=i["width"], h=i["height"], licence=m.get("LicenseShortName", {}).get("value", "?"), url=i["url"], thumb=i.get("thumburl"), page=i["descriptionurl"], by=m.get("Artist", {}).get("value", "")[:200])
def openverse(q):
    for page in (1, 2):
        d = get("https://api.openverse.org/v1/images/?" + urllib.parse.urlencode(dict(q=q, license="by,by-sa,cc0,pdm", page_size=20, page=page)))
        if "error" in d: print("openverse", q, d["error"], file=sys.stderr); return
        for r in d.get("results", []):
            yield dict(source=r["source"], id=r["title"], w=r["width"] or 0, h=r["height"] or 0, licence=f"{r['license']} {r['license_version']}", url=r["url"], thumb=r["thumbnail"], page=r["foreign_landing_url"], by=r["creator"])
C = ["mahjong flower tiles", "mahjong season tiles", "mahjong tiles set", "Singapore mahjong", "mahjong animal tiles", "mahjong joker", "mah jongg tiles", "麻將 花牌", "麻雀牌 花牌", "mahjong tiles flowers seasons plum orchid", "Mahjong set box", "incategory:\"Mahjong tiles\"", "deepcategory:\"Mahjong tiles\""]
O = ["mahjong flower tiles", "mahjong tiles", "mah jongg tiles", "mahjong set", "mahjong joker", "singapore mahjong", "麻將"]
# One at a time per site, because both turn away anyone in a hurry. What earlier runs found is kept.
def slowly(search, queries):
    out = []
    for q in queries:
        out += list(search(q)); time.sleep(2.5)
    return out
try: seen = {r["url"]: r for r in json.load(open("list.json", encoding="utf-8"))}
except FileNotFoundError: seen = {}
with cf.ThreadPoolExecutor(2) as pool:
    for j in [pool.submit(slowly, commons, C), pool.submit(slowly, openverse, O[3:])]:
        for r in j.result(): seen.setdefault(r["url"], r)
rows = [r for r in seen.values() if max(r["w"], r["h"]) >= 600 and not r["url"].lower().endswith((".svg", ".pdf", ".webm", ".ogv", ".gif", ".djvu"))]
json.dump(rows, open("list.json", "w", encoding="utf-8"), ensure_ascii=False, indent=0)
print(len(rows)); 
from collections import Counter; print(Counter((r["source"], r["licence"]) for r in rows).most_common(20))
