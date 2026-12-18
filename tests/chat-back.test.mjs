import { test } from 'node:test';
import assert from 'node:assert/strict';
import { watchChatBack } from '../src/chat-back.js';

function surface() {
  const listeners = {};
  const box = {
    scrollTop: 0, clientHeight: 800, chat: true, closed: 0,
    closest: () => null,
    addEventListener(name, fn) { listeners[name] = fn; },
    removeEventListener(name) { delete listeners[name]; },
    wheel(timeStamp, deltaY, options) {
      listeners.wheel?.({target: box, timeStamp, deltaY, deltaX: 0, ...options});
    },
    touch(name, clientY, target = box, clientX = 0) {
      listeners[name]?.({target, touches: [{clientY, clientX}]});
    }
  };
  box.dispose = watchChatBack(box, () => box.chat, () => box.closed++);
  return box;
}

test('Only a fresh upward wheel gesture closes chat after returning from Projects', () => {
  const box = surface();
  box.scrollTop = 800;
  box.wheel(0, -850);
  box.scrollTop = 0;
  for (let t = 30; t <= 600; t += 30) box.wheel(t, -60);
  box.wheel(1000, -30);
  assert.equal(box.closed, 0);
  box.wheel(1040, -25);
  box.wheel(1080, -100);
  assert.equal(box.closed, 1);
  box.dispose();
  box.wheel(1600, -120);
  assert.equal(box.closed, 1);
});

test('Reading older turns, editing, zooming and revealing work retain native scrolling', () => {
  const box = surface();
  const log = {scrollTop: 0, scrollHeight: 450, clientHeight: 200};
  const target = {closest: selector => selector === '.transcript' ? log : null};
  box.wheel(0, -300, {target});
  log.scrollTop = -250;
  box.wheel(10, -100, {target});
  const area = {value: 'A draft', scrollHeight: 32, clientHeight: 32};
  box.wheel(300, -120, {target: {closest: selector => selector === 'textarea' ? area : null}});
  box.wheel(600, -90, {ctrlKey: true});
  box.wheel(900, -60, {deltaX: 80});
  box.wheel(1200, 100);
  box.chat = false;
  box.wheel(1500, -100);
  assert.equal(box.closed, 0);
  box.chat = true;
  box.wheel(1800, -3, {target, deltaMode: 1});
  assert.equal(box.closed, 1);
});

test('A renewed push at the oldest turn works while the previous flick is winding down', () => {
  const box = surface();
  const log = {scrollTop: -232, scrollHeight: 450, clientHeight: 200};
  const target = {closest: selector => selector === '.transcript' ? log : null};
  box.wheel(0, -92, {target});
  log.scrollTop = -249.5;
  box.wheel(15, -64, {target});
  box.wheel(30, -36, {target});
  box.wheel(45, -12, {target});
  assert.equal(box.closed, 0);
  box.wheel(61, -19, {target});
  box.wheel(78, -24, {target});
  assert.equal(box.closed, 1);
});

test('A sustained pull past the first message counts only movement at the edge', () => {
  const box = surface();
  const log = {scrollTop: -235, scrollHeight: 450, clientHeight: 200};
  const target = {closest: selector => selector === '.transcript' ? log : null};
  let consumed = 0;
  const event = {target, cancelable: true, preventDefault() { consumed++; }};
  box.wheel(0, -20, event);
  assert.equal(consumed, 0);
  log.scrollTop = -250;
  box.wheel(16, -20, event);
  assert.equal(consumed, 1);
  assert.equal(box.closed, 0);
  box.wheel(32, -22, event);
  assert.equal(box.closed, 1);
});

test('Trackpad jitter and the empty composer do not lock out a reverse swipe', () => {
  const box = surface();
  const area = {value: '', scrollHeight: 32, clientHeight: 32};
  const target = {closest: selector => selector === 'textarea' ? area : null};
  box.wheel(0, 1, {target});
  box.wheel(12, -1, {target, deltaX: 3});
  box.wheel(24, -24, {target});
  box.wheel(36, 0, {target});
  box.wheel(48, -21, {target});
  assert.equal(box.closed, 1);
});

test('Touch can scroll through the transcript and keep pulling at its top', () => {
  const box = surface();
  const log = {scrollTop: -150, scrollHeight: 450, clientHeight: 200};
  const target = {closest: selector => selector === '.transcript' ? log : null};
  box.touch('touchstart', 60, target);
  box.touch('touchmove', 130, target);
  log.scrollTop = -250;
  box.touch('touchmove', 160, target);
  box.touch('touchmove', 180, target);
  assert.equal(box.closed, 0);
  box.touch('touchmove', 204, target);
  assert.equal(box.closed, 1);
});

test('A single deliberate downward drag must begin on the chat cover', () => {
  const box = surface();
  box.scrollTop = 800;
  box.touch('touchstart', 20);
  box.scrollTop = 0;
  box.touch('touchmove', 140);
  box.touch('touchstart', 200);
  box.touch('touchmove', 140);
  box.touch('touchstart', 20);
  box.touch('touchmove', 130, box, 150);
  box.touch('touchstart', 40);
  box.touch('touchmove', 64);
  assert.equal(box.closed, 0);
  box.touch('touchmove', 120);
  box.touch('touchmove', 175);
  assert.equal(box.closed, 1);
});
