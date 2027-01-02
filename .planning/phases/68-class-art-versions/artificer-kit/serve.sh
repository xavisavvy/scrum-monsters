#!/bin/bash
# bash serve.sh <art dir>: our own ComfyUI on 127.0.0.1:8190. Reads the shared models, writes only in <art dir>.
# <art dir> is an absolute path outside the repo, holding tools/ (these files) and input/. Stop it when done: it holds the graphics memory.
set -e
A="$1"; [ -d "$A/tools" ] || { echo "no $A/tools"; exit 1; }
mkdir -p "$A"/{base,input,output,temp,user,final}
cd "/f/ComfyUI/resources/ComfyUI" && PYTHONDONTWRITEBYTECODE=1 exec "/f/ComfyUI Files/.venv/Scripts/python.exe" main.py --port 8190 \
  --base-directory "$A/base" --extra-model-paths-config "$A/tools/models.yaml" \
  --input-directory "$A/input" --output-directory "$A/output" --temp-directory "$A/temp" --user-directory "$A/user" \
  --database-url "sqlite:///:memory:" --disable-all-custom-nodes --disable-api-nodes --disable-assets-autoscan
