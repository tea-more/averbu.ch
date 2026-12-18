// node --test tests/ask.test.mjs (Node 22.15+). No model download or GPU required.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { beforeEach, test } from 'node:test';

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
  Worker: class {}, location: { protocol: 'https:' },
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

// Exercise the real store, device detection and browser history. Control the
// download, model warm-up and stream independently, including late events.
let file, transfer, warmup, requests, downloads, starts, exits;
globalThis.mockEngine = {
  saved: async () => !!file,
  async fetchModel(progress, signal) {
    if (file) return file;
    downloads++;
    progress({ loaded: 1, total: 2 });
    if (transfer) {
      Object.assign(transfer, { progress, signal });
      await transfer.promise;
    } else await tick();
    signal.throwIfAborted();
    return file = {};
  },
  async start(_, device, signal) {
    starts.push({ device, signal });
    if (warmup) await warmup.promise;
    return !!device.gpu;
  },
  async stop() { exits++; },
  reply(turns, signal, progress) {
    const request = { turns, signal, progress, ...Promise.withResolvers() };
    requests.push(request);
    return request.promise;
  },
};
registerHooks({
  resolve(specifier, ctx, next) {
    if (specifier !== './engine.js') return next(specifier, ctx);
    const source = 'export const { saved, fetchModel, start, stop, reply } = globalThis.mockEngine;';
    return { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent(source) };
  },
});
let tab = 0;
const newTab = () => import('../src/ask/store.js?tab=' + ++tab);
beforeEach(t => {
  globalThis.window = new EventTarget();
  cookies.clear();
  data.clear();
  file = transfer = warmup = null;
  requests = [];
  starts = [];
  downloads = exits = 0;
  t.mock.method(console, 'warn', () => {});
});

test('One download, cumulative tokens, live and final TPS, restore and clear', async () => {
  const chat = await newTab();
  const states = [];
  const dispose = chat.subscribe(() => states.push(chat.snapshot()));
  await Promise.all([chat.preload(), chat.preload()]);
  await tick();
  assert.equal(downloads, 1);
  assert.equal(starts.length, 1);
  assert(states.some(s => s.part === .5 && s.phase === 'fetching'));
  assert.equal(chat.snapshot().phase, 'ready');

  const pending = chat.send('  What is Timor working on?  ');
  await chat.send('Duplicate');
  chat.clear();
  await tick();
  assert.equal(requests.length, 1);
  const [request] = requests;
  assert.deepEqual(request.turns, [{ role: 'user', content: 'What is Timor working on?' }]);
  assert.equal(chat.snapshot().busy, true);
  assert.equal(chat.snapshot().speed, 0);
  request.progress('First', 8);
  await tick();
  assert.equal(chat.snapshot().turns[1].content, 'First');
  assert.equal(chat.snapshot().speed, 8);
  request.progress('First two', 9.3);
  await tick();
  assert.equal(chat.snapshot().turns[1].content, 'First two');
  assert.equal(chat.snapshot().speed, 9.3);
  request.resolve({ content: 'First two words.', speed: 10.2 });
  await pending;
  await tick();
  assert.equal(chat.snapshot().busy, false);
  assert.equal(chat.snapshot().speed, 10.2);
  assert.deepEqual(chat.snapshot().turns[1], { role: 'assistant', content: 'First two words.', speed: 10.2 });
  assert(cookies.has('timor_model') && cookies.has('timor_chat'));
  assert.doesNotMatch(document.cookie, /Timor|First/);
  dispose();

  const resume = await newTab();
  assert.deepEqual(resume.snapshot().turns, chat.snapshot().turns);
  assert.equal(resume.snapshot().speed, 10.2);
  await resume.preload();
  await tick();
  assert.equal(downloads, 1);
  assert.equal(resume.snapshot().cached, true);
  const next = resume.send('Tell me more');
  assert.deepEqual(requests[1].turns, [
    ...request.turns, { role: 'assistant', content: 'First two words.' },
    { role: 'user', content: 'Tell me more' },
  ]);
  requests[1].resolve({ content: 'More.', speed: 12 });
  await next;
  resume.clear();
  await tick();
  assert.equal(cookies.has('timor_chat'), false);
  assert.equal(cookies.has('timor_model'), true);
  assert.equal(data.size, 0);
  assert.equal(resume.snapshot().speed, 0);
});

test('Stop keeps partial text, ignores late events and drops empty bubbles', async () => {
  const chat = await newTab();
  await chat.preload();
  const first = chat.send('First');
  chat.stop();
  await first;
  await tick();
  assert(requests[0].signal.aborted);
  assert.deepEqual(chat.snapshot().turns, [{ role: 'user', content: 'First' }]);
  const second = chat.send('Second');
  const request = requests[1];
  assert.deepEqual(request.turns, [{ role: 'user', content: 'Second' }]);
  request.progress('Partial', 4.5);
  window.dispatchEvent(new Event('pagehide'));
  assert.equal((await newTab()).snapshot().turns.at(-1).content, 'Partial');
  chat.stop();
  await second;
  request.progress('Late', 99);
  request.resolve({ content: 'Late', speed: 99 });
  await tick();
  assert(request.signal.aborted);
  assert.equal(chat.snapshot().phase, 'ready');
  assert.equal(chat.snapshot().busy, false);
  assert.equal(chat.snapshot().fault, false);
  assert.equal(chat.snapshot().speed, 4.5);
  assert.equal(chat.snapshot().turns.at(-1).content, 'Partial');
  assert.equal(exits, 0);
  assert.deepEqual((await newTab()).snapshot().turns, chat.snapshot().turns);
});

test('A blocked storage probe fails before download and can be retried', async t => {
  const storage = t.mock.method(navigator.storage, 'getDirectory', async () => { throw new Error('denied'); });
  const chat = await newTab();
  await chat.preload();
  await tick();
  assert.equal(chat.snapshot().phase, 'failed');
  assert.equal(chat.snapshot().reason, 'storage');
  await chat.send('What is Popcorn?');
  assert.equal(chat.snapshot().turns.length, 0);
  assert.equal(downloads, 0);
  storage.mock.restore();
  await Promise.all([chat.retry(), chat.retry()]);
  await tick();
  assert.equal(chat.snapshot().phase, 'ready');
  assert.equal(chat.snapshot().reason, null);
  assert.equal(downloads, 1);
});

test('A full storage volume reports a space issue before attempting a transfer', async t => {
  t.mock.method(navigator.storage, 'getDirectory', async () => {
    throw new DOMException('Storage full', 'QuotaExceededError');
  });
  const chat = await newTab();
  await chat.preload();
  await tick();
  assert.equal(chat.snapshot().reason, 'space');
  assert.equal(downloads, 0);
});

test('An empty reply presents a retry message without inventing an answer', async () => {
  const chat = await newTab();
  await chat.preload();
  const pending = chat.send('Question');
  requests[0].resolve({ content: '  ', speed: 3.4 });
  await pending;
  await tick();
  assert.equal(chat.snapshot().fault, true);
  assert.equal(chat.snapshot().phase, 'ready');
  assert.equal(chat.snapshot().speed, 0);
  assert.deepEqual(chat.snapshot().turns, [{ role: 'user', content: 'Question' }]);
});

test('A stale cache hint is cleared and a failed download never enables chat', async () => {
  await (await newTab()).preload();
  file = null;
  transfer = Promise.withResolvers();
  const chat = await newTab();
  assert(chat.snapshot().cached);
  const boot = chat.preload();
  await tick();
  transfer.reject(new Error('offline'));
  await boot;
  await tick();
  assert.equal(chat.snapshot().phase, 'failed');
  assert.equal(chat.snapshot().reason, 'download');
  assert.equal(cookies.has('timor_model'), false);
  await chat.send('What is Timor working on?');
  assert.equal(requests.length, 0);
  transfer = null;
  await chat.retry();
  await tick();
  assert.equal(chat.snapshot().phase, 'ready');
  assert.equal(chat.snapshot().turns.length, 0);
});

test('On iPhone a slow but advancing download waits for CPU startup', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  navigator.userAgent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X)';
  navigator.gpu = { requestAdapter: async () => ({ info: { vendor: 'apple' } }) };
  t.after(() => { delete navigator.userAgent; delete navigator.gpu; });
  transfer = Promise.withResolvers();
  const chat = await newTab();
  const boot = chat.preload();
  await tick();
  await tick();
  assert.equal(chat.snapshot().phase, 'fetching');
  t.mock.timers.tick(38000);
  await chat.send('What is Timor working on?');
  assert.equal(requests.length, 0);
  transfer.progress({ loaded: 92, total: 100 });
  t.mock.timers.tick(10000);
  assert.equal(transfer.signal.aborted, false);
  transfer.resolve();
  await boot;
  await tick();
  assert.deepEqual(starts[0].device, { gpu: null, lean: true });
  assert.equal(chat.snapshot().phase, 'ready');
  assert.equal(chat.snapshot().turns.length, 0);
});

test('A stalled transfer aborts and late callbacks cannot revive it', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  transfer = Promise.withResolvers();
  const chat = await newTab();
  const boot = chat.preload();
  await tick();
  transfer.progress({ loaded: 92, total: 100 });
  t.mock.timers.tick(45000);
  await boot;
  assert.equal(transfer.signal.aborted, true);
  transfer.resolve();
  transfer.progress({ loaded: 100, total: 100 });
  await tick();
  assert.equal(chat.snapshot().part, .92);
  assert.equal(chat.snapshot().phase, 'failed');
  assert.equal(starts.length, 0);
});

test('Warm-up times out without answering and retries from cache', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  warmup = Promise.withResolvers();
  const chat = await newTab();
  const boot = chat.preload();
  await tick();
  await tick();
  await tick();
  assert.equal(chat.snapshot().phase, 'starting');
  t.mock.timers.tick(5000);
  await chat.send('Who is Timor?');
  assert.equal(requests.length, 0);
  t.mock.timers.tick(55000);
  await boot;
  await tick();
  assert.equal(chat.snapshot().reason, 'startup');
  assert(starts[0].signal.aborted);
  assert.equal(exits, 1);
  warmup.resolve();
  await chat.retry();
  await tick();
  assert.equal(chat.snapshot().phase, 'ready');
  assert.equal(downloads, 1);
  assert.equal(starts.length, 2);
});

test('Each generated token resets the timeout, a stalled worker can be restarted', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const chat = await newTab();
  await chat.preload();
  const pending = chat.send('What is Popcorn?');
  const [request] = requests;
  for (const content of ['Here', 'Here is', 'Here is a']) {
    t.mock.timers.tick(55000);
    request.progress(content, 1.5);
    await tick();
    assert.equal(request.signal.aborted, false);
    assert.equal(chat.snapshot().busy, true);
    assert.equal(chat.snapshot().turns.at(-1).content, content);
  }
  t.mock.timers.tick(60000);
  await pending;
  await tick();
  assert.equal(request.signal.reason.name, 'TimeoutError');
  assert.equal(chat.snapshot().busy, false);
  assert.equal(chat.snapshot().phase, 'failed');
  assert.equal(chat.snapshot().reason, 'generation');
  assert.equal(chat.snapshot().fault, true);
  assert.equal(chat.snapshot().turns.at(-1).content, 'Here is a');
  assert.equal(exits, 1);
  await chat.retry();
  const retry = chat.send('Try again');
  request.progress('Stale', 40);
  requests[1].resolve({ content: 'Success.', speed: 8 });
  await retry;
  await tick();
  assert.equal(chat.snapshot().phase, 'ready');
  assert.equal(chat.snapshot().fault, false);
  assert.equal(chat.snapshot().turns.at(-1).content, 'Success.');
  assert.equal(downloads, 1);
});
