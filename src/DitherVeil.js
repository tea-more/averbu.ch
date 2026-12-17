// React Bits DitherVeil uses a static, full-resolution render beneath the screen.
// Both effects share one WebGL context. Only the reveal uses full resolution.
import { RenderTarget, Texture } from 'ogl';
import { createStage } from './gpu.js';
import { maskFragment, bayer } from './shaders.js';
import { dither, projection, textSpans } from './Dither.js';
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
  vec3 silver = texelFetch(tScreen, ivec2(cell), 0).rgb;
  float reveal = texture(tMask,vec2(cellUv.x,1.0-cellUv.y)).r * uHold;
  if (reveal < bayer(cell)) { fragColor = vec4(silver,1.0); return; }
  vec2 uv = imageUv(vUv);
  // Keep the artwork in its original coordinates: only the screen dissolves.
  vec4 chrome = textureLod(tImage, uv, max(0., uDetail - log2(uZoom)));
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
  shared.tImage = {value: new Texture(gl, {
    image, premultiplyAlpha: true, minFilter: gl.LINEAR_MIPMAP_LINEAR, magFilter: gl.LINEAR
  })};
  const field = {
    ...shared, uPointer: {value:[0,0,0]},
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
  let clear = true, lastField = -1;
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
    draw({time, x, y, presence, stroke, pose}) {
      const [w,h] = shared.uSize.value;
      const point = ([px,py]) => [px / w, 1 - py / h];
      const left = point(pose.left), right = point(pose.right);
      const changed = shared.uZoom.value !== pose.zoom || shared.uLeft.value[1] !== left[1] ||
        shared.uRight.value[1] !== right[1] || field.uQuiet.value !== pose.quiet;
      shared.uLeft.value = left;
      shared.uRight.value = right;
      shared.uZoom.value = pose.zoom;
      shared.uInk.value = pose.ink;
      field.uQuiet.value = pose.quiet;
      field.uPointer.value = [x,y,presence];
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
      if (changed || time - lastField >= 1/36 || presence !== 0) {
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
      gl.deleteTexture(shared.tImage.value.texture);
      stage.dispose();
    }
  };
}
