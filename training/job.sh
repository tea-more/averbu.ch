#!/usr/bin/env bash
# One Slurm step. Everything temporary is confined to the job's local storage.
set -euo pipefail
umask 077
repo=$PWD
work=$(mktemp -d /tmp/run.XXXXXX)
trap 'rm -rf -- "$work"' EXIT
echo "Job $SLURM_JOB_ID $1 $SLURMD_NODENAME $work"
cd "$work"
export HOME="$PWD" UV_CACHE_DIR="$PWD/cache" XDG_CACHE_HOME="$PWD/cache"
export TMPDIR="$PWD/tmp" HF_HOME="$PWD/cache/hf" HF_HUB_OFFLINE=1 OMP_NUM_THREADS=2
export CUDA_CACHE_PATH="$PWD/cache/cuda" TRITON_CACHE_DIR="$PWD/cache/triton"
export TOKENIZERS_PARALLELISM=false
mkdir tmp
case "$1" in
prepare)
  uv --no-config venv --python /usr/bin/python3.12 v
  uv --no-config pip install --python v/bin/python --only-binary :all: -r "$repo/requirements.txt"
  uv --no-config pip freeze --python v/bin/python > "$repo/versions.txt"
  mkdir model
  rev=c1899de289a04d12100db370d81485cdf75e47ca
  for f in config.json generation_config.json tokenizer.json tokenizer_config.json model.safetensors; do
    curl -qfsSL --retry 2 --max-time 300 "https://huggingface.co/Qwen/Qwen3-0.6B/resolve/$rev/$f" -o "model/$f"
  done
  echo "f47f71177f32bcd101b7573ec9171e6a57f4f4d31148d38e382306f42996874b  model/model.safetensors" | sha256sum -c
  tar cf "$repo/bundle.tar" model v
  ;;
fit)
  tar xf "$repo/bundle.tar"
  v/bin/python -Bu "$repo/train.py" "$repo/dataset.json"
  cp -r adapter metrics.json "$repo/"
  ;;
export)
  tar xf "$repo/bundle.tar"
  cp -r "$repo/adapter" .
  bash "$repo/convert.sh"
  cp adapter.gguf "$repo/"
  ;;
*) exit 2 ;;
esac
