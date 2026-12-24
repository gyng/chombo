#!/bin/sh
# Teach the reader flowers, animals and jokers, from drawing them to exporting it. Safe to stop and run again.
P="${PYTHON:-.venv/Scripts/python} -W ignore"
export PYTHONUTF8=1
export BLENDER="${BLENDER:-/c/Program Files/Blender Foundation/Blender 5.1/blender.exe}"
$P vision/make_bonus.py sets data/sets-bonus 5000 240 || exit 1
$P vision/make_bonus.py sets data/sets-bonus-val 9000 24 || exit 1
$P vision/make_bonus.py flat data/bonus-flat 20000 2400 || exit 1
seq 10000 100 10599 | xargs -P 2 -I{} sh -c \
  '"$BLENDER" -b -P vision/scenes.py -- data/sets-bonus data/scenes-bonus {} 100 >data/render-bonus-{}.log 2>&1'
"$BLENDER" -b -P vision/scenes.py -- data/sets-bonus-val data/scenes-bonus-val 20000 60 >data/render-bonus-val.log 2>&1
echo "$(ls data/scenes-bonus/*.json | wc -l) scenes"
$P vision/train_reader.py 6 >>runs/reader-bonus.log 2>&1 || { tail -5 runs/reader-bonus.log; exit 1; }
tail -6 runs/reader-bonus.log
$P vision/evaluate.py && $P vision/evaluate_bonus.py
