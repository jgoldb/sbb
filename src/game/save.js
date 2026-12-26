// Progress and settings. Storage may be missing or blocked (private windows, sandboxed
// frames), so every access is guarded and the game plays the same without it.
const KEY = 'super-bird-ball.v1';

export const DEFAULTS = {
  settings: { quality: 'auto', master: 0.8, music: 0.6, sfx: 0.9, tiltSense: 1, cameraTilt: 1, view: 'chase', reducedMotion: !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches, showFps: false, species: 'kingfisher' },
  best: {},        // stageId -> { time, score }, or for a roost { feathers }
  cleared: {},     // stageId -> true
  tracks: {},      // trackId -> { score, done, feathers, time }
  run: null,       // a run in progress: { track, index, todo, lives, score, feathers, time, times }; todo: roosts and scenes still to come before the day at index
  seen: {},        // cutscenes and hints already shown
};

const ONE_OF = { view: ['chase', 'high', 'above', 'close'], quality: ['auto', 'low', 'medium', 'high', 'ultra'], species: ['kingfisher', 'robin', 'goldfinch'] };

export function loadSave() {
  const s = structuredClone(DEFAULTS); s.version = 2; // see migrate() in journey.js
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (d && typeof d === 'object') { s.version = d.version ?? 1; for (const k of Object.keys(s)) if (d[k] && typeof d[k] === 'object') s[k] = { ...(s[k] ?? {}), ...d[k] }; }
  } catch { /* first visit, or storage is blocked */ }
  // A damaged save can hold the wrong kind of value: those go back to their defaults.
  const D = DEFAULTS.settings;
  for (const k of Object.keys(D)) if (typeof s.settings[k] !== typeof D[k] || (ONE_OF[k] && !ONE_OF[k].includes(s.settings[k]))) s.settings[k] = D[k];
  return s;
}
export function writeSave(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch { return false; /* play on without saving */ } }

/** Has the opening film been seen here? Without storage the tab's own history remembers it, so that a reload does not play it again.
 * A save from before there was a film says no, and that is meant: everybody is shown it once, also with a run in progress. */
export function filmSeen(s) { try { return !!(s.seen.film || history.state?.filmSeen); } catch { return !!s.seen.film; } }
export function rememberFilm(s) { s.seen.film = true; if (!writeSave(s)) try { history.replaceState({ ...history.state, filmSeen: true }, ''); } catch { /* then it plays again */ } }
