"""Single-GPU supervised selector. Each target is one next token after the chat template."""
import copy
import json
import random
import sys
from pathlib import Path

import torch
import torch.nn.functional as F
from peft import LoraConfig, PeftModel, get_peft_model, get_peft_model_state_dict, set_peft_model_state_dict
from transformers import AutoModelForCausalLM, AutoTokenizer

assert torch.cuda.device_count() == 1
torch.manual_seed(17)
rng = random.Random(17)
data = json.loads(Path(sys.argv[1]).read_text())
keys = data['keys']
tok = AutoTokenizer.from_pretrained('model', padding_side='left')
token = [tok.encode(k, add_special_tokens=False) for k in keys]
assert all(len(k) == 1 for k in token)
labels = [k[0] for k in token]

def batch(rows):
    texts = [tok.apply_chat_template(
        [{'role': 'system', 'content': data['system']}, {'role': 'user', 'content': q}],
        tokenize=False, enable_thinking=False, add_generation_prompt=True) for q, _ in rows]
    inputs = tok(texts, add_special_tokens=False, padding=True, pad_to_multiple_of=8, return_tensors='pt')
    assert inputs.input_ids.shape[1] < 1500
    # All prompts end at the assistant boundary. No answer tokens enter the prompt.
    return inputs.to('cuda'), torch.tensor([labels[keys.index(y[0])] for _, y in rows], device='cuda')

def base():
    net = AutoModelForCausalLM.from_pretrained('model', dtype=torch.bfloat16, device_map={'': 0})
    net.config.use_cache = False
    return net

def scores(net, x):
    return net(**x, logits_to_keep=1).logits[:, -1, :].float()

@torch.no_grad()
def measure(net, rows):
    net.eval()
    pred = []
    for start in range(0, len(rows), 16):
        logits = scores(net, batch(rows[start:start+16])[0])[:, labels]
        pred.extend(keys[i] for i in logits.argmax(1).tolist())
    return {'correct': sum(p in y for p, (_, y) in zip(pred, rows)), 'total': len(rows), 'labels': pred}

net = base()
report = {'gpu': torch.cuda.get_device_name(0), 'train': len(data['train']),
          'base': measure(net, data['test']), 'epochs': []}
print('Base', report['base']['correct'], '/', len(data['test']))
cfg = LoraConfig(task_type='CAUSAL_LM', r=8, lora_alpha=16, target_modules=['q_proj', 'v_proj'])
net = get_peft_model(net, cfg)
net.print_trainable_parameters()
params = [p for p in net.parameters() if p.requires_grad]
opt = torch.optim.AdamW(params, lr=0.00015)
best = -1
for epoch in range(1, 5):
    rng.shuffle(data['train'])
    losses = []
    net.train()
    for start in range(0, len(data['train']), 16):
        x, y = batch(data['train'][start:start+16])
        opt.zero_grad(set_to_none=True)
        # Full vocabulary CE for one letter. Restrict to the menu at inference only.
        loss = F.cross_entropy(scores(net, x), y)
        loss.backward()
        torch.nn.utils.clip_grad_norm_(params, 1, error_if_nonfinite=True)
        opt.step()
        losses.append(loss.item())
    val = measure(net, data['dev'])
    result = dict(epoch=epoch, steps=len(losses), loss=round(sum(losses)/len(losses), 5),
                  development=val['correct'], total=val['total'])
    report['epochs'].append(result)
    print(result)
    if val['correct'] > best:
        best = val['correct']
        report['epoch'] = epoch
        weights = copy.deepcopy(get_peft_model_state_dict(net))
    if best == val['total'] or epoch - report['epoch'] >= 2:
        break
set_peft_model_state_dict(net, weights)
net.save_pretrained('adapter', save_embedding_layers=False)
report['tuned'] = measure(net, data['test'])
del net, opt, params, weights
reloaded = PeftModel.from_pretrained(base(), 'adapter')
assert measure(reloaded, data['test']) == report['tuned']
report.update(reloaded=True, peak_gib=round(torch.cuda.max_memory_allocated()/2**30, 2))
print('Selected', report['epoch'], 'held out', report['tuned']['correct'], '/', len(data['test']))
Path('metrics.json').write_text(json.dumps(report, indent=2))
