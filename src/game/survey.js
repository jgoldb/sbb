// The overview: the camera draws back until the whole course is in the picture, and the player turns it round with the stick or by dragging.
import { Vector3, MathUtils } from 'three';

const { clamp, lerp, smootherstep, degToRad } = MathUtils;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const V = new Vector3(), LOW = degToRad(12), HIGH = degToRad(86);

export const SURVEY = {
  pitch: degToRad(38), fov: 50,
  wide: 0.88, tall: 0.74,    // how much of the picture the course may fill: the title and the button need the rest
  near: 0.55,                // the nearest end stays this far off, in radii of the course, or it would fill the picture seen end on
  turn: 1.7, climb: 1.1,     // radians a second at full stick
  drag: 0.0065,              // radians a pixel
  go: 0.95, back: 0.7,       // seconds out and home again
};

export class Survey {
  /**
   * points: [x,y,z, ...] of everything that has to be in the picture. from: {pos, look, fov} of the camera it leaves and comes home to.
   * walls: [x,y,z, ...] of what stands round the course; the camera stays high enough to look over it.
   */
  constructor(camera, points, from, walls = []) {
    this.camera = camera; this.points = points; this.closing = false; this.k = 0;
    const lo = new Vector3(Infinity, Infinity, Infinity), hi = lo.clone().negate();
    for (let i = 0; i < points.length; i += 3) { V.fromArray(points, i); lo.min(V); hi.max(V); }
    const c = this.centre = lo.add(hi).multiplyScalar(0.5);
    this.radius = 0; for (let i = 0; i < points.length; i += 3) this.radius = Math.max(this.radius, Math.hypot(points[i] - c.x, points[i + 2] - c.z));
    this.low = LOW;
    for (let i = 0; i < walls.length; i += 3) { const r = Math.hypot(walls[i] - c.x, walls[i + 2] - c.z); if (r > this.radius * 0.8) this.low = Math.max(this.low, Math.min(degToRad(45), Math.atan2(walls[i + 1] - c.y, r) + degToRad(9))); }
    const d = from.pos.clone().sub(from.look);
    this.home = { look: from.look.clone(), dist: d.length(), yaw: Math.atan2(d.x, d.z), pitch: Math.asin(d.y / d.length()), fov: from.fov };
    this.yaw = this.toYaw = this.home.yaw; this.pitch = this.toPitch = Math.max(SURVEY.pitch, this.low + degToRad(6));
    this.dist = this.fit();
  }

  /** How far from the centre the camera has to stand, looking this way, for every point to be in the picture. */
  fit(yaw = this.yaw, pitch = this.pitch) {
    const P = this.points, c = this.centre, th = Math.tan(degToRad(SURVEY.fov) / 2), kx = 1 / (th * this.camera.aspect * SURVEY.wide), ky = 1 / (th * SURVEY.tall);
    const sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
    const off = SURVEY.near * this.radius;
    let d = 8;
    for (let i = 0; i < P.length; i += 3) {
      const x = P[i] - c.x, y = P[i + 1] - c.y, z = P[i + 2] - c.z, flat = x * sy + z * cy; // flat: towards the camera over the ground
      d = Math.max(d, flat * cp + y * sp + Math.max(off, Math.abs(x * cy - z * sy) * kx, Math.abs(y * cp - flat * sp) * ky));
    }
    return d;
  }

  /** x, y: the stick, right and up. dx, dy: pixels dragged since the last frame, which take the course along with them. Returns true once home. */
  update(dt, { x = 0, y = 0, dx = 0, dy = 0 } = {}, calm = false) {
    if (!this.closing) {
      this.toYaw += x * SURVEY.turn * dt - dx * SURVEY.drag;
      this.toPitch = clamp(this.toPitch + y * SURVEY.climb * dt + dy * SURVEY.drag, this.low, HIGH);
    }
    this.yaw = damp(this.yaw, this.toYaw, 14, dt); this.pitch = damp(this.pitch, this.toPitch, 14, dt);
    this.dist = this.fit();
    this.k = clamp(calm ? (this.closing ? 0 : 1) : this.k + (this.closing ? -dt / SURVEY.back : dt / SURVEY.go), 0, 1);
    // Out and home along an arc round the course, never straight through it.
    const e = this.level = smootherstep(this.k, 0, 1), H = this.home, C = this.camera;
    const yaw = H.yaw + wrap(this.yaw - H.yaw) * e, pitch = lerp(H.pitch, this.pitch, e), dist = lerp(H.dist, this.dist, e);
    V.lerpVectors(H.look, this.centre, e);
    C.position.set(V.x + Math.sin(yaw) * Math.cos(pitch) * dist, V.y + Math.sin(pitch) * dist, V.z + Math.cos(yaw) * Math.cos(pitch) * dist);
    C.lookAt(V); C.fov = lerp(H.fov, SURVEY.fov, e); C.updateProjectionMatrix(); C.updateMatrixWorld();
    return this.closing && this.k === 0;
  }
}
