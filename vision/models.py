"""The two networks. The finder locates tile corners; the reader names a straightened tile."""

import math

import timm
import torch
import torch.nn.functional as F
from torch import nn

LABELS = [f"{r}{s}" for s in "mps" for r in range(1, 10)] + [f"{r}z" for r in range(1, 8)] + [
    "0m", "0p", "0s"]
# Everything riichi uses comes first. Then plum, orchid, chrysanthemum, bamboo, spring to winter,
# cat, mouse, rooster, centipede and joker.
RIICHI = len(LABELS)
LABELS += [f"f{i}" for i in range(1, 9)] + [f"a{i}" for i in range(1, 5)] + ["jk"]
NOT_A_TILE = len(LABELS)
BACKBONE = "mobilenetv4_conv_small.e2400_r224_in1k"
STRIDE = 4
# Corner offsets are predicted in units of this many pixels, to keep them near 1.
OFFSET = 32
CROP = 96
# A crop reaches this far past the tile's edges, as a fraction of its size.
MARGIN = 0.12


def normalize(x):
    """RGB in 0-1 to what the pretrained backbone expects."""
    mean = x.new_tensor([.485, .456, .406]).view(1, 3, 1, 1)
    std = x.new_tensor([.229, .224, .225]).view(1, 3, 1, 1)
    return (x - mean) / std


def block(a, b):
    return nn.Sequential(nn.Conv2d(a, a, 3, padding=1, groups=a, bias=False), nn.BatchNorm2d(a), nn.ReLU(),
                         nn.Conv2d(a, b, 1, bias=False), nn.BatchNorm2d(b), nn.ReLU())


class Finder(nn.Module):
    """Outputs nine channels at a quarter of the input size: a center score, then four corners."""

    def __init__(self, pretrained=True, width=96):
        super().__init__()
        self.body = timm.create_model(BACKBONE, pretrained=pretrained, features_only=True, out_indices=(1, 2, 3, 4))
        channels = self.body.feature_info.channels()
        self.lateral = nn.ModuleList(nn.Conv2d(c, width, 1) for c in channels)
        self.smooth = nn.ModuleList(block(width, width) for _ in channels)
        self.head = nn.Sequential(block(width, width), block(width, width))
        self.score = nn.Conv2d(width, 1, 1)
        self.corners = nn.Conv2d(width, 8, 1)
        nn.init.constant_(self.score.bias, -4.6)

    def forward(self, x):
        features = [l(f) for l, f in zip(self.lateral, self.body(normalize(x)))]
        y = self.smooth[-1](features[-1])
        for i in range(len(features) - 2, -1, -1):
            y = self.smooth[i](features[i] + F.interpolate(y, scale_factor=2.0, mode="nearest"))
        y = self.head(y)
        return torch.cat([self.score(y), self.corners(y)], 1)


class Reader(nn.Module):
    def __init__(self, pretrained=True):
        super().__init__()
        self.body = timm.create_model(BACKBONE, pretrained=pretrained, num_classes=len(LABELS) + 1, drop_rate=.2)

    def forward(self, x):
        return self.body(normalize(x))

    def learn_from(self, weights):
        """Start from a reader that only knew the riichi tiles."""
        size = NOT_A_TILE + 1
        for key, value in weights.items():
            if value.ndim and value.shape[0] == RIICHI + 1 and key.startswith("body.classifier"):
                # The new tiles used to be "not a tile", so begin there.
                rest = value[RIICHI:].expand(size - RIICHI, *value.shape[1:])
                if value.ndim == 1:
                    # Together they should be as likely as the one was.
                    rest = rest - math.log(size - RIICHI)
                weights[key] = torch.cat([value[:RIICHI], rest])
        self.load_state_dict(weights)
