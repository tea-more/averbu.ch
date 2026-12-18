// One model and conversation per tab. Scrolling between views does not restart
// a download, lose a response or hold up the first render.
import { describe, isIOS, unsupported } from './device.js';
import { localAnswer } from './local.js';
import { model } from './config.js';
import { loadHistory, knownModel, rememberModel, save } from './memory.js';

let state = {
  phase: unsupported ? 'unsupported' : 'idle',
  guide: !!unsupported,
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

// Coalesce progress updates and quick replies into one render per frame.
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

function useGuide() {
  set({ guide: true, speed: 0 });
}

function failed(error) {
  console.warn('Using the local guide.', error);
  const reason = /QuotaExceeded|NotAllowed|SecurityError/.test(error?.name) ? 'storage'
    : ['ready', 'starting'].includes(state.phase) ? 'startup' : 'download';
  engine?.stop().catch(() => {});
  set({ phase: 'failed', reason, guide: true, speed: 0, gpu: null });
}

async function boot() {
  // Probe storage before requesting the weights. Some browsers expose the API
  // but block its use in private windows or sandboxed frames.
  try {
    await bounded(5000, () => navigator.storage.getDirectory());
  } catch {
    set({ phase: 'unsupported', reason: 'storage', guide: true });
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
  const timer = setTimeout(useGuide, 4000);
  try {
    const device = await bounded(3000, describe).catch(() => ({ gpu: null, lean: true }));
    const onGpu = await bounded(60000, signal => engine.start(file, device, signal));
    set({ phase: 'ready', guide: false, gpu: onGpu ? device.gpu : null });
  } finally {
    clearTimeout(timer);
  }
}

// Call on entry, including on phones and CPU-only machines. wllama checks its
// cache under a cross-tab lock and resumes an interrupted download itself.
export function preload() {
  if (state.phase === 'unsupported' || startup) return startup;
  // Let iPhone visitors ask during the transfer. Qwen takes over on the
  // next question after warm-up, without remounting the open conversation.
  const timer = isIOS() ? setTimeout(useGuide, 3000) : undefined;
  return startup = boot().catch(failed).finally(() => clearTimeout(timer));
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

async function respond(prompt, controller) {
  if (!state.guide) {
    try {
      return await bounded(15000, signal => engine.reply(prompt, signal), controller);
    } catch (error) {
      if (controller.signal.reason?.name === 'AbortError') throw error;
      failed(error);
    }
  }
  return localAnswer(prompt);
}

// Keep the question if the visitor navigates away during inference.
window.addEventListener('pagehide', () => {
  if (state.busy) save(state.turns);
});

export async function send(text) {
  text = text.trim();
  if (!text || state.busy || !(state.guide || state.phase === 'ready')) return;
  const asked = [...state.turns, { role: 'user', content: text }];
  save(asked);
  set({ turns: [...asked, { role: 'assistant', content: '' }], busy: true, fault: false, speed: 0 });
  halt = new AbortController();
  const { signal } = halt;
  try {
    // A stopped answer may have left a question with no reply. Preserve it
    // on screen without inserting two consecutive user turns in the prompt.
    const prompt = asked.filter((turn, i) => asked[i + 1]?.role !== turn.role);
    const content = await respond(prompt, halt);
    if (signal.reason?.name === 'AbortError') return;
    if (content?.trim()) set({ turns: [...asked, { role: 'assistant', content }] });
    else set({ fault: true });
  } catch (error) {
    if (!signal.aborted && error?.name !== 'AbortError') {
      console.error('Local generation interrupted.', error);
      set({ fault: true });
    }
  } finally {
    halt = null;
    const turns = state.turns.at(-1).content.trim() ? state.turns : asked;
    save(turns);
    set({ turns, busy: false });
  }
}
