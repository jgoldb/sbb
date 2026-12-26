// The chart in the corner. The outline is turned into one path when a stage starts, so a frame costs a single stroke.
import { h } from './dom.js';

const RANGE = 27; // metres from the ball to the rim

export function createMinimap() {
  const canvas = h('canvas', { class: 'map', 'aria-hidden': 'true' });
  const g = canvas.getContext('2d');
  let path = null, size = 0, key = '';

  function resize() {
    const css = canvas.clientWidth, dpr = Math.min(3, window.devicePixelRatio || 1);
    size = Math.round(css * dpr);
    if (canvas.width !== size) canvas.width = canvas.height = size;
    key = '';
  }
  new ResizeObserver(resize).observe(canvas);

  return {
    el: canvas,
    /** segments: [x1,z1,x2,z2, ...] in stage metres. */
    setOutline(segments) {
      key = '';
      path = segments?.length ? pathOf(segments) : null;
    },
    draw({ ball, yaw = 0, goals }) {
      if (!size || !ball) return;
      // Skip the redraw while nothing would move by a visible amount.
      const k = `${ball[0].toFixed(1)} ${ball[1].toFixed(1)} ${yaw.toFixed(2)} ${goals?.length}`;
      if (k === key) return;
      key = k;
      const R = size / 2, rim = R * 0.93, s = rim / RANGE, u = size / 160;
      const c = Math.cos(yaw), n = Math.sin(yaw);
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, size, size);
      g.save();
      g.beginPath(); g.arc(R, R, rim, 0, 7); g.clip();
      const wash = g.createRadialGradient(R, R, 0, R, R, rim);
      wash.addColorStop(0, 'rgba(9,15,20,.5)'); wash.addColorStop(1, 'rgba(9,15,20,.36)');
      g.fillStyle = wash; g.fillRect(0, 0, size, size);
      if (path) {
        g.setTransform(s * c, s * n, -s * n, s * c, R - s * (c * ball[0] - n * ball[1]), R - s * (n * ball[0] + c * ball[1]));
        g.lineWidth = (1.5 * u) / s; g.lineCap = 'round'; g.strokeStyle = 'rgba(244,239,226,.92)';
        g.stroke(path);
        g.setTransform(1, 0, 0, 1, 0, 0);
      }
      g.restore();
      // Rim, with one long tick at north so the chart reads as turning under a fixed bird.
      g.lineWidth = 1 * u; g.strokeStyle = 'rgba(244,239,226,.6)';
      g.beginPath(); g.arc(R, R, rim, 0, 7); g.stroke();
      g.beginPath();
      for (let i = 0; i < 16; i++) {
        const a = yaw - Math.PI / 2 + (i * Math.PI) / 8, r = rim - (i === 0 ? 11 : i % 4 ? 3 : 6) * u;
        g.moveTo(R + Math.cos(a) * rim, R + Math.sin(a) * rim); g.lineTo(R + Math.cos(a) * r, R + Math.sin(a) * r);
      }
      g.stroke();
      for (const [x, z, type] of goals ?? []) {
        const dx = x - ball[0], dz = z - ball[1];
        let px = s * (c * dx - n * dz), py = s * (n * dx + c * dz);
        const far = Math.hypot(px, py), lim = rim - 7 * u;
        if (far > lim) { px *= lim / far; py *= lim / far; } // off the chart: held at the rim as a bearing
        bell(g, R + px, R + py, 5.4 * u, type === 'gale');
      }
      g.setTransform(1, 0, 0, 1, R, R); arrow(g, u);
    },
  };
}

/** A bell; a gale gate is a diamond. */
function bell(g, x, y, r, gale) {
  g.fillStyle = '#e6b964'; g.strokeStyle = 'rgba(9,15,20,.85)'; g.lineWidth = r * 0.32;
  g.beginPath();
  if (gale) { g.moveTo(x, y - r * 1.25); g.lineTo(x + r * 1.1, y); g.lineTo(x, y + r * 1.25); g.lineTo(x - r * 1.1, y); g.closePath(); }
  else { g.moveTo(x - r, y + r * 0.8); g.quadraticCurveTo(x - r * 0.55, y + r * 0.2, x - r * 0.6, y - r * 0.4); g.arc(x, y - r * 0.4, r * 0.6, Math.PI, 0); g.quadraticCurveTo(x + r * 0.55, y + r * 0.2, x + r, y + r * 0.8); g.closePath(); }
  g.stroke(); g.fill();
}

/** The bird: a plain arrowhead pointing up, centred on the origin. */
function arrow(g, u) {
  g.fillStyle = '#f4efe2'; g.strokeStyle = 'rgba(9,15,20,.8)'; g.lineWidth = 1.4 * u;
  g.beginPath(); g.moveTo(0, -7 * u); g.lineTo(5 * u, 5.5 * u); g.lineTo(0, 2.6 * u); g.lineTo(-5 * u, 5.5 * u); g.closePath(); g.stroke(); g.fill();
}

/** segments: [x1,z1,x2,z2, ...] */
function pathOf(segments) {
  const path = new Path2D();
  for (let i = 0; i + 3 < (segments?.length ?? 0); i += 4) { path.moveTo(segments[i], segments[i + 1]); path.lineTo(segments[i + 2], segments[i + 3]); }
  return path;
}
