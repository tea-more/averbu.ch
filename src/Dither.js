// The wave field and the chrome render are projected onto ONE ordered screen. The
// top left corner, coverage threshold, ink, and pitch are shared sample for sample.
import { waveNoise, bayer } from './shaders.js';

export const MAX_OBSTACLES = 16;

// Center both ends on the same rows and columns of the quarter-tone Bayer
// lattice. Keep the DOM hit target independent of these sub-cell adjustments.
export function chipContour({left, top, width, height}, cell) {
  const pitch = 2*cell;
  const snap = x => Math.round((x - cell/2) / pitch)*pitch + cell/2;
  const hw = Math.round((width - cell) / pitch)*cell;
  const hh = Math.round((height - cell) / pitch)*cell;
  return [snap(left + width/2 - hw) + hw, snap(top + height/2 - hh) + hh, hw, hh];
}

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
uniform float uZoom, uInk, uSplit;
vec4 handAt(vec2 uv, float lod) {
  // The two projections carry their own cut line. The screen boundary
  // lies between them and moves with zoom, pan and the current pose.
  float seam = (uLeft.x + uRight.x) * .5 + (uSplit-uAnchor.x) * uZoom / uSpan.x;
  bool left = uv.x < seam;
  vec2 src = (uv - (left ? uLeft : uRight)) * uSpan / uZoom + uAnchor;
  if (left != (src.x < uSplit)) return vec4(0.);
  if (any(lessThan(src, vec2(0.))) || any(greaterThan(src, vec2(1.)))) return vec4(0.);
  return textureLod(tImage, src, lod);
}
`;

export const dither = `#version 300 es
precision highp float;
precision highp int;
uniform float uTime;
uniform vec2 uSize;
uniform vec3 uPointer;
uniform vec4 uChip;       // center, half size in CSS pixels
uniform vec3 uChipState;  // opacity, download fraction (-1 when idle), hover
uniform vec3 uRipple;
uniform vec2 uRippleHalf;
uniform int uObstacleCount;
uniform vec4 uObstacles[${MAX_OBSTACLES}];
uniform float uObstacleStrength;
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

  // Bend the moving field, never the Bayer lattice. Opposing flows blend
  // across a gap, while only the nearest edge determines ink coverage.
  vec2 shift = vec2(0.);
  float nearest = 88., total = 0.;
  for (int i = 0; i < uObstacleCount; ++i) {
    vec4 box = uObstacles[i];
    vec2 delta = pt - box.xy;
    vec2 q = abs(delta) - box.zw;
    if (max(q.x, q.y) >= 88.) continue;
    // The first box is the capsule. The rest are chat bubbles and tools.
    float r = min(i == 0 ? 29. : 16., min(box.z, box.w));
    vec2 edge = max(q + r, 0.);
    float len = length(edge);
    float d = len - r;
    nearest = min(nearest, d);
    vec2 normal = sign(delta) * edge / max(len, .001);
    vec2 tangent = vec2(-normal.y, normal.x);
    float drift = (i == 0 ? 14. : 9.) * sin(.85*uTime + .012*dot(delta, tangent));
    float weight = 1. - smoothstep(0., 88., d);
    shift += weight * ((i == 0 ? 31. : 22.)*normal + drift*tangent);
    total += weight;
  }
  uv += shift * vec2(-1., 1.) * uObstacleStrength / (uSize.y * max(1., total));
  vec2 p = uv * vec2(0.98, 1.32) + vec2(0.64, -0.25);
  float f = pattern(p);
  vec2 focus = (screen - uOrigin) * uSize / uSize.y;
  float open = 1.0 - smoothstep(0.13, 0.53, length(focus * vec2(0.83, 1.28)));
  float field = smoothstep(0.14, 0.93, f);
  float wave = field * (0.76 - 0.52 * open);
  wave *= mix(0.30, 1.0, smoothstep(0.065, 0.35, pt.y / uSize.y));
  wave *= 1. + .38 * uObstacleStrength * (1. - smoothstep(0., 68., nearest));
  wave = max(0., wave - 0.54 * touch);
  // The chip is printed on the same Bayer screen as the rest of the page.
  // A moving front raises the contrast of the existing wave inside its rim.
  float threshold = bayer(cell);
  float rim = 0., space = 1.;
  vec2 local = pt - uChip.xy;
  if (uChipState.x > 0. && all(lessThan(abs(local), uChip.zw + 3.*uCell))) {
    vec2 edge = max(abs(local) - uChip.zw + uChip.w, 0.);
    float dist = length(edge);
    float d = dist - uChip.w;
    if (uChipState.y >= 0. && d < 0.) {
      float ruffle = 16.*cnoise(vec2(local.y*.054 + uTime*.71, uTime*.68 + 3.1)) + 5.*(f-.5);
      float front = (2.*uChip.z + 30.)*uChipState.y - uChip.z - 15. + ruffle;
      float lead = local.x - front;
      float fill = (1.-smoothstep(-5.,5.,lead)) * (1.-smoothstep(-uCell,0.,d));
      float crest = .14*(1.-smoothstep(0.,14.,abs(lead+5.)));
      wave = mix(wave, max(wave, .41 + .42*field + crest), fill*uChipState.x);
    }
    // Use only one row of quarter-tone Bayer dots, including on the curves.
    if (threshold < .25 && abs(d)*dist < uCell*max(edge.x,edge.y)) rim = uChipState.x;
    space -= .55*uChipState.x*(1.-smoothstep(.5*uCell,1.6*uCell,abs(d)));
  }
  // A single expanding crest in the same Bayer field when Ask is ready.
  if (uRipple.z >= 0.) {
    float t = uRipple.z;
    float r = min(uRippleHalf.x, uRippleHalf.y);
    vec2 edge = max(abs(pt - uRipple.xy) - uRippleHalf + r, 0.);
    float radius = clamp(.24*uSize.x, 126., 285.) * t * (1.6 - .6*t);
    float offset = abs(length(edge) - r - radius);
    float crest = 1. - smoothstep(0., 15. + 12.*t, offset);
    wave += .22 * crest * smoothstep(0., .08, t) * (1. - smoothstep(.15, 1., t));
  }
  wave = min(1., wave) * (1. - uQuiet);
  vec4 projected = handAt(screen, uLod - log2(uZoom));
  float shape = smoothstep(0.06, 0.94, projected.a);
  vec3 pigment = projected.rgb / max(projected.a,0.001);
  float light = dot(pigment, vec3(0.2126, 0.7152, 0.0722));
  float hand = 0.09 + 0.90 * (1.0 - smoothstep(0.13, 0.92, light));
  float volume = min(1.0, 0.87 * hand + (0.11 + 0.18 * hand) * wave);
  // Thin the dots before Bayer thresholding. The type itself stays transparent.
  float paper = min(dotWeight(pt, uName), min(dotWeight(pt, uSocials), dotWeight(pt, uCue)));
  float clearance = mix(1., smoothstep(0., .18, paper), uQuiet);
  float density = mix(wave * paper, volume, shape * uInk * clearance);
  float visibility = mix(1., smoothstep(-1., 14., nearest), uObstacleStrength);
  density *= visibility * space;
  float coverage = floor(density * 2.0 + 1.0 - threshold) * 0.5;
  float silver = 1.0 - coverage * (67.0 / 255.0);
  silver = mix(silver, mix(149.,105.,uChipState.z)/255., rim);
  fragColor = vec4(vec3(silver), visibility);
}`;
