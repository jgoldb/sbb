// One analogue stick from every device. x: right, y: forward, length up to 1.
const KEYS = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
const DEAD = 0.14, STILL = 0.07; // stick dead zone; and how far a finger may rest off its anchor without leaning anything

export class Input {
  constructor(el, { onPause, onAny, onPad, onView, onMap }) {
    this.el = el; this.down = new Set(); this.drag = null; this.x = 0; this.y = 0;
    this.sense = 1; this.active = false; this.orbit = false; this.swing = { dx: 0, dy: 0 }; this.source = 'keyboard';
    this.onView = onView; this.onMap = onMap; this.onPause = onPause; this.onAny = onAny; this.onPad = onPad;
    this.padWas = {}; this.ac = new AbortController();
    const o = { signal: this.ac.signal };
    addEventListener('keydown', (e) => {
      if (this.active && KEYS[e.code]) { e.preventDefault(); this.source = 'keyboard'; }
      this.down.add(e.code);
      if (!e.repeat && this.onAny(e)) { e.preventDefault(); e.stopPropagation(); }
    }, { ...o, capture: true });
    // macOS sends no keyup for keys let go while Command is down, so letting Command go lets everything go.
    addEventListener('keyup', (e) => { if (e.key === 'Meta') this.down.clear(); else this.down.delete(e.code); }, o);
    const drop = () => { this.down.clear(); this.drag = this.held = null; };
    addEventListener('blur', drop, o);
    document.addEventListener('visibilitychange', drop, o);
    // A pad that dies in the middle of a stage should not cost a float.
    addEventListener('gamepaddisconnected', () => { this.padWas = {}; if (this.active && this.source === 'gamepad') this.onPause(); }, o);
    el.addEventListener('pointerdown', (e) => {
      this.onAny(e);
      if (this.orbit && !this.held && !(e.button > 0)) { this.held = { id: e.pointerId, x: e.clientX, y: e.clientY }; el.setPointerCapture?.(e.pointerId); return; }
      if (!this.active || this.drag || e.button > 0) return;
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
      this.source = e.pointerType === 'touch' ? 'touch' : 'mouse';
      el.setPointerCapture?.(e.pointerId);
    }, o);
    el.addEventListener('pointermove', (e) => {
      const d = this.drag, o = this.held;
      if (o?.id === e.pointerId) { this.swing.dx += e.clientX - o.x; this.swing.dy += e.clientY - o.y; o.x = e.clientX; o.y = e.clientY; }
      if (!d || d.id !== e.pointerId) return;
      const reach = Math.min(130, Math.min(innerWidth, innerHeight) * 0.22);
      d.dx = (e.clientX - d.x) / reach; d.dy = (e.clientY - d.y) / reach;
      // The anchor trails the finger, so turning back answers at once.
      const l = Math.hypot(d.dx, d.dy);
      if (l > 1) { d.x += (d.dx - d.dx / l) * reach; d.y += (d.dy - d.dy / l) * reach; d.dx /= l; d.dy /= l; }
    }, o);
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(n, (e) => { if (this.drag?.id === e.pointerId) this.drag = null; if (this.held?.id === e.pointerId) this.held = null; }, o);
  }

  /** Where to draw the virtual stick. */
  get stick() { const d = this.drag; return d ? { x: d.x, y: d.y, dx: d.dx, dy: d.dy } : null; }

  update() {
    let x = 0, y = 0, l = 0;
    const take = (nx, ny, source) => { const n = Math.hypot(nx, ny); if (n > l) { l = n; x = nx; y = ny; if (source) this.source = source; } };
    // Per axis the key pressed last wins: rolling from left to right without a gap answers at once.
    let kx = 0, ky = 0;
    for (const c of this.down) { const k = KEYS[c]; if (k) { if (k[0]) kx = k[0]; else ky = k[1]; } }
    const kl = Math.hypot(kx, ky);
    if (kl > 0) {
      const slow = this.down.has('ShiftLeft') || this.down.has('ShiftRight') ? 0.45 : 1; // Shift: a finer lean
      take(kx / kl * slow, ky / kl * slow);
    }
    if (this.drag) { const d = this.drag, n = Math.hypot(d.dx, d.dy), k = n > STILL ? (n - STILL) / (1 - STILL) / n : 0; if (!kl) take(d.dx * k, -d.dy * k); }
    // A worn stick that never quite rests must not take over from the keys, so the pad has to lean further than they do.
    const pad = this.#pad();
    if (pad && !(kl && Math.hypot(pad.x, pad.y) < 0.5)) take(pad.x, pad.y, 'gamepad');
    if (l > 0) { const m = Math.min(1, l * this.sense); x = x / l * m; y = y / l * m; }
    const on = this.active || this.orbit;
    this.x = on ? x : 0; this.y = on ? y : 0;
  }

  /** Hands the stick and the pointer over to the overview, or back. */
  setOrbit(on) { this.orbit = on; this.held = null; this.swing.dx = this.swing.dy = 0; }
  /** Pixels dragged since the last call. */
  takeSwing() { const { dx, dy } = this.swing; this.swing.dx = this.swing.dy = 0; return { dx, dy }; }

  /** All connected pads together: the one being pushed hardest steers, buttons count on any of them. */
  #pad() {
    let list;
    try { list = [...(navigator.getGamepads?.() ?? [])].filter((g) => g?.connected && g.axes.length >= 2); } catch { return null; }
    if (!list.length) return null;
    let x = 0, y = 0, best = 0;
    this.pad = list.find((g) => g.index === this.pad?.index) ?? list[0];
    for (const g of list) {
      const l = Math.hypot(g.axes[0], g.axes[1]);
      if (l < DEAD || l <= best) continue;
      const k = Math.min(1, (l - DEAD) / (0.95 - DEAD)) / l;
      best = l; x = g.axes[0] * k; y = -g.axes[1] * k; this.pad = g;
    }
    const b = (i) => list.some((g) => g.buttons[i]?.pressed);
    const now = { ok: b(0), back: b(1), pause: b(9), view: b(3), map: b(8), up: b(12) || y > 0.6, down: b(13) || y < -0.6, left: b(14) || x < -0.6, right: b(15) || x > 0.6 };
    if (this.active || this.orbit) { if (b(12)) y = 1; if (b(13)) y = -1; if (b(14)) x = -1; if (b(15)) x = 1; }
    const was = this.padWas; this.padWas = now;
    for (const k in now) if (now[k] && !was[k]) {
      if (k === 'pause') { if (this.active) this.onPause(); else this.onPad('back'); } else if (!this.active) this.onPad(k); else if (k === 'view') this.onView(); else if (k === 'map') this.onMap();
    }
    return { x, y };
  }

  rumble(k, ms = 90) { if (this.source === 'gamepad') this.pad?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, k), weakMagnitude: Math.min(1, k * 0.6) }).catch(() => {}); }
  dispose() { this.ac.abort(); }
}
