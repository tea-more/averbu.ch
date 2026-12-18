// llama.cpp, the engine Ollama started from, compiled to WebAssembly and WebGPU by wllama.
// Imported in parallel with the artwork on supported browsers.
import { Wllama, DOWNLOAD_CONFIG } from '@wllama/wllama';
import wasm from '@wllama/wllama/esm/wasm/wllama.wasm?url';
import compat from '@wllama/wllama-compat/wasm/wllama.wasm?url';
import { model, context } from './config.js';
import { isIOS } from './device.js';

import adapterURL from './adapter.gguf?url';
import guide from './guide.json' with { type: 'json' };
import { answer } from './guide.js';

// Note the progress of a download every 8 MB instead of every 256, so a visitor
// who leaves part-way picks up close to where they stopped.
Object.assign(DOWNLOAD_CONFIG, { partSize: 8 << 20, savePrefixEvery: 8 << 20 });

const wllama = new Wllama({ default: wasm }, {
  suppressNativeLog: true,
  logger: { ...console, debug() {}, log() {} },
});
// Browsers needing the compatibility build should not depend on a second CDN.
wllama.setCompat({ wasm: compat });
const files = wllama.modelManager;
const ours = file => file.url === model.url;

export const saved = async () => (await files.getModels()).some(ours);

// Only one tab downloads. Any other waits, then finds the file already saved.
const alone = (signal, task) => navigator.locks ? navigator.locks.request('ask-model', { signal }, task) : task();

export const fetchModel = (progressCallback, signal) => alone(signal, async () => {
  const file = await files.getModelOrDownload({ url: model.url }, {
    progressCallback, signal, connections: isIOS() ? 1 : undefined,
  });
  // A model from an earlier version of this site is dead weight in the visitor's browser.
  const all = await files.getModels({ includeInvalid: true });
  await Promise.allSettled(all.filter(other => !ours(other)).map(other => other.remove()));
  return file;
});

export const stop = () => wllama.exit();

// The stable base stays in the existing wllama cache across biography updates.
// Vite gives the small adapter a content-addressed URL.
export async function start(file, {gpu, lean}, signal) {
  const response = await fetch(adapterURL, { signal });
  if (!response.ok) throw new Error('Could not load the local selector');
  const blob = await response.blob();
  async function load(n_gpu_layers) {
    signal?.throwIfAborted();
    await wllama.loadModel(file, { ...context(lean, isIOS()), n_gpu_layers, lora_adapters: [{blob}] });
    signal?.throwIfAborted();
    await classify('Hi', signal);
  }
  if (gpu) {
    try {
      await load();
      return true;
    } catch (error) {
      signal?.throwIfAborted();
      console.warn('Falling back to CPU.', error);
      await stop();
    }
  }
  await load(0);
  return false;
}

const keys = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'.slice(0, guide.ids.length);

export async function classify(question, abortSignal) {
  const result = await wllama.createChatCompletion({
    messages: [{role:'system', content:guide.system}, {role:'user', content:question}],
    grammar: 'root ::= [' + keys + ']',
    cache_prompt: true, max_tokens: 1, temperature: 0, abortSignal,
  });
  const token = result.choices[0].message.content;
  return token?.length === 1 ? guide.ids[keys.indexOf(token)] ?? 'unknown' : 'unknown';
}

export function reply(turns, signal) {
  return answer(guide, turns, q => classify(q, signal));
}
