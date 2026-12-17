import { Renderer, Program, Triangle, Mesh } from 'ogl';

export const vertex = `#version 300 es
in vec2 position;
in vec2 uv;
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position, 0.0, 1.0);
}`;

// Each pass uses a full-screen triangle, so no depth or multisampling is needed.
export function createStage(canvas, alpha = false) {
  const opts = { alpha, antialias: false, depth: false, premultipliedAlpha: false };
  if (!canvas.getContext('webgl2', opts)) return null;
  const renderer = new Renderer({ ...opts, canvas });
  const gl = renderer.gl;
  const geometry = new Triangle(gl);
  const programs = [];
  function mesh(fragment, uniforms) {
    const program = new Program(gl, {
      vertex, fragment, uniforms, depthTest: false, depthWrite: false, cullFace: false
    });
    if (!gl.getProgramParameter(program.program, gl.LINK_STATUS)) {
      throw Error(gl.getProgramInfoLog(program.program) || 'Shader link failed');
    }
    programs.push(program);
    return new Mesh(gl, { geometry, program });
  }
  function dispose() {
    programs.forEach(program => program.remove());
    geometry.remove();
  }
  return { renderer, gl, mesh, dispose };
}
