// node --test tests/ask.test.mjs (Node 22.15+). No model download or GPU required.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

const cookies = new Map(), data = new Map();
const tick = () => new Promise(resolve => setImmediate(resolve));
Object.defineProperties(globalThis, {
  navigator: { value: { storage: { getDirectory: async () => ({}) } } },
  localStorage: { value: {
    getItem: key => data.get(key), setItem: (key, value) => data.set(key, value),
    removeItem: key => data.delete(key),
  } },
});
Object.assign(globalThis, {
  Worker: class {}, window: new EventTarget(), location: { protocol: 'https:' },
  document: {
    get cookie() { return [...cookies].map(pair => pair.join('=')).join('; '); },
    set cookie(value) {
      const [name, key] = value.split(';')[0].split('=');
      if (key) cookies.set(name, key);
      else cookies.delete(name);
    },
  },
  requestAnimationFrame: setImmediate, matchMedia: () => ({ matches: true }),
});

// Only the native inference and network boundaries are replaced.
const guide = JSON.parse(readFileSync(new URL('../src/ask/guide.json', import.meta.url)));
const weights = readFileSync(new URL('../src/ask/adapter.gguf', import.meta.url));
const keys = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'.slice(0, guide.ids.length);
let prediction = 'etched';
globalThis.fetch = async url => {
  assert.equal(url, 'adapter.gguf');
  return new Response(weights);
};
let file, downloads = 0, loads = 0, messages, rejectDownload = false, stalled = false;
let downloadOptions, loadOptions, pauseDownload;
globalThis.MockWllama = class {
  setCompat({ wasm }) { assert.equal(wasm, 'fixture'); }
  modelManager = {
    getModels: async () => file ? [file] : [],
    getModelOrDownload: async (source, options) => {
      downloadOptions = options;
      if (file) return file;
      if (rejectDownload) throw new Error('offline');
      downloads++;
      options.progressCallback({ loaded: 1, total: 2 });
      await (pauseDownload || tick());
      options.signal.throwIfAborted();
      return file = source;
    },
  };
  async loadModel(_, config) {
    assert.equal(config.n_gpu_layers, 0);
    loadOptions = config;
    assert.equal(config.lora_adapters.length, 1);
    assert.equal(config.lora_adapters[0].blob.size, weights.length);
    loads++;
  }
  async exit() {}
  async createChatCompletion(request) {
    if (stalled) return new Promise(() => {});
    assert.equal(request.max_tokens, 1);
    assert.equal(request.grammar, 'root ::= [' + keys + ']');
    assert.equal(request.temperature, 0);
    messages = request.messages;
    await tick();
    request.abortSignal?.throwIfAborted();
    return { choices: [{ message: { content: keys[guide.ids.indexOf(prediction)] ?? '?' } }] };
  }
};
registerHooks({
  resolve(specifier, ctx, next) {
    const source = specifier === '@wllama/wllama'
      ? 'export const Wllama = globalThis.MockWllama, DOWNLOAD_CONFIG = {};'
      : specifier === './adapter.gguf?url' ? 'export default "adapter.gguf";'
      : /\.wasm\?url$/.test(specifier) ? 'export default "fixture";' : null;
    if (!source) return next(specifier, ctx);
    return { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent(source) };
  }
});
test('Shipped guide matches the one-token menu and GGUF format', () => {
  assert.equal(weights.subarray(0, 4).toString(), 'GGUF');
  assert.deepEqual(guide.system.split('\n').slice(1).map(row => row[0]), [...keys]);
  assert.deepEqual(guide.ids, Object.keys(guide.answers));
  assert.ok(Object.keys(guide.aliases).every(id => guide.ids.includes(id)));
});

test('Automatic load, topic selection, cancel, restore and clear', async () => {
  const chat = await import('../src/ask/store.js');
  const states = [];
  const dispose = chat.subscribe(() => states.push(chat.snapshot()));
  await Promise.all([chat.preload(), chat.preload()]);
  await tick();
  assert.equal(downloads, 1);
  assert.equal(loads, 1);
  assert.equal(loadOptions.n_ctx, 2048);
  assert(states.some(s => s.part === .5 && s.phase === 'fetching'));
  assert.equal(chat.snapshot().phase, 'ready');

  await chat.send('What is Timor working on?');
  await tick();
  assert.equal(chat.snapshot().speed, 0);
  assert.equal(chat.snapshot().turns[1].content, guide.answers.etched);
  assert(cookies.has('timor_model') && cookies.has('timor_chat'));
  assert.doesNotMatch(document.cookie, /Timor|Etched/);
  const pending = chat.send('Second');
  chat.stop();
  await pending;
  await tick();
  assert.equal(chat.snapshot().fault, false);
  assert.equal(chat.snapshot().turns.at(-1).role, 'user');
  dispose();

  const resume = await import('../src/ask/store.js?reload');
  assert.deepEqual(resume.snapshot().turns, chat.snapshot().turns);
  await resume.preload();
  await tick();
  assert.equal(downloads, 1);
  assert.equal(resume.snapshot().cached, true);
  prediction = 'swimming';
  await resume.send('Sports?');
  await tick();
  assert.equal(resume.snapshot().turns.at(-1).content, guide.answers.swimming);
  assert.deepEqual(messages, [{ role: 'system', content: guide.system }, {role: 'user', content: 'Sports?'}]);
  await resume.send('Tell me more');
  await tick();
  assert.equal(resume.snapshot().turns.at(-1).content, guide.answers.races);
  prediction = 'skills';
  await resume.send('Which languages can he speak?');
  await tick();
  assert.equal(resume.snapshot().turns.at(-1).content, guide.answers.languages);
  resume.clear();
  assert.equal(cookies.has('timor_chat'), false);
  assert.equal(data.size, 0);
  prediction = 'invalid';
  await resume.send('Something else');
  await tick();
  assert.equal(resume.snapshot().turns.at(-1).content, guide.answers.unknown);
  prediction = 'hire';
  await resume.send('What is his personal email?');
  await tick();
  assert.equal(resume.snapshot().turns.at(-1).content, guide.answers.unknown);
  resume.clear();
});

test('Missing cache, interrupted download, retry and denied storage', async t => {
  t.mock.method(console, 'warn', () => {});
  const before = downloads;
  file = null;
  rejectDownload = true;
  const chat = await import('../src/ask/store.js?network');
  await chat.preload();
  await tick();
  assert.equal(chat.snapshot().phase, 'failed');
  assert.equal(chat.snapshot().reason, 'download');
  assert.equal(chat.snapshot().guide, true);
  assert.equal(cookies.has('timor_model'), false);
  await chat.send('What is Timor working on?');
  await tick();
  assert.equal(chat.snapshot().turns.at(-1).content, guide.answers.etched);
  rejectDownload = false;
  await Promise.all([chat.retry(), chat.retry()]);
  await tick();
  assert.equal(chat.snapshot().phase, 'ready');
  assert.equal(chat.snapshot().guide, false);
  assert.equal(chat.snapshot().turns.length, 2);
  chat.clear();
  assert.equal(downloads, before + 1);
  t.mock.method(navigator.storage, 'getDirectory', async () => { throw new Error('denied'); });
  const denied = await import('../src/ask/store.js?denied');
  await denied.preload();
  await tick();
  assert.equal(denied.snapshot().phase, 'unsupported');
  assert.equal(denied.snapshot().reason, 'storage');
  await denied.send('What is Popcorn?');
  await tick();
  assert.equal(denied.snapshot().turns.at(-1).content, guide.answers.popcorn);
  denied.clear();
});

test('A stalled warm-up unlocks the guide, times out and allows a cached retry', async t => {
  t.mock.method(console, 'warn', () => {});
  t.mock.timers.enable({ apis: ['setTimeout'] });
  stalled = true;
  const chat = await import('../src/ask/store.js?slow');
  const boot = chat.preload();
  await tick();
  await tick();
  assert.equal(chat.snapshot().phase, 'starting');
  t.mock.timers.tick(4000);
  await tick();
  assert.equal(chat.snapshot().guide, true);
  await chat.send('Who is Timor?');
  await tick();
  assert.equal(chat.snapshot().turns.at(-1).content, guide.answers.intro);
  t.mock.timers.tick(60000);
  await boot;
  await tick();
  assert.equal(chat.snapshot().reason, 'startup');
  stalled = false;
  await chat.retry();
  await tick();
  assert.equal(chat.snapshot().guide, false);
  assert.equal(chat.snapshot().cached, true);
  assert.equal(chat.snapshot().turns.length, 2);

  stalled = true;
  const reply = chat.send('What is Popcorn?');
  t.mock.timers.tick(15000);
  await reply;
  await tick();
  assert.equal(chat.snapshot().busy, false);
  assert.equal(chat.snapshot().guide, true);
  assert.equal(chat.snapshot().turns.at(-1).content, guide.answers.popcorn);
  chat.clear();
  stalled = false;
});

test('iPhone can chat during a slow download, keep its history and use the smaller CPU model context', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  navigator.userAgent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X)';
  let finish;
  pauseDownload = new Promise(resolve => { finish = resolve; });
  t.after(() => { delete navigator.userAgent; pauseDownload = null; });
  file = null;
  const chat = await import('../src/ask/store.js?iphone');
  const boot = chat.preload();
  await tick();
  await tick();
  assert.equal(downloadOptions.connections, 1);
  assert.equal(chat.snapshot().phase, 'fetching');
  t.mock.timers.tick(3000);
  await tick();
  assert.equal(chat.snapshot().guide, true);
  await chat.send('What is Timor working on?');
  await tick();
  assert.equal(chat.snapshot().turns.at(-1).content, guide.answers.etched);
  t.mock.timers.tick(35000);
  downloadOptions.progressCallback({ loaded: 92, total: 100 });
  t.mock.timers.tick(10000);
  assert.equal(downloadOptions.signal.aborted, false);
  finish();
  await boot;
  await tick();
  assert.equal(loadOptions.n_ctx, 1024);
  assert.equal(loadOptions.n_batch, 128);
  assert.equal(loadOptions.n_ubatch, 64);
  assert.equal(loadOptions.n_gpu_layers, 0);
  assert.equal(chat.snapshot().guide, false);
  assert.equal(chat.snapshot().phase, 'ready');
  await chat.send('Tell me more');
  await tick();
  assert.equal(chat.snapshot().turns.at(-1).content, guide.answers.tilde);
  chat.clear();
});

test('A transfer stuck at 92% is aborted and a late completion cannot reset the guide', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(console, 'warn', () => {});
  let finish;
  pauseDownload = new Promise(resolve => { finish = resolve; });
  t.after(() => { pauseDownload = null; });
  file = null;
  const chat = await import('../src/ask/store.js?interrupted');
  const boot = chat.preload();
  await tick();
  await tick();
  downloadOptions.progressCallback({ loaded: 92, total: 100 });
  t.mock.timers.tick(45000);
  await boot;
  assert.equal(downloadOptions.signal.aborted, true);
  finish();
  downloadOptions.progressCallback({ loaded: 100, total: 100 });
  await tick();
  assert.equal(chat.snapshot().part, .92);
  assert.equal(chat.snapshot().guide, true);
  assert.equal(chat.snapshot().phase, 'failed');
  await chat.send('What is Popcorn?');
  await tick();
  assert.equal(chat.snapshot().turns.at(-1).content, guide.answers.popcorn);
  chat.clear();
});
