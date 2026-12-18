import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chipContour } from '../src/Dither.js';
import { createCpu } from '../src/iris-cpu.js';

// A transparent source exposes the renderer's actual output one dot at a
// time, without requiring a DOM, a WebGL driver or a model download.
function paper(cell) {
  const w = 240, h = 80;
  let dots;
  const surface = {
    canvas: {}, drawImage() {}, clearRect() {},
    getImageData: () => ({data: new Uint8ClampedArray(w*h*4)}),
    putImageData({data}) { dots = new Uint32Array(data.buffer).slice(); },
  };
  const canvas = {getContext: () => surface, style: {}};
  globalThis.document = {createElement: () => canvas};
  const veil = createCpu(canvas, {width: 1, height: 1});
  veil.resize({width: w*cell, height: h*cell, pixel: cell, scale: 1, anchor: [0,0], centerY: 40*cell});
  return options => {
    veil.draw({time: 3, x: 0, y: 0, presence: 0, ...options});
    return dots;
  };
}

test('A single symmetric row of Bayer dots outlines the prompt at every site dot size', () => {
  for (const cell of [2,3,4]) {
    const draw = paper(cell);
    const box = chipContour({left: cell*34.1, top: 40*cell-24.8, width: 172*cell, height: 50},cell);
    const [x,y,hw,hh] = box;
    const idle = draw({chip: [...box,1,-1,0], obstacles: [box], obstacleStrength: 1});
    const border = 0xff959595;
    let count = 0;
    for (let i = 0; i < idle.length; i++) {
      if (idle[i] !== border) continue;
      const col = i%240, row = Math.floor(i/240);
      assert.equal(col%2 + row%2, 0);
      assert.equal(idle[240*row + (2*x/cell-1-col)], border);
      assert.equal(idle[240*(2*y/cell-1-row) + col], border);
      count++;
    }
    assert(count > 160);
    // An offset second row is particularly noticeable along the straight edges.
    for (const side of [-1,1]) {
      const line = (y + side*hh)/cell - .5;
      for (let col = 0; col < 240; col++) {
        if (Math.abs((col+.5)*cell - x) > hw-hh) continue;
        assert.equal(idle[line*240 + col], col%2 ? 0xffffffff : border);
        assert.equal(idle[(line+side)*240 + col], 0xffffffff);
      }
    }
    assert.deepEqual(draw({chip: [...box,0,1,0]}), draw({}));
  }
});

test('The ready capsule stays white while the surrounding waves move around it', () => {
  const draw = paper(3);
  const box = chipContour({left: 172, top: 95, width: 376, height: 50}, 3);
  const [cx, cy, hw, hh] = box;
  const ready = {chip: [...box,1,-1,0], obstacles: [box], obstacleStrength: 1};
  for (const time of [0,2,5]) {
    const background = draw({time});
    const prompt = draw({...ready,time});
    let bent = 0;
    for (let i = 0; i < prompt.length; i++) {
      const dx = Math.max(0, Math.abs((i%240+.5)*3 - cx) - hw + hh);
      const dy = (Math.floor(i/240)+.5)*3 - cy;
      const d = Math.hypot(dx,dy) - hh;
      if (d < -3) assert.equal(prompt[i], 0xffffffff);
      if (d > 15 && d < 70 && background[i] !== prompt[i]) bent++;
    }
    assert(bent > 40);
  }
});

test('Loading advances through the wave without painting over the unfilled side', () => {
  const draw = paper(2);
  const box = chipContour({left: 48, top: 55, width: 384, height: 50}, 2);
  const idle = draw({chip: [...box,1,-1,0]});
  const half = draw({chip: [...box,1,.5,0]});
  const full = draw({chip: [...box,1,1,0]});
  const changes = (a,b,left,right) => a.filter((p,i) =>
    i%240 >= left && i%240 < right && p !== b[i]).length;
  assert(changes(idle,half,24,108) > 100);
  assert.equal(changes(idle,half,132,216), 0);
  assert(changes(half,full,132,216) > 100);
  assert.deepEqual(draw({chip: [...box,1,.5,0]}), half);
  assert.notDeepEqual(draw({chip: [...box,1,.5,0],time: 5}), half);
});
