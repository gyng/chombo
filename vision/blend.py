"""Average several trained readers into one, which often keeps the strengths of each.

    python vision/blend.py runs/reader-flowers-1.pt runs/reader-flowers-2.pt runs/reader-flowers.pt     # the last is written
"""
import sys

import torch

*sources, out = sys.argv[1:]
readers = [torch.load(file, map_location="cpu") for file in sources]
torch.save({key: sum(r[key] for r in readers) / len(readers) if value.is_floating_point() else value
            for key, value in readers[-1].items()}, out)
