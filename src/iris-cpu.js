import { textSpans } from './Dither.js';

// Canvas 2D counterpart to the Dither wave. The noise is sampled on a coarse
// lattice, but the ordered dots always stay fixed to the screen.
const bayer = new Float32Array(64);
const gradients = new Float32Array(512);
for (let i = 0; i < 64; i++) {
  const y = i >> 3, v = (i & 7) ^ y;
  const m = ((v & 1) << 5) | ((y & 1) << 4) | ((v & 2) << 2) |
    ((y & 2) << 1) | ((v & 4) >> 1) | ((y & 4) >> 2);
  bayer[i] = (m + 0.5) / 64;
}
for (let i = 0; i < 256; i++) {
  const angle = 2 * Math.PI * ((Math.imul(i * i + 31 * i, 0x9e3779b1) >>> 0) / 4294967296);
  gradients[i * 2] = Math.cos(angle);
  gradients[i * 2 + 1] = Math.sin(angle);
}

function dot(i, j, x, y) {
  const k = ((i * 47 + j * 97) & 255) * 2;
  return gradients[k] * x + gradients[k + 1] * y;
}

function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y);
  x -= i;
  y -= j;
  const u = x * x * (3 - 2 * x), v = y * y * (3 - 2 * y);
  const a = (1 - u) * dot(i, j, x, y) + u * dot(i + 1, j, x - 1, y);
  const b = (1 - u) * dot(i, j + 1, x, y - 1) + u * dot(i + 1, j + 1, x - 1, y - 1);
  return a + (b - a) * v;
}

function cloud(x, y) {
  return Math.abs(noise(x, y)) + 0.3 * Math.abs(noise(3 * x, 3 * y))
    + 0.09 * Math.abs(noise(9 * x, 9 * y));
}

const clamp = x => Math.max(0, Math.min(1, x));
const smooth = x => x * x * (3 - 2 * x);

function layer(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas.getContext('2d', { willReadFrequently: true });
}

export function createCpu(canvas, image) {
  const output = canvas.getContext('2d', {alpha: false});
  const screen = layer(1, 1);
  let w, h, cell, pitch, cols, rows, step, field, frame, pixels;
  let level, shape, trail, focusY, textWeight, base, geometry, preview, boxes;
  let elapsed = 0;

  function resize({ width, height, pixel, scale, dpr, anchor, centerY }, labels = []) {
    const nextPitch = Math.max(1, Math.round(pixel * Math.min(2, dpr || 1)));
    if (!base || width !== base.width || height !== base.height || cell !== pixel ||
        pitch !== nextPitch || scale !== base.scale || centerY !== base.centerY ||
        anchor[0] !== base.ax || anchor[1] !== base.ay) {
      base = {width, height, scale, centerY, ax:anchor[0], ay:anchor[1]};
      geometry = null;
      focusY = 0.5 - centerY / height;
      cell = pixel;
      pitch = nextPitch;
      w = Math.ceil(width / cell);
      h = Math.ceil(height / cell);
      screen.canvas.width = w;
      screen.canvas.height = h;
      canvas.width = w * pitch;
      canvas.height = h * pitch;
      canvas.style.width = w * cell + 'px';
      canvas.style.height = h * cell + 'px';
      step = Math.max(4, Math.ceil(Math.sqrt(w * h / 11000)));
      cols = Math.ceil(w / step) + 1;
      rows = Math.ceil(h / step) + 1;
      field = new Float32Array(cols * rows);
      level = new Float32Array(w*h);
      shape = new Float32Array(w*h);
      trail = new Float32Array(w*h);
      elapsed = 0;
      // A small mip covers the largest zoom. Only the reveal needs the full image.
      const mw = Math.min(image.width, 2 * Math.ceil(image.width * scale / cell));
      const mip = layer(mw, Math.max(1, Math.round(mw * image.height / image.width)));
      mip.imageSmoothingQuality = 'high';
      mip.drawImage(image, 0, 0, mw, mip.canvas.height);
      preview = mip.canvas;
    }
    const n = w*h;
    // Keep the fallback on the same dot lattice, precomputing the fades once.
    textWeight = new Float32Array(n).fill(1);
    const falloff = Math.min(142, Math.max(54, width * 0.08));
    for (const [left, right, cy, size] of textSpans(labels)) {
      const inner = size * 1.65, outer = inner + falloff;
      const start = Math.max(0, Math.floor((left - outer / 0.82) / cell));
      const end = Math.min(w, Math.ceil((right + outer / 0.82) / cell));
      for (let j = Math.max(0, Math.floor((cy - outer) / cell)); j < h && j * cell < cy + outer; j++) {
        const dy = (j + 0.5) * cell - cy;
        if (Math.abs(dy) > outer) continue;
        for (let i = start; i < end; i++) {
          const x = (i + 0.5) * cell;
          const d = Math.hypot(0.82 * Math.max(0, left - x, x - right), dy);
          const k = j * w + i;
          textWeight[k] = Math.min(textWeight[k], smooth(clamp((d - inner) / falloff)));
        }
      }
    }
  }

  function project({left, right, zoom = 1}) {
    const [lx, ly] = left || [base.width/2, base.centerY];
    const [rx, ry] = right || [base.width/2, base.centerY];
    if (geometry && geometry[0] === lx && geometry[1] === ly &&
        geometry[2] === rx && geometry[3] === ry && geometry[4] === zoom) return;
    geometry = [lx, ly, rx, ry, zoom];
    const s = base.scale * zoom / cell;
    const half = image.width / 2;
    boxes = [
      [lx/cell - base.ax*s, ly/cell - base.ay*s, half*s, image.height*s],
      [rx/cell + (half-base.ax)*s, ry/cell - base.ay*s, half*s, image.height*s]
    ];
    screen.clearRect(0, 0, w, h);
    boxes.forEach((box, i) => {
      screen.drawImage(preview, i*preview.width/2, 0, preview.width/2, preview.height, ...box);
      boxes[i] = [i*half, 0, half, image.height, ...box.map(v => v*pitch)];
    });
    frame = screen.getImageData(0, 0, w, h);
    pixels = new Uint32Array(frame.data.buffer);
    const data = frame.data;
    for (let k = 0; k < pixels.length; k++) {
      const i = 4*k;
      shape[k] = smooth(clamp((data[i+3]/255 - 0.06)/0.88));
      if (!shape[k]) continue;
      const luma = (0.2126*data[i] + 0.7152*data[i+1] + 0.0722*data[i+2])/255;
      level[k] = 0.09 + 0.90*(1 - smooth(clamp((luma - 0.13)/0.79)));
    }
  }

  // The veil lives in viewport space. Storing each cell's expiry lets a moving
  // silhouette cross the brush path without dragging stale color along with it.
  function brush({from, to, radius, strength, fade}) {
    if (fade >= 1) { trail.fill(0); elapsed = 0; }
    else elapsed += fade;
    if (!strength) return;
    const dx = to[0] - from[0], dy = to[1] - from[1];
    const inv = 1 / Math.max(dx*dx + dy*dy, 0.0001);
    const extent = Math.max(1, radius * 0.51) * 1.6;
    const x0 = Math.max(0, Math.floor((Math.min(from[0],to[0])-radius)/cell));
    const x1 = Math.min(w, Math.ceil((Math.max(from[0],to[0])+radius)/cell));
    const y0 = Math.max(0, Math.floor((Math.min(from[1],to[1])-radius)/cell));
    const y1 = Math.min(h, Math.ceil((Math.max(from[1],to[1])+radius)/cell));
    for (let j = y0; j < y1; j++) {
      const y = (j+0.5)*cell - from[1];
      for (let i = x0; i < x1; i++) {
        const x = (i+0.5)*cell - from[0], k = j*w+i;
        const t = clamp((x*dx + y*dy) * inv);
        const a = x - dx*t, b = y - dy*t;
        const hit = clamp((radius - Math.sqrt(a*a + b*b)) / extent);
        trail[k] = Math.max(trail[k], elapsed + hit * strength);
      }
    }
  }

  function draw({time, x, y, presence, stroke, pose = {}}) {
    project(pose);
    if (stroke) brush(stroke);
    const {quiet = 0, ink = 1} = pose;
    const gain = 1 - clamp(quiet);
    const shades = [0xffffffff, 0xffdedede, 0xffbcbcbc];
    let showing = false;
    const t = time * 0.05, ratio = w / h;
    const mx = (x/cell - 0.5*w)/h, my = 0.5 - y/(cell*h);
    for (let j = 0; j < rows; j++) {
      const v = 0.5 - (j*step + 0.5)/h;
      for (let i = 0; i < cols; i++) {
        const u = (i*step + 0.5)/h - 0.5*ratio;
        const p = u * 1.55 + 1.4, q = v * 1.55 - 2.3;
        const warp = cloud(p-t, q-t) * 1.55;
        const f = cloud(p+warp, q+warp);
        const margin = Math.min(1, 4.5 * (u*u + 2*(v-focusY)**2));
        const paper = 0.30 + 0.70 * smooth(clamp((0.5-v-0.065) / 0.285));
        const erase = Math.max(0, 1 - ((mx-u)**2 + (my-v)**2) / 0.09);
        field[j*cols+i] = Math.min(0.85, Math.max(0,f-0.09) * (0.42 + 1.11*margin))
          * paper * gain * (1 - presence*erase*erase);
      }
    }
    // Mix the sculpture with the wave first, then threshold the entire field
    // on one upper-left-anchored 8x8 Bayer lattice.
    for (let j = 0; j < h; j++) {
      const base = Math.floor(j/step)*cols, fy = (j%step)/step, row = (j & 7)<<3;
      let wave = field[base]*(1-fy) + field[base+cols]*fy;
      for (let start = 0, k = base+1; start < w; start += step, k++) {
        const right = field[k]*(1-fy) + field[k+cols]*fy;
        const delta = (right-wave)/step, end = Math.min(start+step,w);
        for (let i = start; i < end; i++, wave += delta) {
          const p = j*w+i;
          const mass = shape[p]*ink, threshold = bayer[row | (i & 7)];
          const volume = 0.87*level[p] + (0.11 + 0.18*level[p])*wave;
          const density = (1-mass)*wave*textWeight[p] + mass*volume;
          if (mass > 0 && (trail[p]-elapsed)*1.6 >= threshold) {
            pixels[p] = 0;
            showing = true;
          } else {
            pixels[p] = shades[Math.floor(Math.min(1,density)*2 + 1 - threshold)];
          }
        }
        wave = right;
      }
    }
    screen.putImageData(frame, 0, 0);
    if (showing) {
      output.fillStyle = '#fff';
      output.fillRect(0, 0, canvas.width, canvas.height);
      output.imageSmoothingEnabled = true;
      output.globalAlpha = ink;
      for (const box of boxes) output.drawImage(image, ...box);
      output.globalAlpha = 1;
    }
    output.imageSmoothingEnabled = false;
    output.drawImage(screen.canvas, 0, 0, canvas.width, canvas.height);
  }
  return { resize, draw };
}
