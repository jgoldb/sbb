// Plays what is said in a story scene: sounds the notes, opens the right bill in time with them, and tells the captions who is speaking.
// It has no clock of its own. The director hands it the time within the shot, so skipping and waiting need no special care.
import { Vector3 } from 'three';
import { perform, mouth, SPEAKERS } from '../story/speech.js';

const P = new Vector3(), LATE = 0.12; // a note that is this late has been skipped, not delayed

export class Speech {
  constructor(host) { this.g = host; this.plan = null; this.i = 0; this.at = [0, 0]; }

  /** Works out a shot. Returns when it ends, in seconds, so that the picture can wait for it. */
  begin(shot, opt) { this.plan = perform(shot, opt); this.i = 0; return this.plan.end; }

  stop() {
    this.plan = null; const m = this.g.birdBall?.motion; if (m) m.call = m.calling = 0;
    this.g.view?.geese?.hush(); this.g.ui.voice({ who: null, level: 0, cue: null, cueLevel: 0 });
  }

  /** Where on the picture somebody is, -1..1 from left to right, and whether they are in it at all. */
  #place(who) {
    const g = this.g;
    if (who !== 'tansy' || !g.birdBall.root.visible) return { pan: 0, seen: who === 'tansy' ? false : null };
    P.copy(g.ballWorld).project(g.camera); return { pan: Math.max(-1, Math.min(1, P.x)) * 0.5, seen: P.z < 1 && Math.abs(P.x) < 1.1 };
  }

  update(t) {
    const p = this.plan; if (!p) return;
    const g = this.g;
    for (; this.i < p.notes.length && p.notes[this.i].t <= t; this.i++) {
      const n = p.notes[this.i]; if (t - n.t > LATE) continue;
      const { pan, seen } = this.#place(n.who), flying = n.who === 'geese' && !g.view?.geese;
      // Whoever is not in the picture is heard from further off.
      g.audio.say({ voice: SPEAKERS[n.who].voice, step: n.step, shape: n.shape, amp: n.amp, pan, far: flying ? 0.6 : seen === false ? 0.45 : n.who === 'geese' ? 0.2 : 0 });
      if (n.who === 'geese') g.view?.geese?.say(n.bird ?? 0, n.d, n.amp);
    }
    const isBird = (w) => w === 'tansy', isVoice = (w) => w !== 'tansy' && w !== 'geese', bird = mouth(p.notes, t, isBird), voice = mouth(p.notes, t, isVoice), flock = mouth(p.notes, t, (w) => w === 'geese');
    const m = g.birdBall.motion, cue = p.cue && t >= p.cue.from ? p.cue : null;
    m.call = bird.open; m.calling = cue?.who === 'tansy' && t < cue.to + 0.1 ? 1 : 0;
    // The name stays with the last one to speak until somebody else begins.
    let who = p.spans[0]?.who ?? null; for (const s of p.spans) if (t >= s.from - 0.1) who = s.who;
    g.ui.voice({ who, level: voice.open, cue: cue?.text ?? null, cueLevel: Math.max(bird.open, flock.open) });
  }
}
