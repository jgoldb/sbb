// Places where a little wind is left. Everything else in the world hangs still, so a few hundred
// moving specks and threads are enough to show which way it pulls and how hard.
import { Color, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, BufferAttribute, Mesh, MeshStandardMaterial, Sphere, Vector3, Matrix4 } from 'three';
import { zoneStrength } from '../../sim/stage.js';

const LOOK = { estuary: { color: [0.8, 0.86, 0.88], rough: 0.4 }, canyon: { color: [0.62, 0.36, 0.2], rough: 1 }, storm: { color: [0.86, 0.92, 1], rough: 0.5 } };

export function createWind(ctx, stage) {
  const zones = []; const { r, owned, mats, root, detail } = ctx, look = LOOK[ctx.world] ?? LOOK.estuary;
  for (const Z of stage.zones) {
    if (Z.type && Z.type !== 'wind') continue;
    const F = new Vector3(...Z.force), mag = F.length(), inv = new Matrix4().copy(Z.inv), M = inv.clone().invert(), dir = F.clone().normalize().transformDirection(inv), vol = Z.size[0] * Z.size[1] * Z.size[2];
    const up = F.y > Math.hypot(F.x, F.z), n = Math.round(Math.min(620, 90 + vol * 1.5) * (0.4 + 0.6 * Math.min(1, detail)));
    // One strip, bent in the shader; kinds: 0 speck, 1 streak, 2 thread, 3 veil of spray.
    const g = new InstancedBufferGeometry(), S = 9, P = [], I = []; for (let i = 0; i <= S; i++) { P.push(i / S - 0.5, -0.5, 0, i / S - 0.5, 0.5, 0); if (i) { const q = i * 2; I.push(q - 2, q, q + 1, q - 2, q + 1, q - 1); } }
    g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); g.setIndex(I); g.instanceCount = n;
    const a = new Float32Array(n * 4), b = new Float32Array(n * 4); for (let i = 0; i < n; i++) { const k = r(); a.set([r(), r(), r(), r()], i * 4); b.set([k < 0.5 ? 0 : k < (up ? 0.98 : 0.84) ? 1 : k < (up ? 1 : 0.93) ? 2 : 3, r.range(0.7, 1.35), r() * 6.28, r()], i * 4); }
    g.setAttribute('aSeed', new InstancedBufferAttribute(a, 4)); g.setAttribute('aKind', new InstancedBufferAttribute(b, 4)); g.boundingSphere = new Sphere(new Vector3(), Math.hypot(...Z.size) / 2); owned.push(g);
    const u = { uFlow: { value: 0 }, uPow: { value: 0 }, uTime: { value: 0 }, uSize: { value: new Vector3(...Z.size) }, uDir: { value: dir }, uUp: { value: up ? 1 : 0 } };
    const m = mats.own(new MeshStandardMaterial({ color: new Color(...look.color), roughness: look.rough, transparent: true, depthWrite: false, side: DoubleSide }));
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        attribute vec4 aSeed, aKind; uniform float uFlow, uPow, uTime, uUp; uniform vec3 uSize, uDir; varying vec3 vMote, vUpN;`)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
        .replace('#include <begin_vertex>', `
        /* Flow is distance blown, summed on the CPU, so a lull stops the specks where they are. */
        vec3 q = fract(aSeed.xyz + uDir * uFlow * aKind.y / uSize), c = (q - 0.5) * uSize;
        vec3 side1 = normalize(abs(uDir.y) < 0.9 ? cross(uDir, vec3(0, 1, 0)) : cross(uDir, vec3(1, 0, 0))), side2 = cross(uDir, side1);
        float wob = uFlow * 0.35 + aKind.z; c += (side1 * sin(wob * 1.3) + side2 * sin(wob + 2.0)) * 0.12;
        vec3 border = smoothstep(vec3(0.0), vec3(0.12), q) * smoothstep(vec3(0.0), vec3(0.12), 1.0 - q);
        float k = aKind.x, len, wid, al;
        if (k < 0.5) { len = 0.035 + 0.16 * uPow; wid = 0.016; al = 0.6; }
        else if (k < 1.5) { len = 0.12 + 1.35 * uPow * aKind.y; wid = 0.011; al = 0.42 * (0.12 + uPow); }
        else if (k < 2.5) { len = 0.55; wid = 0.009; al = 0.95; }
        else { len = mix(0.9, 1.7, aKind.w); wid = mix(0.5, 1.0, aSeed.w); al = 0.075 * uPow * (1.0 + 0.6 * uUp); }
        float s = position.x; vec3 along = uDir;
        vec3 centre = c + along * s * len;
        if (k > 1.5 && k < 2.5) centre += (side1 * sin(s * 9.0 + uTime * 7.0 * (0.15 + uPow) + aKind.z) + side2 * cos(s * 7.0 - uTime * 5.0 * (0.15 + uPow))) * 0.05 * (0.6 + s);
        vec4 cm = modelViewMatrix * vec4(centre, 1.0); vec3 vd = normalize((modelViewMatrix * vec4(along, 0.0)).xyz), sd = normalize(cross(vd, normalize(cm.xyz)) + vec3(1e-5));
        /* Never thinner than a pixel or so, or it would flicker. */
        float mn = -cm.z * 0.0011, w2 = max(wid, mn); al *= wid / w2 * 0.6 + 0.4;
        vec3 transformed = centre; vUpN = normalize(normalMatrix * vec3(0.0, 1.0, 0.0)); vMote = vec3(position.xy * 2.0, al * border.x * border.y * border.z);`)
        .replace('#include <project_vertex>', 'vec4 mvPosition = cm; mvPosition.xyz += sd * position.y * w2; gl_Position = projectionMatrix * mvPosition;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vMote, vUpN;').replace('#include <color_fragment>', '#include <color_fragment>\nvec2 f2 = 1. - vMote.xy * vMote.xy; diffuseColor.a = vMote.z * clamp(f2.x * f2.y, 0., 1.);')
        // Specks scatter light from every side; shading them as a flat card would make them blink.
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vUpN); vec3 nonPerturbedNormal = normal;');
    };
    m.customProgramCacheKey = () => 'stage-wind';
    const mesh = new Mesh(g, m); mesh.matrixAutoUpdate = false; mesh.matrix.copy(M); mesh.renderOrder = 3; root.add(mesh);
    zones.push({ Z, u, speed: 3 + Math.min(11, mag * 0.45), pow: 0 });
  }
  return {
    reset() {},
    update(t, dt) { for (const z of zones) { const k = zoneStrength(z.Z, t); z.pow += (k - z.pow) * Math.min(1, dt * 7); z.u.uPow.value = z.pow; z.u.uFlow.value += dt * z.speed * (0.03 + z.pow); z.u.uTime.value = t; } },
  };
}
