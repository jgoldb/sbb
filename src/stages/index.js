// Every stage, in the order of order.js. One file per stage: <track>/<id>.js; the roosts (bonus stages) are in roost/.
import { ORDER, ROOSTS, ROOST_EVERY, OLD_IDS } from './order.js';
import slipway from './beginner/slipway.js';
import longJetty from './beginner/long-jetty.js';
import lowWater from './beginner/low-water.js';
import ferry from './beginner/ferry.js';
import capstan from './beginner/capstan.js';
import spillway from './beginner/spillway.js';
import bellRocks from './beginner/bell-rocks.js';
import tideGates from './beginner/tide-gates.js';
import breakwater from './beginner/breakwater.js';
import sallowLight from './beginner/sallow-light.js';
import dryHarbor from './advanced/dry-harbor.js';
import switchback from './advanced/switchback.js';
import cattleGrid from './advanced/cattle-grid.js';
import swallowHoles from './advanced/swallow-holes.js';
import goatPath from './advanced/goat-path.js';
import mill from './advanced/mill.js';
import slackBridge from './advanced/slack-bridge.js';
import saltPans from './advanced/salt-pans.js';
import slot from './advanced/slot.js';
import oreLine from './advanced/ore-line.js';
import nineMinutes from './advanced/nine-minutes.js';
import drumStair from './advanced/drum-stair.js';
import pendulumField from './advanced/pendulum-field.js';
import balancingRock from './advanced/balancing-rock.js';
import dustDevils from './advanced/dust-devils.js';
import threshingFloor from './advanced/threshing-floor.js';
import viaduct from './advanced/viaduct.js';
import turnstiles from './advanced/turnstiles.js';
import hoodoos from './advanced/hoodoos.js';
import kiteStair from './advanced/kite-stair.js';
import cloudline from './expert/cloudline.js';
import slates from './expert/slates.js';
import piano from './expert/piano.js';
import heldBreath from './expert/held-breath.js';
import tideworks from './expert/tideworks.js';
import blackIce from './expert/black-ice.js';
import rigging from './expert/rigging.js';
import needle from './expert/needle.js';
import weathervane from './expert/weathervane.js';
import anvil from './expert/anvil.js';
import glasshouse from './expert/glasshouse.js';
import updraft from './expert/updraft.js';
import spiralStair from './expert/spiral-stair.js';
import hailstones from './expert/hailstones.js';
import carousel from './expert/carousel.js';
import carillon from './expert/carillon.js';
import wheel from './expert/wheel.js';
import splinters from './expert/splinters.js';
import branchLine from './expert/branch-line.js';
import fallingWeather from './expert/falling-weather.js';
import counterweight from './expert/counterweight.js';
import crosswind from './expert/crosswind.js';
import waterspout from './expert/waterspout.js';
import orrery from './expert/orrery.js';
import rain from './expert/rain.js';
import hairline from './expert/hairline.js';
import mainspring from './expert/mainspring.js';
import annick from './expert/annick.js';
import eyewall from './expert/eyewall.js';
import halcyon from './expert/halcyon.js';
import reedBed from './roost/reed-bed.js';
import dovecote from './roost/dovecote.js';
import thermals from './roost/thermals.js';
import owlBarn from './roost/owl-barn.js';
import windHarp from './roost/wind-harp.js';
import rookery from './roost/rookery.js';
import murmuration from './roost/murmuration.js';
import snowGlobe from './roost/snow-globe.js';
import chimney from './roost/chimney.js';

const ALL = Object.fromEntries([
  slipway, longJetty, lowWater, ferry, capstan, spillway, bellRocks, tideGates, breakwater, sallowLight,
  dryHarbor, switchback, cattleGrid, swallowHoles, goatPath, mill, slackBridge, saltPans, slot, oreLine,
  nineMinutes, drumStair, pendulumField, balancingRock, dustDevils, threshingFloor, viaduct, turnstiles,
  hoodoos, kiteStair, cloudline, slates, piano, heldBreath, tideworks, blackIce, rigging, needle, weathervane,
  anvil, glasshouse, updraft, spiralStair, hailstones, carousel, carillon, wheel, splinters, branchLine,
  fallingWeather, counterweight, crosswind, waterspout, orrery, rain, hairline, mainspring, annick, eyewall,
  halcyon, reedBed, dovecote, thermals, owlBarn, windHarp, rookery, murmuration, snowGlobe, chimney,
].map((d) => [d.id, { time: 60, ...d }]));

export const STAGES = Object.fromEntries(Object.entries(ORDER).map(([t, ids]) => [t, ids.map((id) => ALL[id]).filter(Boolean)]));
/** Where a stage belongs. index: its place in the track; for a roost, that of the stage before it. */
export const TRACK_OF = Object.fromEntries([
  ...Object.entries(STAGES).flatMap(([track, l]) => l.map((s, index) => [s.id, { track, index }])),
  ...Object.entries(ROOSTS).flatMap(([track, ids]) => ids.map((id, i) => [id, { track, index: (i + 1) * ROOST_EVERY - 1, roost: true }])).filter(([id]) => ALL[id]),
]);
export const stageById = (id) => ALL[id];
/** Also understands places ("b05" = fifth of the beginner track), for the address bar and the tools. */
export function resolveId(q) {
  if (Object.hasOwn(ALL, q)) return q;
  const m = /^([bae])(\d+)$/.exec(q ?? ''), t = m && { b: 'beginner', a: 'advanced', e: 'expert' }[m[1]];
  return (t && STAGES[t][m[2] - 1]?.id) ?? null;
}
export { ORDER, ROOSTS, ROOST_EVERY, OLD_IDS };
