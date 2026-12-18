// Each file is a render of one articulated pose. The same frames play in
// either direction, including when a scroll or second click changes course.
export const LAST = 60;

// The poses themselves already slow near the endpoints. Blend a cubic
// ease with a little linear travel so the first movement stays responsive.
const EASE = .55;
function poseAt(position) {
  const t = position / LAST;
  return Math.round(position * (1 - EASE + EASE * t * (3 - 2*t)));
}

export async function loadImage(src) {
  const image = new Image();
  image.decoding = 'async';
  image.src = src;
  await image.decode();
  return image;
}

export function sequence(first, signal) {
  const embedded = document.getElementById('embedded-frames');
  const inline = embedded && JSON.parse(embedded.textContent);
  // Store downloaded files compressed. Decode only a small window around
  // the playhead rather than keeping 61 full-resolution RGBA images in RAM.
  const files = new Map();
  const cache = new Map([[0, first]]);
  const pending = new Set();
  const saveData = globalThis.navigator?.connection?.saveData;
  let wanted = new Set(), prefetched = false;
  let position = 0, index = 0, failed = false, returning = false;

  function file(id, priority) {
    if (!files.has(id)) {
      const path = new URL(String(id).padStart(3, '0') + '.webp', first.src);
      const request = fetch(path, {signal, priority}).then(response => {
        if (!response.ok) throw Error('Missing frame ' + id);
        return response.blob();
      }).catch(error => {
        files.delete(id);
        throw error;
      });
      files.set(id, request);
    }
    return files.get(id);
  }

  // Use two low-priority streams during the model's warm-up. A failed
  // speculative request can still be retried when the visitor opens Ask.
  async function prefetch(start) {
    try {
      for (let id = start; id <= LAST && !signal.aborted; id += 2) {
        await file(id, 'low');
      }
    } catch { /* Leave subsequent requests to playback. */ }
  }

  async function decode(id) {
    pending.add(id);
    let url;
    try {
      if (inline) {
        url = 'data:image/webp;base64,' + inline[id - 1];
      } else {
        url = URL.createObjectURL(await file(id, 'auto'));
      }
      if (!signal.aborted && wanted.has(id)) {
        const image = await loadImage(url);
        if (image.width !== first.width || image.height !== first.height) {
          throw Error('Inconsistent size at frame ' + id);
        }
        if (wanted.has(id)) cache.set(id, image);
      }
    } catch (error) {
      if (!signal.aborted && !failed) {
        failed = true;
        console.warn('Hand animation unavailable.', error);
      }
    } finally {
      if (!inline && url) URL.revokeObjectURL(url);
      pending.delete(id);
    }
  }

  function warm(direction, reduced, target) {
    wanted = new Set([0, index]);
    if (reduced) wanted.add(target);
    else {
      const count = direction ? 10 : 4;
      const ahead = direction || (index === LAST ? -1 : 1);
      for (let i = 1; i <= count; i++) wanted.add(index + ahead*i);
      for (let i = 1; i <= 3; i++) wanted.add(index - ahead*i);
    }
    for (const id of cache.keys()) if (!wanted.has(id)) cache.delete(id);
    for (const id of wanted) {
      if (pending.size >= 5) break;
      if (id > 0 && id <= LAST && !cache.has(id) && !pending.has(id)) decode(id);
    }
  }

  return function advance(dt, chat, scroll, reduced) {
    const target = chat ? LAST * (1 - scroll) : 0;
    const direction = Math.sign(target - position);
    if (scroll > 0 && chat) returning = true;
    if (!chat || (scroll === 0 && position === LAST)) returning = false;
    const seconds = scroll || returning ? .74 : chat ? 1.55 : .90;
    // Keep the time step bounded even after an expensive layout or decoding
    // stall. A fast wheel event still plays the motion all the way through.
    const step = Math.min(Math.abs(target - position), LAST * dt / seconds, 2);
    let next = reduced || step === Math.abs(target - position) ? target : position + direction * step;
    let frame = poseAt(next);
    if (!reduced && Math.abs(frame - index) > 2) {
      // The blended curve peaks at 1 + EASE/2 times normal speed. Only
      // shorten slow display ticks that would skip more than one pose.
      next = position + direction * 2 / (1 + EASE/2);
      frame = poseAt(next);
    }
    if (!failed && (direction || (!scroll && !reduced && !saveData))) {
      warm(direction, reduced, frame);
      if (!inline && !prefetched && !reduced && !saveData && !pending.size) {
        prefetched = true;
        prefetch(1);
        prefetch(2);
      }
    }
    if (cache.has(frame)) {
      index = frame;
      position = next;
    }
    // Keep the question box usable even if an artwork file fails to load.
    return {
      source: cache.get(index),
      index,
      // The composer eases this same linear clock independently.
      fraction: (failed ? target : position) / LAST,
      moving: !failed && position !== target
    };
  };
}
