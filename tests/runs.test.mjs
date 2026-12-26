// Every stage has a recorded run that still reaches its bell, every gale gate one that reaches it, and every roost one that brings feathers home.
// Fails when physics or a stage changes; then run `node tools/rate.mjs <id> --save`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { STAGES, ROOSTS, stageById } from '../src/stages/index.js';
import { DAYS } from '../src/story/story.js';
import { compileStage, Sim, S, PLAY, GOAL, DT } from '../src/sim/stage.js';

function play(def, name) {
  const run = JSON.parse(readFileSync(new URL(`../src/stages/runs/${name}.json`, import.meta.url), 'utf8'));
  const sim = new Sim(compileStage(def), { events: true }), per = Math.round(run.hold / DT); let got = 0;
  for (let i = 0; sim.s[S.status] === PLAY; i++) { const a = run.inputs[Math.min(run.inputs.length - 1, Math.floor(i / per))]; sim.step(a[0], a[1]); for (const e of sim.events) if (e.type === 'feather') got += e.worth; sim.events.length = 0; }
  return { sim, got };
}
for (const def of Object.values(STAGES).flat()) {
  test(`${def.id} ${DAYS[def.id].name}: the recorded run rings the bell`, () => {
    const { sim } = play(def, def.id);
    assert.equal(sim.s[S.status], GOAL, `ended at t=${sim.s[S.t].toFixed(2)}`); assert.equal(sim.goal.type, 'bell');
  });
  if (def.goals.some((g) => g.type === 'gale')) test(`${def.id} ${DAYS[def.id].name}: the gale gate can be reached`, () => {
    const { sim } = play(def, `${def.id}.gale`);
    assert.equal(sim.s[S.status], GOAL, `ended at t=${sim.s[S.t].toFixed(2)}`); assert.equal(sim.goal.type, 'gale');
  });
}
for (const id of Object.values(ROOSTS).flat()) test(`${id}: the recorded visit brings home most of the feathers`, () => {
  const def = stageById(id), { got } = play(def, id), all = compileStage(def).feathers.reduce((a, f) => a + f.worth, 0);
  assert.ok(got >= all * 0.6, `${got} of ${all}`);
});
