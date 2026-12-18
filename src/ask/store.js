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

// Tokens arrive faster than the screen redraws, so listeners hear once a frame.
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

async function boot() {
  // Probe storage before requesting the weights. Some browsers expose the API
  // but block its use in private windows or sandboxed frames.
  try {
    await navigator.storage.getDirectory();
  } catch {
    set({ phase: 'unsupported', reason: 'storage' });
    return;
  }

  engine = await import('./engine.js');
  const hardware = describe().catch(() => ({ gpu: null, lean: true }));
  const cached = await engine.saved();
  if (!cached && state.cached) rememberModel(false);
  set({ phase: cached ? 'fetched' : 'fetching', cached, part: cached ? 1 : 0 });
  const file = await engine.fetchModel(({ loaded, total }) => {
    const ratio = loaded / (total || model.megabytes * 1e6);
    set({ part: Math.max(state.part, Math.min(1, ratio)) });
  });
  rememberModel(true);
  set({ phase: 'fetched', part: 1 });
  const device = await hardware;
  set({ phase: 'starting', gpu: device.gpu });
  const onGpu = await engine.start(file, device);
  set({ phase: 'ready', gpu: onGpu ? device.gpu : null });
}

// Call on entry, including on phones and CPU-only machines. wllama checks its
// cache under a cross-tab lock and resumes an interrupted download itself.
export function preload() {
  if (state.phase === 'unsupported') return;
  return startup ??= boot().catch(async error => {
    console.error('Could not prepare the local model.', error);
    const reason = /QuotaExceeded|NotAllowed|SecurityError/.test(error?.name) ? 'storage'
      : state.phase === 'starting' ? 'startup' : 'download';
    if (engine) await engine.stop().catch(() => {});
    set({ phase: 'failed', reason });
  });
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

function write(text, rate) {
  const turns = state.turns.slice();
  const last = turns.pop();
  const speed = rate || state.speed;
  turns.push({ role: 'assistant', content: last.content + text, ...(speed > 0 && { speed }) });
  set({ turns, speed });
}

// Persist completed turns and an in-flight reply on navigation, without
// blocking inference with a synchronous localStorage write for every token.
window.addEventListener('pagehide', () => {
  if (state.busy) save(state.turns);
});

export async function send(text) {
  text = text.trim();
  if (!text || state.busy || state.phase !== 'ready') return;
  const asked = [...state.turns, { role: 'user', content: text }];
  save(asked);
  set({ turns: [...asked, { role: 'assistant', content: '' }], busy: true, fault: false, speed: 0 });
  halt = new AbortController();
  const { signal } = halt;
  try {
    // A stopped answer may have left a question with no reply. Preserve it
    // on screen without inserting two consecutive user turns in the prompt.
    const prompt = asked.filter((turn, i) => asked[i + 1]?.role !== turn.role);
    await engine.reply(prompt, write, signal);
    if (!signal.aborted && !state.turns.at(-1).content.trim()) set({ fault: true });
  } catch (error) {
    if (!signal.aborted && error?.name !== 'AbortError') {
      console.error('Local generation interrupted.', error);
      set({ fault: true });
      if (error?.name === 'RuntimeError' || error?.type === 'model_not_loaded') {
        await engine.stop().catch(() => {});
        startup = null;
        set({ phase: 'idle' });
        preload();
      }
    }
  } finally {
    halt = null;
    const turns = state.turns.at(-1).content.trim() ? state.turns : asked;
    save(turns);
    set({ turns, busy: false });
  }
}
