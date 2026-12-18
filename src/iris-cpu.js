import { textSpans, MAX_OBSTACLES } from './Dither.js';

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
  let w, h, cell, pitch, cols, rows, step, field, pattern, frame, pixels;
  let level, shape, trail, focusY, textWeight, base, geometry, boxes, raster;
  let elapsed = 0, visibility, lastObstacles;

  function resize({ width, height, pixel, scale, dpr, anchor, centerY }, labels = []) {
    const nextPitch = Math.max(1, Math.round(pixel * Math.min(2, dpr || 1)));
    if (!base || width !== base.width || height !== base.height || cell !== pixel ||
        pitch !== nextPitch || scale !== base.scale || centerY !== base.centerY ||
        anchor[0] !== base.ax || anchor[1] !== base.ay) {
      base = {width, height, scale, centerY, ax:anchor[0], ay:anchor[1]};
      geometry = null;
      visibility = lastObstacles = null;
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
      pattern = new Float32Array(cols * rows);
      level = new Float32Array(w*h);
      shape = new Float32Array(w*h);
      trail = new Float32Array(w*h);
      elapsed = 0;
      screen.imageSmoothingQuality = 'medium';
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

  function project({left, right, zoom = 1, split = .5}, source) {
    const [lx, ly] = left || [base.width/2, base.centerY];
    const [rx, ry] = right || [base.width/2, base.centerY];
    if (geometry && geometry[0] === lx && geometry[1] === ly &&
        geometry[2] === rx && geometry[3] === ry && geometry[4] === zoom &&
        geometry[5] === source && geometry[6] === split) return;
    geometry = [lx, ly, rx, ry, zoom, source, split];
    raster = source;
    const s = base.scale * zoom / cell;
    const cut = Math.round(image.width * split);
    const slices = lx === rx && ly === ry ? [[0, image.width, lx, ly]]
      : [[0, cut, lx, ly], [cut, image.width - cut, rx, ry]];
    screen.clearRect(0, 0, w, h);
    boxes = slices.map(([start, width, x, y]) => {
      const crop = [start, 0, width, image.height];
      const box = [x/cell + (start-base.ax)*s, y/cell - base.ay*s, width*s, image.height*s];
      screen.drawImage(raster, ...crop, ...box);
      return [...crop, ...box.map(v => v*pitch)];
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

  // Rebuild only when messages move. Bound each pass to the feathered
  // rectangle so the fallback doesn't test every dot against every message.
  function updateVisibility(obstacles, count) {
    const key = obstacles.join(';');
    if (key === lastObstacles) return;
    lastObstacles = key;
    visibility ??= new Float32Array(w*h);
    visibility.fill(1);
    for (let k = 0; k < count; k++) {
      const [cx, cy, hw, hh] = obstacles[k];
      const r = Math.min(k === 0 ? 29 : 16, hw, hh);
      const x0 = Math.max(0, Math.floor((cx - hw - 14) / cell));
      const x1 = Math.min(w, Math.ceil((cx + hw + 14) / cell));
      const y0 = Math.max(0, Math.floor((cy - hh - 14) / cell));
      const y1 = Math.min(h, Math.ceil((cy + hh + 14) / cell));
      for (let j = y0; j < y1; j++) {
        const dy = Math.max(0, Math.abs((j+.5)*cell - cy) - hh + r);
        for (let i = x0; i < x1; i++) {
          const dx = Math.max(0, Math.abs((i+.5)*cell - cx) - hw + r);
          const edge = Math.sqrt(dx*dx + dy*dy) - r;
          const p = j*w + i;
          visibility[p] = Math.min(visibility[p], smooth(clamp((edge+1)/15)));
        }
      }
    }
  }

  function draw({time, x, y, presence, stroke, pose = {}, source = image, ripple, chip,
                 obstacles = [], obstacleStrength = 0}) {
    project(pose, source);
    focusY = 0.5 - (pose.focusY ?? base.centerY) / base.height;
    if (stroke) brush(stroke);
    const {quiet = 0, ink = 1} = pose;
    const gain = 1 - clamp(quiet);
    const [cx, cy, hw, hh, opacity, progress, hover] = chip ?? [0,0,0,0,0,-1,0];
    const loading = opacity > 0 && progress >= 0 && progress <= 1;
    const x0 = Math.floor((cx-hw)/cell) - 3, x1 = Math.ceil((cx+hw)/cell) + 3;
    const shades = [0xffffffff, 0xffdedede, 0xffbcbcbc];
    let showing = false;
    const t = time * 0.05, ratio = w / h;
    const count = obstacleStrength ? Math.min(MAX_OBSTACLES, obstacles.length) : 0;
    if (count) updateVisibility(obstacles, count);
    const [rx, ry, age, rw = 0, rh = 0] = ripple ?? [0,0,0];
    const corner = Math.min(rw, rh)/2;
    const radius = Math.min(285, Math.max(126,.24*base.width)) * age * (1.6 - .6*age);
    const crest = .22*smooth(clamp(age/.08))*(1-smooth(clamp((age-.15)/.85)));
    const mx = (x/cell - 0.5*w)/h, my = 0.5 - y/(cell*h);
    for (let j = 0; j < rows; j++) {
      const v = 0.5 - (j*step + 0.5)/h;
      for (let i = 0; i < cols; i++) {
        const u = (i*step + 0.5)/h - 0.5*ratio;
        const px = (i*step+.5)*cell, py = (j*step+.5)*cell;
        // Follow the same deflected coordinates as the GPU at noise resolution.
        let sx = 0, sy = 0, nearest = 88, total = 0;
        for (let k = 0; k < count; k++) {
          const box = obstacles[k];
          const dx = px-box[0], dy = py-box[1];
          const qx = Math.abs(dx)-box[2], qy = Math.abs(dy)-box[3];
          if (qx >= 88 || qy >= 88) continue;
          const r = Math.min(k === 0 ? 29 : 16,box[2],box[3]);
          const ex = Math.max(0,qx+r), ey = Math.max(0,qy+r);
          const len = Math.sqrt(ex*ex+ey*ey), d = len-r;
          nearest = Math.min(nearest,d);
          const nx = Math.sign(dx)*ex/Math.max(len,.001);
          const ny = Math.sign(dy)*ey/Math.max(len,.001);
          const drift = (k === 0 ? 14 : 9)*Math.sin(.85*time + .012*(dy*nx - dx*ny));
          const weight = 1-smooth(clamp(d/88));
          const bend = k === 0 ? 31 : 22;
          sx += weight*(bend*nx - drift*ny);
          sy += weight*(bend*ny + drift*nx);
          total += weight;
        }
        const shift = obstacleStrength/(base.height*Math.max(1,total));
        const p = (u-sx*shift)*1.55 + 1.4, q = (v+sy*shift)*1.55 - 2.3;
        const warp = cloud(p-t, q-t) * 1.55;
        const f = cloud(p+warp, q+warp);
        // Retain the unattenuated noise for the moving edge of the loading ink.
        if (loading) pattern[j*cols+i] = f*1.55;
        const margin = Math.min(1, 4.5 * (u*u + 2*(v-focusY)**2));
        const paper = 0.30 + 0.70 * smooth(clamp((0.5-v-0.065) / 0.285));
        const erase = Math.max(0, 1 - ((mx-u)**2 + (my-v)**2) / 0.09);
        const boost = 1 + .38*obstacleStrength*(1-smooth(clamp(nearest/68)));
        let density = Math.min(.85, Math.max(0,f-.09) * (.42 + 1.11*margin))
          * paper * boost * (1 - presence*erase*erase);
        if (ripple) {
          const dx = Math.max(0, Math.abs(px-rx) - rw/2 + corner);
          const dy = Math.max(0, Math.abs(py-ry) - rh/2 + corner);
          const offset = Math.abs(Math.sqrt(dx*dx + dy*dy) - corner - radius);
          density += crest * (1-smooth(clamp(offset / (15 + 12*age))));
        }
        field[j*cols+i] = Math.min(1,density)*gain;
      }
    }
    // Mix the sculpture with the wave first, then threshold the entire field
    // on one upper-left-anchored 8x8 Bayer lattice.
    for (let j = 0; j < h; j++) {
      const base = Math.floor(j/step)*cols, fy = (j%step)/step, row = (j & 7)<<3;
      const dy = (j+.5)*cell-cy;
      const chipRow = opacity > 0 && Math.abs(dy) <= hh + 2.5*cell;
      const front = chipRow && loading ? (2*hw+30)*progress - hw - 15
        + 16*noise(dy*.054+time*.71, time*.68+3.1) : 0;
      let wave = field[base]*(1-fy) + field[base+cols]*fy;
      for (let start = 0, k = base+1; start < w; start += step, k++) {
        const right = field[k]*(1-fy) + field[k+cols]*fy;
        const delta = (right-wave)/step, end = Math.min(start+step,w);
        for (let i = start; i < end; i++, wave += delta) {
          const p = j*w+i;
          const clearance = gain + quiet * smooth(clamp(textWeight[p]/.18));
          const mass = shape[p]*ink*clearance, threshold = bayer[row | (i & 7)];
          let local = wave, fade = 1, outline = 0;
          if (chipRow && i >= x0 && i < x1) {
            const x = (i+.5)*cell-cx, dx = Math.max(0, Math.abs(x)-hw+hh);
            const dist = Math.sqrt(dx*dx + dy*dy), d = dist - hh;
            if (threshold < .25 && Math.abs(d)*dist < cell*Math.max(dx,Math.abs(dy))) outline = opacity;
            fade -= opacity*.55*(1-smooth(clamp((Math.abs(d)-.5*cell)/(1.1*cell))));
            if (loading && d < 0) {
              // Sample the same coarse pattern as the wave, before the focus fade.
              const fx = (i-start)/step;
              const a = pattern[k-1]*(1-fy) + pattern[k+cols-1]*fy;
              const b = pattern[k]*(1-fy) + pattern[k+cols]*fy;
              const f = a + (b-a)*fx;
              const distance = x - front - 5*(f-.5);
              const fill = (1-smooth(clamp((distance+5)/10)))
                * smooth(clamp(-d/cell)) * opacity;
              const wash = .41 + .42*smooth(clamp((f-.14)/.79))
                + .14*(1-smooth(clamp(Math.abs(distance+5)/14)));
              local += Math.max(0, wash-wave)*fill;
            }
          }
          const volume = 0.87*level[p] + (0.11 + 0.18*level[p])*local;
          const show = count ? 1 - obstacleStrength*(1-visibility[p]) : 1;
          const density = ((1-mass)*local*textWeight[p] + mass*volume)*show*fade;
          if (mass > 0 && (trail[p]-elapsed)*1.6*show >= threshold) {
            pixels[p] = 0;
            showing = true;
          } else {
            const shade = shades[Math.floor(Math.min(1,density)*2 + 1 - threshold)];
            if (outline) {
              const gray = Math.round((shade & 255)*(1-outline) + (149-44*hover)*outline);
              pixels[p] = 0xff000000 | gray*0x010101;
            } else pixels[p] = shade;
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
      for (const box of boxes) output.drawImage(raster, ...box);
      output.globalAlpha = 1;
    }
    output.imageSmoothingEnabled = false;
    output.drawImage(screen.canvas, 0, 0, canvas.width, canvas.height);
  }
  return { resize, draw };
}
