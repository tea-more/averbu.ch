import { createDitherVeil } from './DitherVeil.js';
import { chipContour, MAX_OBSTACLES } from './Dither.js';
import { bounds } from './gap.js';
import { sequence } from './sequence.js';
export { loadImage } from './sequence.js';

const IDLE_MS = 3000;

const clamp = (v, l, h) => Math.min(h, Math.max(l, v));

export function framing(width, height, image, cueLimit = height, inputWidth = 0) {
  // Preserve the hands' proportions as the viewport narrows. Crop only
  // the wrists on portrait displays, keeping the fingertip gap horizontally centered.
  const aspect = width / height;
  const crop = clamp((1.25 - aspect) / 0.78, 0, 1);
  const originalScale = width / (3630 - 1280 * crop);
  const scale = originalScale * 4096 / image.width;
  // The space between the index fingers in the transparent render.
  const anchor = [image.width / 2, image.height * 683 / 1440];
  const dpr = Math.min(2, devicePixelRatio || 1, Math.max(1, Math.sqrt(5000000 / (width*height))));
  const pixel = width < 900 ? 2 : width < 1750 ? 3 : 4;
  const radius = clamp(originalScale * 601, 106, 344);
  // Only lift the sculpture when the lowest fingertip would reach the scroll cue.
  const clearance = clamp(height * 0.057, 30, 64);
  const centerY = Math.min(height * (0.63 - crop * 0.02),
    cueLimit - clearance - 490 * originalScale);
  // The fully open hand has a shorter silhouette. Keep its lower edge
  // clear of the scroll cue and let the palm sit lower on portrait displays.
  const bottom = cueLimit - clamp(.019 * height, 14, 30);
  // Frame the fingers just outside the input. On a short, wide screen the
  // forearm must still reach the right edge of the canvas.
  const fingers = -bounds.at(-1).right * 4096;
  const reach = inputWidth/2 + Math.min(32, (width-inputWidth)*.27);
  const fit = (bottom - .53*height) / 662;
  const span = (width/2 + reach + 2) / (2048 + fingers);
  const room = Math.max(fit, Math.min(span, (bottom - .46*height) / 662));
  const openScale = clamp(room, .46 * originalScale, Math.max(originalScale, reach / fingers));
  const openZoom = openScale / originalScale;
  const openShift = Math.min(0, fingers*openScale - reach);
  const openY = Math.min(height * .83, bottom - 352 * openScale);
  // The shelf between the thumb and fingertips is fixed in the final render.
  const seatY = openY - 60 * openScale;
  const thumbY = openY - 310 * openScale;
  return { width, height, dpr, scale, originalScale, pixel, radius, anchor, centerY, openY,
    openZoom, openShift, seatY, thumbY };
}

// The render includes 94 mm of downward travel at the forearm control.
// Compensate for that only in the projection. The reveal follows the wrist
// in screen coordinates, independent of the source crop or the scroll zoom.
function drop(index, begin) {
  const t = clamp((index - begin) / (60 - begin), 0, 1);
  return t*t*(3 - 2*t);
}
function palmY({centerY, openY = centerY}, index) {
  return centerY + (openY - centerY) * drop(index, 21);
}

function camera({ width, originalScale, openZoom = 1, openShift = 0 }, index) {
  const t = drop(index, 21);
  const zoom = 1 + (openZoom - 1) * t;
  const offset = Math.max(openShift * t, width / 2 + 2 - 2048 * originalScale * zoom);
  return { zoom, offset };
}

// A closed path through the fingertips, knuckles and thumbs. Coordinates are
// measured in the render relative to the fingertip gap, so it follows the crop.
const path = [
  [0, 0], [414, -74], [850, -112], [1100, -35], [815, 32],
  [525, 196], [370, -2], [22, -12], [-368, -98], [-720, -213],
  [-1090, -165], [-863, -15], [-574, 136], [-371, -39]
];

function wander(seconds, layout) {
  const { width, originalScale: scale } = layout;
  const u = seconds / 1.55;
  const waypoint = Math.floor(u), t = u - waypoint;
  const sample = (offset) => path[(waypoint + offset + path.length) % path.length];
  const a = sample(-1), b = sample(0), c = sample(1), d = sample(2);
  // Catmull–Rom keeps the speed continuous through each waypoint.
  function curve(k) {
    const m = (c[k] - a[k]) * 0.5, n = (d[k] - b[k]) * 0.5;
    const diff = c[k] - b[k];
    return b[k] + t * (m + t * (3 * diff - 2 * m - n + t * (m + n - 2 * diff)));
  }
  const reachX = curve(0) * Math.min(scale, width * .405 / 1100);
  const reachY = curve(1) * scale;
  return [width/2 + clamp(reachX, -.405*width, .405*width), layout.centerY + reachY];
}

export function compose(layout, scroll, index) {
  const { width: w, height: h, centerY, originalScale } = layout;
  const { left, right, split } = bounds[index];
  const frameWidth = 4096 * originalScale;
  const compact = w <= 740;
  const tall = compact && w / h < .72;
  const zoom = tall ? 1.12 : 1.42;
  const finalWidth = frameWidth * zoom;
  const middle = w / 2;
  // Aim the two moving silhouettes at the edges of the list, even when
  // the right fingers have extended well beyond the middle of the frame.
  const inset = tall ? .29*w : compact ? Math.min(34, .065*w) : w <= 900 ? .13*w : .171*w;
  const leftEdge = Math.min(inset, middle + left*frameWidth - .025*w);
  const rightEdge = Math.max(w-inset, middle + right*frameWidth + .025*w);
  const upper = tall ? Math.min(.148*h, .225*h - .108*finalWidth - 9)
    : h * clamp(.155 + .115 * w/h, .248, .42);
  const lower = tall ? Math.max(.846*h, .775*h + .113*finalWidth + 9) : .757*h;
  const toward = (from, to) => from + (to - from) * scroll;
  const start = camera(layout, index);
  const scale = toward(start.zoom, zoom);
  const focusY = palmY(layout, index);
  const renderedDrop = 94 * drop(index, 11) * frameWidth * scale / 1340;
  return {
    left: [toward(middle - start.offset, Math.min(middle, leftEdge - left*finalWidth)), toward(centerY, upper)],
    right: [toward(middle + start.offset, rightEdge - right*finalWidth), toward(focusY, lower) - renderedDrop],
    focusY,
    zoom: scale,
    // Never pull the departed fist back in or cut outside the source image.
    split: Math.max(split, (.5 + right)/2),
    quiet: scroll,
    ink: 1 - .20 * scroll
  };
}

// Keep the whole status row clear, including the space between controls.
// Only visible parts of individual messages displace the waves above it.
function chatObstacles(prompt, pill) {
  const clip = prompt.querySelector('.transcript')?.getBoundingClientRect();
  const boxes = [pill];
  const tools = prompt.querySelector('.chat-tools');
  if (tools) {
    const {left, top, width, height} = tools.getBoundingClientRect();
    boxes.push([left + width/2, top + height/2, width/2, height/2]);
  }
  if (!clip) return boxes;
  for (const item of prompt.querySelectorAll('.turns li, .starters button')) {
    const rect = item.getBoundingClientRect();
    const top = Math.max(clip.top, rect.top);
    const bottom = Math.min(clip.bottom, rect.bottom);
    if (bottom > top && rect.width) {
      boxes.push([rect.left + rect.width/2, (top+bottom)/2, rect.width/2, (bottom-top)/2]);
      if (boxes.length === MAX_OBSTACLES) break;
    }
  }
  return boxes;
}

// The first frame of the continuous border runs through the centers of the
// actual Bayer dots. Keep the small grid offsets until the gaps have closed.
function alignBorder(root, rect, [cx, cy, hw, hh]) {
  root.style.setProperty('--rim-left', (cx - hw - rect.left) + 'px');
  root.style.setProperty('--rim-right', (rect.right - cx - hw) + 'px');
  root.style.setProperty('--rim-top', (cy - hh - rect.top) + 'px');
  root.style.setProperty('--rim-bottom', (rect.bottom - cy - hh) + 'px');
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
  const advance = sequence(image, listeners.signal);
  const prompt = root.querySelector('.ask');
  const dock = prompt?.querySelector('.ask-dock');
  let chipBounds, fill = 0, hover = 0, overPrompt = false;
  let obstacles = [];
  let spread = control.progress, lastFraction;
  let pulse = null, index = 0;
  let displayed = image;
  const listen = (item, name, fn) => item.addEventListener(name, fn, { signal: listeners.signal });
  let layout, raf = 0, last = 0, time = 0, waveTime = -1;
  let trail = 0, dirty = true, resetMask = false;
  let x = 0, y = 0, tx = 0, ty = 0, strength = 0;
  let inside = false, keyMode = false, fresh = true;
  let roaming = false, resumeAt = 0, roamTime = 0, lastMove = performance.now();
  const wake = () => {
    if (!raf && !document.hidden) raf = requestAnimationFrame(frame);
  };

  function frame(now) {
    raf = 0;
    if (document.hidden) return;
    const dt = last ? clamp((now - last) * 0.001, 0.001, 0.1) : 1/60;
    const still = motion.matches;
    // Smooth large cache hits, but never draw ahead of downloaded bytes.
    const download = control.download ?? -1;
    fill = still ? download : Math.min(download, Math.max(0, fill) + dt / .62);
    hover += (Number(overPrompt) - hover) * (still ? 1 : 1 - Math.exp(-dt/.09));
    // A trackpad can traverse the whole page in one event. Let the camera
    // travel with the skeleton even then, in either direction.
    const goal = control.progress;
    const step = still || !control.chat ? 1 : Math.min(dt / .70, 2 / 60);
    const previous = spread;
    spread = Math.abs(goal - spread) <= step ? goal : spread + Math.sign(goal - spread) * step;
    const progress = control.chat ? spread * spread * (3 - 2 * spread) : spread;
    const gesture = advance(dt, control.chat, goal, still);
    const { source, fraction } = gesture;
    index = gesture.index;
    const pose = compose(layout, progress, index);
    // The composer moves between rendered hand poses, even at high refresh rates.
    const changed = displayed !== source || previous !== spread || lastFraction !== fraction;
    displayed = source;
    if (previous !== spread || dirty) root.style.setProperty('--spread', String(progress));
    if (lastFraction !== fraction) {
      root.style.setProperty('--gesture', String(fraction));
      lastFraction = fraction;
    }
    last = now;
    if (!still) time += dt;
    if (pulse && (still || goal > 0 || time - pulse.start >= 1.15)) pulse = null;

    // Touch devices roam whenever no finger is down. A mouse takes over
    // immediately and hands back control after three seconds of inactivity.
    const rested = mobile.matches ? !inside : !keyMode && now - lastMove >= IDLE_MS;
    const auto = !control.chat && !fraction && !progress && !still && rested && now >= resumeAt;
    if (auto) {
      roamTime += dt;
      [tx, ty] = wander(roamTime, layout);
      if (!roaming) { x = tx; y = ty; strength = 0; }
    }
    if (roaming !== auto) dirty = true;
    roaming = auto;
    const prev = [x, y];
    const follow = still ? 1 : 1 - Math.exp(-dt / (auto ? 0.08 : 0.035));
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
    if (dirty || changed || stroke || (!still && time - waveTime >= 1/36)) {
      const ripple = pulse ? [pulse.x, pulse.y, (time-pulse.start)/1.15, pulse.width, pulse.height] : null;
      const opacity = clamp(1 - 4.5*Math.max(control.scroll ?? goal, progress), 0, 1);
      // After the download the pill stays in the flow as an obstacle, even
      // while its contour changes and the hand is still turning over.
      const obstacleStrength = dock && (fill < 0 || control.chat) ? opacity : 0;
      let chip = null;
      if (dock && opacity) {
        if (dirty || changed || gesture.moving || !chipBounds) {
          const rect = dock.getBoundingClientRect();
          chipBounds = chipContour(rect, layout.pixel);
          if (fraction <= .16 && !control.scroll) alignBorder(root, rect, chipBounds);
          const pill = fraction <= .16 ? chipBounds :
            [rect.left + rect.width/2, rect.top + rect.height/2, rect.width/2, rect.height/2];
          obstacles = control.chat && fraction > .34 ? chatObstacles(prompt, pill) : [pill];
        }
        if (fraction < .16) {
          const age = pulse ? time - pulse.start : 0;
          const glint = clamp(Math.min(age/.14, (1-age)/.35), 0, 1);
          const dots = clamp((.16 - fraction)/.08, 0, 1);
          chip = [...chipBounds, opacity*(1-glint)*dots, fill, hover];
        }
      }
      veil.draw({ time, x, y, pose, source, presence: still ? 0 : strength, stroke, ripple, chip,
        obstacles, obstacleStrength });
      waveTime = time;
    }
    dirty = false;
    if (gesture.moving || spread !== goal || moving || (!still && (progress < 1 || trail || pulse))) wake();
    else last = 0;
  }
  function resize() {
    // Measure against the cover so direct links and in-progress scrolling
    // cannot change the neutral position of the fingertip gap.
    const { top, height } = cue.getBoundingClientRect();
    const cueCenter = top - cover.getBoundingClientRect().top + height / 2;
    layout = framing(Math.max(1, root.clientWidth), Math.max(1, root.clientHeight), image,
      cueCenter - 5, prompt?.offsetWidth);
    const { centerY, seatY, originalScale: scale, height: h } = layout;
    const header = labels[0].getBoundingClientRect();
    const topLimit = header.top + header.height + 44;
    const restY = Math.max(topLimit, Math.min(.38*h, centerY - 240*scale - 38));
    root.style.setProperty('--reach-y', centerY + 'px');
    root.style.setProperty('--palm-seat', seatY + 'px');
    root.style.setProperty('--thumb-y', layout.thumbY + 'px');
    root.style.setProperty('--rest-y', restY + 'px');
    root.style.setProperty('--dot-size', layout.pixel + 'px');
    veil.resize(layout, labels);
    if (!inside) {
      x = tx = layout.width / 2;
      y = ty = palmY(layout, index);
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
    if (!e.isPrimary || control.chat || index) return;
    lastMove = performance.now();
    if (e.target.closest('button, a, .panel, .ask, input, textarea, select, dialog')) {
      if (inside || roaming) leave();
      return;
    }
    keyMode = false;
    resumeAt = 0;
    const rect = root.getBoundingClientRect();
    point(e.clientX - rect.left, e.clientY - rect.top);
    // A short tap can begin and end between animation frames.
    if (e.pointerType === 'touch' && e.type === 'pointerdown') strength = 1;
  }
  function keyboard(e) {
    if (control.chat || index) return;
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
    if (!keyMode) { tx = layout.width/2; ty = palmY(layout, index); fresh = true; }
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
    if (root.matches(':focus-visible') && !inside && !control.progress && !control.chat && !index) {
      keyMode = true;
      point(layout.width / 2, palmY(layout, index));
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
  const invalidateChat = () => {
    if (!control.chat) return;
    dirty = true;
    wake();
  };
  const messages = new MutationObserver(invalidateChat);
  if (dock) {
    const highlight = event => {
      overPrompt = event.type === 'pointerenter' && event.pointerType !== 'touch';
      dirty = true;
      wake();
    };
    listen(dock, 'pointerenter', highlight);
    listen(dock, 'pointerleave', highlight);
  }
  if (prompt) {
    messages.observe(prompt, {subtree: true, childList: true, characterData: true, attributeFilter: ['style']});
    prompt.addEventListener('scroll', invalidateChat, {capture: true, signal: listeners.signal});
  }
  control.ripple = (x, y, width, height) => {
    if (motion.matches) return;
    pulse = { x, y, width, height, start: time };
    dirty = true;
    wake();
  };
  control.update = () => {
    dirty = true;
    if (control.chat && (strength || inside || roaming || trail || keyMode)) {
      inside = roaming = keyMode = false;
      resetMask = fresh = true;
      strength = trail = 0;
      tx = x;
      ty = y;
    } else if (control.progress > .01 && (inside || roaming)) leave();
    wake();
  };
  resize();
  veilCanvas.classList.add('ready');
  return () => {
    cancelAnimationFrame(raf);
    observer.disconnect();
    messages.disconnect();
    control.update = control.ripple = null;
    listeners.abort();
    veil.dispose?.();
  };
}
