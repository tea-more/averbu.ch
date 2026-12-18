# Generative Qwen3 assistant

The model generates each answer in the browser. The retrieval code in `src/ask/context.js` scores public notes by word overlap, weights rarer words more and considers named projects. It can supply up to three passages and the preceding question. The model does not receive earlier assistant text as evidence. Only the model writes replies. If local inference fails, the visitor sees a status message.

## Private inputs

Use Node 22.15 or later. Keep these UTF-8 JSON files in a private directory outside Git, the Vite root and any directory served by a web server. Review all text before a run. Anything in model weights or the public notes may be extracted.

* `profile.json` contains an ordered `ids` array, a map of short public `answers` used as evidence, a `keys` search string per ID and an `aliases` map of optional arrays of search phrases. The IDs `unknown` and `redirect` have no public passages.
* `bio.json` maps each ID to a list of distinct `[question, answer]` pairs. Give each topic at least three pairs. Include varied recommendations, unsupported claims and polite refusals.
* Each article has its own file named after the project slug, such as `popcorn.json`. Each entry in the array needs a unique section ID, a line range, a title, keywords, factual notes and at least three pairs in `qa`. Include an `overview` entry. Optional `brief` text supplies a more concise version of `facts` for retrieval. Add new slugs to the project groups in `build.mjs` and the names in `context.js`.
* Optional `passages.json` maps existing IDs to shorter reviewed `facts` and extra search `terms` for the browser. The training examples retain their own evidence. A retrieval-only change can reuse a verified adapter. Keep the optional private exclusion pattern in `restricted.pattern` outside Git.
* Optional `extra.json`, `synthesis.json` and `depth1.json` through `depth3.json` each hold an array of supervised examples. Use `questions` for one or two consecutive user questions, `answer` for the ideal last response and `ids` for evidence IDs such as `tilde` or `nitrobrew/reconstruction`. An empty list means no supporting facts.
* `holdout.json` and optional `final.json` are independent evaluation sets. Each case contains an array of `questions` and a human grading criterion in `check`. Additional tab-separated files may follow the output path, each with a topic and a question per row. The builder excludes exact normalized question matches. Review semantic overlap separately.

## Build and fit

From this directory with private absolute paths in `INPUT` and `RUNS`, use the following commands.

```sh
umask 077
run=$(node build.mjs "$INPUT" "$RUNS")
```

Inspect `dataset.json`, `retrieval.tsv` and `knowledge.json` under that run. The first is training and validation text. The second flags examples whose annotated sources were missing from retrieval. Short or ambiguous examples can still have valid alternative sources. The last is the only data file copied to the application. The builder checks common accidental disclosures and malformed records. It cannot determine whether a fact is true or public.

When approved, set `ASK_SSH_HOST` to a configured SSH alias and optionally `ASK_SLURM_PROFILE` to a Slurm profile. The host needs uv, Python 3.12, curl, tar, Slurm and a GPU partition named gpu. The remote machine must be able to download the locked dependencies and pinned base model and converter.

```sh
bash cluster.sh "$run"
cat "$run/metrics.json" "$run/remote.txt" "$run/accounting.txt"
```

The cluster script transfers four recipe files and the generated dataset. Setup and GGUF conversion are CPU jobs. The fit uses one GPU. The training script starts from Qwen3-0.6B, with thinking disabled and rank-16 LoRA on query and value projections. The loss covers each answer and end-of-turn token. It excludes prompt and padding tokens. Selection uses mean validation loss per answer token across at most four epochs. This measures performance with curated evidence, not end-to-end factual correctness. The trainer reloads the selected adapter, then the converter verifies all tensors. The driver checks the transferred checksum. Keep the local run folder for comparison. If SSH drops, verify removal of the specific run recorded in `remote.txt` and check the job IDs in `log.txt`.

## Verify the release

Copy the new pair into a review build only after checking the run.

```sh
cp "$run/adapter.gguf" "$run/knowledge.json" ../src/ask/
cd ..
npm test && npm run build
npm run preview
```

Test a fresh browser chat using the exported GGUF. Check a current job question, a follow-up, all articles, at least one comparison, a wrong assumption, privacy, unrelated requests and stop/retry behavior. Compare generated answers against the source text, including benchmark conditions and units. Review before publication. The public site never needs the private input directory, dataset, test questions, machine paths or Slurm logs.
