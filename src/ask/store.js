// One model and conversation per tab. Scrolling between views does not restart
// a download, lose a response or hold up the first render.
import { describe, unsupported } from './device.js';
import { model } from './config.js';
import { loadHistory, knownModel, rememberModel, save } from './memory.js';

let state = {
  phase: unsupported ? 'unsupported' : 'idle',
  reason: unsupported,
  part: 0,
  cached: knownModel(),
  gpu: undefined,
  turns: loadHistory(),
  busy: false,
  speed: 0,
  fault: false,
};
state.speed = state.turns.at(-1)?.speed || 0;
let shown = state;
let frame = 0;
const listeners = new Set();

// Coalesce progress updates and streamed tokens into one render per frame.
function set(change) {
  state = { ...state, ...change };
  frame ||= requestAnimationFrame(() => {
    frame = 0;
    shown = state;
    listeners.forEach(listener => listener());
  });
}

export const snapshot = () => shown;
export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

let engine, startup, halt;

// Some storage and worker calls never reject when the browser suspends them.
// Bound the wait even if the operation itself does not support cancellation.
async function bounded(ms, task, controller = new AbortController()) {
  const { signal } = controller;
  let timer;
  function reset() {
    clearTimeout(timer);
    if (!signal.aborted) timer = setTimeout(() => controller.abort(new DOMException('Timed out', 'TimeoutError')), ms);
  }
  const stopped = new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });
  reset();
  try {
    return await Promise.race([task(signal, reset), stopped]);
  } finally {
    clearTimeout(timer);
  }
}

function failed(error) {
  console.warn('Local model unavailable.', error);
  const reason = error?.name === 'QuotaExceededError' ? 'space'
    : /NotAllowed|SecurityError/.test(error?.name) ? 'storage'
    : state.phase === 'starting' ? 'startup'
    : state.phase === 'ready' ? 'generation' : 'download';
  if (state.phase === 'starting' || state.phase === 'ready') engine.stop().catch(() => {});
  set({ phase: 'failed', reason, gpu: null });
}

async function boot() {
  // Probe storage before requesting the weights. Some browsers expose the API
  // but block its use in private windows or sandboxed frames.
  try {
    await bounded(5000, () => navigator.storage.getDirectory());
  } catch (error) {
    set({ phase: 'failed', reason: error?.name === 'QuotaExceededError' ? 'space' : 'storage' });
    return;
  }

  engine = await bounded(15000, () => import('./engine.js'));
  const cached = await bounded(5000, () => engine.saved());
  if (!cached && state.cached) rememberModel(false);
  set({ phase: cached ? 'fetched' : 'fetching', cached, part: cached ? 1 : 0 });
  // A slow but advancing download is fine. Only time out a stalled one.
  const file = await bounded(45000, (signal, reset) => engine.fetchModel(({ loaded, total }) => {
    if (signal.aborted) return;
    reset();
    const ratio = loaded / (total || model.megabytes * 1e6);
    set({ part: Math.max(state.part, Math.min(1, ratio)) });
  }, signal));
  rememberModel(true);
  set({ phase: 'starting', part: 1, cached: true });
  const device = await bounded(3000, describe).catch(() => ({ gpu: null, lean: true }));
  const onGpu = await bounded(60000, signal => engine.start(file, device, signal));
  set({ phase: 'ready', gpu: onGpu ? device.gpu : null });
}

// Call on entry, including on phones and CPU-only machines. wllama checks its
// cache under a cross-tab lock and resumes an interrupted download itself.
export function preload() {
  if (state.phase === 'unsupported' || startup) return startup;
  return startup = boot().catch(failed);
}

// An interrupted transfer, unavailable GPU or temporary startup error should
// not cause a valid cached file to be discarded.
export function retry() {
  if (state.phase !== 'failed') return;
  startup = null;
  set({ phase: 'idle', reason: null, part: 0, cached: knownModel() });
  return preload();
}

export function clear() {
  if (state.busy) return;
  save([]);
  set({ turns: [], speed: 0, fault: false });
}

export const stop = () => halt?.abort();

// Keep the question and any tokens already displayed if the visitor leaves.
window.addEventListener('pagehide', () => {
  if (state.busy) save(state.turns);
});

export async function send(text) {
  text = text.trim();
  if (!text || state.busy || state.phase !== 'ready') return;
  const asked = [...state.turns, { role: 'user', content: text }];
  save(asked);
  set({ turns: [...asked, { role: 'assistant', content: '' }], busy: true, fault: false, speed: 0 });
  const controller = new AbortController();
  halt = controller;
  function display(content, speed) {
    const rate = Number.isFinite(speed) && speed > 0 ? speed : 0;
    set({ turns: [...asked, { role: 'assistant', content, speed: rate }], speed: rate });
  }
  try {
    // A stopped answer may have left a question with no reply. Preserve it
    // on screen without inserting two consecutive user turns in the prompt.
    const prompt = asked.filter((turn, i) => asked[i + 1]?.role !== turn.role)
      .map(({ role, content }) => ({ role, content }));
    // Slow CPUs need time to process the prompt. Only time out a stalled
    // stream, and ignore any late worker events after cancellation.
    const result = await bounded(60000, (signal, reset) => engine.reply(prompt, signal, (content, speed) => {
      if (signal.aborted || halt !== controller) return;
      reset();
      display(content, speed);
    }), controller);
    controller.signal.throwIfAborted();
    if (result.content?.trim()) display(result.content, result.speed);
    else set({ fault: true });
  } catch (error) {
    if (controller.signal.reason?.name === 'AbortError') return;
    failed(error);
    set({ fault: true });
  } finally {
    halt = null;
    const turns = state.turns.at(-1).content.trim() ? state.turns : asked;
    save(turns);
    set({ turns, busy: false, speed: turns.at(-1).speed || 0 });
  }
}
