// Shed feathers, the thing the ball follows. One painted atlas (three species), one instanced card
// with a real feather's curve, plus thread round the sheaves that count for ten.
import { BufferAttribute, BufferGeometry, CanvasTexture, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, LinearMipmapLinearFilter, Matrix4, MeshStandardMaterial, SRGBColorSpace, Euler } from 'three';
import { Geo, rng, tube } from './geo.js';

const W = 256, H = 1024, KINDS = 3;
const lerp = (a, b, k) => a + (b - a) * k, mix = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)], step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// sRGB 0..255. t: 0 quill to 1 tip; o: 0 rachis to 1 margin; s: which vane.
const PAINT = [
  /** Kingfisher back feather: smoke grey, breaking into structural blue. */
  (t, o, s, n) => { const blue = mix([0, 104, 178], [30, 186, 232], step(0.3, 1, t) * 0.7 + n * 0.4), c = mix([52, 56, 62], blue, step(0.34, 0.52, t + (n - 0.5) * 0.12 - o * 0.05)); return mix(c, [16, 74, 128], step(0.8, 1, o) * 0.35); },
  /** Goose covert: umber with a pale worn margin. */
  (t, o, s, n) => { const c = mix(mix([122, 108, 92], [84, 70, 58], step(0.25, 0.8, t)), [150, 136, 118], (n - 0.5) * 0.5 + 0.1); return mix(c, [222, 208, 186], Math.max(step(0.8, 0.95, o), step(0.93, 0.985, t)) * 0.9); },
  /** Goldfinch flight feather: black, a clear yellow bar, a white fleck at the tip. */
  (t, o, s, n) => { const c = mix([26, 23, 22], [46, 40, 37], n), y = step(0.36, 0.4, t + o * 0.03) * (1 - step(0.64, 0.68, t - o * 0.03)) * (s > 0 ? 1 : step(0.25, 0.5, o)); return mix(mix(c, [236, 184, 28], y * 0.96), [236, 230, 216], step(0.95, 0.975, t)); },
];
const SHAPE = [{ w: 0.9, p: 0.62, lean: 1 }, { w: 1, p: 0.55, lean: 0.95 }, { w: 0.74, p: 0.8, lean: 0.62 }];

/** Half-width of a vane at t. */
const vane = (k, t, s) => { const q = SHAPE[k], body = Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(Math.min(1, Math.max(0, (t - 0.12) / 0.88)), q.p))), 0.62); return body * q.w * (s > 0 ? 1 : q.lean); };

let atlas = null; // the same picture for every stage: painted once, 3 MB, kept
/** Paints the atlas a little at a time. Run it through before createFeathers, or that does it in one go (0.2 s). */
export function* paintFeathers() { return (atlas ??= yield* paint()); }

function* paint() {
  const c = document.createElement('canvas'); c.width = W * KINDS; c.height = H; const x = c.getContext('2d'), r = rng(77);
  for (let k = 0; k < KINDS; k++) {
    const X = W * (k + 0.5), Y = (t) => H * (0.985 - t * 0.965), R = W * 0.44, bend = (t) => X + Math.sin(t * 2.4 + 0.3) * 7 - 4;
    x.save(); x.beginPath(); x.rect(W * k + 2, 0, W - 4, H); x.clip(); x.lineCap = 'round';
    // Down at the base: loose, pale, every which way.
    for (let i = 0; i < 420; i++) { const t = 0.08 + r() * 0.24, s = r.sign(), l = R * (0.45 + 0.6 * r()) * (0.6 + t * 1.6), a = r.range(-0.2, 0.9), v = 150 + r() * 70; x.strokeStyle = `rgba(${v},${v - 6},${v - 14},${0.10 + r() * 0.22})`; x.lineWidth = 0.8 + r(); x.beginPath(); x.moveTo(bend(t), Y(t)); x.bezierCurveTo(bend(t) + s * l * 0.4, Y(t) - l * a * 0.2, bend(t) + s * l * 0.8, Y(t) - l * a * 0.4 + (r() - 0.5) * 34, bend(t) + s * l, Y(t) - l * a + (r() - 0.5) * 46); x.stroke(); }
    for (const s of [-1, 1]) {
      // A vane splits where barbs have unzipped; barbs next to a split lean apart.
      const splits = Array.from({ length: 3 + Math.floor(r() * 3) }, () => 0.3 + r() * 0.62), N = 1150;
      for (let i = 0; i < N; i++) {
        if (i % 48 === 47) yield;
        const t0 = 0.17 + 0.815 * (i / N), clump = Math.sin(i * 0.31 + s) * 0.5 + 0.5, n = r() * 0.6 + clump * 0.4;
        let lean = 0, short = 1; for (const q of splits) { const d = t0 - q; if (Math.abs(d) < 0.03) { lean += Math.sign(d) * (0.03 - Math.abs(d)) * 0.9; if (Math.abs(d) < 0.0035) short = 0.25 + r() * 0.3; } }
        const rise = 0.075 + 0.05 * t0, tipT = Math.min(0.998, t0 + rise + lean), w = vane(k, tipT, s) * R * (0.975 + r() * 0.04) * short; if (w < 1) continue;
        const loose = 1 - step(0.2, 0.36, t0), x0 = bend(t0), y0 = Y(t0), x1 = bend(tipT) + s * w, y1 = Y(tipT) + loose * (r() - 0.3) * 40;
        const segs = 5; let px = x0, py = y0;
        for (let j = 1; j <= segs; j++) {
          const o = j / segs, nx = lerp(x0, x1, o), ny = lerp(y0, y1, Math.pow(o, 1.5)), col = PAINT[k](t0 + rise * o, o - 0.1, s, n), sh = 0.8 + 0.3 * r() - 0.12 * clump;
          x.strokeStyle = `rgba(${Math.min(255, col[0] * sh) | 0},${Math.min(255, col[1] * sh) | 0},${Math.min(255, col[2] * sh) | 0},${lerp(0.95, 0.3, loose)})`; x.lineWidth = lerp(1.9, 1.3, o); x.beginPath(); x.moveTo(px, py); x.lineTo(nx, ny); x.stroke(); px = nx; py = ny;
        }
      }
    }
    // Rachis: a tapering horn-coloured shaft with a lit and a shaded side, bare at the quill.
    const dark = k === 2; for (let i = 0; i < 260; i++) { const t = i / 260, w = lerp(7.5, 1.1, Math.pow(t, 0.75)), a = dark ? [58, 48, 42] : [206, 190, 160], b = dark ? [112, 96, 84] : [246, 238, 220]; x.fillStyle = `rgb(${a})`; x.fillRect(bend(t) - w / 2, Y(t) - 5, w, 6); x.fillStyle = `rgb(${b})`; x.fillRect(bend(t) - w * 0.3, Y(t) - 5, w * 0.34, 6); }
    x.restore();
  }
  // Bleed colour under the transparent parts, so filtering never pulls in black.
  const im = x.getImageData(0, 0, c.width, H), d = im.data;
  for (let k = 0; k < KINDS; k++) for (let y = 0; y < H; y++) { if (y % 64 === 63) yield; const t = 1 - y / H, base = PAINT[k](t, 0.9, 1, 0.5), dn = step(0.34, 0.2, t); for (let q = W * k; q < W * (k + 1); q++) { const i = (y * c.width + q) * 4, a = d[i + 3] / 255; if (a < 0.98) for (let j = 0; j < 3; j++) d[i + j] = lerp(lerp(base[j], 178, dn), d[i + j], a > 0.02 ? Math.min(1, a * 1.5) : 0); } }
  // putImageData premultiplies, which would lose that bleed, so upload the raw pixels.
  const tex = new CanvasTexture(im); tex.colorSpace = SRGBColorSpace; tex.anisotropy = 8; tex.minFilter = LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.flipY = true; tex.needsUpdate = true;
  return tex;
}

function card() {
  const g = new BufferGeometry(), P = [], N = [], U = [], I = [], nx = 6, ny = 16, L = 0.56, w = 0.2;
  const at = (a, t) => { const y = (t - 0.42) * L, x = (a - 0.5) * w, cup = -Math.pow((a - 0.5) * 2, 2) * 0.017 * Math.sin(Math.PI * Math.min(1, t * 1.05)), arc = 0.17 * Math.pow(t, 2) * L * 0.75, tw = (t - 0.3) * 0.22; return [x * Math.cos(tw) - cup * Math.sin(tw), y - 0.06 * t * t * L, arc + cup * Math.cos(tw) + x * Math.sin(tw)]; };
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const p = at(i / nx, j / ny), a = at(i / nx + 0.01, j / ny), b = at(i / nx, j / ny + 0.01), e = a.map((v, q) => v - p[q]), f = b.map((v, q) => v - p[q]), n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...n); P.push(...p); N.push(n[0] / l, n[1] / l, n[2] / l); U.push(i / nx, j / ny); if (i && j) { const q = P.length / 3 - 1, k = nx + 1; I.push(q - k - 1, q - k, q, q - k - 1, q, q - 1); } }
  g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(N), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(U), 2)); g.setIndex(I); return g;
}

export function createFeathers(ctx, stage) {
  const F = stage.feathers, { r, owned, mats, root } = ctx; if (!F.length) return { update() {}, reset() {} };
  const items = []; F.forEach((f, i) => { const n = f.worth >= 10 ? 9 : 1, ph = r() * 6.28; for (let k = 0; k < n; k++) items.push({ f, i, k, n, ph, spin: r.range(0.45, 0.8), kind: n > 1 ? k % 3 : [0, 0, 1, 0, 2][Math.floor(r() * 5)], lean: r.range(0.25, 0.5), roll: (r() - 0.5) * 0.5, size: n > 1 ? r.range(0.92, 1.18) : r.range(0.95, 1.1) }); });
  if (!atlas) for (const g = paintFeathers(); !g.next().done;);
  const tex = atlas, geo = card(); owned.push(geo);
  const look = new Float32Array(items.length * 2); items.forEach((q, i) => { look[i * 2] = q.kind; look[i * 2 + 1] = 1; });
  const aLook = new InstancedBufferAttribute(look, 2).setUsage(DynamicDrawUsage); geo.setAttribute('aLook', aLook);
  const m = mats.own(new MeshStandardMaterial({ map: tex, side: DoubleSide, roughness: 0.5, transparent: true, alphaTest: 0.04 }));
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aLook; varying vec2 vLook;').replace('#include <uv_vertex>', `#include <uv_vertex>\nvMapUv.x = (vMapUv.x * ${(1 - 6 / W).toFixed(4)} + ${(3 / W).toFixed(4)} + aLook.x) / ${KINDS}.0; vLook = aLook;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vLook;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        /* Keep the far, small ones solid: mip-averaged alpha is pushed back up. */
        diffuseColor.a = saturate((diffuseColor.a - .06) * 1.35 + fwidth(vMapUv.y) * 9.) * step(.05, diffuseColor.a) * vLook.y;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        /* Barbs run out and up from the shaft: a fine ridge across them. */
        float fx = (fract(vMapUv.x * ${KINDS}.) - .5) * 2., ridge = sin((vMapUv.y * 380. - abs(fx) * 60.)) * (1. - clamp(fwidth(vMapUv.y) * 260., 0., 1.));
        normal = normalize(normal + normalize(vec3(sign(fx) * .5, .8, 0.)) * ridge * .13);`)
      .replace('#include <opaque_fragment>', `
        /* Kingfisher blue is made by structure, not pigment: it greens and brightens as it turns. */
        float nv = abs(dot(normal, geometryViewDir)); if (vLook.x < .5) { float bl = smoothstep(.0, .25, diffuseColor.b - diffuseColor.r); outgoingLight += bl * mix(vec3(.0, .32, .55), vec3(.02, .5, .42), pow(1. - nv, 1.5)) * .32 * (.35 + reflectedLight.indirectDiffuse.b * 6.); }
        /* Thin enough to pass light: whatever the sun does behind it shows through, brightest at the thin margins. */
        #if NUM_DIR_LIGHTS > 0
          float thru = saturate(-dot(normal, directionalLights[0].direction)) + .25; outgoingLight += diffuseColor.rgb * directionalLights[0].color * thru * .11;
        #endif
        outgoingLight += (diffuseColor.rgb + .05) * smoothstep(.55, 1., max(abs(fx) * 1.15, vMapUv.y)) * .16 * (reflectedLight.indirectDiffuse.g * 3. + .15);
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'stage-feather';
  const mesh = new InstancedMesh(geo, m, items.length); mesh.frustumCulled = false; mesh.castShadow = true; mesh.instanceMatrix.setUsage(DynamicDrawUsage); mesh.renderOrder = 2; root.add(mesh);
  // Thread round each sheaf.
  const tg = new Geo(256); tg.tint(1.5, 1.35, 1.1); { const p = []; for (let i = 0; i <= 60; i++) { const a = (i / 12) * 6.283; p.push([Math.cos(a) * 0.026, -0.13 + (i / 60) * 0.03 + 0.003 * Math.sin(a * 3), Math.sin(a) * 0.026]); } tube(tg, p, 0.0042, { seg: 5 }); tube(tg, [[0.026, -0.1, 0], [0.07, -0.13, 0.03], [0.06, -0.22, 0.05], [0.085, -0.3, 0.03]], 0.0035, { seg: 5 }); }
  const bunches = items.filter((q) => q.n > 1 && q.k === 0), thread = bunches.length ? new InstancedMesh(tg.build(), mats.get('rope'), bunches.length) : null;
  if (thread) { owned.push(thread.geometry); thread.frustumCulled = false; root.add(thread); }

  const since = new Float32Array(F.length).fill(-1), M = new Matrix4(), e = new Euler();
  for (const it of items) { // how it leans, or fans out in its bunch: rows of a rotation matrix
    if (it.n > 1) { const a = (it.k / it.n) * 6.283 * 2.4, sp = 0.13 + 0.26 * (it.k / it.n); e.set(Math.cos(a) * sp, a * 0.35, Math.sin(a) * sp, 'YXZ'); } else e.set(-it.lean, 0, 0.5 + it.roll, 'ZXY');
    const m = M.makeRotationFromEuler(e).elements; it.pose = new Float64Array([m[0], m[4], m[8], m[1], m[5], m[9], m[2], m[6], m[10]]);
  }
  return {
    reset() { since.fill(-1); },
    // Runs for every feather every frame, so it is plain arithmetic into the instance buffer: calls taking floats would box them.
    update(sim, t, dt, cam) {
      let dirty = false, b = 0; const st = sim.s, out = mesh.instanceMatrix.array, tie = thread?.instanceMatrix.array;
      for (let i = 0; i < F.length; i++) if (!sim.feathers[i]) since[i] = -1; else since[i] = since[i] < 0 ? 0 : since[i] + dt;
      for (let j = 0; j < items.length; j++) {
        const it = items[j], B = it.f.body, T = since[it.i], X = sim.M[B.index], a = it.f.p, C = it.pose;
        let x = a[0], y = a[1], z = a[2];
        if (B.moving) { const u = x, v = y, w = z; x = X[0] * u + X[1] * v + X[2] * w + X[3]; y = X[4] * u + X[5] * v + X[6] * w + X[7]; z = X[8] * u + X[9] * v + X[10] * w + X[11]; }
        let k = it.size, fade = 1, yaw = t * it.spin + it.ph; y += Math.sin(t * 0.9 + it.ph) * 0.035 - 0.02;
        if (T >= 0) { // caught: lifts, winds in towards the ball and is gone
          const u = Math.min(1, T / 0.75), v = u * u * (3 - 2 * u), R = 0.75 * (1 - v) * Math.sin(Math.min(1, u * 3) * 1.57), w = yaw + u * 9 + it.k;
          y += 0.9 * Math.sin(u * 3.14); x += (st[1] - x) * v + Math.cos(w) * R; y += (st[2] + 0.3 - y) * v; z += (st[3] - z) * v + Math.sin(w) * R;
          const g = Math.min(1, Math.max(0, (u - 0.6) / 0.4)); yaw += u * 7; k *= 1 - 0.55 * v; fade = 1 - g * g * (3 - 2 * g); if (u >= 1) k = 0;
        }
        if (cam) { const u = x - cam.x, v = y - cam.y, w = z - cam.z, n = Math.min(1, Math.max(0, (Math.sqrt(u * u + v * v + w * w) - 1.8) / 1.2)); fade *= n * n * (3 - 2 * n); } // one right in front of the lens would hide the ball
        const c = Math.cos(yaw) * k, s = Math.sin(yaw) * k, o = j * 16; // turn about the upright, times the feather's fixed lean
        for (let q = 0; q < 3; q++) { const o2 = o + q * 4; out[o2] = c * C[q] + s * C[q + 6]; out[o2 + 1] = k * C[q + 3]; out[o2 + 2] = c * C[q + 6] - s * C[q]; }
        out[o + 12] = x; out[o + 13] = y; out[o + 14] = z;
        if (tie && it.n > 1 && it.k === 0) { const h = 16 * b++; tie[h] = tie[h + 10] = c * 1.05; tie[h + 5] = k * 1.05; tie[h + 2] = -s * 1.05; tie[h + 8] = s * 1.05; tie[h + 12] = x; tie[h + 13] = y; tie[h + 14] = z; }
        if (look[j * 2 + 1] !== fade) { look[j * 2 + 1] = fade; dirty = true; }
      }
      mesh.instanceMatrix.needsUpdate = true; if (thread) thread.instanceMatrix.needsUpdate = true; if (dirty) aLook.needsUpdate = true;
    },
  };
}
