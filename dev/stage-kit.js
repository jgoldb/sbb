// Small set pieces that exercise every kind of part, for dev/stage.html.
export default [
  { id: 'k01', name: 'Materials row', start: { pos: [0, 0.5, 4], yaw: 0 }, route: [[0, 0.5, -4], [0, 0.5, -30]],
    parts: ['limestone', 'slate', 'timber', 'iron', 'ice', 'basalt', 'sandstone', 'terracotta', 'brass', 'sand', 'marble', 'copper', 'steel', 'glass'].map((mat, i) => ({ shape: 'box', size: [5, 0.8, 5], pos: [((i % 4) - 1.5) * 6.5, 0, -Math.floor(i / 4) * 6.5], mat })) },
  { id: 'k02', name: 'Devices', start: { pos: [0, 0.5, 5], yaw: 0 }, route: [[0, 0.5, 0], [0, 0.5, -20]],
    parts: [
      { shape: 'box', size: [12, 1, 14], pos: [0, 0, 0], mat: 'limestone' },
      { shape: 'post', r: 0.6, h: 1.4, pos: [-4, 0, 1], bounce: 9, kind: 'bumper', mat: 'iron' }, { shape: 'post', r: 0.45, h: 1, pos: [-2.4, 0, -1], bounce: 9, kind: 'bumper', mat: 'brass' }, { shape: 'dome', r: 0.8, pos: [-4.4, 0.5, -2.6], bounce: 9, kind: 'bumper', mat: 'rope' }, { shape: 'box', size: [3, 0.9, 0.4], pos: [-3, 0.9, -5], bounce: 8, kind: 'bumper', mat: 'timber' },
      { id: 'btn', shape: 'disc', r: 0.8, h: 0.12, pos: [1.2, 0.06, 1], mat: 'brass', button: 'go', kind: 'button' },
      { group: [{ shape: 'box', size: [0.2, 4, 0.2], mat: 'iron' }, { shape: 'dome', r: 0.8, pos: [0, -4.4, 0], mat: 'iron' }], pos: [4, 5.4, -3], move: { type: 'swing', axis: 'z', angle: 40, period: 3 }, kind: 'hammer' },
      { shape: 'box', size: [4, 0.8, 10], pos: [-4, 0, -12.2], mat: 'timber', conveyor: [0, 0, -3], kind: 'conveyor' }, { shape: 'box', size: [4, 0.8, 10], pos: [4, 0, -12.2], mat: 'iron', conveyor: [0, 0, 4], kind: 'conveyor' },
      ...[0, 1, 2, 3].map((i) => ({ id: `cr${i}`, shape: i % 2 ? 'disc' : 'box', r: 1.4, size: [2.8, 0.6, 2.8], pos: [0, 0, -8.7 - i * 3], mat: i < 2 ? 'limestone' : 'slate', crumble: { delay: 0.6, respawn: 4 } })),
      { shape: 'box', size: [12, 1, 6], pos: [0, 0, -22.5], mat: 'timber' },
    ],
    zones: [{ type: 'wind', pos: [0, 2, -22.5], size: [12, 4, 4], force: [9, 0, 0], pulse: { period: 4, duty: 0.6 } }, { type: 'wind', pos: [9, 4, 0], size: [4, 10, 4], force: [0, 40, 0] }],
    feathers: [{ line: [[-1, 0.7, 4], [3, 0.7, 4]], n: 7 }, { bunch: [4.5, 0.7, 3] }],
    goals: [{ pos: [-2.5, 0, -23], yaw: 0 }, { pos: [3, 0, -23], yaw: 0, type: 'gale', skip: 1 }] },
  { id: 'k03', name: 'Shapes', start: { pos: [0, 0.5, 6], yaw: 0 }, route: [[0, 0.5, -4], [0, 0.5, -30]],
    parts: [
      { shape: 'field', size: [10, 10], pos: [-7, 0, 0], fn: (x, z) => 0.5 * Math.sin(x * 0.7) * Math.cos(z * 0.6), mat: 'sand', thick: 0.8 }, { shape: 'field', size: [10, 10], pos: [7, 0, 0], fn: (x, z) => 0.5 * Math.sin(x * 0.7) * Math.cos(z * 0.6), mat: 'ice' },
      { shape: 'lathe', profile: [[0, -1], [2, -0.8], [4, 0], [5, 0.8]], pos: [-7, 0.5, -14], mat: 'limestone' }, { shape: 'disc', r: 5, inner: 1.5, pos: [6, 0, -14], mat: 'slate' },
      { shape: 'pipe', points: [[-4, 0, -22], [-2, 0, -30], [-6, 1, -40]], radius: 2, arc: 190, mat: 'terracotta' }, { shape: 'pipe', points: [[6, 0, -22], [8, 0, -30], [5, 1, -40]], radius: 1.8, arc: 180, mat: 'copper' },
      { shape: 'post', r: 4, r2: 5, h: 1.5, pos: [0, -1.5, -47], mat: 'limestone', seg: 44 }, { shape: 'post', r: 0.5, h: 3, pos: [2, 0, -47], mat: 'marble' }, { shape: 'post', r: 0.3, h: 3, pos: [-2, 0, -47], mat: 'timber' }, { shape: 'post', r: 3, r2: 4.8, h: 5, pos: [0, -6.3, -47], mat: 'slate', ghost: true, seg: 18 },
      { shape: 'track', points: [[14, 0, 4], [14, 0, -10], [18, 1, -20]], width: 4, walls: { l: 0.4, r: 1.2 }, mat: 'timber' }, { shape: 'track', points: [[22, 0, 4], [22, 0, -10], [26, 1, -20]], width: 4, walls: { l: 0.4, r: 1.2 }, mat: 'limestone' }, { shape: 'track', points: [[30, 0, 4], [30, 0, -10], [34, 1, -20]], width: 4, walls: { l: 0.4, r: 1.2 }, mat: 'iron' },
    ] },
];
