#!/usr/bin/env bash
# Run from private CPU scratch containing v/, model/ and the saved PEFT adapter/.
set -euo pipefail
umask 077
export HOME="$PWD" HF_HUB_OFFLINE=1 CUDA_VISIBLE_DEVICES='' OMP_NUM_THREADS=1
tools=$(mktemp -d ./convert.XXXXXX)
trap 'rm -r -- "$tools"' EXIT

# Official llama.cpp b7300. Its bundled gguf-py works with the training environment.
rev=2960eb2975da26f0d0b1e30cb6e09f25fe3dac0e
digest=49f16f4f8d967d88743c99c950b4277eb8698a6a3dfbf15aaa06ae02fa44e971
curl -qfsSL --retry 2 --max-time 120 "https://codeload.github.com/ggml-org/llama.cpp/tar.gz/$rev" -o "$tools/src.tgz"
echo "$digest  $tools/src.tgz" | sha256sum -c
tar -xzf "$tools/src.tgz" -C "$tools" --strip-components=1 \
    "llama.cpp-$rev"/{convert_lora_to_gguf.py,convert_hf_to_gguf.py,gguf-py}
v/bin/python -B "$tools/convert_lora_to_gguf.py" --base model --no-lazy \
    --outtype f16 --outfile "$tools/adapter.gguf" adapter

# Refuse missing projections, incorrect scaling or nonfinite exported weights.
PYTHONPATH="$tools/gguf-py" v/bin/python -B - "$tools/adapter.gguf" <<'PY'
import json, sys
from pathlib import Path
import gguf
import numpy as np

data = gguf.GGUFReader(sys.argv[1])
config = json.loads(Path('adapter/adapter_config.json').read_text())
layers = json.loads(Path('model/config.json').read_text())['num_hidden_layers']
expected = {f'blk.{i}.attn_{proj}.weight.lora_{side}'
            for i in range(layers) for proj in 'qv' for side in 'ab'}
assert data.get_field('general.architecture').contents() == 'qwen3'
assert data.get_field('adapter.type').contents() == 'lora'
assert data.get_field('adapter.lora.alpha').contents() == config['lora_alpha']
assert {t.name for t in data.tensors} == expected
assert all(np.isfinite(t.data).all() for t in data.tensors)
print(f'Validated {len(expected)} GGUF tensors')
PY
mv "$tools/adapter.gguf" adapter.gguf
sha256sum adapter.gguf
