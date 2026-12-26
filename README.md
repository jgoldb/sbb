# Super Bird Ball

A hurt kingfisher in a glass fishing float, rolled across a windless world by the last draught of wind left in it.
You never touch the ball: you lean the world, and the ball runs downhill.

A three.js game for the browser, inspired by how Super Monkey Ball plays, with its own story, stages and look.
Three tracks, sixty stages and nine bonus roosts. No model files, and every sound effect is made in code when the game loads.
The first visit opens with the ten seconds of Big Metal Gaming and a film of two and a quarter minutes, shot in the game itself; the title screen plays it again.
The only recordings in it are that film and the music, composed with ElevenLabs; the only other pictures are the photographs of the practice list, which the game takes of itself.
The film also plays once, before the title, for players whose save is older than the film: everybody should see it once, and Escape twice skips it.

| Track | Level | Stages | World |
|---|---|---|---|
| The Calm | Beginner | 10 | a drowned coast on a mirror sea |
| The Long Ground | Advanced | 20 | red rock country under hanging dust |
| The Standing Storm | Expert | 30 | a hurricane that stopped mid-turn |

## Play

```
npm install
npm run dev
```

Open http://localhost:5173. For a version you can put on any static host: `npm run build`, then serve `dist/`.
The host should answer range requests, as nearly all do: without them the opening film cannot change to its smaller file halfway through on a slow line.

Keys: WASD or arrows lean the world, Shift leans it less, Escape pauses. A gamepad stick, a mouse drag and touch work too.
Reach the bell before the clock runs out. Fifty feathers give one more float. A gale gate, off the safe way, carries you further.
Every fifth day but the last of a track ends at a roost: feathers, no bell, and a fall costs nothing.

It needs WebGL 2. Settings has four quality levels; "auto" picks one from the graphics card and the picture then adapts to hold its frame rate.

## Work on it

* `docs/DESIGN.md`: story, art direction, the contract of every module, and the stage format.
* `src/sim`: physics without a renderer, the same code in the game, the solver and the tests.
* `src/stages`: the stages as data, one file each; `order.js` is the order of play, and day numbers follow from it. `src/story/story.js`: every word of the story.
* `src/render`, `src/audio`, `src/ui`, `src/game`: picture, sound, interface, and the state machine that ties them together.
* `?stage=needle` in the address opens a stage directly (`?stage=e08`, the eighth of the expert track, works too).

| Command | What it does |
|---|---|
| `npm test` | physics tests, and a recorded run of every stage that must still reach its bell |
| `npm run verify` | searches for a run through every stage, measures difficulty with simulated players against the targets in the design document, records the runs |
| `node tools/rate.mjs needle` | the same for one stage while you edit it (`--quick`; `--save` records the run) |
| `node tools/look.mjs needle` | one sheet of pictures of a stage: from outside and along the way |
| `node tools/stills.mjs` | takes the photographs of the practice list again for every stage that has changed; the tests notice when it is due |
| `node --env-file=<file with ELEVENLABS_API_KEY> tools/music.mjs` | composes the pieces of music that are missing and masters them (needs ffmpeg; name a piece and add `--force` to have it composed again, which costs credits) |
| `node tools/film.mjs calmLamp` | one sheet of pictures of a story scene |
| `node tools/speak.mjs calmOpen:4:cue` | a picture of a story scene at the moment a bird calls (`cue`) or somebody speaks (`oda`, `wind`, `narrator`) |
| `node tools/playthrough.mjs needle --shots shots/play` | plays the recorded run in the real game in headless Chrome and takes pictures (dev server must be running) |
| `node tools/flow.mjs` | walks title, story, stage, pause, falls, game over, ending and credits with real key presses |
| `node tools/edges.mjs` | checks the awkward moments: quitting twice, early taps, damaged saves, phone sizes |
| `node tools/film/check.mjs` | checks the opening film as visitors meet it: first and second visit, an older save, skipping, no sound allowed, no file, slow and broken lines, phone sizes (`?film=0` in the address goes without it, `?film=1` plays it again; how it is made: `tools/film/README.md`) |
| `node tools/single.mjs` | builds the whole game, without the film, into one file, `dist-single/index.html`; `node tools/frame-check.mjs` then tries it in a locked-down frame |
