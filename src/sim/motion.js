// Deterministic motion of moving stage bodies. A pose is a pure function of the
// clock, so the game, the solver and the replays all see the same world.
//
// Motions (a body may have one, or an array that is composed in order):
//   {type:'slide', by:[dx,dy,dz], period, phase, dwell, ease:'sine'|'linear', once}
//   {type:'spin',  axis:[x,y,z]|'x'|'y'|'z', period, phase, steps, dwell}
//   {type:'swing', axis, angle, period, phase}          angle in degrees, to each side
//   {type:'path',  pts:[[x,y,z],...], period, phase, closed, dwell}   offsets from the base position
//   any + {when:'buttonId'}   clock starts when that button is pressed
const TAU = Math.PI * 2;
const AX = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
const fract = (x) => x - Math.floor(x);
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x) => x * x * (3 - 2 * x);

export function compileMotion(move) {
  if (!move) return null;
  const list = (Array.isArray(move) ? move : [move]).map((m) => {
    const c = { ...m, phase: m.phase ?? 0, dwell: m.dwell ?? 0, period: m.period ?? 4 };
    if (m.type === 'spin' || m.type === 'swing') {
      const a = AX[m.axis] ?? m.axis ?? AX.y;
      const l = Math.hypot(a[0], a[1], a[2]) || 1;
      c.ax = [a[0] / l, a[1] / l, a[2] / l];
    }
    if (m.type === 'path') {
      const pts = m.closed ? [...m.pts, m.pts[0]] : m.pts;
      c.cum = [0];
      for (let i = 1; i < pts.length; i++) {
        c.cum.push(c.cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]));
      }
      c.p = pts;
    }
    if (!['slide', 'spin', 'swing', 'path'].includes(m.type)) throw new Error(`Unknown motion type "${m.type}"`);
    return c;
  });
  return list;
}

// Ping-pong 0→1→0 with an optional rest at each end (dwell = fraction of the half-period).
function pingpong(u, dwell, linear) {
  const half = u < 0.5 ? u * 2 : 2 - u * 2;
  const k = dwell > 0 ? clamp01((half - dwell / 2) / (1 - dwell)) : half;
  return linear ? k : smooth(k);
}

/** Writes [ox,oy,oz,qx,qy,qz,qw] for clock t. `pressedAt(id)` returns the press time or -1. */
export function evalMotion(list, t, out, pressedAt) {
  let ox = 0, oy = 0, oz = 0, qx = 0, qy = 0, qz = 0, qw = 1;
  for (let i = 0; i < list.length; i++) {
    const m = list[i];
    let c = t;
    if (m.when) {
      const p = pressedAt ? pressedAt(m.when) : -1;
      c = p >= 0 ? Math.max(0, t - p) : 0;
    }
    if (m.type === 'slide') {
      const k = m.once
        ? (m.ease === 'linear' ? clamp01(c / m.period) : smooth(clamp01(c / m.period)))
        : pingpong(fract(c / m.period + m.phase), m.dwell, m.ease === 'linear');
      ox += m.by[0] * k; oy += m.by[1] * k; oz += m.by[2] * k;
    } else if (m.type === 'path') {
      const L = m.cum[m.cum.length - 1];
      let u = m.once ? clamp01(c / m.period) : fract(c / m.period + m.phase);
      if (!m.closed && !m.once) u = pingpong(u, m.dwell, false);
      const s = u * L;
      let j = 1;
      while (j < m.cum.length - 1 && m.cum[j] < s) j++;
      let f = (s - m.cum[j - 1]) / (m.cum[j] - m.cum[j - 1] || 1);
      if (m.dwell > 0 && m.closed) f = smooth(clamp01((f - m.dwell / 2) / (1 - m.dwell)));
      const a = m.p[j - 1], b = m.p[j];
      ox += a[0] + (b[0] - a[0]) * f; oy += a[1] + (b[1] - a[1]) * f; oz += a[2] + (b[2] - a[2]) * f;
    } else {
      let ang;
      if (m.type === 'swing') ang = (m.angle * Math.PI / 180) * Math.sin(TAU * (c / m.period + m.phase));
      else {
        let u = c / m.period + m.phase;
        if (m.once) u = m.phase + Math.sign(m.period) * Math.min(Math.abs(c / m.period), m.turns ?? 1);
        if (m.steps) {
          const k = u * m.steps, b = Math.floor(k);
          u = (b + smooth(clamp01((k - b - m.dwell / 2) / (1 - m.dwell)))) / m.steps;
        }
        ang = TAU * u;
      }
      const s = Math.sin(ang / 2), w = Math.cos(ang / 2);
      const ax = m.ax[0] * s, ay = m.ax[1] * s, az = m.ax[2] * s;
      const nx = qw * ax + qx * w + qy * az - qz * ay;
      const ny = qw * ay - qx * az + qy * w + qz * ax;
      const nz = qw * az + qx * ay - qy * ax + qz * w;
      qw = qw * w - qx * ax - qy * ay - qz * az; qx = nx; qy = ny; qz = nz;
    }
  }
  out[0] = ox; out[1] = oy; out[2] = oz; out[3] = qx; out[4] = qy; out[5] = qz; out[6] = qw;
  return out;
}
