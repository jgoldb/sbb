// The film unit, page side. shoot.mjs loads it into the running game; the game itself knows nothing about it.
//
// A shot is a module tools/film/shots/<id>.js:
//   export default {
//     world: 'estuary' | 'canyon' | 'storm', mood: 0..1, wake: 0..1,    // which of the game's places is built (a room set still needs one: see F.indoors)
//     set: {...},            // laid over the small stage from src/game/diorama.js: { parts, feathers, goals, geese }, format in docs/DESIGN.md section 5
//     clock: 0,              // the world's own time at the first frame (the lighthouse beam turns once in 24 s of it)
//     sub, shutter,          // moments per frame (default 8) and the share of them the shutter is open (default .5)
//     async setup(F) {},     // build things, place lights
//     frame(F, t, dt, k) {}  // before every moment. t: seconds of the shot, dt: seconds of FILM since the last moment, k: t / duration. Must depend on t only, or on state built up from t = 0
//   }
// Speech needs nothing from you: Tansy's bill and the geese move by themselves in time with the voices of src/story/film.js, and F.level('oda') says how loudly she is speaking.
//
// SPACE  Y up, looking along -Z at yaw 0, angles in degrees. The ball is 1 unit across, 0.5 in radius, and Tansy stands inside it.
//        A real float is about a foot across, so in rooms and wherever people stand next to her one METRE IS 2.86 UNITS (F.M). The coast itself (lighthouse, sea, stacks) is built at 1 unit = 1 m.
import * as THREE from 'three';
import { S } from '/src/sim/stage.js';
import { mouth, SPEAKERS } from '/src/story/speech.js';
import { voicesOf, shotOf, FPS } from '/src/story/film.js';

export const M = 2.86;
const V = THREE.Vector3, D = Math.PI / 180, Y = new V(0, 1, 0), v3 = (a) => (Array.isArray(a) ? new V(...a) : a.clone());
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, k) => a + (b - a) * k;
/** 0 before a, 1 after b, with soft ends. */
export const ease = (x, a = 0, b = 1) => { const k = clamp((x - a) / (b - a)); return k * k * k * (k * (k * 6 - 15) + 10); };
/** The same every time: hash(n) in 0..1, and a slow wander of about -1..1. */
export const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
export const wander = (t, seed = 0) => Math.sin(t * 1.0 + seed * 7.1) * 0.5 + Math.sin(t * 1.93 + seed * 3.7) * 0.3 + Math.sin(t * 3.71 + seed * 11.3) * 0.2;

// how the float lies when its two hoops leave a clear window for the face (from src/game/director.js)
const N1 = new V(0, 1, 0), N2 = new V(Math.cos(1.25), 0.1, Math.sin(1.25)).normalize(), LOCAL = new THREE.Matrix4().makeBasis(N1, N2.clone().addScaledVector(N1, -N2.dot(N1)).normalize(), N1.clone().cross(N2).normalize()).invert();

export class Film {
  constructor(id) {
    const g = this.g = window.game; this.THREE = THREE; this.M = M; this.id = id; this.S = shotOf(id); this.t = 0; this.speed = 1; this.marks = this.S.marks ?? {};
    g.hidden = true;                                             // the game's own loop stands still; we call frame() ourselves
    g.audio.setVolumes({ master: 0 }); document.getElementById('ui').style.display = 'none';
    g.pipeline.dynamicResolution = false; g.settings.cameraTilt = 1;
    this.scene = g.scene; this.camera = g.camera; this.renderer = g.pipeline.renderer; this.params = g.pipeline.params; this.bird = g.birdBall; this.motion = g.birdBall.motion; this.state = g.birdState;
    this.ball = g.ball;                                          // where the float (and Tansy) is; set it, or use roll() / flyTo()
    this.grade = { gain: 1 };                                    // on top of the world's own: gain multiplies exposure; exposure, contrast, saturation, tint, bloom, vignette replace theirs
    this.plan = voicesOf(this.S); this.said = 0;
    this.focus = 5; this.blur = 0; this.fade = 0; this.flash = 0;
    g.director.update = (dt) => this.#moment(dt);
    g.director.scene = null;
  }

  async open(mod) {
    const g = this.g, m = this.mod = mod;
    await g.set(m.world ?? 'estuary', m.mood ?? 0.2, m.set);
    g.state = 'scene'; g.paused = false; g.timeScale = 1; g.veil = g.veilTo = 0; g.fade = 0; g.freeBall = true; g.clock = m.clock ?? 0;
    this.world = g.world; this.view = g.view; this.wake(m.wake ?? 0);
    this.motion.preen.next = 1e9; this.motion.preen.t = -1; this.motion.gaze.next = 1e9; this.params.grain = 0; // the print adds the grain
    this.ball.set(0, 0.5, 0); this.home = new Set(g.scene.children);
    await m.setup?.(this);
    // shaders and buffers now, not in the middle of the take
    this.#lens(); await g.pipeline.prewarm(g.scene, g.camera);
  }

  // ---- where we are
  /** The wind of the world: 0 it has stopped, 1 it blows (sea ripples, dust and storm move). */
  wake(k) { this.g.wake = this.g.wakeTo = k; this.world?.wake?.(k); }
  /** Leaves the coast for a room: sky, sea, stage, fog, sun and the light of the sky go; the float stays if you want it. env: texture for scene.environment, or null. Light it yourself. */
  indoors({ env = null, intensity = 1, float = true, background = 0x000000 } = {}) {
    const s = this.scene; for (const o of this.home) if (o !== this.camera && o !== this.g.tiltRoot) o.visible = false;
    this.view.root.visible = false; this.bird.root.visible = float; s.fog = null; s.environment = env; s.environmentIntensity = intensity; s.background = new THREE.Color(background); this.world.sun.visible = false;
    this.world.update = () => {}; this.params.sunVisible = 0; this.room = true;
  }
  /** Hides the small stage, keeps the world: for shots of the coast, or with a set of your own. */
  noStage() { this.view.root.visible = false; }
  noFloat() { this.bird.root.visible = false; }
  /** Tansy without her glass, as she was found. splint: whether the match is on yet. */
  noGlass(splint = false) { this.bird.glass.visible = false; this.bird.decal.visible = false; this.bird.decal.material.visible = false; this.motion.splint = splint; this.bird.rig.noSplint = !splint; }

  // ---- the lens
  /** from, to: points. fov: height of view in degrees (24 long .. 50 wide). x, y: where `to` sits in the picture, -1..1. roll in degrees. hand: 0 tripod .. 1 rough hand.
   *  blur: 0..1 how shallow; focus: a point, a distance, or left out for `to`. */
  look(from, to, { fov = 32, x = 0, y = 0, roll = 0, hand = 0.12, blur = 0, focus = null, seed = 1 } = {}) {
    from = v3(from); to = v3(to); const c = this.camera, d = to.clone().sub(from), h = Math.tan(fov * D / 2), t = this.t, s = hand * 0.012 * Math.min(1, fov / 32);
    c.position.copy(from); c.near = 0.05; if (c.fov !== fov) c.fov = fov; c.updateProjectionMatrix();
    c.quaternion.setFromEuler(new THREE.Euler(Math.atan2(d.y, Math.hypot(d.x, d.z)) - Math.atan(y * h) + s * (wander(t * 1.7, seed) + 0.25 * wander(t * 7, seed + 9)), Math.atan2(-d.x, -d.z) + Math.atan(x * h * c.aspect) + s * (wander(t * 1.5, seed + 4) + 0.25 * wander(t * 6.3, seed + 5)), roll * D + s * 0.4 * wander(t, seed + 2), 'YXZ'));
    this.focus = focus == null ? d.length() : typeof focus === 'number' ? focus : v3(focus).distanceTo(from); this.blur = blur; return this;
  }
  /** The point `dist` from `at` in compass direction az (0 = -Z, 90 = +X), raised by `up` degrees. */
  around(at, az, up, dist) { const e = up * D, a = az * D; return v3(at).add(new V(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)).multiplyScalar(dist)); }
  v(x, y, z) { return new V(x, y, z); }
  /** Smooth curve through points; at(u) goes along it at an even pace. */
  path(points) { const c = new THREE.CatmullRomCurve3(points.map(v3), false, 'centripetal'); c.arcLengthDivisions = 400; const L = c.getLength(); return { length: L, at: (u, o = new V()) => c.getPointAt(clamp(u), o), dir: (u, o = new V()) => c.getTangentAt(clamp(u), o) }; }

  // ---- Tansy and the float. Bearings are compass bearings: 0 = -Z, 90 = +X.
  /** Turns the body at once. */
  body(az) { const m = this.motion; this.state.facing = m.yaw = -az * D; m.yawV = 0; this.gaze(az); }
  /** Lets her turn round by herself. */
  turn(az) { this.state.facing = -az * D; }
  /** Turns only the head, the way birds do: one quick turn, then still. */
  gaze(az, up = 0, tilt = 0) { const e = this.motion.gaze; e.ty = -az * D; e.tp = up * D; e.tr = tilt * D; e.next = 1e9; }
  /** The compass bearing and height from Tansy's head to a point, for gaze(). */
  toward(p) { p = v3(p); const b = this.ball, x = p.x - b.x, z = p.z - b.z; return [Math.atan2(x, -z) / D, Math.atan2(p.y - b.y, Math.hypot(x, z)) / D]; }
  blink() { this.motion.blinkT = 0; }
  /** 'idle' stands, 'play' runs with the ball, 'goal' delighted, 'fall' frightened, 'fly' on the wing */
  mode(m) { this.state.mode = m; }
  /** Runs f once, when the shot passes t = s. */
  once(s, f) { this.done ??= new Set(); const k = `${s}${f}`; if (this.t >= s && !this.done.has(k)) { this.done.add(k); f(); } }
  /** Lays the float so that no hoop crosses her face, seen from bearing az. */
  pose(az, { turn = 45, tip = 8, flip = false } = {}) {
    const a = (az + turn) * D, A = new V(Math.sin(a), 0, -Math.cos(a)), C = new V(0, flip ? -1 : 1, 0), B = new V().crossVectors(C, A), q = this.g.sim.q;
    q.setFromRotationMatrix(new THREE.Matrix4().makeBasis(A, B, C).multiply(LOCAL)); q.premultiply(new THREE.Quaternion().setFromAxisAngle(new V(Math.sin(az * D), 0, -Math.cos(az * D)), tip * D)).normalize();
  }
  /** Puts the float at p, rolling there without slipping. Call it every moment, first with where it starts. She runs at the speed it has. */
  roll(p, dt) {
    p = v3(p); const b = this.ball, d = p.clone().sub(b), g = this.g; if (!this.rolled || dt <= 0) { this.rolled = true; b.copy(p); g.vel.set(0, 0, 0); return; }
    const flat = Math.hypot(d.x, d.z); if (flat > 1e-7) g.sim.q.premultiply(new THREE.Quaternion().setFromAxisAngle(new V(d.z, 0, -d.x).normalize(), flat / 0.5)).normalize();
    b.copy(p); g.vel.copy(d).divideScalar(dt * this.speed); if (flat / dt > 0.3) this.state.mode = this.state.mode === 'idle' ? 'play' : this.state.mode;
  }
  /** Flies her (without glass) along where(t) -> point. bank and climb in degrees. */
  fly(where, { bank = 0, climb = 0 } = {}) {
    const g = this.g, t = this.t, a = v3(where(t - 0.03)), b = v3(where(t)), c = v3(where(t + 0.03)); this.state.mode = 'fly'; this.motion.broken ||= 1e-4; b && this.ball.copy(b); g.vel.copy(c.sub(a)).divideScalar(0.06 * this.speed);
    const f = g.vel.clone().normalize(), side = new V().crossVectors(f, Y).normalize(); this.lean = new V(0, 1, 0).addScaledVector(side, Math.tan(bank * D)).addScaledVector(f, -Math.tan(climb * D)).normalize();
  }
  /** Leans the ground (and with it the stage) as the game does: x towards +X, z towards +Z, each -1..1. */
  tilt(x, z) { const s = this.g.sim.s; s[S.tx] = x; s[S.tz] = z; }

  // ---- speech
  /** How loudly somebody is speaking now, 0..1: 'oda', 'narrator', 'tansy', 'geese'. */
  level(who) { return this.plan ? mouth(this.plan.notes, this.t, (w) => w === who).open : 0; }
  #speak() {
    const p = this.plan, m = this.motion; if (!p) return; m.call = this.level('tansy'); m.calling = p.cue?.who === 'tansy' && this.t >= p.cue.from && this.t < p.cue.to + 0.1 ? 1 : 0;
    for (; this.said < p.notes.length && p.notes[this.said].t <= this.t; this.said++) { const n = p.notes[this.said]; if (n.who === 'geese') { this.view.geese?.say(n.bird ?? 0, n.d, n.amp); this.onGoose?.(n.bird ?? 0, n.d, n.amp); } }
  }

  // ---- the clock
  #moment(dt) {
    this.mod.frame?.(this, this.t, dt, this.t / this.S.dur); this.#speak(); const g = this.g;
    if (this.lean) { g.up.copy(this.lean); }
    g.ballWorld.copy(this.ball); g.birdBall.root.position.copy(this.ball); this.#lens();
  }
  #lens() {
    const g = this.g, w = this.world, G = this.grade; g.blur = this.blur * 0.035; g.focus = this.focus; g.fade = this.fade; g.veil = 0; this.params.flash = this.flash;
    if (!w.grade.film) { const own = w.grade; w.grade = { film: true, own, get exposure() { return (G.exposure ?? own.exposure ?? 1) * G.gain; }, get contrast() { return G.contrast ?? own.contrast; }, get saturation() { return G.saturation ?? own.saturation; }, get tint() { return G.tint ?? own.tint ?? [1, 1, 1]; }, get bloom() { return G.bloom ?? own.bloom; }, get vignette() { return G.vignette ?? own.vignette; } }; }
  }
  /** One moment: dt seconds of film. The picture is on the canvas afterwards. */
  step(dt) { const g = this.g; g.timeScale = this.speed; g.freeBall = true; g.wake = g.wakeTo; g.frame(dt); this.t += dt; }
  /** Lets everything come to rest with the clock of the shot standing at 0. */
  async settle(n) { const g = this.g; for (let i = 0; i < n; i++) { this.t = 0; const c = g.clock; this.step(1 / 60); g.clock = c; this.t = 0; if (i % 6 === 5) await new Promise((r) => setTimeout(r)); } this.said = 0; this.done?.clear(); }
}

/** Averages several moments into one picture, in linear light, as a shutter does. */
class Shutter {
  constructor(r, w, h) {
    r.extensions.get('EXT_color_buffer_float'); r.extensions.get('EXT_float_blend'); this.r = r; this.w = w; this.h = h; const f = (value) => ({ value }), t = { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
    const vertexShader = 'void main() { gl_Position = vec4(position.xy, 0., 1.); }', mat = (fragmentShader, uniforms, more) => new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending, ...more });
    this.tex = new THREE.FramebufferTexture(w, h); this.sum = new THREE.WebGLRenderTarget(w, h, { ...t, type: THREE.FloatType }); this.out = new THREE.WebGLRenderTarget(w, h, t);
    this.add = mat('uniform sampler2D tA; void main() { gl_FragColor = vec4(pow(texelFetch(tA, ivec2(gl_FragCoord.xy), 0).rgb, vec3(2.2)), 1.); }', { tA: f(this.tex) }, { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor });
    this.fin = mat('uniform sampler2D tA; uniform float h, k; float n(vec2 p) { return fract(52.9829189 * fract(dot(p + k * 5.588238, vec2(.06711056, .00583715)))); } void main() { ivec2 p = ivec2(gl_FragCoord.x, h - gl_FragCoord.y); vec4 s = texelFetch(tA, p, 0); gl_FragColor = vec4(pow(s.rgb / max(s.a, 1.), vec3(1. / 2.2)) + (n(gl_FragCoord.xy) - .5) / 255., 1.); }', { tA: f(this.sum.texture), h: f(h), k: f(0) });
    this.scene = new THREE.Scene(); this.cam = new THREE.Camera(); const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); this.quad = new THREE.Mesh(geo); this.quad.frustumCulled = false; this.scene.add(this.quad);
  }
  #draw(m, to) { const r = this.r, a = r.autoClear, s = r.shadowMap.autoUpdate; r.autoClear = false; r.shadowMap.autoUpdate = false; this.quad.material = m; r.setRenderTarget(to); r.render(this.scene, this.cam); r.setRenderTarget(null); r.autoClear = a; r.shadowMap.autoUpdate = s; }
  open() { const r = this.r, c = r.getClearColor(new THREE.Color()), a = r.getClearAlpha(); r.setRenderTarget(this.sum); r.setClearColor(0, 0); r.clear(true, false, false); r.setRenderTarget(null); r.setClearColor(c, a); }
  expose() { this.r.setRenderTarget(null); this.r.copyFramebufferToTexture(this.tex); this.#draw(this.add, this.sum); }
  async close(k) { this.fin.uniforms.k.value = k % 64; this.#draw(this.fin, this.out); const b = new Uint8Array(this.w * this.h * 4); await this.r.readRenderTargetPixelsAsync(this.out, 0, 0, this.w, this.h, b); return b; }
}

/** Entry point for shoot.mjs. frames: the film frames to develop; those before them are played all the same. */
export async function shoot({ id, frames, sub, shutter, port }) {
  const mod = (await import(`/tools/film/shots/${id}.js?take=${Date.now()}`)).default, F = window.film = new Film(id); await F.open(mod);
  await F.settle(mod.settle ?? 40); F.rolled = false; await mod.start?.(F); // start(): last word before the first frame
  const el = F.renderer.domElement, Sh = new Shutter(F.renderer, el.width, el.height), want = new Set(frames), last = Math.max(...frames), n = sub ?? mod.sub ?? 8, open = Math.max(1, Math.round(n * (shutter ?? mod.shutter ?? 0.5))), dt = 1 / FPS / n, t0 = performance.now(), flying = []; let wire = Promise.resolve();
  for (let f = 0; f <= last; f++) {
    const keep = want.has(f); if (keep) Sh.open();
    for (let i = 0; i < n; i++) { F.step(dt); if (keep && i < open) Sh.expose(); }
    if (keep) { const got = Sh.close(f), before = wire; wire = (async () => { const b = await got; await before; await fetch(`http://localhost:${port}/frame?f=${f}`, { method: 'POST', body: b, mode: 'no-cors' }); })(); flying.push(wire); if (flying.length > 4) await flying.shift(); }
    if (f % 3 === 2) await new Promise((q) => setTimeout(q));
  }
  await wire; return { ms: Math.round(performance.now() - t0), size: [el.width, el.height], note: F.note ?? null };
}
void SPEAKERS;
