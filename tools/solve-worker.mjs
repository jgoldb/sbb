import { parentPort, workerData } from 'node:worker_threads';
import { beam, human } from './solver.mjs';
import { load } from './stages.mjs';
const { id, job, seed, skill, opts } = workerData;
const def = await load(id);
try { parentPort.postMessage(job === 'beam' ? beam(def, opts) : human(def, seed, skill)); } catch (e) { parentPort.postMessage({ ok: false, why: e.stack }); }
