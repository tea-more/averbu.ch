// One texture feeds both the low-resolution Bayer field and the full-resolution
// hover pass. Both project the same unmodified frame throughout the scroll.
import { RenderTarget, Texture } from 'ogl';
import { createStage } from './gpu.js';
import { maskFragment, bayer } from './shaders.js';
import { dither, projection, textSpans, MAX_OBSTACLES } from './Dither.js';
import { createCpu } from './iris-cpu.js';

const viewFragment = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D tScreen;
uniform sampler2D tImage;
uniform sampler2D tMask;
uniform vec2 uSize;
uniform vec2 uSpan;
uniform float uCell;
uniform float uHold;
uniform float uDetail;
in vec2 vUv;
out vec4 fragColor;

${bayer}
${projection}
void main() {
  vec2 px = vec2(vUv.x, 1.0-vUv.y) * uSize;
  vec2 cell = floor(px / uCell);
  vec2 cellUv = (cell+0.5)*uCell/uSize;
  vec4 field = texelFetch(tScreen, ivec2(cell), 0);
  vec3 silver = field.rgb;
  float reveal = texture(tMask,vec2(cellUv.x,1.0-cellUv.y)).r * uHold * field.a;
  if (reveal < bayer(cell)) { fragColor = vec4(silver,1.0); return; }
  vec4 chrome = handAt(vUv, max(0., uDetail - log2(uZoom)));
  float alpha = smoothstep(0.065, 0.925, chrome.a);
  vec3 color = chrome.rgb / max(chrome.a,0.001);
  fragColor = vec4(mix(silver, color, alpha * uInk), 1.0);
}`;

const HOLD = 1.6;
export function createDitherVeil(canvas, image) {
  const stage = createStage(canvas);
  if (!stage) return createCpu(canvas, image);
  const { renderer, gl, mesh } = stage;
  const floating = !!renderer.getExtension('EXT_color_buffer_float');
  const newTarget = () => new RenderTarget(gl, {
    width: 2, height: 2, depth: false,
    type: floating ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE,
    internalFormat: floating ? gl.RGBA16F : gl.RGBA,
    minFilter: gl.LINEAR, magFilter: gl.LINEAR
  });
  const masks = [newTarget(), newTarget()];
  const screen = new RenderTarget(gl,{width: 2,height: 2,depth: false,minFilter: gl.NEAREST, magFilter: gl.NEAREST});
  const shared = {
    uSize: {value:[1,1]}, uCell: {value:2}, uSpan: {value:[1,1]},
    uLeft: {value:[.5,.5]}, uRight: {value:[.5,.5]}, uZoom: {value:1}, uInk: {value:1},
    uAnchor: {value:[0,0]}, uOrigin: {value:[0.5,0.5]}
  };
  const brush = {
    tPrev: {value: masks[0].texture}, uSize: shared.uSize,
    uFrom: {value: [0,0]}, uTo: {value: [0,0]},
    uRadius: {value: 120}, uSoftness: {value: 0.51}, uStrength: {value: 0},
    uFade: {value: 1}, uHold: {value: HOLD}
  };
  const artwork = new Texture(gl, {
    image, premultiplyAlpha: true, minFilter: gl.LINEAR_MIPMAP_LINEAR, magFilter: gl.LINEAR
  });
  shared.tImage = {value:artwork};
  shared.uSplit = {value:.5};
  const field = {
    ...shared, uPointer: {value:[0,0,0]},
    uChip: {value:[0,0,0,0]}, uChipState: {value:[0,-1,0]},
    uRipple: {value:[0,0,-1]}, uRippleHalf: {value:[0,0]},
    uObstacleCount: {value:0}, uObstacleStrength: {value:0},
    uObstacles: {value:new Array(MAX_OBSTACLES * 4).fill(0)},
    uQuiet: {value:0}, uCue: {value:[0,0,0,0]},
    uName: {value:[0,0,0,0]}, uSocials: {value:[0,0,0,0]},
    uLod: {value: 0}, uTime: {value:0}, uWaveSpeed: {value:0.05},
    uWaveFrequency: {value:3}, uWaveAmplitude: {value:0.3}
  };
  const view = {
    ...shared, uDetail: {value:0}, tScreen: {value:screen.texture},
    tMask: {value: masks[0].texture}, uHold: {value: HOLD}
  };
  const maskMesh = mesh(maskFragment, brush);
  const fieldMesh = mesh(dither, field);
  const viewMesh = mesh(viewFragment, view);
  let clear = true, lastField = -1, lastChip = null;
  return {
    resize({width, height, scale, pixel, dpr, anchor, centerY}, labels) {
      [field.uName.value, field.uSocials.value, field.uCue.value] = textSpans(labels);
      renderer.dpr = dpr;
      renderer.setSize(width, height);
      shared.uSize.value = [width,height];
      shared.uSpan.value = [width / (image.width * scale), height / (image.height * scale)];
      shared.uAnchor.value = [anchor[0] / image.width, 1 - anchor[1] / image.height];
      shared.uOrigin.value = [0.5, 1 - centerY / height];
      shared.uCell.value = pixel;
      view.uDetail.value = Math.max(0, Math.log2(1 / (scale * dpr)) - 0.24);
      field.uLod.value = Math.log2(Math.max(pixel / scale,1));
      screen.setSize(Math.ceil(width / pixel),Math.ceil(height / pixel));
      masks.forEach(m => m.setSize(Math.max(2, Math.ceil(width / 2)), Math.max(2, Math.ceil(height / 2))));
      lastField = -1;
      clear = true;
    },
    draw({time, x, y, presence, stroke, pose, source, ripple, chip = null, obstacles = [], obstacleStrength = 0}) {
      const [w,h] = shared.uSize.value;
      const point = ([px,py]) => [px / w, 1 - py / h];
      const left = point(pose.left), right = point(pose.right);
      const changed = artwork.image !== source || shared.uSplit.value !== pose.split ||
        shared.uZoom.value !== pose.zoom || shared.uLeft.value[1] !== left[1] ||
        shared.uRight.value[1] !== right[1] || field.uQuiet.value !== pose.quiet;
      artwork.image = source;
      shared.uSplit.value = pose.split;
      shared.uLeft.value = left;
      shared.uRight.value = right;
      shared.uOrigin.value[1] = 1 - pose.focusY / h;
      shared.uZoom.value = pose.zoom;
      shared.uInk.value = pose.ink;
      field.uQuiet.value = pose.quiet;
      field.uPointer.value = [x,y,presence];
      const chipChanged = chip ? chip.some((v,i) => v !== lastChip?.[i]) : !!lastChip;
      if (chipChanged) {
        if (chip) field.uChip.value = chip.slice(0,4);
        field.uChipState.value = chip ? chip.slice(4) : [0,-1,0];
        lastChip = chip;
      }
      const wasRippling = field.uRipple.value[2] >= 0;
      field.uRipple.value = ripple ? ripple.slice(0,3) : [0,0,-1];
      if (ripple) field.uRippleHalf.value = [(ripple[3] ?? 0)/2, (ripple[4] ?? 0)/2];

      const count = obstacleStrength ? Math.min(MAX_OBSTACLES, obstacles.length) : 0;
      const boxes = field.uObstacles.value;
      let moved = count !== field.uObstacleCount.value || obstacleStrength !== field.uObstacleStrength.value;
      for (let i = 0; i < count; i++) {
        for (let j = 0; j < 4; j++) {
          if (boxes[4*i+j] !== obstacles[i][j]) moved = true;
          boxes[4*i+j] = obstacles[i][j];
        }
      }
      field.uObstacleCount.value = count;
      field.uObstacleStrength.value = obstacleStrength;
      if (stroke) {
        brush.tPrev.value = masks[0].texture;
        brush.uFrom.value = stroke.from;
        brush.uTo.value = stroke.to;
        brush.uRadius.value = stroke.radius;
        brush.uStrength.value = stroke.strength;
        brush.uFade.value = clear ? 1 : Math.max(stroke.fade, floating ? 0 : 1.5/255);
        renderer.render({scene: maskMesh, target: masks[1]});
        masks.reverse();
        clear = false;
        view.tMask.value = masks[0].texture;
      }
      if (changed || chipChanged || moved || ripple || wasRippling || time - lastField >= 1/36 || presence !== 0) {
        field.uTime.value = time;
        renderer.render({scene:fieldMesh,target:screen});
        lastField = time;
      }
      renderer.render({scene: viewMesh});
    },
    dispose() {
      [...masks,screen].forEach(m => {
        gl.deleteFramebuffer(m.buffer);
        gl.deleteTexture(m.texture.texture);
      });
      gl.deleteTexture(artwork.texture);
      stage.dispose();
    }
  };
}
