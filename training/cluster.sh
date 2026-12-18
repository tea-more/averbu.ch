#!/usr/bin/env bash
# Invoked by ask with an absolute, private run directory.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
out=${1:?Missing run directory}
host=${ASK_SSH_HOST:?Set ASK_SSH_HOST to a configured SSH alias}
profile=${ASK_SLURM_PROFILE:-}
[[ "$host" =~ ^[[:alnum:]][[:alnum:]._@-]*$ ]] || exit 2
[[ "$profile" =~ ^[[:alnum:]_-]*$ ]] || exit 2
[[ "$out" = /* && -f "$out/dataset.json" ]] || exit 2

remote() {
  ssh -o BatchMode=yes -o ConnectTimeout=12 -o StrictHostKeyChecking=yes \
    -o UpdateHostKeys=no -o ForwardAgent=no -o ClearAllForwardings=yes \
    -o ServerAliveInterval=30 "$host" "$@"
}

# Use a basename here so a remote home path never needs shell interpolation.
run=$(remote 'umask 077; cd "$HOME" && mktemp -d run.XXXXXX')
[[ "$run" =~ ^run\.[a-zA-Z0-9]{6}$ ]] || exit 1
cleanup() {
  if remote "cd \"\$HOME\" && rm -rf -- '$run' && test ! -e '$run'"; then
    echo "Removed $run" | tee -a "$out/remote.txt"
  else
    echo "Check remote cleanup for $run" >&2
    exit 1
  fi
}
trap cleanup EXIT
echo "$run" >> "$out/remote.txt"

# Only send these scripts and the generated menu, questions and target letters.
export COPYFILE_DISABLE=1
tar cf - job.sh train.py convert.sh requirements.txt -C "$out" dataset.json |
  remote "cd \"\$HOME/$run\" && umask 077 && tar xf -"

select_profile=''
if [[ -n "$profile" ]]; then select_profile="slurm-select '$profile';"; fi
step() {
  remote "set -e; umask 077; cd \"\$HOME/$run\"; $select_profile
    srun --immediate=180 -J run -p gpu --ntasks=1 --cpus-per-task=2 --mem=16G \
      --time=00:12:00 --gres=$2 bash job.sh '$1'" 2>&1 | tee -a "$out/log.txt"
}
step prepare none
step fit gpu:1
remote "cd \"\$HOME/$run\" && tar cf - adapter metrics.json versions.txt" | tar xf - -C "$out"
step export none
remote "cd \"\$HOME/$run\" && tar cf - adapter.gguf" | tar xf - -C "$out"
hash=$(awk '/^[a-f0-9]+  adapter.gguf$/{print $1}' "$out/log.txt" | tail -1)
(cd "$out" && echo "$hash  adapter.gguf" | shasum -a 256 -c -)
jobs=$(awk '/^Job [0-9]+ / {print $2}' "$out/log.txt" | paste -sd, -)
remote "$select_profile sacct -X -j '$jobs' --format=JobID,JobName,State,Elapsed,AllocTRES%65" > "$out/accounting.txt"
cat "$out/accounting.txt"
