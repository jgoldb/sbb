# Super Bird Ball

A hurt kingfisher in a glass fishing float, rolled across a windless world by the last draught of wind left in it.
You never touch the ball: you lean the world, and the ball runs downhill.

A three.js game for the browser, inspired by how Super Monkey Ball plays, with its own story, stages and look.
Three tracks, thirty stages, no image, model or sound files: everything is made in code when the game loads.

| Track | Level | Stages | World |
|---|---|---|---|
| The Calm | Beginner | 8 | a drowned coast on a mirror sea |
| The Long Ground | Advanced | 10 | red rock country under hanging dust |
| The Standing Storm | Expert | 12 | a hurricane that stopped mid-turn |

## Play

```
npm install
npm run dev
```

Open http://localhost:5173. For a version you can put on any static host: `npm run build`, then serve `dist/`.

Keys: WASD or arrows lean the world, Shift leans it less, Escape pauses. A gamepad stick, a mouse drag and touch work too.
Reach the bell before the clock runs out. Fifty feathers give one more float. A gale gate, off the safe way, carries you further.

It needs WebGL 2. Settings has four quality levels; "auto" picks one from the graphics card and the picture then adapts to hold its frame rate.

## Work on it

* `docs/DESIGN.md`: story, art direction, the contract of every module, and the stage format.
* `src/sim`: physics without a renderer, the same code in the game, the solver and the tests.
* `src/stages`: the stages as data. `src/story/story.js`: every word of the story.
* `src/render`, `src/audio`, `src/ui`, `src/game`: picture, sound, interface, and the state machine that ties them together.
* `?stage=e05` in the address opens a stage directly.

| Command | What it does |
|---|---|
| `npm test` | physics tests, and a recorded run of every stage that must still reach its bell |
| `npm run verify` | searches for a run through every stage, estimates difficulty with simulated players, records the runs (e10 needs `tools/solve.mjs` with `--width 300`) |
| `node tools/solve.mjs src/stages/expert.js e05` | the same for one stage while you edit it |
| `node tools/playthrough.mjs e05 --shots shots/play` | plays the recorded run in the real game in headless Chrome and takes pictures (dev server must be running) |
| `node tools/flow.mjs` | walks title, story, stage, pause, falls, game over, ending and credits with real key presses |
| `node tools/edges.mjs` | checks the awkward moments: quitting twice, early taps, damaged saves, phone sizes |
| `node tools/single.mjs` | builds the whole game into one file, `dist-single/index.html`; `node tools/frame-check.mjs` then tries it in a locked-down frame |
