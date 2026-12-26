// Tansy in her float. See docs/DESIGN.md section 4 for the contract.
import { Group, Mesh, Quaternion, Matrix3, Matrix4, Vector3, Vector4, Color } from 'three';
import { Sculpt, SHAPES } from './sculpt.js';
import { PLUMAGE } from './plumage.js';
import { bakeVanes, buildSkin, buildCoat, buildWings, featherMaterial, featherDepth } from './feathers.js';
import { buildParts, partsMaterial, partsDepth, skinMaterial } from './parts.js';
import { fitWing, Rig } from './rig.js';
import { Motion } from './motion.js';
import { bakeFlaws, buildGlass, buildFittings, fittingsMaterial, buildDecal, buildShards, DECAL_SINK } from './glass.js';

const DENSITY = { low: 0.72, medium: 1.1, high: 1.5, ultra: 1.8 };
/** Segments of everything turned or lofted, and the grids of one body feather and one flight feather. */
const DETAIL = { low: 0.5, medium: 0.75, high: 1, ultra: 1 }, COAT_CARD = { low: [1, 2] }, WING_CARD = { low: [1, 3], medium: [2, 4] }, SKIN = { low: [36, 24], medium: [64, 42] };

/** Creates the hero. `root` sits at the ball's centre and must not be rotated by the caller's own code beyond the stage tilt. */
export function createBirdBall({ renderer, quality = 'high', species = 'kingfisher' } = {}) {
  const root = new Group(), bird = new Group(), glass = new Group();
  root.name = 'bird-ball'; bird.name = 'bird'; glass.name = 'float';
  const own = [];                                              // everything to free once
  const keep = (x) => { own.push(x); return x; };

  const vanes = keep(bakeVanes()), flawMap = keep(bakeFlaws(quality === 'low' ? 1024 : 2048));
  if (renderer) { const a = Math.min(8, renderer.capabilities.getMaxAnisotropy()); vanes.anisotropy = a; flawMap.anisotropy = a; }
  const boneU = { uBones: { value: [] }, uClamp: { value: 0.4685 } };
  const birdU = {
    ...boneU, uVanes: { value: vanes }, uPuff: { value: 0.2 }, uRuffle: { value: new Vector4() },
    uWing: { value: [] }, uJoint: { value: [new Vector4(), new Vector4()] }, uHand: { value: [new Vector4(), new Vector4()] }, uHug: { value: null }, uTailSpread: { value: 0 }, uBlink: { value: 0 },
    uGather: { value: 1 },                                      // how much the float helps with light; 0 once it is broken
  };
  const detail = DETAIL[quality] ?? 1;
  const glassU = { uFlaws: { value: flawMap }, uAbsorb: { value: new Color(6.6, 1.7, 3.1) }, uDecal: { value: 1 }, uShellInv: { value: new Matrix3() }, uShell: { value: new Matrix3() }, uBreak: { value: 0 } };

  // ---- bird: four draw calls sharing one set of bones
  const skinMat = skinMaterial(birdU), coatMat = keep(featherMaterial(birdU, 'coat')), wingMat = keep(featherMaterial(birdU, 'wing')), partMat = keep(partsMaterial(birdU));
  keep(skinMat.material); keep(skinMat.depth);
  const wingDepth = keep(featherDepth(birdU, 'wing')), partDepth = keep(partsDepth(birdU));
  const mesh = (mat, depth, name) => { const m = new Mesh(undefined, mat); m.name = name; m.frustumCulled = false; m.receiveShadow = true; if (depth) { m.castShadow = true; m.customDepthMaterial = depth; } bird.add(m); return m; };
  const skin = mesh(skinMat.material, skinMat.depth, 'skin'), coat = mesh(coatMat, null, 'coat'), wings = mesh(wingMat, wingDepth, 'wings'), parts = mesh(partMat, partDepth, 'parts');
  let rig, motion;

  function setSpecies(name) {
    if (!SHAPES[name]) name = 'kingfisher';
    const shape = SHAPES[name], look = PLUMAGE[name], sculpt = new Sculpt(shape);
    // half width of the head at the eye
    sculpt.eyeX = 0.2 - sculpt.cast(new Vector3(0.2, shape.eye.y, -shape.eye.f), new Vector3(-1, 0, 0));
    for (const m of [skin, coat, wings, parts]) m.geometry?.dispose();
    const fit = fitWing(sculpt), d = DENSITY[quality] ?? DENSITY.high;
    skin.geometry = buildSkin(sculpt, look, look.down, SKIN[quality] ?? [84, 56]);
    coat.geometry = buildCoat(sculpt, look, d, fit, COAT_CARD[quality] ?? [2, 3]);
    wings.geometry = buildWings(shape, look, WING_CARD[quality] ?? [2, 5]);
    const hurt = name === 'kingfisher';
    parts.geometry = buildParts(sculpt, look, hurt, fit.hug, detail);
    birdU.uHug.value?.dispose(); birdU.uHug.value = fit.map;
    const old = motion;
    rig = new Rig(sculpt, fit); motion = new Motion(rig);
    motion.splint = hurt && glassU.uBreak.value === 0;
    if (old) { motion.yaw = old.yaw; motion.up.copy(old.up); motion.broken = old.broken; }
    birdU.uBones.value = rig.bones; birdU.uWing.value = rig.wing;
    api.species = name;
  }

  // ---- the float
  const shell = buildGlass(glassU, quality); keep(shell.geometry); for (const m of shell.meshes) { keep(m.material); glass.add(m); }
  const fitGeo = keep(buildFittings(detail)), fitMat = keep(fittingsMaterial()), fittings = new Mesh(fitGeo, fitMat);
  fittings.castShadow = fittings.receiveShadow = true; fittings.name = 'fittings'; glass.add(fittings);
  const decal = buildDecal(glassU); keep(decal.geometry); keep(decal.material);
  const shards = buildShards(glassU); keep(shards.geometry); keep(shards.material);
  bird.renderOrder = glass.renderOrder = 2;                    // three sorts by group first: after the stage and the decal
  root.add(decal, bird, glass, shards);

  const m4 = new Matrix4(), q = new Quaternion(), UP = new Vector3(0, 1, 0), rest = { q: new Quaternion(), vel: new Vector3(), up: new Vector3(0, 1, 0), grounded: true, air: 0, speed: 0, mode: 'idle', facing: null };
  let shade = 1;

  function update(dt, st = rest) {
    motion.update(dt, st); rig.solve();
    const o = motion.out;
    bird.quaternion.copy(o.q); bird.position.copy(o.pos);
    birdU.uClamp.value = o.clamp; birdU.uPuff.value = o.puff; birdU.uBlink.value = o.blink; birdU.uTailSpread.value = o.tail;
    birdU.uRuffle.value.set(motion.time, o.ruffle, 0, 0);
    for (let i = 0; i < 2; i++) { const j = rig.joint[i], h = rig.hand[i]; birdU.uJoint.value[i].set(j.x, j.y, j.z, j.w); birdU.uHand.value[i].set(h.x, h.y, h.z, h.w); }
    if (glassU.uBreak.value > 0) {
      motion.broken = glassU.uBreak.value += dt;
      if (glassU.uBreak.value > 3.2) shards.visible = false;
      shade = 0;
    } else {
      glass.quaternion.copy(st.q);
      // Shade on the ground belongs to a ball that touches it; in the air it thins out.
      const want = st.grounded ? 1 : Math.max(0, 1 - (st.air ?? 0) * 5); shade += (want - shade) * Math.min(1, dt * 14);
      // optional: the floor normal in the space of root. Without it the shade is laid flat and gets cut off on slopes.
      if (st.groundNormal) decal.quaternion.setFromUnitVectors(UP, st.groundNormal);
      decal.position.set(0, -0.5 - DECAL_SINK, 0).applyQuaternion(decal.quaternion);
      q.copy(st.q).invert().multiply(decal.quaternion); glassU.uShellInv.value.setFromMatrix4(m4.makeRotationFromQuaternion(q));
    }
    glassU.uDecal.value = shade; decal.visible = shade > 0.01;
  }

  function shatter() {
    if (glassU.uBreak.value > 0) return;
    glassU.uBreak.value = 1e-4; glassU.uShell.value.setFromMatrix4(m4.makeRotationFromQuaternion(glass.quaternion));
    glass.visible = false; shards.visible = true; motion.splint = false; motion.broken = 1e-4; birdU.uGather.value = 0.45;
    rig.noSplint = true;
  }
  /** Undo shatter(), for replays of the finale. */
  function mend() { glassU.uBreak.value = 0; birdU.uGather.value = 1; glass.visible = true; shards.visible = false; rig.noSplint = false; motion.broken = 0; motion.splint = api.species === 'kingfisher'; }
  function dispose() { for (const m of [skin, coat, wings, parts]) m.geometry.dispose(); birdU.uHug.value.dispose(); for (const x of own) x.dispose(); root.removeFromParent(); }

  const api = { root, bird, glass, decal, species, update, setSpecies, shatter, mend, dispose, get rig() { return rig; }, get motion() { return motion; } };
  setSpecies(species); update(0);
  return api;
}
