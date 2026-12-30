"""Save the trained models for the browser.

    python vision/export.py             # all of them
    python vision/export.py flowers     # only the one that knows flowers
"""
import sys
from pathlib import Path

import numpy as np
import onnx
import onnxruntime
import torch

from models import CROP, Finder, Reader



def halve(path):
    """Store the weights as 16-bit numbers. The browser widens them again as it opens the file, so only the download changes."""
    model = onnx.load(path)
    for weights in list(model.graph.initializer):
        values = onnx.numpy_helper.to_array(weights)
        if values.dtype != np.float32 or values.size < 64:
            continue
        model.graph.initializer.remove(weights)
        model.graph.initializer.append(onnx.numpy_helper.from_array(values.astype(np.float16), f"{weights.name}_16"))
        model.graph.node.insert(0, onnx.helper.make_node("Cast", [f"{weights.name}_16"], [weights.name], to=onnx.TensorProto.FLOAT))
    onnx.checker.check_model(model)
    onnx.save(model, path)


ROOT = Path(__file__).resolve().parent.parent
out = ROOT / "public/models"
out.mkdir(parents=True, exist_ok=True)
for name, weights, model, shape, axes, result in (
    ("finder", "finder", Finder(False), (1, 3, 768, 1024), {"image": {2: "height", 3: "width"}, "tiles": {2: "h", 3: "w"}}, "tiles"),
    # The tiles of a hand, from before the reader learned flowers, which cost it some of its skill at these.
    ("reader", "reader-2", Reader(False), (2, 3, CROP, CROP), {"image": {0: "count"}, "classes": {0: "count"}}, "classes"),
    ("flowers", "reader-flowers", Reader(False), (2, 3, CROP, CROP), {"image": {0: "count"}, "classes": {0: "count"}}, "classes"),
):
    if sys.argv[1:] and name not in sys.argv[1:]:
        continue
    saved = torch.load(ROOT / f"runs/{weights}.pt", map_location="cpu")
    model.load_state_dict(saved) if name == "finder" else model.learn_from(saved)
    model.eval()
    x = torch.rand(shape)
    path = out / f"{name}.onnx"
    torch.onnx.export(model, x, path, input_names=["image"], output_names=[result], dynamic_axes=axes, opset_version=17, dynamo=False)
    halve(path)
    # Another shape, to prove the size really is free.
    y = torch.rand((1, 3, 1024, 640) if name == "finder" else (5, 3, CROP, CROP))
    ours = onnxruntime.InferenceSession(str(path)).run(None, {"image": y.numpy()})[0]
    with torch.no_grad():
        gap = np.abs(ours - model(y).numpy()).max()
    print(name, f"{path.stat().st_size / 1e6:.1f} MB, largest difference from PyTorch {gap:.1e}")
