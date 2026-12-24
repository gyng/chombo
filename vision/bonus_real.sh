#!/bin/sh
# Teach the reader flowers from remixed photos. Safe to stop and run again. Arguments: how many passes, and what to start from.
P="${PYTHON:-.venv/Scripts/python} -W ignore"
export PYTHONUTF8=1 HF_HUB_DISABLE_PROGRESS_BARS=1
$P vision/make_bonus.py real data/bonus-real 40000 3600 || exit 1
$P vision/train_reader.py "${1:-2}" "${2:-runs/reader-2.pt}" >>runs/reader-bonus.log 2>&1 || { tail -5 runs/reader-bonus.log; exit 1; }
tail -3 runs/reader-bonus.log
$P vision/evaluate.py | tail -2
$P vision/evaluate_bonus.py
