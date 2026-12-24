#!/bin/sh
# Render scenes 0 to TOTAL with JOBS copies of Blender: vision/render_all.sh 4000 3
# Blender's memory grows as it goes, so each copy is replaced every 250 scenes.
BLENDER="${BLENDER:-/c/Program Files/Blender Foundation/Blender 5.1/blender.exe}"
export BLENDER
seq 0 250 $(($1 - 1)) | xargs -P "$2" -I{} sh -c \
  '"$BLENDER" -b -P vision/scenes.py -- data/sets data/scenes {} 250 >data/render-{}.log 2>&1'
ls data/scenes/*.json | wc -l
