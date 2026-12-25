"""Shrink the pictures from tools/shoot-wins.mjs for the win gallery."""
from pathlib import Path

from PIL import Image

to = Path("public/wins")
to.mkdir(exist_ok=True)
for path in Path("runs/wins").glob("*.png"):
    Image.open(path).convert("RGB").resize((300, 400), Image.LANCZOS).save(to / f"{path.stem}.webp", quality=80, method=6)
