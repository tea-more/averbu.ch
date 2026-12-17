// The wave field and the chrome render are projected onto ONE ordered screen. The
// top left corner, coverage threshold, ink, and pitch are shared sample for sample.
import { waveNoise, bayer } from './shaders.js';

// The canvas fills the viewport, so text and dot positions share CSS pixels.
// Each line of type has a clear core and a wide, softly feathered transition.
export function textSpans(labels) {
  return labels.map(label => {
    const { left, right, top, height } = label.getBoundingClientRect();
    // Measure the landing cue at rest even if a direct link opened the archive.
    const origin = label.closest('.cover')?.getBoundingClientRect().top ?? 0;
    return [left, right, top - origin + height / 2, Math.max(10, height)];
  });
}

export const projection = `
uniform vec2 uAnchor;
uniform vec2 uOrigin, uLeft, uRight;
uniform float uZoom, uInk;
vec2 imageUv(vec2 uv) {
  bool left = uv.x < .5;
  vec2 src = (uv - (left ? uLeft : uRight)) * uSpan / uZoom + uAnchor;
  // The two sides of the texture can move independently without tiling.
  if (left != (src.x < .5) || src.y < 0.0 || src.y > 1.0) return vec2(0.0);
  return src;
}
`;

export const dither = `#version 300 es
precision highp float;
precision highp int;
uniform float uTime;
uniform vec2 uSize;
uniform vec3 uPointer;
uniform vec4 uName, uSocials, uCue;
uniform float uQuiet;
uniform float uWaveAmplitude, uWaveSpeed, uWaveFrequency;
uniform vec2 uSpan;
uniform float uCell;
uniform float uLod;
uniform sampler2D tImage;
out vec4 fragColor;
${waveNoise}
${bayer}
${projection}
float dotWeight(vec2 pt, vec4 line) {
  float dx = pt.x - clamp(pt.x, line.x, line.y);
  float distanceToType = length(vec2(dx * 0.82, pt.y - line.z));
  float falloff = clamp(uSize.x * 0.08, 54.0, 142.0);
  return smoothstep(1.65 * line.w, 1.65 * line.w + falloff, distanceToType);
}
void main() {
  // This target has one texel per printed square. Its first row represents
  // the top of the page, so the final pass can fetch it by integer cell ID.
  vec2 cell = floor(gl_FragCoord.xy);
  vec2 pt = (cell + 0.5) * uCell;
  vec2 screen = vec2(pt.x / uSize.x, 1.0 - pt.y / uSize.y);
  vec2 uv = (screen - 0.5) * uSize / uSize.y;
  float touch = uPointer.z * (1.0 - smoothstep(0.0, 0.30 * uSize.y, length(pt - uPointer.xy)));
  vec2 p = uv * vec2(0.98, 1.32) + vec2(0.64, -0.25);
  float f = pattern(p);
  vec2 focus = (screen - uOrigin) * uSize / uSize.y;
  float open = 1.0 - smoothstep(0.13, 0.53, length(focus * vec2(0.83, 1.28)));
  float wave = smoothstep(0.14, 0.93, f) * (0.76 - 0.52 * open);
  wave *= mix(0.30, 1.0, smoothstep(0.065, 0.35, pt.y / uSize.y));
  wave = max(0.0, wave - 0.54 * touch) * (1. - uQuiet);
  vec2 sampleUV = imageUv(screen);
  vec4 projected = textureLod(tImage, sampleUV, uLod - log2(uZoom));
  float shape = smoothstep(0.06, 0.94, projected.a);
  vec3 pigment = projected.rgb / max(projected.a,0.001);
  float light = dot(pigment, vec3(0.2126, 0.7152, 0.0722));
  float hand = 0.09 + 0.90 * (1.0 - smoothstep(0.13, 0.92, light));
  float volume = min(1.0, 0.87 * hand + (0.11 + 0.18 * hand) * wave);
  // Thin the dots before Bayer thresholding. The type itself stays transparent.
  float paper = min(dotWeight(pt, uName), min(dotWeight(pt, uSocials), dotWeight(pt, uCue)));
  float density = mix(wave * paper, volume, shape * uInk);
  float coverage = floor(density * 2.0 + 1.0 - bayer(cell)) * 0.5;
  float silver = 1.0 - coverage * (67.0 / 255.0);
  fragColor = vec4(vec3(silver), 1.0);
}`;
