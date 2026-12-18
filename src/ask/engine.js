// llama.cpp, the engine Ollama started from, compiled to WebAssembly and WebGPU by wllama.
// Imported in parallel with the artwork on supported browsers.
import { Wllama, DOWNLOAD_CONFIG } from '@wllama/wllama';
import wasm from '@wllama/wllama/esm/wasm/wllama.wasm?url';
import compat from '@wllama/wllama-compat/wasm/wllama.wasm?url';
import { model, context } from './config.js';
import { isIOS } from './device.js';

import adapterURL from './adapter.gguf?url';
import notes from './knowledge.json' with { type: 'json' };
import { createContext } from './context.js';

const contextFor = createContext(notes);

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
  if (!response.ok) throw new Error('Could not load the local LoRA adapter');
  const blob = await response.blob();
  async function load(n_gpu_layers) {
    signal?.throwIfAborted();
    await wllama.loadModel(file, { ...context(lean, isIOS()), n_gpu_layers, lora_adapters: [{blob}] });
    signal?.throwIfAborted();
    // Warm the model and verify the backend can decode before inviting input.
    await wllama.createChatCompletion({
      messages: [{role:'user', content:'Hello'}], max_tokens: 2,
      temperature: 0, abortSignal: signal,
    });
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

export async function reply(turns, abortSignal, onProgress) {
  const { messages } = contextFor(turns);
  let content = '', speed = 0;
  await wllama.createChatCompletion({
    messages, stream: true, abortSignal, cache_prompt: true, timings_per_token: true,
    max_tokens: 160, temperature: 0.1, top_p: 0.9, repeat_penalty: 1,
    onData(chunk) {
      if (abortSignal?.aborted) return;
      const delta = chunk.choices?.[0]?.delta?.content;
      const rate = chunk.timings?.predicted_per_second;
      if (Number.isFinite(rate) && rate > 0 && chunk.timings.predicted_n > 1) speed = rate;
      if (delta) {
        content += delta;
        onProgress?.(content, speed);
      }
    },
  });
  return {content: content.trim(), speed};
}
