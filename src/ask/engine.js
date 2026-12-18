// llama.cpp, the engine Ollama started from, compiled to WebAssembly and WebGPU by wllama.
// Imported in parallel with the artwork on supported browsers.
import { Wllama, DOWNLOAD_CONFIG } from '@wllama/wllama';
import wasm from '@wllama/wllama/esm/wasm/wllama.wasm?url';
import { model, context } from './config.js';

import adapterURL from './adapter.gguf?url';
import guide from './guide.json';
import { answer } from './guide.js';

// Note the progress of a download every 8 MB instead of every 256, so a visitor
// who leaves part-way picks up close to where they stopped.
Object.assign(DOWNLOAD_CONFIG, { partSize: 8 << 20, savePrefixEvery: 8 << 20 });

const wllama = new Wllama({ default: wasm }, {
  suppressNativeLog: true,
  logger: { ...console, debug() {}, log() {} },
});
const files = wllama.modelManager;
const ours = file => file.url === model.url;

export const saved = async () => (await files.getModels()).some(ours);

// Only one tab downloads. Any other waits, then finds the file already saved.
const alone = task => navigator.locks ? navigator.locks.request('ask-model', task) : task();

export const fetchModel = progressCallback => alone(async () => {
  const file = await files.getModelOrDownload({ url: model.url }, { progressCallback });
  // A model from an earlier version of this site is dead weight in the visitor's browser.
  const all = await files.getModels({ includeInvalid: true });
  await Promise.allSettled(all.filter(other => !ours(other)).map(other => other.remove()));
  return file;
});

export const stop = () => wllama.exit();

// The stable base stays in the existing wllama cache across biography updates.
// Vite gives the small adapter a content-addressed URL.
export async function start(file, {gpu, lean}) {
  const response = await fetch(adapterURL);
  if (!response.ok) throw new Error('Could not load the local selector');
  const blob = await response.blob();
  async function load(n_gpu_layers) {
    await wllama.loadModel(file, { ...context(lean), n_gpu_layers, lora_adapters: [{blob}] });
    await classify('Hi');
  }
  if (gpu) {
    try {
      await load();
      return true;
    } catch (error) {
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

export async function reply(turns, onText, signal) {
  const text = await answer(guide, turns, q => classify(q, signal));
  signal.throwIfAborted();
  onText(text, 0);
}
