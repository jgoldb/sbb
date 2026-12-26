// Full-screen passes. One triangle, one camera and one scene are shared by every pass,
// so a pass is just a ShaderMaterial plus a target.
import { BufferGeometry, Camera, Float32BufferAttribute, GLSL3, HalfFloatType, LinearFilter, Mesh, NoBlending, RGBAFormat, Scene, ShaderMaterial, WebGLRenderTarget } from 'three';

const VERT = /* glsl */`
out vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4( position.xy, 0.0, 1.0 ); }`;

/** Shader for one pass. `uniforms` is a plain map name -> value; read back through mat.uniforms. */
export function passMaterial(name, fragmentShader, uniforms = {}, defines = {}) {
  const u = {};
  for (const k in uniforms) u[k] = { value: uniforms[k] };
  const m = new ShaderMaterial({ name: `post.${name}`, glslVersion: GLSL3, vertexShader: VERT, fragmentShader, uniforms: u, defines, depthTest: false, depthWrite: false, blending: NoBlending });
  m.toneMapped = false;
  return m;
}

export class Quad {
  constructor(renderer) {
    this.renderer = renderer;
    this.geometry = new BufferGeometry();
    this.geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.mesh = new Mesh(this.geometry);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.scene = new Scene();
    this.scene.matrixWorldAutoUpdate = false;
    this.scene.add(this.mesh);
    this.camera = new Camera();
    this.camera.matrixWorldAutoUpdate = false;
  }

  /** Draws `material` over all of `target` (null = the canvas). Expects renderer.autoClear === false. */
  draw(material, target) {
    this.mesh.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.camera);
  }

  dispose() { this.geometry.dispose(); }
}

/** Colour-only target with the settings every post pass wants. */
export function postTarget(w, h, opts = {}) {
  return new WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), {
    type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter,
    depthBuffer: false, stencilBuffer: false, generateMipmaps: false, ...opts,
  });
}

/** Depth texture value -> positive distance along the view axis. `uProjZ` = (P[2][2], P[3][2]). */
export const LINEAR_DEPTH = /* glsl */`
uniform vec2 uProjZ;
float linearDepth( float d ) { return uProjZ.y / ( d * 2.0 - 1.0 + uProjZ.x ); }`;
