// Run the production engine, prompt builder and device policy with synthetic
// wllama events. No network access, GPU or model files are required.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

Object.defineProperty(globalThis, 'navigator', { value: {} });
let download, loads, requests, exits, emit;
globalThis.MockWllama = class {
  setCompat({ wasm }) { assert.equal(wasm, 'local.wasm'); }
  modelManager = {
    getModels: async () => [],
    getModelOrDownload: async (source, options) => {
      download = options;
      return source;
    },
  };
  async loadModel(_, options) {
    loads.push(options);
    if (options.n_gpu_layers !== 0) throw new Error('GPU out of memory');
  }
  async exit() { exits++; }
  async createChatCompletion(options) {
    requests.push(options);
    if (options.stream) emit(options);
  }
};
registerHooks({
  resolve(specifier, ctx, next) {
    const source = specifier === '@wllama/wllama'
      ? 'export const Wllama = globalThis.MockWllama, DOWNLOAD_CONFIG = {};'
      : specifier === './adapter.gguf?url' ? 'export default "adapter.gguf";'
      : /\.wasm\?url$/.test(specifier) ? 'export default "local.wasm";' : null;
    if (!source) return next(specifier, ctx);
    return { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent(source) };
  },
});
const engine = await import('../src/ask/engine.js');
const chunk = (content, predicted_n, predicted_per_second) => ({
  choices: [{ delta: { content } }], timings: { predicted_n, predicted_per_second },
});

test('iPhone uses one download stream and the smaller single-thread CPU context', async t => {
  navigator.userAgent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X)';
  t.after(() => { delete navigator.userAgent; });
  t.mock.method(globalThis, 'fetch', async url => {
    assert.equal(url, 'adapter.gguf');
    return new Response('test adapter');
  });
  loads = [];
  requests = [];
  const { signal } = new AbortController();
  const file = await engine.fetchModel(() => {}, signal);
  assert.equal(download.connections, 1);
  assert.equal(download.signal, signal);
  assert.equal(await engine.start(file, { gpu: null, lean: true }, signal), false);
  assert.equal(loads.length, 1);
  const [options] = loads;
  assert.equal(options.n_ctx, 1024);
  assert.equal(options.n_batch, 128);
  assert.equal(options.n_ubatch, 64);
  assert.equal(options.n_threads, 1);
  assert.equal(options.n_gpu_layers, 0);
  assert.equal(options.lora_adapters.length, 1);
  assert.equal(options.lora_adapters[0].blob.size, 12);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].abortSignal, signal);
});

test('A failed GPU startup releases the backend and retries on CPU', async t => {
  t.mock.method(console, 'warn', () => {});
  t.mock.method(globalThis, 'fetch', async () => new Response('test adapter'));
  loads = [];
  requests = [];
  exits = 0;
  const { signal } = new AbortController();
  const file = await engine.fetchModel(() => {}, signal);
  assert.equal(download.connections, undefined);
  assert.equal(await engine.start(file, { gpu: 'GPU', lean: false }, signal), false);
  assert.equal(exits, 1);
  assert.deepEqual(loads.map(load => load.n_gpu_layers), [undefined, 0]);
  assert.equal(loads[1].n_ctx, 4096);
  assert.equal(requests.length, 1);
});

test('The engine streams decoded text and uses per-token timings including the final rate', async () => {
  requests = [];
  const { signal } = new AbortController();
  const updates = [];
  emit = ({ onData }) => {
    onData(chunk('First', 1, 9999));
    onData(chunk(' second', 2, 10.5));
    onData(chunk(' third.', 3, Infinity));
    onData(chunk('', 4, 11.7));
  };
  const turns = [{ role: 'user', content: 'What is Timor working on?' }];
  const result = await engine.reply(turns, signal, (...update) => updates.push(update));
  assert.equal(requests.length, 1);
  const [request] = requests;
  assert.equal(request.stream, true);
  assert.equal(request.abortSignal, signal);
  assert.equal(request.timings_per_token, true);
  assert.equal(request.grammar, undefined);
  assert(request.max_tokens > 1);
  assert.deepEqual(request.messages.at(-1), turns[0]);
  assert.match(request.messages[0].content, /Etched/i);
  assert.deepEqual(updates, [['First', 0], ['First second', 10.5], ['First second third.', 10.5]]);
  assert.deepEqual(result, { content: 'First second third.', speed: 11.7 });
});

test('Cancellation drops late chunks and a failed generation rejects without substitute text', async () => {
  requests = [];
  const controller = new AbortController();
  const updates = [];
  const turns = [{ role: 'user', content: 'What is Popcorn?' }];
  emit = ({ onData }) => {
    onData(chunk('Partial', 2, 8.3));
    controller.abort();
    onData(chunk(' late', 3, 8.7));
  };
  await engine.reply(turns, controller.signal, content => updates.push(content));
  assert.deepEqual(updates, ['Partial']);
  emit = () => { throw new Error('worker failed'); };
  await assert.rejects(engine.reply(turns, new AbortController().signal), /worker failed/);
});
