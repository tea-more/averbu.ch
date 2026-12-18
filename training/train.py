"""Single-GPU Qwen3 supervised fine-tuning. Only answer text and EOS earn loss."""
import copy
import json
import math
import random
import sys
from pathlib import Path

import torch
from peft import LoraConfig, PeftModel, get_peft_model, get_peft_model_state_dict, set_peft_model_state_dict
from transformers import AutoModelForCausalLM, AutoTokenizer

assert torch.cuda.device_count() == 1
torch.manual_seed(17)
rng = random.Random(17)
tok = AutoTokenizer.from_pretrained('model')
data = json.loads(Path(sys.argv[1]).read_text())
BATCH, EPOCHS, LR = 12, 4, 0.00015


def encode(row):
    prompt = tok.apply_chat_template(row['messages'], tokenize=True, add_generation_prompt=True,
                                     enable_thinking=False)
    reply = tok.encode(row['answer'], add_special_tokens=False) + [tok.eos_token_id]
    assert 2 <= len(reply) <= 176 and len(prompt) + len(reply) <= 1024
    return prompt + reply, [-100] * len(prompt) + reply


def batches(rows):
    for i in range(0, len(rows), BATCH):
        group = rows[i:i+BATCH]
        size = (max(len(x) for x, _ in group) + 7) // 8 * 8
        x = torch.full((len(group), size), tok.pad_token_id, dtype=torch.long)
        y = torch.full_like(x, -100)
        for j, (tokens, labels) in enumerate(group):
            x[j, :len(tokens)] = torch.tensor(tokens)
            y[j, :len(labels)] = torch.tensor(labels)
        # CausalLM shifts the labels one position internally. Padding is on the
        # right, outside the causal history of every supervised position.
        yield x.cuda(), y.cuda(), int(y.ne(-100).sum())


def base():
    model = AutoModelForCausalLM.from_pretrained('model', dtype=torch.bfloat16, device_map={'': 0})
    model.config.use_cache = False
    return model


@torch.no_grad()
def measure(model):
    model.eval()
    total = count = 0
    for x, y, n in batches(dev):
        total += model(input_ids=x, labels=y).loss.item() * n
        count += n
    assert math.isfinite(total)
    return round(total / count, 5)


train, dev = ([encode(row) for row in data[key]] for key in ('train', 'dev'))
net = base()
report = dict(gpu=torch.cuda.get_device_name(0), train=len(train), dev=len(dev),
              answer_tokens=sum(sum(t != -100 for t in y) for _, y in train),
              base_dev_nll=measure(net), epochs=[])
print(report)
net = get_peft_model(net, LoraConfig(task_type='CAUSAL_LM', r=16, lora_alpha=32,
                                    target_modules=['q_proj', 'v_proj']))
net.print_trainable_parameters()
params = [p for p in net.parameters() if p.requires_grad]
opt = torch.optim.AdamW(params, lr=LR, weight_decay=0.01, fused=True)
steps = EPOCHS * math.ceil(len(train) / BATCH)
warmup = max(1, round(0.06 * steps))
step, best = 0, float('inf')
for epoch in range(1, EPOCHS + 1):
    rng.shuffle(train)
    net.train()
    total = count = 0
    for x, y, n in batches(train):
        step += 1
        phase = max(0, step - warmup) / (steps - warmup)
        opt.param_groups[0]['lr'] = LR * min(1., step / warmup) * (0.55 + 0.45 * math.cos(math.pi * phase))
        opt.zero_grad(set_to_none=True)
        loss = net(input_ids=x, labels=y).loss
        loss.backward()
        torch.nn.utils.clip_grad_norm_(params, 1, error_if_nonfinite=True)
        opt.step()
        total += loss.item() * n
        count += n
    val = measure(net)
    report['epochs'].append(dict(epoch=epoch, step=step, train_nll=round(total/count, 5), dev_nll=val))
    print(report['epochs'][-1])
    if val < best:
        best = val
        report['epoch'] = epoch
        weights = copy.deepcopy(get_peft_model_state_dict(net))
    elif epoch - report['epoch'] >= 2:
        break

set_peft_model_state_dict(net, weights)
net.save_pretrained('adapter', save_embedding_layers=False)
del net, opt, params, weights
reloaded = PeftModel.from_pretrained(base(), 'adapter')
report.update(reload_dev_nll=measure(reloaded), peak_gib=round(torch.cuda.max_memory_allocated()/2**30, 2))
assert abs(report['reload_dev_nll'] - best) < 0.002
print('Selected epoch', report['epoch'], 'reloaded dev loss', report['reload_dev_nll'])
Path('metrics.json').write_text(json.dumps(report, indent=2))
