// Pipes come out of the simulation with u = sideways distance, not distance along the arc, so
// their steep walls are stretched. This rewrites u to arc length, measured from the lowest line.
/** mesh: the plain { pos, uv, ... } of a `pipe` part. Returns a new uv array; the mesh is left alone. */
export function arcUVs(mesh) {
  const { pos, uv } = mesh, out = Float32Array.from(uv), n = uv.length / 2;
  const chord = (i) => Math.hypot(pos[i * 3 + 3] - pos[i * 3], pos[i * 3 + 4] - pos[i * 3 + 1], pos[i * 3 + 5] - pos[i * 3 + 2]);
  // The sweep emits, for each edge of the cross-section, one strip of vertex pairs with v rising from 0.
  const strips = [];
  let end = n;
  for (let i = 0; i + 1 < n; i += 2) {
    if (Math.abs(uv[i * 2 + 1] - uv[i * 2 + 3]) > 1e-6) { end = i; break; } // reached the end caps
    if (!i || uv[i * 2 + 1] < uv[i * 2 - 1]) strips.push(i);
  }
  const per = strips.length > 1 ? strips[1] : end;
  // Outside strips, then a rim, then the inside, then the other rim: half of them each.
  const half = strips.length / 2;
  for (let side = 0; side < 2; side++) for (let j = 0; j < per; j += 2) {
    let total = 0;
    for (let k = 0; k < half - 1; k++) total += chord(strips[side * half + k] + j);
    let u = -total / 2;
    for (let k = 0; k < half; k++) { const i = strips[side * half + k] + j; out[i * 2] = u; u += chord(i); out[i * 2 + 2] = u; }
  }
  return out;
}
