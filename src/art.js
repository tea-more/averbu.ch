import { createDitherVeil } from './DitherVeil.js';

const clamp = (v, l, h) => Math.min(h, Math.max(l, v));
// With a mouse, the reveal starts wandering once the cursor has rested this long.
const IDLE_MS = 3000;

export async function loadImage(src) {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}

function framing(width, height, cueLimit = height) {
  // Preserve the hands' proportions as the viewport narrows. Crop only
  // the wrists on portrait displays, keeping the fingertip gap horizontally centered.
  const aspect = width / height;
  const crop = clamp((1.25 - aspect) / 0.78, 0, 1);
  const scale = width / (3630 - 1280 * crop);
  // The space between the index fingers in the transparent render.
  const anchor = [2046.5, 683];
  const dpr = Math.min(2, devicePixelRatio || 1, Math.max(1, Math.sqrt(5000000 / (width*height))));
  const pixel = width < 900 ? 2 : width < 1750 ? 3 : 4;
  const radius = clamp(scale * 601, 106, 344);
  // Only lift the sculpture when the lowest fingertip would reach the scroll cue.
  const clearance = clamp(height * 0.057, 30, 64);
  const centerY = Math.min(height * (0.63 - crop * 0.02),
    cueLimit - clearance - 454 * scale);
  return { width, height, dpr, scale, pixel, radius, anchor, centerY };
}

// A closed path through the fingertips, knuckles and thumbs. Coordinates are
// measured in the render relative to the fingertip gap, so it follows the crop.
const path = [
  [0, 0], [414, -74], [850, -112], [1100, -35], [815, 32],
  [525, 196], [370, -2], [22, -12], [-368, -98], [-720, -213],
  [-1090, -165], [-863, -15], [-574, 136], [-371, -39]
];

function wander(seconds, { width, centerY, scale }) {
  const u = seconds / 1.55;
  const index = Math.floor(u), t = u - index;
  const sample = (offset) => path[(index + offset + path.length) % path.length];
  const a = sample(-1), b = sample(0), c = sample(1), d = sample(2);
  // Catmull–Rom keeps the speed continuous through each waypoint.
  function curve(k) {
    const m = (c[k] - a[k]) * 0.5, n = (d[k] - b[k]) * 0.5;
    const diff = c[k] - b[k];
    return b[k] + t * (m + t * (3 * diff - 2 * m - n + t * (m + n - 2 * diff)));
  }
  return [width / 2 + curve(0) * Math.min(scale, width * 0.405 / 1100),
    centerY + curve(1) * scale];
}

function compose({ width: w, height: h, centerY }, progress) {
  const narrow = w <= 740;
  const span = (narrow ? .21 : w <= 900 ? .37 : .329) * progress * w;
  const toward = target => centerY + (target*h - centerY)*progress;
  // Leave room for the wordmark as the projected finger gets taller on wide screens.
  const upper = narrow ? .148 : clamp(.155 + .086 * w/h, .248, .4);
  return {
    left: [w/2 - span, toward(upper)],
    right: [w/2 + span, toward(narrow ? .846 : .757)],
    zoom: 1 + .42 * progress,
    quiet: progress,
    ink: 1 - .20 * progress
  };
}

export function mount(root, image, control) {
  const veilCanvas = root.querySelector('.fresco');
  const veil = createDitherVeil(veilCanvas, image);
  const cover = root.querySelector('.cover');
  const cue = cover.querySelector('.cue');
  const labels = [root.querySelector('header h1'), root.querySelector('header .socials'), cue];
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const mobile = matchMedia('(hover: none) and (pointer: coarse)');
  const listeners = new AbortController();
  const listen = (item, name, fn) => item.addEventListener(name, fn, { signal: listeners.signal });
  let layout, raf = 0, last = 0, time = 0, waveTime = -1;
  let trail = 0, dirty = true, resetMask = false;
  let x = 0, y = 0, tx = 0, ty = 0, strength = 0;
  let inside = false, keyMode = false, fresh = true;
  let roaming = false, roamTime = 0, resumeAt = 0, lastMove = performance.now();
  const wake = () => {
    if (!raf && !document.hidden) raf = requestAnimationFrame(frame);
  };

  function frame(now) {
    raf = 0;
    if (document.hidden) return;
    const dt = last ? clamp((now - last) * 0.001, 0.001, 0.1) : 1/60;
    const progress = control.progress;
    const still = motion.matches;
    const pose = compose(layout, progress);
    last = now;
    if (!still) time += dt;
    // Touch screens wander whenever no finger is down. With a mouse, wander once
    // the cursor has rested, whether it sits over the hands or has left the page.
    const rested = mobile.matches ? !inside : !keyMode && now - lastMove >= IDLE_MS;
    const auto = !control.progress && !still && rested && now >= resumeAt;
    if (auto) {
      roamTime += dt;
      [tx, ty] = wander(roamTime, layout);
      // Resume without painting a long line from the last pointer location, and
      // fade the brush in so a resting cursor's reveal doesn't jump to the path.
      if (!roaming) { x = tx; y = ty; strength = 0; }
    }
    if (roaming !== auto) dirty = true;
    roaming = auto;
    const prev = [x, y];
    const follow = still ? 1 : 1 - Math.exp(-dt / 0.035);
    x += (tx - x) * follow;
    y += (ty - y) * follow;
    const ramp = auto ? 0.34 : inside ? 0.095 : 0.115;
    strength += ((inside || auto ? 1 : 0) - strength) * (still ? 1 : 1 - Math.exp(-dt / ramp));
    if (strength < 0.002) strength = 0;
    if (strength > 0.998) strength = 1;

    // The veil sleeps after the one-second trail has faded. The slower
    // background keeps drifting independently while this tab is visible.
    const moving = auto || Math.hypot(tx-x, ty-y) > 0.08 || (strength > 0 && strength < 1);
    if (strength && (moving || dirty)) trail = 1.1;
    if (still) trail = 0;
    let stroke = null;
    if (dirty || trail > 0 || moving) {
      stroke = {
        from: still ? [x,y] : prev, to: [x,y],
        strength, radius: layout.radius * (0.45 + 0.55 * strength),
        fade: still || resetMask ? 1 : dt
      };
      trail = Math.max(0, trail - dt);
      resetMask = false;
    }
    if (dirty || stroke || (!still && time - waveTime >= 1/36)) {
      veil.draw({ time, x, y, pose, presence: still ? 0 : strength, stroke });
      waveTime = time;
    }
    dirty = false;
    if (moving || (!still && (progress < 1 || trail))) wake();
    else last = 0;
  }
  function resize() {
    // Measure against the cover so direct links and in-progress scrolling
    // cannot change the neutral position of the fingertip gap.
    const { top, height } = cue.getBoundingClientRect();
    const cueCenter = top - cover.getBoundingClientRect().top + height / 2;
    layout = framing(Math.max(1, root.clientWidth), Math.max(1, root.clientHeight), cueCenter - 5);
    veil.resize(layout, labels);
    if (!inside) {
      x = tx = layout.width / 2;
      y = ty = layout.centerY;
      roaming = false;
    }
    dirty = true;
    wake();
  }
  function point(px, py) {
    tx = clamp(px, 0, layout.width);
    ty = clamp(py, 0, layout.height);
    if (fresh || roaming) {
      x = tx;
      y = ty;
      fresh = false;
    }
    roaming = false;
    inside = dirty = true;
    wake();
  }
  function leave() {
    if (inside || roaming) {
      trail = 1.1;
      resumeAt = performance.now() + 2100;
    }
    fresh = dirty = true;
    keyMode = inside = false;
    wake();
  }
  function pointer(e) {
    if (!e.isPrimary) return;
    lastMove = performance.now();
    if (e.target.closest('button, a, .panel, input, dialog')) { if (inside) leave(); return; }
    keyMode = false;
    resumeAt = 0;
    const rect = root.getBoundingClientRect();
    point(e.clientX - rect.left, e.clientY - rect.top);
    // A short tap can begin and end between animation frames.
    if (e.pointerType === 'touch' && e.type === 'pointerdown') strength = 1;
  }
  function keyboard(e) {
    if (e.target !== root || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'Escape') {
      leave();
      resumeAt = Infinity;
      return;
    }
    const directions = { ArrowLeft: [-1,0], ArrowRight: [1,0], ArrowUp: [0,-1], ArrowDown: [0,1] };
    const step = directions[e.key];
    if (step && !keyMode) return;
    const toggle = e.key === ' ' || e.key === 'Enter';
    if (!step && !toggle) return;
    e.preventDefault();
    if (toggle && e.repeat) return;
    if (keyMode && toggle) return leave();
    if (!keyMode) { tx = layout.width/2; ty = layout.centerY; fresh = true; }
    keyMode = true;
    const d = layout.radius * 0.38;
    point(tx + (step?.[0] ?? 0) * d, ty + (step?.[1] ?? 0) * d);
  }
  listen(root, 'pointermove', pointer);
  listen(root, 'pointerdown', pointer);
  listen(root, 'pointerleave', leave);
  listen(root, 'pointercancel', leave);
  listen(root, 'pointerup', e => { if (e.pointerType !== 'mouse') leave(); });
  listen(window, 'keydown', keyboard);
  listen(window, 'blur', leave);
  listen(root, 'focus', () => {
    if (root.matches(':focus-visible') && !inside && !control.progress) {
      keyMode = true;
      point(layout.width / 2, layout.centerY);
    }
  });
  listen(root, 'blur', leave);
  listen(document, 'visibilitychange', () => {
    last = 0;
    if (document.hidden) {
      cancelAnimationFrame(raf);
      raf = 0;
      leave();
      strength = trail = 0;
      resetMask = true;
    }
    else { dirty = true; wake(); }
  });
  const preferencesChanged = () => {
    resetMask = dirty = true;
    if (!inside) { strength = trail = 0; roaming = false; }
    wake();
  };
  listen(motion, 'change', preferencesChanged);
  listen(mobile, 'change', preferencesChanged);
  // Measure the canvas and all three quiet areas again after font or layout changes.
  const observer = new ResizeObserver(resize);
  observer.observe(root);
  observer.observe(cover);
  labels.forEach(label => observer.observe(label));
  control.update = () => {
    dirty = true;
    if (control.progress > .01 && (inside || roaming)) leave();
    wake();
  };
  resize();
  veilCanvas.classList.add('ready');
  return () => {
    cancelAnimationFrame(raf);
    observer.disconnect();
    control.update = null;
    listeners.abort();
    veil.dispose?.();
  };
}
