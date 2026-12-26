// Small stages used by the visual test pages and to check the solver.
export default [
  { id: 'x01', name: 'Sample ramp', time: 60, start: { pos: [0, 0.6, 0], yaw: 0 },
    parts: [
      { shape: 'box', size: [8, 1, 10], pos: [0, 0, -2], mat: 'limestone' },
      { shape: 'track', points: [[0, 0, -7], [0, 0, -14], [6, 1.5, -22], [16, 2, -24]], width: 4, walls: 0.4, mat: 'limestone' },
      { shape: 'disc', r: 5, pos: [21, 2, -24], mat: 'slate' },
      { id: 'ferry', shape: 'box', size: [4, 0.8, 4], pos: [21, 2, -31.2], mat: 'timber', move: { type: 'slide', by: [0, 0, -8], period: 8, dwell: 0.3 } },
      { shape: 'box', size: [8, 1, 8], pos: [21, 2, -45.4], mat: 'limestone' },
      { shape: 'post', r: 0.6, h: 1.4, pos: [19, 2, -45], bounce: 9, kind: 'bumper', mat: 'brass' },
      { group: [{ shape: 'box', size: [0.2, 4, 0.2], mat: 'iron' }, { shape: 'dome', r: 0.8, pos: [0, -4.4, 0], mat: 'iron' }], pos: [21, 7.6, -26], move: { type: 'swing', axis: 'z', angle: 50, period: 3 }, kind: 'hammer' },
    ],
    feathers: [{ line: [[0, 0.8, -4], [0, 0.8, -12]], n: 5 }, { ring: { c: [21, 2.8, -24], r: 3, n: 8 } }, { bunch: [24, 2.8, -45] }],
    goals: [{ pos: [21, 2, -47.5], yaw: 0 }],
    route: [[0, 0.5, -14], [6, 2, -22], [16, 2.5, -24], [21, 2.5, -24], [21, 2.5, -31], [21, 2.5, -39], [21, 2.5, -48]],
  },
];
