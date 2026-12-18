import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { sequence, LAST } from '../src/sequence.js';
import { compose, framing } from '../src/art.js';
import { bounds } from '../src/gap.js';

const poster = { width: 2048, height: 720, src: 'https://local.test/frames/000.webp' };

test('All 61 poses have the same dimensions and a clean cut between hands', () => {
  assert.equal(bounds.length, LAST + 1);
  for (let i = 0; i <= LAST; i++) {
    const bytes = readFileSync(new URL('../public/frames/' + String(i).padStart(3,'0') + '.webp', import.meta.url));
    assert.equal(bytes.toString('ascii', 8, 16), 'WEBPVP8X');
    assert.equal(bytes.readUIntLE(24,3) + 1, poster.width);
    assert.equal(bytes.readUIntLE(27,3) + 1, poster.height);
    const {left, split, right} = bounds[i];
    assert(left < split - .5 && split - .5 < right);
  }
});

test('The input rests inside the palm with the tools clear of the scroll cue', () => {
  globalThis.devicePixelRatio = 2;
  for (const [w,h] of [[320,568],[390,844],[768,1024],[844,390],[1280,720],[1440,900],[2560,1080]]) {
    const limit = h * .92 - 8;
    const input = w <= 650 ? Math.min(390, w - 42) : Math.max(360, Math.min(470, w * .32));
    const layout = framing(w,h,poster,limit,input);
    const palm = compose(layout,0,LAST);
    const scale = layout.originalScale * palm.zoom;
    const top = layout.openY - 310 * scale;
    assert(top >= h * .46 - .01, w + '×' + h);
    assert(Math.abs(layout.thumbY - top) < .01);
    const tip = palm.right[0] + bounds[LAST].right * 4096 * scale;
    assert(tip >= 0 && tip <= (w - input)/2, w + '×' + h + ' fingertip ' + tip);
    const bottom = layout.openY + 352 * scale;
    assert(bottom <= limit - 14 + 1e-6);
    const seat = (layout.seatY - top) / (bottom - top);
    assert(seat > .36 && seat < .4, w + '×' + h);
    assert(layout.seatY - 29 > top);
    assert(layout.seatY + (h < 570 ? 55 : 68) < limit - 16);
    assert(palm.right[0] + 2048 * scale >= w);
    assert(palm.left[0] + bounds[LAST].left * 4096 * scale < 0);
    const spread = compose(layout,1,0);
    assert(spread.left[0] < w/2 && spread.right[0] > w/2);
  }
});

function playback(t) {
  const requests = new Set();
  globalThis.document = { getElementById: () => null };
  globalThis.fetch = async url => {
    assert(!requests.has(url.href));
    requests.add(url.href);
    return {ok:true, blob:async () => new Blob()};
  };
  globalThis.Image = class {width = poster.width; height = poster.height; async decode() {}};
  const abort = new AbortController();
  t.after(() => abort.abort());
  return { advance: sequence(poster, abort.signal), requests };
}

test('Click opens, holds, reverses for work and resumes without a second fetch', async t => {
  const { advance, requests } = playback(t);
  async function run(chat, scroll, frames, reduce = false) {
    const poses = [];
    for (let i = 0; i < frames; i++) {
      poses.push(advance(1/60,chat,scroll,reduce).index);
      await new Promise(resolve => setImmediate(resolve));
    }
    return poses;
  }
  assert((await run(false,0,150)).every(i=>i===0));
  const opening = await run(true,0,110);
  assert.equal(opening.at(-1),LAST);
  assert(opening.includes(30));
  assert((await run(true,0,240)).every(i=>i===LAST));
  const away = await run(true,1,65);
  assert.equal(away.at(-1),0);
  assert(away.every((p,i)=>!i || (p<=away[i-1] && p>=away[i-1]-2)));
  assert.equal((await run(true,0,65)).at(-1),LAST);
  assert.equal((await run(false,0,75)).at(-1),0);
  const still = await run(true,0,10,true);
  assert.equal(still.at(-1),LAST);
  assert(still.every(i=>i===0 || i===LAST));
  assert.equal(requests.size,LAST);
});

test('Poses ease in and out in both directions while the composer clock stays linear', async t => {
  const { advance } = playback(t);
  for (const open of [true, false]) {
    const duration = open ? 1.55 : .9;
    const poses = [];
    for (let i = 1; i <= LAST; i++) {
      const { index, fraction } = advance(duration / LAST, open, 0, false);
      assert(Math.abs(fraction - (open ? i : LAST-i)/LAST) < 1e-8);
      poses.push(open ? index : LAST-index);
      await new Promise(resolve => setImmediate(resolve));
    }
    assert(poses[2] > 0);
    assert(poses[14] < 14);
    assert.equal(poses[29], 30);
    assert(poses[44] > 46);
    assert.equal(poses.at(-1), LAST);
  }
});

test('Slow frames and mid-turn reversals never jump or continue the old motion', async t => {
  const { advance } = playback(t);
  let previous = 0;
  for (const [chat, scroll, ticks] of [[true,0,17], [false,0,6], [true,0,8], [true,1,45], [true,0,45]]) {
    const direction = chat && !scroll ? 1 : -1;
    const start = previous;
    for (let i = 0; i < ticks; i++) {
      const { index } = advance(.1, chat, scroll, false);
      const step = direction * (index - previous);
      assert(step >= 0 && step <= 2);
      previous = index;
      await new Promise(resolve => setImmediate(resolve));
    }
    assert(direction * (previous - start) > 0);
    if (ticks === 45) assert.equal(previous, scroll ? 0 : LAST);
  }
});
