#!/bin/sh
# Train both models, test them on real photos and export them. Safe to stop and run again.
P="${PYTHON:-.venv/Scripts/python} -W ignore"
$P vision/train_finder.py 12 >>runs/finder.log 2>&1 &&
$P vision/train_reader.py 10 >>runs/reader.log 2>&1 &&
$P vision/evaluate.py >runs/evaluation.txt 2>&1 &&
$P vision/export.py >runs/export.log 2>&1
status=$?
tail -n 3 runs/finder.log runs/reader.log
cat runs/evaluation.txt runs/export.log
exit $status
