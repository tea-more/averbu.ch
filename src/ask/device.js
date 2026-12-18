// Both WebGPU and the browser's private file system need a secure context.
export const unsupported = globalThis.isSecureContext === false ? 'https'
  : typeof WebAssembly !== 'object' || typeof Worker === 'undefined' ? 'browser'
  : !navigator.storage?.getDirectory ? 'storage' : null;

// iPadOS can use a desktop user agent. Keep the model off the graphics
// device on iOS, where it competes with the page's animated WebGL canvas.
export function isIOS() {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

const makers = {
  apple: ['Apple', /apple/i],
  nvidia: ['NVIDIA', /nvidia|geforce/i],
  amd: ['AMD', /amd|radeon/i],
  intel: ['Intel', /intel/i],
  qualcomm: ['Qualcomm', /adreno/i],
  arm: ['Arm', /mali/i],
};

// WebGPU keeps the model of the GPU to itself. WebGL's renderer string still carries it:
// "ANGLE (Apple, ANGLE Metal Renderer: Apple M5 Pro, Unspecified Version)", or
// "ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 (0x00002786) Direct3D11 vs_5_0 ps_5_0, D3D11)".
export function gpuName(renderer = '') {
  // A software rasteriser is no GPU, and Firefox only names a family ("…, or similar").
  if (/swiftshader|llvmpipe|basic render|similar/i.test(renderer)) return null;
  const [, inner = renderer] = renderer.match(/^ANGLE \([^,]+, (.+), [^,]+\)$/) ?? [];
  return inner
    .replace(/^.*Renderer: /, '')
    .replace(/\((R|TM)\)/gi, '')
    .replace(/ \(0x[\da-f]+\).*| Direct3D.*| OpenGL.*|\/PCIe.*/i, '')
    .replace(/^Mesa /, '')
    .replace(/ \([^)]*\)$/, '')
    .replace(/[\s,]+$/, '')
    .replace(/\s+/g, ' ') || null;
}

function renderer() {
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    const plain = gl.getParameter(gl.RENDERER);
    // Chrome and Safari mask the plain string, Firefox answers it directly.
    const info = /WebKit|Mozilla/.test(plain) && gl.getExtension('WEBGL_debug_renderer_info');
    const name = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : plain;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return name;
  } catch {
    return '';
  }
}

export async function describe() {
  if (isIOS()) return { gpu: null, lean: true };
  const adapter = await navigator.gpu?.requestAdapter().catch(() => null);
  const info = adapter?.info ?? {};
  const [maker, family] = makers[info.vendor] ?? [];
  let gpu = null;
  if (adapter && !(info.isFallbackAdapter ?? adapter.isFallbackAdapter)) {
    const name = info.description || gpuName(renderer());
    // A laptop with two GPUs can put WebGL on one and WebGPU on the other,
    // so the name only counts when the maker agrees.
    gpu = name && (family?.test(name) ?? true) ? name : maker ? maker + ' GPU' : 'GPU';
  }

  const handheld = navigator.userAgentData?.mobile ||
    matchMedia('(hover: none) and (pointer: coarse)').matches;

  return {
    // The GPU's name, or null when the model has to run on the CPU.
    gpu,
    // Half the conversation memory, for machines that have little to spare.
    lean: handheld || navigator.deviceMemory < 8,
  };
}
