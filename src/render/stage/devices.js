// Parts that answer the ball: mooring bollards that kick, pressure plates that light, moving
// belts, and floors that crack and fall.
import { BatchedMesh, Color, Group, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { Geo, noise, turned, tube, beam } from './geo.js';
import { CLASS, rivet, dressPart } from './dress.js';
import { chartOf, clipper, cell } from './surface.js';

const I4 = new Matrix4();

/* ------------------------------------------------------------------ bumpers */

const loopRound = (hx, hz, c, y, n = 5) => { const p = []; for (const [sx, sz, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let i = 0; i <= n; i++) { const a = (a0 + i / n) * Math.PI / 2; p.push([sx * (hx - c) + Math.cos(a) * c, y, sz * (hz - c) + Math.sin(a) * c]); } p.push([...p[0]]); return p; };

function bumperGeometry(geo, d, r, many) {
  const R = geo('rope'), I = geo('iron'), k = 0.045; R.tint(1); I.tint(1);
  if (d.shape === 'post') {
    const rb = d.r ?? 0.5, h = d.h ?? 1, rt = d.r2 ?? rb, at = (y) => rb + ((rt - rb) * y) / h, y0 = Math.min(0.14, h * 0.15), y1 = h - Math.min(0.2, h * 0.24);
    // Cast flange and mushroom head, both inside the collision radius; the rope between them is the fender.
    turned(I, [[0, 0], [at(0), 0], [at(0), 0.03, 1], [at(0) - 0.015, 0.045, 1], [at(0) - 0.09, 0.075], [at(y0) - 0.11, y0], [at(y1) - 0.11, y1], [at(h) - 0.03, y1 + 0.02], [at(h), y1 + 0.055, 1], [at(h), h - 0.075, 1], [at(h) - 0.05, h - 0.02, 0.6], [at(h) - 0.14, h], [0, h]], { seg: 32, sharp: 0.45 });
    for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283; rivet(I, [Math.cos(a) * (at(0) - 0.05), 0.045, Math.sin(a) * (at(0) - 0.05)], [0, 1, 0], 0.02); }
    const m = many ? 18 : 26, turns = Math.max(1, (y1 - y0 - k) / (k * 1.93)), pts = []; for (let i = 0; i <= turns * m; i++) { const a = (i / m) * 6.283, y = y0 + k + (i / m) * k * 1.93; pts.push([Math.cos(a) * (at(y) - k), y, Math.sin(a) * (at(y) - k)]); }
    tube(R, pts, k, { seg: many ? 5 : 7 }); tube(R, [[at(y0) - k, y0 + k, 0], [at(y0) + 0.03, y0 + 0.03, 0.12], [at(y0) + 0.05, 0.03, 0.3], [at(y0) + 0.16, 0.022, 0.42]], k * 0.8, { seg: 7 });
  } else if (d.shape === 'dome') {
    const q = d.r ?? 1, pts = [], turns = (Math.PI * q) / (k * 2); for (let i = 0; i <= turns * 30; i++) { const f = i / (turns * 30), a = -Math.PI / 2 + f * Math.PI, th = (i / 30) * 6.283; pts.push([Math.cos(a) * Math.cos(th) * (q - k), Math.sin(a) * (q - k), Math.cos(a) * Math.sin(th) * (q - k)]); }
    tube(R, pts, k, { seg: 6 }); turned(I, [[0.09, q - 0.06], [0.13, q - 0.01, 1], [0.1, q + 0.03, 1], [0.05, q + 0.045], [0, q + 0.05]], { seg: 16 });
  } else if (d.shape === 'box') {
    const [w, h, z] = d.size, n = Math.max(1, Math.round((h - 0.08) / (k * 1.95))), s = (h - 0.08) / n; geo('timber').tint(0.8); beam(geo('timber'), -w / 2 + 0.07, -h, -z / 2 + 0.07, w / 2 - 0.07, 0, z / 2 - 0.07, 0.015, w > z ? 'x' : 'z');
    for (let i = 0; i < n; i++) tube(R, loopRound(w / 2 - k + (r() - 0.5) * 0.006, z / 2 - k + (r() - 0.5) * 0.006, Math.min(0.1, z * 0.3, w * 0.3), -0.04 - s * (i + 0.5)), Math.min(k, s * 0.52), { seg: 7 });
  } else return false;
  return true;
}

/* ------------------------------------------------------------------ moving belts */

/** Slats (timber) or ribbed tread (anything else) that run across the floor at the speed the physics uses. */
function beltMaterial(mats, slats) {
  const m = mats.own(new MeshStandardMaterial({ color: slats ? new Color(0.23, 0.17, 0.115) : new Color(0.055, 0.05, 0.047), roughness: slats ? 0.8 : 0.62, metalness: slats ? 0 : 0.25 }));
  const u = { uRun: { value: 0 } }; m.userData.u = u;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vBelt; varying vec3 vRunDir;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvBelt = uv;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvRunDir = normalize(normalMatrix * vec3(color.x, color.y, color.z));');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vBelt; varying vec3 vRunDir; uniform float uRun;
      float bh(vec2 p){ vec3 q = fract(p.xyx * vec3(.1031, .103, .0973)); q += dot(q, q.yzx + 33.3); return fract((q.x + q.y) * q.z); }
      float bn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(bh(i), bh(i + vec2(1, 0)), f.x), mix(bh(i + vec2(0, 1)), bh(i + 1.), f.x), f.y); }
      float tilt;`)
      .replace('#include <color_fragment>', `
      const float P = ${slats ? '0.26' : '0.13'}; float y = vBelt.y - uRun, id = floor(y / P), f = fract(y / P) * P, px = fwidth(vBelt.y);
      float e = min(f, P - f), gap = smoothstep(${slats ? '.007' : '.012'} + px, ${slats ? '.002' : '.0'}, e); tilt = (smoothstep(.03, .0, f) - smoothstep(.03, .0, P - f)) * (1. - smoothstep(.02, .08, px));
      float g = bn(vec2(vBelt.x * 2.3 + id * 7.1, f * 70.)) * .5 + bn(vec2(vBelt.x * 5. + id * 3.7, f * 190.)) * .3 + bn(vec2(vBelt.x, y) * 11.) * .2, tone = bh(vec2(id, 3.));
      diffuseColor.rgb *= ${slats ? '(.62 + .5 * tone) * (.55 + .9 * g)' : '(.8 + .3 * tone) * (.6 + .8 * g)'}; diffuseColor.rgb = mix(diffuseColor.rgb, ${slats ? 'vec3(.34, .29, .22)' : 'vec3(.2, .19, .18)'}, smoothstep(.022, .008, e) * (1. - gap) * .5 * smoothstep(.3, .6, g)); diffuseColor.rgb *= 1. - .9 * gap;
      /* A pale chalk wear line every tenth slat, so the eye can measure the speed. */
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.55, .5, .42), step(mod(id, 8.), .5) * smoothstep(.3, .6, bn(vec2(vBelt.x * 6., id * 3.1)) * .7 + bn(vec2(vBelt.x * 1.7, id * 5.3)) * .3) * (1. - gap) * .5);`)
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + normalize(vRunDir) * -tilt * .55);');
    s.vertexShader = '#define USE_UV\n' + s.vertexShader; s.fragmentShader = '#define USE_UV\n' + s.fragmentShader;
    s.vertexShader = s.vertexShader.replace('#include <color_pars_vertex>', 'attribute vec3 color;').replace('#include <color_vertex>', '');
  };
  m.customProgramCacheKey = () => `stage-belt-${slats}`;
  return m;
}

export function createDevices(ctx, stage) {
  const { r, mats, owned } = ctx, many = stage.bodies.reduce((n, b) => n + b.parts.filter((p) => p.def.bounce).length, 0) > 8 || ctx.detail < 0.6, bumpers = [], plates = [], belts = [], falls = [];
  /** Buffers for a part that moves by itself: a Group of its own, geometry in part space. */
  const solo = (part) => {
    const G = new Group(), set = new Map(); G.matrixAutoUpdate = false; G.matrix.copy(part.matrix); ctx.groups[part.body.index].add(G);
    return { G, geo: (mat) => { if (!set.has(mat)) { const q = new Geo(1024); q.fit = mats.fit(mat); set.set(mat, q); } return set.get(mat).use(I4); }, done() { for (const [mat, g] of set) { const b = g.build(); if (!b) continue; const m = new Mesh(b, mats.get(mat)); m.castShadow = m.receiveShadow = true; G.add(m); owned.push(b); } } };
  };

  function bumper(part) {
    const s = solo(part); if (!bumperGeometry(s.geo, part.def, r, many)) { s.G.removeFromParent(); return false; }
    s.done(); bumpers.push({ part, G: s.G, x: 0, z: 0, vx: 0, vz: 0, y: 0, vy: 0 }); return true;
  }

  function button(part) {
    const d = part.def, s = solo(part), g = s.geo(CLASS[d.mat] === 'metal' ? d.mat : 'brass'); g.tint(1.05);
    const round = d.shape === 'disc' || d.shape === 'post' || d.shape === 'lathe', R = round ? d.r ?? 0.8 : Math.min(d.size[0], d.size[2]) / 2, h = d.shape === 'box' ? d.size[1] : d.h ?? 0.2, top = d.shape === 'post' ? h : 0;
    const groove = (q, w, dp) => [[q + w, top], [q + w * 0.5, top - dp, 0.1], [q - w * 0.5, top - dp, 0.1], [q - w, top]], lens = R * 0.86;
    const prof = [[0, top - h], [R - 0.01, top - h], [R, top - h + 0.01], [R, top - 0.018, 1], [R - 0.014, top, 1], ...groove(lens, 0.022, 0.02), ...groove(R * 0.72, 0.008, 0.008), ...groove(R * 0.68, 0.005, 0.006), ...groove(R * 0.3, 0.01, 0.01), [0, top]];
    if (round) turned(g, prof, { seg: 56, sharp: 0.7 }); else { const [w, , z] = d.size; beam(g, -w / 2, -h, -z / 2, w / 2, 0, z / 2, 0.02); }
    // Engraved compass strokes, cut as shallow dark wedges a hair below the plane.
    s.done();
    const lampMat = mats.own(new MeshStandardMaterial({ color: 0x2a1708, roughness: 0.12, emissive: new Color(1, 0.52, 0.16), emissiveIntensity: 0.02 })), lg = new Geo(512);
    if (round) turned(lg, [[lens + 0.016, top - 0.016], [lens + 0.007, top - 0.003], [lens - 0.007, top - 0.003], [lens - 0.016, top - 0.016]], { seg: 56, sharp: 0.2 }); else { const [w, , z] = d.size; tube(lg, loopRound(w / 2 - 0.09, z / 2 - 0.09, 0.05, -0.008), 0.01, { seg: 6 }); }
    const b = lg.build(); owned.push(b); s.G.add(new Mesh(b, lampMat));
    // Fixed collar the plate sinks into.
    const c = ctx.geo('iron', part); c.tint(0.9); if (round) turned(c, [[R + 0.004, top - h], [R + 0.06, top - h, 1], [R + 0.055, top - h + 0.028, 1], [R + 0.006, top - h + 0.034, 1], [R + 0.004, top - h]], { seg: 48 });
    plates.push({ part, G: s.G, lamp: lampMat, k: 0, sink: Math.min(0.045, h * 0.6) }); return true;
  }

  function belt(part) {
    const d = part.def, c = d.conveyor, chart = chartOf(d); if (!chart) return false;
    let u = [c[0], c[2]]; const sp = Math.hypot(...c) || 1; if (chart.kind === 'track') { const f = chart.fr[chart.fr.length >> 1]; u = [f.s[0] * c[0] + f.s[2] * c[2], f.t[0] * c[0] + f.t[2] * c[2]]; }
    const l = Math.hypot(u[0], u[1]) || 1; u = [u[0] / l, u[1] / l];
    const slats = CLASS[d.mat] === 'wood', g = new Geo(1024).use(part.matrix); g.tint(1);
    dressPart(ctx, { ...part, belt: g, def: { ...d, mat: CLASS[d.mat] === 'metal' ? d.mat : 'iron' } });
    // UVs: x across, y along the run. The colour slot carries the run direction for shading.
    const dir = new Vector3(c[0], 0, c[2]).normalize().transformDirection(part.matrix);
    for (let i = 0; i < g.n; i++) { const a = g.uv[i * 2], b = g.uv[i * 2 + 1]; g.uv[i * 2] = a * u[1] - b * u[0]; g.uv[i * 2 + 1] = a * u[0] + b * u[1]; g.col[i * 3] = dir.x; g.col[i * 3 + 1] = dir.y; g.col[i * 3 + 2] = dir.z; }
    const b = g.build(); if (!b) return true; owned.push(b);
    const m = beltMaterial(mats, slats), mesh = new Mesh(b, m); mesh.receiveShadow = true; ctx.groups[part.body.index].add(mesh); belts.push({ u: m.userData.u, sp }); return true;
  }

  /** Cuts a floor into the pieces it will fall apart into. Drawn as one batch per material for the whole stage. */
  function crumble(body) {
    const list = []; let rest = false;
    for (const part of body.parts) {
      if (part.hidden) continue; const chart = chartOf(part.def), mat = part.def.mat ?? 'limestone';
      if (!chart || chart.kind === 'pipe') { dressPart(ctx, part); rest = true; continue; }
      const clip = clipper(chart.region), [x0, y0, x1, y1] = clip.box, wood = CLASS[mat] === 'wood', sx = wood ? x1 - x0 : 0.95, sy = wood ? 0.26 : 0.95, nx = Math.max(1, Math.round((x1 - x0) / sx)), ny = Math.max(1, Math.round((y1 - y0) / sy)), sd = r() * 50, T = Math.min(chart.thick, wood ? 0.12 : 0.5);
      const J = (i, j) => { const k = wood ? 0 : 0.62; return [x0 + ((x1 - x0) * (i + (i % nx ? (noise(i * 3.3, j * 2.7, sd) - 0.5) * k : 0))) / nx, y0 + ((y1 - y0) * (j + (j % ny ? (noise(i * 2.1, j * 3.9, sd + 5) - 0.5) * k : 0))) / ny]; };
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const q = [J(i, j), J(i + 1, j), J(i + 1, j + 1), J(i, j + 1)], polys = !wood && r() < 0.35 ? [[q[0], q[1], q[2]], [q[0], q[2], q[3]]] : [q];
        for (const p of polys) { const k = clip.clip(p); if (k === 'out') continue; for (const w of k === 'in' ? [p] : k.map((e) => e.map((v) => v.p))) {
          let cx = 0, cy = 0; for (const v of w) { cx += v[0] / w.length; cy += v[1] / w.length; } const o = chart.map(cx, cy, 0, []), v = new Vector3(...o).applyMatrix4(part.matrix);
          const g = new Geo(256); g.fit = mats.fit(mat); g.use(new Matrix4().makeTranslation(-v.x, -v.y, -v.z).multiply(part.matrix)); const n = r.range(0.82, 1.12); g.tint(n * 1.02, n, n * 0.98);
          cell(g, chart, w, r, { bevel: 0.02, depth: 0.03, chip: 0.3, thick: T * r.range(0.75, 1.1), detail: 1, worn: 1, groove: 0.22, grain: 1, tilt: 0.03 });
          list.push({ mat, geo: g.build(), at: v, lag: r() * 0.22, ax: new Vector3(r() - 0.5, (r() - 0.5) * 0.4, r() - 0.5).normalize(), w: r.range(0.8, 3.4), id: -1, batch: null });
        } }
      }
    }
    falls.push({ body, list, state: -2, rest });
  }

  function finish() {
    const byMat = new Map(); for (const f of falls) for (const p of f.list) { if (!byMat.has(p.mat)) byMat.set(p.mat, []); byMat.get(p.mat).push(p); }
    for (const [mat, L] of byMat) {
      let v = 0, i = 0; for (const p of L) { v += p.geo.attributes.position.count; i += p.geo.index.count; }
      const b = new BatchedMesh(L.length, v, i, mats.get(mat)); b.sortObjects = false; b.castShadow = b.receiveShadow = true;
      for (const p of L) { p.id = b.addInstance(b.addGeometry(p.geo)); p.batch = b; p.geo.dispose(); p.geo = null; } b.frustumCulled = false; ctx.root.add(b); owned.push(b);
    }
    for (const f of falls) if (!f.rest) { const g = ctx.groups[f.body.index]; g.visible = g.children.length > 0; }
  }

  const M = new Matrix4(), T = new Matrix4(), q = new Quaternion(), v = new Vector3(), s = new Vector3();
  return {
    bumper, button, belt, crumble, finish,
    onEvent(e) {
      if (e.type !== 'bumper') return; let best = null, d = 1e9;
      for (const b of bumpers) { if (e.body !== undefined && b.part.body.index !== e.body) continue; v.setFromMatrixPosition(b.part.matrix); if (b.part.body.index) v.applyMatrix4(ctx.groups[b.part.body.index].matrix); const k = Math.hypot(v.x - e.x, v.z - e.z) + Math.abs(v.y - e.y) * 0.3; if (k < d) { d = k; best = b; } }
      if (best) { v.set(-e.nx, 0, -e.nz); T.copy(best.part.matrix); v.transformDirection(T.invert()); const k = 2.6; best.vx += v.x * k; best.vz += v.z * k; best.vy -= 0.9; }
    },
    reset() { for (const b of bumpers) b.x = b.z = b.vx = b.vz = b.y = b.vy = 0; for (const f of falls) f.state = -2; },
    update(sim, t, dt) {
      for (const b of belts) b.u.uRun.value = (t * b.sp) % 416; // 416 = a whole number of 8-slat patterns for both pitches
      for (const b of bumpers) {
        if (!(b.x || b.vx || b.z || b.vz || b.vy)) continue;
        for (let left = dt; left > 0; left -= 0.004) { const h = Math.min(0.004, left); b.vx += (-900 * b.x - 11 * b.vx) * h; b.vz += (-900 * b.z - 11 * b.vz) * h; b.vy += (-1400 * b.y - 16 * b.vy) * h; b.x += b.vx * h; b.z += b.vz * h; b.y += b.vy * h; }
        if (Math.abs(b.x) + Math.abs(b.z) + Math.abs(b.y) < 1e-4 && Math.abs(b.vx) + Math.abs(b.vz) + Math.abs(b.vy) < 1e-2) b.x = b.z = b.vx = b.vz = b.y = b.vy = 0;
        // A stiff thing rooted at its foot: it leans, it does not squash.
        q.set(b.z * 0.9, 0, -b.x * 0.9, 1).normalize(); b.G.matrix.copy(b.part.matrix).multiply(M.compose(v.set(b.x * 0.35, b.y * 0.3, b.z * 0.35), q, s.setScalar(1))); b.G.matrixWorldNeedsUpdate = true;
      }
      for (const p of plates) { const on = sim.s[sim.oB + p.part.button] >= 0 ? 1 : 0; if (p.k === on) continue; p.k = Math.abs(on - p.k) < 0.003 ? on : p.k + (on - p.k) * Math.min(1, dt * 14); p.G.matrix.copy(p.part.matrix).multiply(M.makeTranslation(0, -p.sink * p.k, 0)); p.G.matrixWorldNeedsUpdate = true; p.lamp.emissiveIntensity = 0.02 + 5.5 * p.k * p.k; }
      for (const f of falls) {
        const at = sim.s[sim.oC + f.body.ci], X = sim.M[f.body.index], delay = f.body.crumble.delay ?? 0.7, u = at < 0 ? -1 : t - at;
        if (f.state === u && !f.body.move) continue; f.state = u;
        T.set(X[0], X[1], X[2], X[3], X[4], X[5], X[6], X[7], X[8], X[9], X[10], X[11], 0, 0, 0, 1); const gone = u - delay, back = f.body.crumble.respawn;
        for (const p of f.list) {
          // sim.M already carries the whole slab's fall; each piece trades that for its own, a little later and turning.
          const k = Math.max(0, gone - p.lag), slab = gone > 0 ? 10 * gone * gone : 0; let y = slab - 10 * k * k, size = 1;
          if (u >= 0 && gone <= 0) { const a = Math.min(1, u * 5) * 0.006; y -= a * (1 + Math.sin(t * 71 + p.lag * 90)); }
          if (k > 1.6) size = Math.max(0, 1 - (k - 1.6) * 2); if (back && gone > back - 0.4) size = 0;
          q.setFromAxisAngle(p.ax, k * p.w); M.compose(v.copy(p.at), q, s.setScalar(size || 1e-4)); M.premultiply(T); M.elements[13] += y; p.batch.setMatrixAt(p.id, M); p.batch.setVisibleAt(p.id, size > 0);
        }
      }
    },
  };
}
