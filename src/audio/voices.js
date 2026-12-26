// Plays buffers and cleans up after them. Every node made for a sound is disconnected when that sound ends.
import { dB, REF, clamp } from './dsp.js';

/**
 * Hold a shared node at two channels. Left alone, a StereoPanner uses another pan law when its last stereo input ends
 * and only mono ones remain: a 3 dB step in the middle of a note, heard as a click.
 */
export function stereo(node) { node.channelCount = 2; node.channelCountMode = 'explicit'; return node; }

export function createVoices(ctx, bank, limit = 64) {
  const live = new Set();
  let made = 0;
  function free(v) { if (!live.delete(v)) return; for (const n of v.nodes) n.disconnect(); v.src.onended = null; v.src.buffer = v.keep; }
  /**
   * play(name, dest, {lufs, at, rate, pan, lp, loop, offset, shape, must})
   * lufs: loudness the sound should reach (buffers are stored at REF). lp: low-pass in Hz.
   * shape: {attack, hold, release} for loops used as notes. must: ignore the voice limit.
   */
  function play(name, dest, o = {}) {
    if (live.size >= limit && !o.must) return null; // a crowd of quiet tails; nobody misses the 65th
    const src = ctx.createBufferSource(), nodes = [src], at = Math.max(ctx.currentTime, o.at ?? 0), g = ctx.createGain();
    src.buffer = bank.get(name); src.playbackRate.value = clamp(o.rate ?? 1, .1, 4);
    let last = src;
    if (o.lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; f.Q.value = -1; last.connect(f); last = f; nodes.push(f); }
    last.connect(g); last = g; nodes.push(g);
    if (o.pan) { const p = ctx.createStereoPanner(); p.pan.value = clamp(o.pan, -1, 1); last.connect(p); last = p; nodes.push(p); }
    last.connect(dest);
    // A mono sound with no panner reaches both ears at full level; take 3 dB off so that LUFS means LUFS.
    const level = dB((o.lufs ?? REF) - REF - (src.buffer.numberOfChannels === 1 && !o.pan && !o.raw ? 3 : 0)), v = { src, nodes, gain: g.gain, level, keep: null };
    if (o.loop) src.loop = true;
    src.start(at, o.offset ?? 0); // before any stop(), which insists on it
    if (o.shape) {
      const { attack, hold, release } = o.shape, t1 = at + attack, t2 = t1 + hold;
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(level, t1); g.gain.setValueAtTime(level, t2); g.gain.linearRampToValueAtTime(0, t2 + release);
      src.stop(t2 + release + .03);
    } else g.gain.value = o.silent ? 0 : level;
    src.onended = () => free(v);
    live.add(v); made++;
    /** Fade and stop, whatever it is doing. */
    v.stop = (tc = .05) => { const t = ctx.currentTime; g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, tc); try { src.stop(t + tc * 7 + .02); } catch { /* already stopped */ } };
    return v;
  }
  return { play, live, get size() { return live.size; }, get made() { return made; }, dispose() { for (const v of [...live]) { try { v.src.stop(); } catch { /* not started */ } free(v); } } };
}
