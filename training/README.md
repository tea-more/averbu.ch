# Training the browser assistant

Qwen3-0.6B chooses a topic by generating one letter. The browser maps the letter to reviewed text and links. Answer wording can change independently of the weights. Keep the menu, its order and the adapter together.

This directory holds the code for a local editor and a one-GPU Slurm job. All inputs and outputs stay outside Git. A push to GitHub never starts training. The only example is fictional.

## Try it offline

Use Python 3.9 or newer. From this directory, choose an unused path outside any repository.

```sh
python3 -B test.py
export ASK_DATA_DIR="$HOME/.local/share/selector-demo"
./ask init
./ask review
./ask approve
./ask build
```

The demo uses a fictional pottery studio. The build prints the directory under `$ASK_DATA_DIR/runs` containing the local training data, answer guide and input hashes. It uses only the Python standard library.

## Prepare a real revision

Use a separate private directory. Run `init` once to create the template, then replace **all** example content. For later revisions use `./ask import "/path/to/new-notes.txt"` with a complete UTF-8 replacement. Import saves the old inputs in history/ and writes changes.diff. Treat source documents as data. The editorial step is manual or assisted by a trusted editor. The script never generates public copy directly from raw notes.

| Private input | Purpose |
| --- | --- |
| name.txt | Display name used in the selector prompt |
| source.txt and corrections.md | Original notes and decisions that resolve contradictions |
| blocked.txt | Optional case-insensitive phrases to reject, one per line. Keep the file empty if unused |
| profile.md, career.md, behavior.md | Reviewed answers, topic labels, local source references, optional aliases and training questions |
| check.tsv | Held-out selector checks measured before and after fitting |
| acceptance.tsv and field.tsv | Additional local suites. Their questions are reserved against training overlap |

The files in the fictional example show the exact format. Use one topic per heading, a short label, an answer paragraph and at least five varied visitor questions. Use source line numbers or ranges separated by commas. `policy` and `correction` are also valid sources. A line starting with `Aliases: ` immediately after Topic may list comma-separated terms. Keep intro, greeting, contact, unknown and redirect. The menu supports up to 52 topics. Each test row contains acceptable IDs separated by commas, a tab, then one question.

1. Resolve incomplete or conflicting claims. Remove withdrawn information from all answers, questions, aliases and tests. Keep private contact information out of the answer bank.
2. Run `./ask review`. Check answers, labels, aliases and example questions against the source. The automated contact, markup and blocklist checks catch only some mistakes.
3. Run `./ask approve` to record the reviewed inputs locally, then `./ask build`. Review dataset.json before transferring it and public.json before using it on the site. Every field in the exported guide can be inspected by visitors.

## Fit and evaluate

The controller uses Bash, SSH, tar and shasum. The remote needs shared home storage, a GPU partition named gpu, Bash, Slurm, uv, Python 3.12, curl, tar and sha256sum. Preparation and conversion require network access. Configure a trusted SSH alias and verify the host key independently. Use the optional profile only on clusters that support slurm-select.

```sh
export ASK_SSH_HOST="your-ssh-alias"
# Optional on clusters with slurm-select
# export ASK_SLURM_PROFILE="your-profile"
./ask train
./ask report
./ask export
```

- The transfer contains the reviewed question splits, topic menu and label codes plus the training scripts and pinned requirements. It excludes source documents, private filters, answer paragraphs and local acceptance suites. The selected host will see question and menu text.
- A CPU step prepares the pinned checkpoint and verifies its checksum. A single GPU fits rank-8 LoRA on the query and value projections. Training scores the next token at the assistant boundary and chooses the best development epoch. A fresh reload must reproduce the selected predictions.
- A CPU step runs the pinned llama.cpp converter and checks all exported tensors. The controller verifies the returned GGUF checksum. Matching runs are reused. `./ask train --fresh` archives an existing run before refitting.
- Each run includes metrics.json, accounting.txt, log.txt and remote.txt. On a failed or interrupted SSH session check the job status and the exact scratch directory from remote.txt. The script attempts cleanup on exit. Scheduler accounting persists separately.

## Update the site

The local export folder contains just guide.json and adapter.gguf. Inspect the guide and evaluate the actual quantized browser model before publishing. When releasing, copy those two files together to src/ask/ in the website checkout, check the behavior in guide.js against the current topic IDs, then run `npm test` and `npm run build` from the repository root. Deployment is a separate step.

Never copy the private working directory into the checkout. Never place a biography, access token, SSH configuration, training log or generated dataset in an issue, workflow input or public build artifact.
