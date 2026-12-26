// Runs every recorded run on the bare simulation, in whatever engine loads this file. Used to compare Chrome with Node.
import { STAGES } from '../src/stages/index.js';
import { compileStage, Sim, S, PLAY, DT } from '../src/sim/stage.js';
export async function replayAll(load) {
  const out = {};
  for (const def of Object.values(STAGES).flat()) {
    const run = await load(def.id), sim = new Sim(compileStage(def)), per = Math.round(run.hold / DT);
    for (let i = 0; sim.s[S.status] === PLAY; i++) { const a = run.inputs[Math.min(run.inputs.length - 1, Math.floor(i / per))]; sim.step(a[0], a[1]); }
    out[def.id] = [sim.s[S.status], ...sim.s.slice(0, 4)];
  }
  let h = 0; for (let i = 0; i < 2000; i++) h += Math.sin(i * 0.37) * 1e3 + Math.cos(i * 0.91) + Math.exp(-i / 700) + Math.hypot(i, 0.3, 1.7);
  out.math = [Math.sin(1.234567), Math.cos(2.345678), Math.exp(-0.0490196), Math.hypot(1.1, 2.2, 3.3), h];
  return out;
}
