"""Download public photos of real tiles. They are for testing only and are never trained on.

    python vision/fetch_real.py path/to/physical-photo-crops.json
"""
import hashlib, json, shutil, sys, time, urllib.request
from pathlib import Path

out = Path(__file__).resolve().parent.parent / "data" / "real"
out.mkdir(parents=True, exist_ok=True)
manifest = json.loads(Path(sys.argv[1]).read_text())
for source in manifest["sources"]:
    path = out / (source["id"] + ".jpg")
    if not path.exists():
        request = urllib.request.Request(source["url"], headers={"User-Agent": "tile-photo-fetcher/1.0 (research script)"})
        with urllib.request.urlopen(request, timeout=60) as r:
            path.write_bytes(r.read())
        time.sleep(75)
    ok = hashlib.sha256(path.read_bytes()).hexdigest() == source["sha256"]
    print(source["id"], source["license"], len(source.get("crops", [])) or source.get("grid", {}).get("labels") and "grid", "hash ok" if ok else "HASH DIFFERS")
shutil.copy(sys.argv[1], out / "labels.json")
