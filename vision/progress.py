"""Lets training run gently in the background, and pick up where it left off."""
import ctypes
import os
import sys
from pathlib import Path

import torch

ROOT = Path(__file__).resolve().parent.parent


def be_gentle():
    """Give way to whatever else the computer is doing."""
    torch.set_num_threads(2)
    if sys.platform == "win32":
        kernel = ctypes.windll.kernel32
        kernel.GetCurrentProcess.restype = ctypes.c_void_p
        below_normal = 0x4000
        kernel.SetPriorityClass(ctypes.c_void_p(kernel.GetCurrentProcess()), below_normal)
    else:
        os.nice(10)


class Memory(ctypes.Structure):
    _fields_ = [("size", ctypes.c_uint32), ("load", ctypes.c_uint32)] + [
        (name, ctypes.c_uint64) for name in ("ram", "ram_free", "total", "free", "v", "v_free", "x")]


def memory_free():
    """How much more memory programs can ask for, in GB. When it runs out, any of them may crash."""
    if sys.platform != "win32":
        return float("inf")
    state = Memory(size=ctypes.sizeof(Memory))
    ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(state))
    return state.free / 1e9


def replace(value, path):
    """Never leave half a file behind if stopped while saving."""
    torch.save(value, f"{path}.part")
    os.replace(f"{path}.part", path)


class Progress:
    """Saves everything needed to continue. A run with different settings starts afresh."""

    def __init__(self, name, settings, **parts):
        self.file, self.weights = ROOT / f"runs/{name}.ckpt", ROOT / f"runs/{name}.pt"
        self.settings, self.parts, self.done = settings, parts, 0
        self.file.parent.mkdir(exist_ok=True)
        if self.file.exists():
            saved = torch.load(self.file, map_location="cpu")
            if saved["settings"] == settings:
                for key, part in parts.items():
                    part.load_state_dict(saved[key])
                self.done = saved["done"]
                print(f"continuing from {self.done}", flush=True)

    def save(self, done):
        replace({"settings": self.settings, "done": done, **{k: p.state_dict() for k, p in self.parts.items()}}, self.file)
        replace(self.parts["model"].state_dict(), self.weights)
