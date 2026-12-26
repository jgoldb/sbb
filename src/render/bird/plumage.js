// Which colour every feather is. Each species has
//   contour(c, o)  body feather at c = { x, y, f, u, a, da, db, dl, rnd, rnd2 }  (da/db/dl: forward/up/sideways from the eye)
//   wing(kind, i, n, o)   flight feathers and coverts
// and fills o = { A, B, under, pattern, irid, layer, len, wid, puff }.
import { Color } from 'three';

export const PAT = { PLAIN: 0, BAR: 1, SPOT: 2, VANE: 3, BASE: 4, EDGE: 5, STREAK: 6 };
export const VANE = { CONTOUR: 0, HAIR: 1, FLIGHT: 2, PLUME: 3 };
const c = (hex) => new Color(hex);                        // three converts sRGB hex to linear
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const KF = {
  crown: c('#0e2f45'), crownBar: c('#4fb0d6'), azure: c('#17a9e6'), azureDeep: c('#0f7fd0'), rump: c('#1590e2'),
  mantle: c('#0d4350'), mantleHi: c('#135b68'), spot: c('#5cc9e4'), orange: c('#d97f35'), orangeDeep: c('#c86824'), buff: c('#e2a05c'),
  ear: c('#bb5a1a'), white: c('#efe6d6'), throat: c('#f0e4cd'), black: c('#0b0d10'), flight: c('#30383c'), web: c('#157488'),
  tail: c('#12479a'), tailIn: c('#12306a'), underwing: c('#cf7a34'), underflight: c('#86827c'), down: c('#55504a'),
};

function kingfisherContour(q, o) {
  const { da, db, dl, rnd, rnd2, u, a, x, y } = q, ab = Math.abs(a);
  o.pattern = PAT.PLAIN; o.irid = 0; o.layer = VANE.CONTOUR; o.puff = 1; o.len = 1; o.wid = 1;
  const j = (rnd - 0.5);
  if (u > 0.355 && u < 0.47 && ab >= 0.42 && ab < 2.02 - Math.max(0, u - 0.375) * 7 + j * 0.10 && db < -0.012) {       // side of the neck runs into the mantle
    o.A.copy(KF.crown).lerp(KF.mantleHi, ss(0.355, 0.47, u)).multiplyScalar(0.8 + rnd2 * 0.4); o.B.copy(KF.crownBar); o.pattern = rnd > 0.62 ? PAT.BAR : PAT.PLAIN; o.irid = 0.45; return;
  }
  if (u < 0.47) {
    o.layer = VANE.HAIR;
    // boundaries wander a little so no edge is a drawn line
    const top = 0.0145 + (da < 0 ? da * 0.10 : -da * 0.36) + j * 0.0022;
    const back = u > 0.30;
    if (db > top || (back && ab < 0.95 + j * 0.1)) {
      const nape = ss(0.30, 0.46, u);
      o.A.copy(KF.crown).lerp(KF.mantle, nape * 0.7).multiplyScalar(0.85 + rnd2 * 0.4);
      o.B.copy(KF.crownBar).multiplyScalar(0.40 + rnd * 0.70);
      o.pattern = rnd2 > 0.22 ? PAT.BAR : PAT.PLAIN; o.irid = 0.42; o.layer = VANE.CONTOUR; o.wid = 1.05; o.len = 1.12;
      if (nape > 0.45 && ab < 0.42) { o.A.lerp(KF.azure, (nape - 0.45) * 1.8); o.irid = 0.8; }
      return;
    }
    if (da > 0.006 && Math.abs(db + 0.10 * da + 0.0015) < 0.0036 + j * 0.001) { o.A.copy(KF.black); return; }   // loral line
    if (da > 0.004 && db > -0.004) { o.A.copy(KF.orange).lerp(KF.buff, 0.25 + rnd * 0.2); return; }                 // spot above the lores
    const earBottom = -0.0195 - (da < -0.01 ? (da + 0.01) * -0.10 : 0) + j * 0.004;
    if (da > -0.052 + j * 0.008 && db > earBottom) {
      if (da > 0.012) o.A.copy(KF.orange).lerp(KF.black, 0.25); else o.A.copy(KF.ear).lerp(KF.orange, rnd * 0.8);
      o.A.multiplyScalar(0.92 + rnd2 * 0.16); o.len = 1.45; o.wid = 0.85; return;
    }
    const bl = da + db * 0.35;                                                                                     // the blaze leans back and down
    if (bl <= -0.048 && bl > -0.086 + j * 0.010 && db > -0.040 + j * 0.008 && dl > 0.02 && u < 0.42) { o.A.copy(KF.white).lerp(KF.throat, rnd * 0.6); o.len = 1.5; o.wid = 0.9; return; }
    const mw = 0.0062 + Math.max(0, 0.028 - da) * 0.12, mc = -0.0275 - Math.max(0, 0.01 - da) * 0.16;
    if (da < 0.028 && Math.abs(db - mc) < mw + j * 0.003 && dl > 0.012) {                                         // moustache
      o.A.copy(KF.crown).lerp(KF.azureDeep, 0.35).multiplyScalar(0.8 + rnd2 * 0.4); o.B.copy(KF.crownBar); o.pattern = PAT.BAR; o.irid = 0.5; return;
    }
    if (db < mc && u > 0.30 && ab < 2.16 - Math.max(0, u - 0.35) * 7 + j * 0.1) { o.A.copy(KF.crown).lerp(KF.azureDeep, 0.12).multiplyScalar(0.8 + rnd2 * 0.4); o.B.copy(KF.crownBar); o.pattern = PAT.BAR; o.irid = 0.5; return; }
    if (db < mc) {                                                                                                 // chin, throat, into the breast
      const t = ss(-0.070, -0.090, db + j * 0.018);
      o.A.copy(KF.throat).lerp(KF.white, rnd * 0.6).lerp(KF.orange, t * 0.95); o.puff = 1.1; o.len = 1.4; o.wid = 0.9; return;
    }
    o.A.copy(KF.crown).lerp(KF.mantleHi, 0.5).multiplyScalar(0.8 + rnd2 * 0.4); o.B.copy(KF.crownBar); o.pattern = PAT.BAR; o.irid = 0.4; return;
  }
  // ---- body
  const rumpish = ss(0.66, 0.80, u);
  const stripe = 0.031 + 0.038 * rumpish + j * 0.012, off = Math.abs(x) - stripe;
  if (ab < 1.6 && off < 0.012) {                       // the electric stripe, nape to tail; its outermost feathers are half and half
    const e = ss(-0.004, 0.012, off + (rnd2 - 0.5) * 0.010);
    o.A.copy(KF.azure).lerp(KF.rump, rumpish).multiplyScalar(0.9 + rnd2 * 0.25).lerp(KF.mantleHi, e * 0.8);
    o.B.copy(KF.azureDeep); o.irid = 1 - 0.45 * e; o.wid = 1.05; o.len = 1.35; o.puff = 1; o.layer = VANE.PLUME; return;
  }
  const mantle = 1.42 + 0.40 * (1 - ss(0.50, 0.60, u)) + j * 0.16;
  if (ab < mantle) {
    o.A.copy(KF.mantle).lerp(KF.mantleHi, rnd).multiplyScalar(0.92 + rnd2 * 0.18); o.irid = 0.4;
    return;
  }
  const belly = ss(2.2, 3.0, ab) * ss(0.55, 0.75, u);
  o.A.copy(KF.orange).lerp(KF.orangeDeep, rnd * 0.32).lerp(KF.buff, belly * 0.65 + rnd2 * 0.15).multiplyScalar(0.96 + rnd * 0.08);
  o.layer = VANE.PLUME; o.len = 1.2; o.wid = 0.95; o.puff = 1.2;
}
function kingfisherWing(kind, i, n, o, rnd) {
  o.irid = 0.35; o.pattern = PAT.PLAIN; o.layer = VANE.FLIGHT; o.under.copy(KF.underflight);
  if (kind === 'primary') { o.A.copy(KF.web).lerp(KF.flight, 0.35); o.B.copy(KF.flight); o.pattern = PAT.VANE; }
  else if (kind === 'secondary') { o.A.copy(KF.web).multiplyScalar(0.8 + 0.25 * rnd); o.B.copy(KF.flight); o.pattern = PAT.VANE; o.irid = 0.45; }
  else if (kind === 'tertial') { o.A.copy(KF.mantleHi).multiplyScalar(0.9 + 0.2 * rnd); o.B.copy(KF.mantle); o.pattern = PAT.VANE; }
  else if (kind === 'greater') { o.A.copy(KF.web).lerp(KF.mantleHi, 0.5).multiplyScalar(0.8 + 0.3 * rnd); o.B.copy(KF.mantle).multiplyScalar(0.7); o.pattern = PAT.VANE; o.irid = 0.5; }
  else if (kind === 'covert' || kind === 'scapular') { o.layer = VANE.CONTOUR; o.A.copy(KF.mantle).multiplyScalar(0.85 + 0.4 * rnd); o.B.copy(KF.spot).multiplyScalar(0.8 + 0.4 * rnd); o.pattern = kind === 'covert' ? PAT.SPOT : PAT.PLAIN; o.irid = 0.4; }
  else if (kind === 'under') { o.layer = VANE.CONTOUR; o.A.copy(KF.underwing); o.irid = 0; }
  else if (kind === 'tail') { o.A.copy(KF.tail).multiplyScalar(0.85 + 0.3 * rnd); o.B.copy(KF.tailIn).lerp(KF.tail, 0.35); o.pattern = PAT.VANE; o.irid = 0.7; }
}

const RB = { olive: c('#5f5238'), oliveHi: c('#766546'), red: c('#cb7a42'), redDeep: c('#b8632f'), grey: c('#8b979f'), white: c('#e6dfd1'), buff: c('#b79a6d'), flight: c('#41392d'), edge: c('#7f6c49'), tail: c('#54452f'), down: c('#5a554e'), under: c('#8f8678') };
function robinContour(q, o) {
  const { da, db, dl, rnd, rnd2, u, a } = q, ab = Math.abs(a), j = rnd - 0.5;
  o.pattern = PAT.PLAIN; o.irid = 0; o.layer = u < 0.4 ? VANE.HAIR : VANE.CONTOUR; o.puff = 1.25; o.len = 1.1; o.wid = 1;
  // the red mask: face to breast, with a blue-grey border
  let m;
  if (u < 0.36) m = Math.max(Math.min(0.016 - db * 1.0 + da * 0.45, da + 0.026), Math.min((-0.030 - db) * 0.9 + 0.004, (ab - 1.62) * 0.055));
  else m = (ab - 1.62 - 2.6 * Math.max(0, u - 0.56)) * 0.055;
  m += j * 0.005;
  if (m > 0 && u < 0.70) { o.A.copy(RB.red).lerp(RB.redDeep, rnd2 * 0.6).multiplyScalar(0.9 + rnd * 0.2); return; }
  if (m > -0.013 && u < 0.66) { o.A.copy(RB.grey).lerp(RB.olive, 0.25 * rnd2); return; }
  if (ab < 1.72 + j * 0.2 || u < 0.40) { o.A.copy(RB.olive).lerp(RB.oliveHi, rnd2 * 0.7); return; }
  o.A.copy(RB.white).lerp(RB.buff, (1 - ss(2.0, 2.7, ab)) * 0.8 + rnd * 0.1); o.layer = VANE.PLUME;
}
function robinWing(kind, i, n, o, rnd) {
  o.irid = 0; o.layer = kind === 'covert' || kind === 'scapular' || kind === 'under' ? VANE.CONTOUR : VANE.FLIGHT; o.under.copy(RB.under);
  o.A.copy(RB.edge).multiplyScalar(0.85 + 0.3 * rnd); o.B.copy(RB.flight); o.pattern = PAT.VANE;
  if (kind === 'covert' || kind === 'scapular') { o.A.copy(RB.olive).lerp(RB.oliveHi, rnd * 0.7); o.pattern = PAT.PLAIN; }
  if (kind === 'greater') { o.A.copy(RB.olive); o.B.copy(RB.buff); o.pattern = PAT.SPOT; }
  if (kind === 'under') { o.A.copy(RB.buff); o.pattern = PAT.PLAIN; }
  if (kind === 'tail') { o.A.copy(RB.tail).multiplyScalar(0.9 + 0.2 * rnd); o.B.copy(RB.flight); }
}

const GF = { red: c('#a80f14'), redHi: c('#c4231c'), black: c('#0d0c0d'), white: c('#ece5d8'), tan: c('#8f6a41'), tanHi: c('#ac8456'), buff: c('#c9a476'), yellow: c('#eeb70e'), down: c('#5a554e'), under: c('#7d7a76') };
function goldfinchContour(q, o) {
  const { da, db, dl, rnd, rnd2, u, a } = q, ab = Math.abs(a), j = rnd - 0.5;
  o.pattern = PAT.PLAIN; o.irid = 0; o.layer = u < 0.42 ? VANE.HAIR : VANE.CONTOUR; o.puff = 1.1; o.len = 1.05; o.wid = 1;
  if (u < 0.44) {
    const lore = Math.abs(db + 0.12 * da) < 0.0042 && da > 0.004;
    if (lore || u < 0.022) { o.A.copy(GF.black); return; }
    if (da > -0.012 + j * 0.006 && db < 0.024 && db > -0.036 + j * 0.006) { o.A.copy(GF.red).lerp(GF.redHi, rnd2); return; }
    const strap = Math.abs(da + 0.050 - Math.max(0, -db) * 0.12) < 0.0105 + j * 0.004;
    if ((db > 0.014 + j * 0.004 && ab < 1.25) || (strap && db > -0.036)) { o.A.copy(GF.black).multiplyScalar(1 + rnd); return; }
    if (ab > 1.45 + j * 0.2 && (da > -0.045 || db < -0.038)) { o.A.copy(GF.white).lerp(GF.buff, rnd * 0.15); return; }
    o.A.copy(GF.tan).lerp(GF.tanHi, rnd * 0.4); return;
  }
  if (u > 0.86 && ab < 1.2) { o.A.copy(GF.white); return; }
  if (ab < 1.65 + j * 0.2) { o.A.copy(GF.tan).lerp(GF.tanHi, rnd2 * 0.8); return; }
  const side = 1 - ss(2.0, 2.65, ab + j * 0.3);
  o.A.copy(GF.white).lerp(GF.buff, side * 0.9 * (1 - ss(0.62, 0.8, u) * 0.5)); o.layer = VANE.PLUME;
}
function goldfinchWing(kind, i, n, o, rnd) {
  o.irid = 0; o.layer = kind === 'covert' || kind === 'scapular' || kind === 'under' ? VANE.CONTOUR : VANE.FLIGHT; o.under.copy(GF.under);
  o.A.copy(GF.black).multiplyScalar(1 + rnd); o.B.copy(GF.yellow); o.pattern = PAT.PLAIN;
  if (kind === 'primary' || kind === 'secondary') o.pattern = PAT.BASE;
  if (kind === 'greater') { o.A.copy(GF.yellow).multiplyScalar(0.9 + 0.2 * rnd); }
  if (kind === 'tertial') { o.B.copy(GF.white); o.pattern = PAT.SPOT; }
  if (kind === 'scapular') o.A.copy(GF.tan).lerp(GF.tanHi, rnd);
  if (kind === 'under') o.A.copy(GF.white);
  if (kind === 'tail') { o.B.copy(GF.white); o.pattern = PAT.SPOT; }
}

export const PLUMAGE = {
  kingfisher: {
    contour: kingfisherContour, wing: kingfisherWing, down: KF.down,
    bill: { upper: c('#141210'), lowerBase: c('#b9482a'), lowerTip: c('#1c1310'), tipFrom: 0.62 },
    leg: c('#d23a22'), claw: c('#120d0b'), iris: c('#3c2012'), eyelid: c('#1b1c20'),
  },
  robin: {
    contour: robinContour, wing: robinWing, down: RB.down,
    bill: { upper: c('#1b1613'), lowerBase: c('#3a2c22'), lowerTip: c('#1b1613'), tipFrom: 0.3 },
    leg: c('#6b4434'), claw: c('#1c1310'), iris: c('#120a06'), eyelid: c('#4a3524'),
  },
  goldfinch: {
    contour: goldfinchContour, wing: goldfinchWing, down: GF.down,
    bill: { upper: c('#cdb69c'), lowerBase: c('#d8c4ab'), lowerTip: c('#4a3a30'), tipFrom: 0.72 },
    leg: c('#a9796a'), claw: c('#2a1d18'), iris: c('#140b07'), eyelid: c('#120e0e'),
  },
};
