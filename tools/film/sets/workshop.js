// Oda's workshop: a small brick furnace, a wall of tools, and glass that is still a liquid.
//
//   const W = workshop(F, { furnace: [x, y, z] });   // the middle of the furnace mouth; the brick face looks along +Z
//   W.frame(t)                                       // the fire breathes, the sparks go up
//   const G = gather(F, { env })                     // the glass on the end of the pipe, see below
//   pipe(from, to, r)                                // an iron tube
//
// Everything here stands out of focus behind the glass, so it is built for what light does to it, not for detail.
import * as THREE from 'three';
import { bakeFlaws, R_OUT, R_IN } from '/src/render/bird/glass.js';
const V = THREE.Vector3, M = 2.86;
const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

const NOISE = /* glsl */`
float h31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vn(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y), mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }`;

/** Bricks laid in courses: colour and height, one square metre of wall per tile. */
function bricks(seed = 3) {
  const W = 1024, c = document.createElement('canvas'); c.width = c.height = W; const g = c.getContext('2d'); g.fillStyle = '#4b423a'; g.fillRect(0, 0, W, W);
  const rows = 14, h = W / rows, n = 4.5, w = W / n; let k = seed;
  for (let j = 0; j < rows; j++) for (let i = -1; i < 6; i++) {
    const x = (i + (j % 2) * 0.5) * w, a = hash(k++), b = hash(k++), s = 0.55 + 0.6 * a; g.fillStyle = `rgb(${(118 + 40 * b) * s | 0},${(66 + 22 * b) * s | 0},${(46 + 14 * b) * s | 0})`;
    g.beginPath(); g.roundRect(x + 4, j * h + 4, w - 8, h - 8, 7); g.fill();
    for (let q = 0; q < 26; q++) { g.fillStyle = `rgba(${hash(k) > 0.5 ? '20,12,8' : '190,130,96'},${0.10 * hash(k + 1)})`; g.beginPath(); g.arc(x + hash(k + 2) * w, j * h + hash(k + 3) * h, 3 + 13 * hash(k + 4), 0, 7); g.fill(); k += 5; }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}

export function pipe(a, b, r = 0.03, mat = new THREE.MeshStandardMaterial({ color: '#5a5450', metalness: 1, roughness: 0.42 })) {
  a = new V(...a); b = new V(...b); const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r, r, d.length(), 24, 1); g.translate(0, d.length() / 2, 0);
  const m = new THREE.Mesh(g, mat); m.position.copy(a); m.quaternion.setFromUnitVectors(new V(0, 1, 0), d.normalize()); m.castShadow = true; return m;
}

export function workshop(F, { furnace = [-1.2, 0.3, -8], floor = -3.2, window: win = [-6.4, 1.6, -8.4], floats = true } = {}) {
  const root = new THREE.Group(), lamps = new THREE.Group(); root.name = 'workshop'; F.scene.add(root, lamps); const add = (m) => { (m.isLight || m.isSpot ? lamps : root).add(m); return m; };
  const [fx, fy, fz] = furnace, map = bricks(), brick = new THREE.MeshStandardMaterial({ map, roughness: 0.95, color: '#7d726a' }), dark = new THREE.MeshStandardMaterial({ color: '#241d18', roughness: 0.95 }), iron = new THREE.MeshStandardMaterial({ color: '#3a3430', metalness: 0.9, roughness: 0.5 }), wood = F.g.materials.get('timber');
  map.repeat.set(1 / M, 1 / M);
  // the face with its arched mouth
  const w = 0.78, up = 0.62, down = 0.72, arch = (o) => { o.moveTo(fx - w, fy - down); o.lineTo(fx - w, fy + up * 0.3); o.absellipse(fx, fy + up * 0.3, w, up, Math.PI, 0, true); o.lineTo(fx + w, fy - down); o.closePath(); return o; };
  const face = new THREE.Shape(); face.moveTo(fx - 2.6, floor); face.lineTo(fx + 2.6, floor); face.lineTo(fx + 2.6, fy + 0.9); face.absellipse(fx, fy + 0.9, 2.6, 1.9, 0, Math.PI, false); face.closePath(); face.holes.push(arch(new THREE.Path()));
  const front = add(new THREE.Mesh(new THREE.ExtrudeGeometry(face, { depth: 0.75, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2, curveSegments: 40 }), brick)); front.position.z = fz - 0.75;
  // an iron rim round the mouth, a sill in front of it
  const rim = arch(new THREE.Path()).getSpacedPoints(90).map((p) => new V(p.x, p.y, fz + 0.06)); add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rim, true), 180, 0.055, 8, true), iron));
  const sill = add(new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.12, 0.7), iron)); sill.position.set(fx, fy - down - 0.08, fz + 0.3);
  // what burns in it: a bed of white heat, walls glowing back at it, slow tongues
  const fireMat = new THREE.ShaderMaterial({ uniforms: { t: { value: 0 }, k: { value: 1 } }, vertexShader: 'varying vec2 p; void main() { p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec2 p; uniform float t, k; ${NOISE} void main() { vec2 q = p / vec2(${w.toFixed(2)}, ${(up + down).toFixed(2)}) ;
      float n = vn(vec3(q.x * 2.2, q.y * 1.6 - t * 1.5, t * .5)) * .6 + vn(vec3(q.x * 5., q.y * 3.2 - t * 2.6, t * .9)) * .4;
      float heat = exp(-dot(q - vec2(.05, -.28), (q - vec2(.05, -.28)) * vec2(1.5, 2.6))) * (.62 + .7 * n), T = 1150. + 950. * heat;
      vec3 c = vec3(1., 1.68 * exp(-2572. / T), 3.89 * exp(-7354. / T)) * exp(-11800. * (1. / T - 1. / 1900.)); gl_FragColor = vec4(c * 15. * k, 1.); }` });
  const fire = add(new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4), fireMat)); fire.position.set(fx, fy, fz - 0.7);
  // the wall it stands against, floor, and the things that stand about
  const plaster = new THREE.MeshStandardMaterial({ map, roughness: 1, color: '#6d6259' });
  const back = add(new THREE.Mesh(new THREE.PlaneGeometry(40, 14), plaster)); back.position.set(0, floor + 7, fz - 0.8); { const uv = back.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 40, uv.getY(i) * 14); }
  const ground = add(new THREE.Mesh(new THREE.PlaneGeometry(40, 24), dark)); ground.rotation.x = -Math.PI / 2; ground.position.set(0, floor, fz + 10);
  for (let i = 0; i < 6; i++) { const x = fx + 3.3 + i * 0.27 + 0.1 * hash(i), z = fz - 0.4; add(pipe([x + 0.25 * hash(i + 9), floor, z + 0.4], [x, floor + 5 + 0.5 * hash(i + 4), z - 0.3], 0.028, iron)); } // pipes against the wall
  const shelf = (x, y, l) => { const m = add(new THREE.Mesh(new THREE.BoxGeometry(l, 0.1, 0.8), wood)); m.position.set(x, y, fz - 0.4); return m; };
  if (floats) { // finished floats: the light of the fire comes through them
    const g = new THREE.MeshPhysicalMaterial({ color: '#1d5a48', roughness: 0.06, metalness: 0, clearcoat: 1, emissive: '#0c3a2c', emissiveIntensity: 0.12 }); shelf(fx + 5.2, fy + 1.55, 3.6); shelf(fx - 4.9, fy + 1.0, 3.2);
    for (const [x, y, r] of [[fx + 4.1, fy + 1.6, 0.36], [fx + 4.95, fy + 1.6, 0.30], [fx + 5.9, fy + 1.6, 0.42], [fx - 3.9, fy + 1.05, 0.40], [fx - 4.8, fy + 1.05, 0.33], [fx - 5.7, fy + 1.05, 0.42]]) { const m = add(new THREE.Mesh(new THREE.SphereGeometry(r, 48, 32), g)); m.position.set(x, y + r, fz - 0.3); }
  }
  if (win) { // the last blue of the day in a small window
    const [x, y, z] = win, blue = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.055, 0.105, 0.19) }), pane = add(new THREE.Mesh(new THREE.PlaneGeometry(1.7, 2.1), blue)); pane.position.set(x, y, z + 0.1);
    for (const [a, b, c, d] of [[0, 0, 0.09, 2.2], [0, 0.1, 1.8, 0.08], [-0.9, 0, 0.16, 2.4], [0.9, 0, 0.16, 2.4], [0, 1.1, 1.9, 0.16], [0, -1.1, 2.1, 0.2]]) { const m = add(new THREE.Mesh(new THREE.BoxGeometry(c, d, 0.14), dark)); m.position.set(x + a, y + b, z + 0.18); }
  }
  // light: the fire itself, and what the room gives back
  const glow = add(new THREE.PointLight('#ff9a52', 26, 0, 2)); glow.position.set(fx, fy + 0.1, fz + 1.6);
  const spill = add(new THREE.SpotLight('#ff7a30', 260, 0, 1.15, 0.9, 2)); spill.position.set(fx, fy, fz - 0.2); spill.target.position.set(fx + 0.6, fy - 0.2, fz + 6); lamps.add(spill.target);
  const behind = add(new THREE.PointLight('#ff8f45', 75, 0, 2)); behind.position.set(3.6, 0.9, fz + 0.9);   // a lamp Oda hides: the wall behind her is not black
  const room = add(new THREE.HemisphereLight('#3a4658', '#2a1a10', 0.10));
  // sparks: few, each with its own small life
  const N = 16, sparks = add(new THREE.InstancedMesh(new THREE.SphereGeometry(0.011, 6, 4), new THREE.MeshBasicMaterial({ color: new THREE.Color(26, 9, 1.8) }), N)), m4 = new THREE.Matrix4(); sparks.frustumCulled = false;
  const frame = (t) => {
    const b = 1 + 0.06 * Math.sin(t * 5.1) + 0.05 * Math.sin(t * 8.3 + 1) + 0.03 * Math.sin(t * 13.7); fireMat.uniforms.t.value = t; fireMat.uniforms.k.value = 0.94 + 0.06 * b; glow.intensity = 26 * b; spill.intensity = 260 * b;
    for (let i = 0; i < N; i++) { const life = 1.6 + 1.6 * hash(i), a = (t + 20 + hash(i + 40) * life) / life, n = Math.floor(a), u = a - n, s = i * 31 + n * 7, x = fx + (hash(s) - 0.5) * 1.1 + u * (hash(s + 1) - 0.45) * 1.8 + 0.09 * Math.sin(u * 11 + s), y = fy - 0.3 + u * (1.8 + 1.7 * hash(s + 2)) - u * u * 0.5, z = fz + 0.2 + u * 2.6 * hash(s + 3), k = hash(s + 5) < 0.55 ? Math.sin(Math.min(1, u * 1.15) * Math.PI) : 0; m4.makeScale(k, k, k).setPosition(x, y, z); sparks.setMatrixAt(i, m4); }
    sparks.instanceMatrix.needsUpdate = true;
  };
  return { root, lamps, frame, backdrop: (radius) => backdrop(F, root, radius), glow, spill, room, fire: fireMat, mouth: new V(fx, fy, fz) };
}

/** Photographs the room with a wide open lens and hangs the picture behind everything: the pipeline's own blur stops at a few per cent of the picture height.
 *  radius: of the blur disc, share of the picture height. Call render() once the camera stands. */
function backdrop(F, root, radius = 0.09) {
  const A = new THREE.WebGLRenderTarget(960, 402, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, samples: 4 }), u = { t: { value: A.texture }, r: { value: radius } };
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: u, depthWrite: false, depthTest: false, vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 1., 1.); }',
    fragmentShader: 'varying vec2 v; uniform sampler2D t; uniform float r; void main() { vec3 s = vec3(0.); float w = 0.; for (float i = 0.; i < 110.; i++) { float q = sqrt((i + .5) / 110.), a = i * 2.39996323, k = .8 + .35 * smoothstep(.75, 1., q); s += k * min(textureLod(t, v + vec2(cos(a) * .41875, sin(a)) * q * r, 2.6).rgb, vec3(40.)); w += k; } gl_FragColor = vec4(s / w, 1.); }' }));
  quad.frustumCulled = false; quad.renderOrder = -100; F.scene.add(quad);
  return { quad, u, render() { const r = F.renderer, off = F.scene.children.filter((o) => o.visible && o !== root && o !== F.camera && !o.isLight && !(o.children[0]?.isLight)), old = r.getRenderTarget(), ac = r.autoClear; for (const o of off) o.visible = false; root.visible = true; r.autoClear = true; r.setRenderTarget(A); r.render(F.scene, F.camera); r.setRenderTarget(old); r.autoClear = ac; root.visible = false; for (const o of off) o.visible = true; } };
}

/** The glass on the pipe, from a honey-coloured drop to a green sphere, marched through as the thick liquid it is: every ray is bent at each wall it
 *  meets, gathers light from the hot glass it crosses and loses some to the colour of the cold. What lies behind comes from a picture of the scene without the glass.
 *  at: middle of the finished sphere; axis: from there towards the pipe; mouth, win: where the fire and the window are, for reflections of what is not in the picture. */
export function gather(F, { at = [0, 0, 0], axis = [0, 1, 0], mouth, wallZ = -8 }) {
  const flaws = bakeFlaws(2048), A = new V(...axis).normalize(), q = new THREE.Quaternion().setFromUnitVectors(new V(0, 1, 0), A), f = (value) => ({ value });
  const target = new THREE.WebGLRenderTarget(960, 402, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  const u = { tBack: f(target.texture), tFlaws: f(flaws), uInv: f(new THREE.Matrix4()), uRot: f(new THREE.Matrix3()), uVP: f(new THREE.Matrix4()), uCam: f(new V()), uR: f(0.264), uRi: f(0), uCi: f(0), uStretch: f(1.2), uC: f(0), uSag: f(new V()), uSpin: f(0), uHeat: f(1), uNeck: f(0.06), uLump: f(1), uGreen: f(0), uPix: f(0.001), uFocusD: f(3), uMouth: f(mouth.clone()), uWallZ: f(wallZ), uGlow: f(1), uTop: f(0.74), uProj: f(new THREE.Vector2()), uJit: f(new THREE.Vector2()), uRight: f(new V()), uUp: f(new V()) }; let turn = 0;
  const mat = new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: true, depthFunc: THREE.AlwaysDepth, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, side: THREE.FrontSide,
    vertexShader: 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: /* glsl */`
      varying vec3 vW; uniform sampler2D tBack, tFlaws; uniform mat4 uInv, uVP; uniform mat3 uRot; uniform vec3 uCam, uSag, uMouth; uniform vec2 uProj, uJit; uniform vec3 uRight, uUp;
      uniform float uR, uRi, uCi, uStretch, uC, uSpin, uHeat, uNeck, uLump, uGreen, uPix, uFocusD, uWallZ, uGlow, uTop;
      ${NOISE}
      vec3 spun(vec3 p) { float c = cos(uSpin), s = sin(uSpin); return vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x); }
      float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * .25; }
      // the skin of the glass. The drop hangs a little off the axis; its lumps go round with it.
      float outer(vec3 p) {
        vec3 q = p - vec3(0., uC, 0.) - uSag * (1. + .25 * p.y); vec3 r = spun(q);
        float lump = uLump * (.010 * sin(r.x * 9. + 1.) * cos(r.y * 7.) + .007 * sin(r.z * 13. + r.y * 6.) + .010 * r.x);
        float body = (length(vec3(q.x, q.y / uStretch, q.z)) - uR) * mix(1., .86, step(1.001, uStretch)) + lump;
        // the neck: from the shoulder of the drop to the iron it sits on
        float y = clamp(p.y, uC, uTop), w = uNeck + .012 * smoothstep(uTop - .12, uTop, p.y); float neck = length(vec3(p.x, p.y - y, p.z) - uSag * .4 * (1. - smoothstep(uC, uTop, y))) - w;
        return smin(body, neck, .16);
      }
      float inner(vec3 p) { if (uRi < .004) return 1.; vec3 q = p - vec3(0., uCi, 0.) - uSag; float b = length(vec3(q.x, q.y / mix(1., uStretch, .8), q.z)) - uRi; float y = clamp(p.y, uCi, uTop + .1); float ch = length(vec3(p.x, p.y - y, p.z)) - uNeck * .35 * smoothstep(0., .12, uRi); return smin(b, ch, .07); }
      vec3 nOut(vec3 p) { vec2 e = vec2(.0012, 0.); return normalize(vec3(outer(p + e.xyy) - outer(p - e.xyy), outer(p + e.yxy) - outer(p - e.yxy), outer(p + e.yyx) - outer(p - e.yyx))); }
      vec3 nIn(vec3 p) { vec2 e = vec2(.0012, 0.); return normalize(vec3(inner(p + e.xyy) - inner(p - e.xyy), inner(p + e.yxy) - inner(p - e.yxy), inner(p + e.yyx) - inner(p - e.yyx))); }
      // bubbles and wear from the game's own float, drawn round with the glass
      vec4 flaw(vec3 p, out vec3 bump) { vec3 r = normalize(spun(p - vec3(0., uC, 0.) - uSag)); vec2 uv = vec2(atan(r.z, r.x) / 6.2831853 + .5, asin(clamp(r.y, -1., 1.)) / 3.14159265 + .5); vec4 k = textureLod(tFlaws, uv, 0.);
        float c = cos(uSpin), s = sin(uSpin); vec3 e = normalize(vec3(-r.z, 0., r.x) + 1e-5), n = cross(r, e); bump = e * (k.r - .498) * 2. - n * (k.g - .498) * 2.; bump = vec3(c * bump.x - s * bump.z, bump.y, s * bump.x + c * bump.z); return k; }
      // cords: threads of slightly other glass, wound round the axis by the turning
      float cord(vec3 p) { vec3 r = spun(p - vec3(0., uC, 0.) - uSag) / uR; float a = atan(r.z, r.x), h = r.y * 5.5 + .35 * sin(a + r.y * 2.); return vn(vec3(cos(a) * 1.1, h * 3.4, sin(a) * 1.1)) * .6 + vn(vec3(cos(a) * 2.2 + 7., h * 9., sin(a) * 2.2)) * .4; }
      vec3 black(float T) { T = max(T, 500.); float C = T + .5 * max(0., T - 1150.); return vec3(1., 1.62 * exp(-2572. / C) * mix(.45, 1., smoothstep(1000., 1650., T)), 3.4 * exp(-7354. / C)) * exp(-8600. * (1. / T - 1. / 1900.)); }
      // where the fire, the window and the dark of the room are
      vec3 room(vec3 o, vec3 d) {
        vec3 c = mix(vec3(.010, .0062, .0042), vec3(.020, .0125, .0085), smoothstep(-.4, .7, d.y)) ;
        if (d.z < -1e-3) { float t = (uWallZ - o.z) / d.z; vec2 h = (o + d * t).xy - uMouth.xy; float e = length(h * vec2(1., .9)); c += vec3(1., .36, .09) * (3.0 * smoothstep(1.15, .55, e) + .16 / (1. + e * e * .5)); }
        // behind the camera: a tall window with the dusk in it, four panes
        if (d.z > 1e-3) { float t = (7. - o.z) / d.z; vec2 h = (o + d * t).xy - vec2(-6.2, 3.2); vec2 a = abs(h) - vec2(1.5, 2.1); float in_ = smoothstep(.12, -.12, max(a.x, a.y)) * smoothstep(.05, .16, abs(h.x)) * smoothstep(.05, .16, abs(h.y - .4)); c += vec3(.30, .52, .85) * .95 * in_ * (.7 + .3 * smoothstep(-2., 2., h.y)); }
        return c * uGlow;
      }
      vec3 behind(vec3 o, vec3 d) {
        vec3 r = room(o, d); if (d.z > -.05) return r; float t = (uWallZ + 1.2 - o.z) / d.z; vec4 c = uVP * vec4(o + d * t, 1.); vec2 s = c.xy / c.w; float in_ = smoothstep(1., .82, max(abs(s.x), abs(s.y))) * smoothstep(-.05, -.25, d.z);
        r = in_ > 0. ? mix(r, textureLod(tBack, s * .5 + .5, 2.6).rgb, in_) : r; return mix(r, vec3(dot(r, vec3(.3, .6, .1))) * vec3(1.1, 1.1, .95), .28 * uGreen);
      }
      float schlick(float c) { return .04 + .96 * pow(1. - clamp(c, 0., 1.), 5.); }
      void main() {
        vec3 O = uCam, D = normalize(normalize(vW - uCam) + (uRight * uJit.x + uUp * uJit.y) * uPix); mat3 R = mat3(uInv); vec3 o = (uInv * vec4(O, 1.)).xyz, d = normalize(R * D);
        float tt = length(vW - uCam) - .02, near = 1e3, tn = tt; bool hit = false;
        for (int i = 0; i < 90; i++) { float h = outer(o + d * tt); float s = h / (uPix * tt); if (s < near) { near = s; tn = tt; } if (h < .00015) { hit = true; break; } tt += h * .9; if (tt > uFocusD + 1.8) break; }
        float cover = hit ? 1. : clamp(1. - near, 0., 1.); if (cover <= 0.) discard; if (!hit) tt = tn;
        vec3 p = o + d * tt, n = nOut(p), bump; vec4 fl = flaw(p, bump); float cold = uGreen;
        vec3 wob = (vec3(cord(p + vec3(.012, 0., 0.)), cord(p + vec3(0., .012, 0.)), cord(p + vec3(0., 0., .012))) - cord(p)) * .22; n = normalize(n + bump * .5 * mix(.35, 1., cold) + wob * mix(.8, .35, cold));
        vec3 col = vec3(0.), thr = vec3(1.); mat3 W = uRot;   // object to world
        float F = schlick(-dot(n, d)); col += room(W * p + vW * 0. , W * reflect(d, n)) * F * (hit ? 1. : 0.); 
        // a second, softer sheen: hot glass is never quite still
        thr *= 1. - F; vec3 dir = refract(d, n, 1. / 1.5); bool glass = true; p += dir * .0012; bool gone = false;
        for (int s = 0; s < 7; s++) {
          float step_, seg = 0.; bool atIn = false; 
          for (int i = 0; i < 44; i++) {
            float a = -outer(p), b = inner(p); float h = glass ? min(a, b) : -b; if (h < .00025 && i > 0) { atIn = glass ? b < a : true; break; }
            step_ = glass ? clamp(h, .0035, .03) : max(h, .002);
            if (glass) {
              // heat: the skin has lost some already; thin glass loses it first, the shoulder by the iron keeps it longest
              float dep = min(a, b), thin = uRi > .01 ? 1. - smoothstep(.02, .16, a + b) : 0., k = cord(p), y = (p.y - uC) / uR;
              float T = 1010. + 1030. * uHeat - 700. * uHeat * exp(-dep / .085) * (1. - thin * .75) - 120. * thin + 260. * smoothstep(.3, 1.3, y) * (1. - uHeat) * smoothstep(-.3, .2, uHeat) - 110. * smoothstep(.1, -1., y) + (k - .5) * 240.;
              float hot = smoothstep(820., 1500., T); vec3 B = black(T) * 5.2;
              float kE = (1.5 + 1.2 * hot + 15. * thin) * (.35 + 1.3 * k); vec3 kA = mix(vec3(6.6, 1.5, 3.4) * 2.1 * (.85 + .3 * k), vec3(.6, 2.6, 6.5), hot);
              vec3 tr = exp(-(kA + kE * hot) * step_); col += thr * B * (1. - exp(-kE * step_)); thr *= tr;
              col += thr * vec3(.12, .46, .36) * 2.9 * step_ * cold * (.30 * vec3(.5, .8, 1.1) + .22 * vec3(1., .7, .4) * smoothstep(-.5, 1., dot(W * normalize(p), normalize(vec3(-.1, .1, -1.)))));   // old bottle glass is faintly cloudy
            }
            p += dir * step_; seg += step_;
          }
          vec3 m = atIn ? nIn(p) : nOut(p); if (dot(m, dir) > 0.) m = -m; if (!atIn) { vec3 b2; vec4 f2 = flaw(p, b2); m = normalize(m + b2 * .4 * cold); thr *= 1. - .35 * f2.b * cold; }
          float eta = glass ? 1.5 : 1. / 1.5; vec3 r = refract(dir, m, eta); 
          if (dot(r, r) < .5) { dir = reflect(dir, m); p += dir * .0015; thr *= mix(1., .35, clamp(uHeat * 1.4, 0., 1.) * (1. - smoothstep(.0, .3, uRi))); continue; }   // mirrored inside the wall
          float f1 = schlick(glass ? -dot(r, -m) * -1. : -dot(dir, m)); col += thr * room(W * p, W * reflect(dir, m)) * f1 * .8; thr *= 1. - f1;
          dir = r; p += dir * .0015; if (glass && !atIn) { gone = true; break; } glass = !glass;
        }
        vec3 wp = W * p + uMouth * 0.; col += thr * (gone ? behind((inverse(uInv) * vec4(p, 1.)).xyz, W * dir) : room(O, W * dir) * .6);
        // seeds: a dark ring with a spark in it
        col *= 1. - fl.b * .42; col += fl.b * fl.b * .05 * vec3(.5, .7, .6) * cold; 
        gl_FragColor = vec4(min(col, vec3(90.)), cover);
        float z = cover > .5 ? uFocusD : 60.; gl_FragDepth = (uProj.x * -z + uProj.y) / z * .5 + .5;
      }` });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1.02, 48, 32), mat); mesh.position.set(...at); mesh.quaternion.copy(q); mesh.renderOrder = 20; mesh.frustumCulled = false; F.scene.add(mesh);
  const light = new THREE.PointLight('#ff8a3a', 0, 0, 2); light.position.set(...at); F.scene.add(light);
  const col = new THREE.Color();
  return { mesh, light, u, uniforms: u, axis: A, quaternion: q,
    /** Call after the camera is where it will be for this moment. */
    render() {
      const r = F.renderer, c = F.camera; c.updateMatrixWorld(); mesh.updateMatrixWorld(); u.uInv.value.copy(mesh.matrixWorld).invert(); u.uRot.value.setFromMatrix4(mesh.matrixWorld); u.uVP.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); u.uCam.value.copy(c.position); u.uRight.value.setFromMatrixColumn(c.matrixWorld, 0); u.uUp.value.setFromMatrixColumn(c.matrixWorld, 1); { turn++; const a = turn * 0.7548777 % 1, b = turn * 0.5698403 % 1; c.setViewOffset(r.domElement.width, r.domElement.height, a - 0.5, b - 0.5, r.domElement.width, r.domElement.height); c.updateMatrixWorld(); } /* another part of the pixel every moment: the shutter smooths the edges */ u.uPix.value = 2 * Math.tan(c.fov * Math.PI / 360) / r.domElement.height; u.uProj.value.set(c.projectionMatrix.elements[10], c.projectionMatrix.elements[14]);
      u.uFocusD.value = F.focus; mesh.visible = false; const old = r.getRenderTarget(), au = r.shadowMap.autoUpdate, ac = r.autoClear; r.getClearColor(col); r.autoClear = true; r.setRenderTarget(target); r.render(F.scene, c); r.setRenderTarget(old); r.shadowMap.autoUpdate = au; r.autoClear = ac; mesh.visible = true;
    } };
}
export { R_OUT, R_IN };
