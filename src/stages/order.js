// The order of play. Everything else (day numbers, the practice list, the light of each day) follows from it.
// Ids are names, not positions, so a stage can move without upsetting saves or recorded runs.
export const ORDER = {
  beginner: ['slipway', 'long-jetty', 'low-water', 'ferry', 'capstan', 'spillway', 'bell-rocks', 'tide-gates', 'breakwater', 'sallow-light'],
  advanced: [
    'dry-harbor', 'switchback', 'cattle-grid', 'swallow-holes', 'goat-path', 'mill', 'slack-bridge', 'salt-pans', 'slot', 'ore-line',
    'nine-minutes', 'drum-stair', 'pendulum-field', 'balancing-rock', 'dust-devils', 'threshing-floor', 'viaduct', 'turnstiles', 'hoodoos', 'kite-stair',
  ],
  expert: [
    'cloudline', 'slates', 'piano', 'held-breath', 'tideworks', 'black-ice', 'rigging', 'needle', 'weathervane', 'anvil',
    'glasshouse', 'updraft', 'spiral-stair', 'hailstones', 'carousel', 'carillon', 'wheel', 'splinters', 'branch-line', 'falling-weather',
    'counterweight', 'crosswind', 'waterspout', 'orrery', 'rain', 'hairline', 'mainspring', 'annick', 'eyewall', 'halcyon',
  ],
};

/** A roost every five days, never after the last one: feathers buy floats, and by then there is nothing left to spend them on. */
export const ROOST_EVERY = 5;
export const ROOSTS = {
  beginner: ['reed-bed'],
  advanced: ['dovecote', 'thermals', 'owl-barn'],
  expert: ['wind-harp', 'rookery', 'murmuration', 'snow-globe', 'chimney'],
};

/** What the first thirty stages were called when their ids were positions. */
export const OLD_IDS = {
  b01: 'slipway', b02: 'long-jetty', b03: 'low-water', b04: 'ferry', b05: 'capstan', b06: 'bell-rocks', b07: 'breakwater', b08: 'sallow-light',
  a01: 'dry-harbor', a02: 'switchback', a03: 'swallow-holes', a04: 'mill', a05: 'slack-bridge', a06: 'slot', a07: 'nine-minutes', a08: 'pendulum-field', a09: 'threshing-floor', a10: 'kite-stair',
  e01: 'cloudline', e02: 'black-ice', e03: 'tideworks', e04: 'held-breath', e05: 'needle', e06: 'anvil', e07: 'updraft', e08: 'hailstones', e09: 'wheel', e10: 'falling-weather', e11: 'eyewall', e12: 'halcyon',
};
