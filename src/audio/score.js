// The recorded score: fetched and decoded when wanted, forgotten when not. Written by tools/music.mjs; every piece is stored at -20 LUFS.
const files = import.meta.glob('./score/*.mp3', { eager: true, query: '?url', import: 'default' });
const URLS = Object.fromEntries(Object.entries(files).map(([p, u]) => [p.slice(p.lastIndexOf('/') + 1, -4), u]));
/** Decoded sound is large (two minutes at 32 kHz: 31 MB), and nothing in this music lives above 16 kHz. */
const RATE = 32000;

export function createScore() {
  const have = new Map(), coming = new Map(), failed = new Map();
  let ctx = null, dead = false, keep = null;
  async function fetchPiece(name) {
    const r = await fetch(URLS[name]); if (!r.ok) throw new Error(`${r.status}`);
    ctx ??= new OfflineAudioContext(2, 1, RATE); // decodes before the browser lets us make noise
    return ctx.decodeAudioData(await r.arrayBuffer());
  }
  /** Ask for a piece. Resolves to its buffer, or to null if it cannot be had: the game then goes on without it. */
  function load(name) {
    if (dead || !URLS[name]) return Promise.resolve(null);
    if (have.has(name)) return Promise.resolve(have.get(name));
    if (performance.now() - (failed.get(name) ?? -1e9) < 5000) return Promise.resolve(null); // the line is down: do not ask twenty times a second
    let p = coming.get(name);
    if (!p) {
      p = fetchPiece(name).then((b) => { if (!dead && (!keep || keep.has(name))) have.set(name, b); return b; }, (e) => { failed.set(name, performance.now()); console.info(`music "${name}" unavailable:`, e.message); return null; }).finally(() => coming.delete(name));
      coming.set(name, p);
    }
    return p;
  }
  return {
    load, names: Object.keys(URLS), get: (name) => have.get(name) ?? null,
    /** From now on hold these and nothing else, and fetch those that are missing. */
    hold(names) { keep = new Set(names); for (const n of [...have.keys()]) if (!keep.has(n)) have.delete(n); return Promise.all(names.map(load)); },
    bytes() { let s = 0; for (const b of have.values()) s += b.length * b.numberOfChannels * 4; return s; },
    dispose() { dead = true; have.clear(); },
  };
}
