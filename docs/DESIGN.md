# Super Bird Ball: design

A tilt-the-world marble game in the browser (three.js), inspired by how Super Monkey Ball plays.
The player never touches the ball. They lean the world and the ball runs downhill, through
suspended courses, to a bell. Everything here is original: names, characters, stages, text, sound.

**The one-line pitch:** a hurt kingfisher in a glass fishing float, rolled across a windless world
by the last draught of wind left in it.

## 1. Story bible

Every December the winds lie down for fourteen days so that kingfishers can nest on a flat sea.
Those are the halcyon days. This year the fifteenth day came and nothing moved.

* **Tansy**: a common kingfisher. The last gale broke her left wing. Practical, impatient, unafraid.
  She has no words; she is a real bird and behaves like one. In the scenes she calls, and the caption says so in brackets.
* **Oda Marrin**: keeper of Sallow Light. Mends birds, blows glass. She splinted the wing and put
  Tansy in a net float (sea-green blown glass, brass band, a little hatch) so she could not flap and undo it.
* **The narrator, "I"**: seems at first to be Oda. It is the wind: one small draught left behind,
  too weak to lift a bird, strong enough to lean on the ground. *The player is the narrator.*
* **The Annick**: the boat the last gale sank in nine minutes. Oda's brother Tam was aboard.
  The wind did not run out. It stopped, on purpose, because of what it had done.

**Why the courses float.** The last gale tore up piers, causeways and walls, and then stopped
mid-throw. Everything it was carrying is still up there. Broken masonry, rope, planks, spray and dust
hang in the air exactly where they were. That picture, violent motion held perfectly still, is the look of
the whole game.

**The bells.** Bell buoys and storm bells have been silent since the wind stopped. Each stage ends at one.
Each bell that rings gives the wind a little of itself back.

**Feathers.** The migrating flocks came down where they were and are walking south. They shed. Tansy follows the feathers.

| Track | World | Days | Arc |
|---|---|---|---|
| Beginner, **The Calm** | `estuary`: mirror-flat sea, sea stacks, mist, before dawn to clear morning | 15 to 24 | Tansy leaves the lighthouse. Who is telling this? |
| Advanced, **The Long Ground** | `canyon`: red rock country, hung dust, late gold to deep dusk | 25 to 44 | The narrator remembers the Annick. |
| Expert, **The Standing Storm** | `storm`: above the cloud, basalt and ice, a hurricane stopped mid-turn, night to first light | 45 to 74 | To blow again, knowing what it can do. Tansy's wing has healed. The glass breaks and she flies. |

**Roosts.** After every fifth day but the last of a track the way leads past a place where a flock has slept. There is no bell, only feathers and a short clock. A roost is not a day:
it has no number, nothing is lost by falling, and what was gathered is kept. Every last feather gives one float on top of the usual one per fifty.

**Scenes on the way.** Besides an opening and an ending each track has scenes in between (`ON_THE_WAY`: scene and the day it follows), so that the longer
tracks keep a thread. The Calm plants the second coat on Oda's hook. The Long Ground lets people inland hear the bells, then has Oda's bell reach the bird: it is rung for
somebody who was always late. The Standing Storm counts what the wind carried off, brings the walking geese to its foot, and just before the end says what Tam was doing.

All text lives in `src/story/story.js`; day numbers are computed from the order of play. Voice: plain, exact, dry. Short sentences. Physical detail over feeling. No quips.

**Who is speaking.** Nobody speaks English aloud. Each speaker in the scenes has a wordless voice in the key of the score, and it must always be plain who it is, on camera or off:
* A name over the words, between two rules that ripple in time with the voice, means somebody is saying them. Words in double quotation marks are Oda's: the name changes to hers while she says them, and they keep her colour.
* [Brackets], in the picture and not under it, are a sound that is not words: Tansy or the geese. Only then does a bill open. A bird never mouths what the wind says.
* Words with no name and no sound (the card before a day, the line at a bell) are written, not spoken.
* The wind is called "The narrator" until it says who it is at the end of the first track. The voice is the same before and after.
Set `by` on a scene or a shot and `cue` on a shot in `story.js`; `src/story/speech.js` makes the notes, `src/game/speech.js` plays them. Voices are quiet, round and low: the real call of a kingfisher is at 7 kHz, hers here is between 1 and 3.

## 2. Art direction: photographic, not cartoon

Reference points: natural-history photography, long-lens landscape work, museum photographs of old brass
and glass. If a frame could pass for a photograph at a glance, it is right. Banned: saturated toy
colours, outlines, bouncy squash and stretch, emoji, glossy plastic, neon, purple gradients.

* Physically based everything. Linear HDR scene, one sun or moon with true-ish intensity, image-based light
  baked from the same sky that is on screen. Contact shadows. Aerial perspective.
* Real scale: 1 unit = 1 metre as far as physics goes; the ball is 1 unit across and the camera sits about 4 to 5 units
  behind it, so surface detail must hold up from 1.5 units away.
* Wear: chipped edges, lichen, water stains, verdigris in recesses, polished brass where hands go.
* Every asset is procedural (shaders, geometry, noise baked on the GPU at load). No external files but the music and the opening film, which was shot in the game itself (`tools/film/README.md`).
  The one exception: `src/stills/*.webp`, photographs of every stage taken by the game itself for the practice list (`tools/stills.mjs`).
* Restraint: one hero light, few hues per world. The kingfisher (electric blue, burnt orange) is the most saturated thing in any frame.

Quality levels: `low | medium | high | ultra`. `high` must hold 60 fps at 1440p on an RTX 3060 class GPU, `low` on integrated graphics at reduced resolution.

## 3. Space, units, conventions

* Y up, metres, ball radius 0.5. Yaw 0 faces **-Z**; positive yaw turns left (counter-clockwise from above), degrees in stage files.
* **Stage space**: physics runs here and never tilts; gravity does. The game puts the stage view and ball in a
  group `tiltRoot` and rotates that group about the ball by the current tilt. So the course visibly leans while
  sea and horizon stay level.
* World scenery is level and lives outside `tiltRoot`. Stages fit within about 160 units horizontally of the origin and
  between y = -40 and y = +60. World scenery keeps clear of that volume. The sea / canyon floor / cloud deck lies near y = -70.
* Renderer: `WebGLRenderer` (three 0.187.0, installed), linear HDR render target, tone mapping happens once in post. Custom
  shaders output **linear HDR** with ordinary depth, and use the `<fog_*>` chunks only if they want scene fog.
* ES modules, plain JS, no TypeScript, no extra npm packages without need. Comments explain why, briefly.
* Everything created must be disposable: `dispose()` frees geometry, materials, textures, targets.
* No `Date.now()`-driven animation: use the `dt`/`t` handed in, so pausing works.
* Must run offline and inside a sandboxed iframe: no network, no workers from URLs, `localStorage` in try/catch.

## 4. Modules and contracts

Paths are owned by one builder each. Do not edit files you do not own; if a contract blocks you, say so in your report.

### `src/sim/` (done, tested; do not change)
`compileStage(def)` → stage: `{def, bodies, goals, feathers, zones, start, killY, bounds, time}`.
Each body: `{index, id, base: Matrix4, moving, move, crumble, parts:[{def, mesh, matrix, hidden}]}`; `mesh` = `{pos, nor, uv, idx, tag}`
(arrays; `tag` per triangle: `TAG.TOP/SIDE/WALL/UNDER`; uv in metres). `part.matrix` is relative to the body.
`Sim`: `step(ix, iz, dt)`, `s` state array with index map `S`, `M[bodyIndex]` = 12 numbers, row-major 3x4 body-to-stage matrix, refreshed each step;
`q` rolling quaternion; `ground {on,nx,ny,nz,mat,speed}`; `feathers[]` collected flags; `events[]`:
`{type:'impact',speed,x,y,z,nx,ny,nz,mat}`, `bumper`, `feather {index,worth}`, `goal`, `button {id,body}`, `crumble {body}`, `fall`, `timeout`.
`zoneStrength(zone, t)` 0..1.

### `src/render/materials/index.js`: `createMaterials(renderer, {quality})`
→ `{ get(name, opts?) : MeshStandardMaterial|MeshPhysicalMaterial, ready: Promise, dispose() }`. Cached per name. Names:
`limestone slate timber brass iron rope sandstone terracotta copper sand basalt ice steel marble glass gate`.
Unknown names fall back to limestone with one console warning. Mesh UVs are in metres (1 uv unit = 1 m).

### `src/render/stage/index.js`: `createStageView(stage, {materials, quality, worldId})`
→ `{ root: Group, update(sim, t, dt, cameraLocalPos), onEvent(e), dispose() }`. Draws all parts, the bell gates, feathers, bumpers, hammers, buttons,
wind zones, hung debris. `root` is in stage space. Static bodies are merged per material; moving bodies are Groups driven by `sim.M`.
**The drawn walkable surface matches the collision mesh to within 0.01.** Trims may stick out sideways or below, never above the walking surface.

### `src/render/bird/index.js`: `createBirdBall({renderer, quality, species})`
→ `{ root: Group, glass: Object3D, bird: Object3D, update(dt, st), setSpecies(name), shatter(), dispose() }`. Origin = ball centre; `root` itself is not rotated.
`st = {q: Quaternion, vel: Vector3, up: Vector3, grounded: bool, air: seconds, speed: number, mode: 'idle'|'play'|'goal'|'fall'|'fly', facing: radians|null}`.
Glass shell rolls with `q`; the bird stays upright along `up`, faces where it is going, runs, flutters, looks about. Species: `kingfisher` (Tansy), `robin`, `goldfinch`.
`shatter()` breaks the glass for the finale and switches the bird to flying. `motion.call` (0..1, the bill) and `motion.calling` (0 or 1) make it call; set them every frame.

### `src/render/world/index.js`: `createWorld(renderer, scene, id, {quality, mood})` → Promise of
`{ root, sun: DirectionalLight, mood, setMood(m): Promise, update(dt, t, camera, focus: Vector3), flash?(k), wake?(k), grade: {exposure, ...}, dispose() }`.
ids `estuary canyon storm`; `mood` 0..1 = progress of the light through the track. Adds itself to `scene`, sets `scene.environment`, `scene.environmentIntensity`, `scene.fog`.
`sun.shadow` follows `focus`. `wake(k)` 0..1 brings the wind back (ripples on the sea, drifting dust, turning storm): used in cutscenes and the finale.
Shared sky baker: `src/render/world/sky.js`.

### `src/render/pipeline.js`: `createPipeline(canvas, {quality})`
→ `{ renderer, render(scene, camera, dt), resize(w, h, dpr), setQuality(q), quality, params, stats }`.
`params` (all animatable): `{exposure, bloom, vignette, grain, saturation, contrast, tint:[r,g,b], focus: distance, aperture, fade: 0..1 to black, flash: 0..1, chroma}`.

### `src/audio/index.js`: `createAudio()`
→ `{ unlock(), setVolumes({master, music, sfx}), setWorld(id, mood), update(dt, {speed, grounded, mat, air, rolling, pull, wake}), event(e, intensity), say({voice, step, shape, amp, pan, far}), ui(name), music(cue), duck(k), pause(b), dispose() }`.
Effects, floors, bells, birds and ambience are synthesized (`recipes-*.js`). Only the music, and the opening film with its sound, are recorded. The music: `src/audio/score/*.mp3`, composed with ElevenLabs from the prompts in `tools/music.mjs`,
played by `music.js`. Each world has two pieces that take turns, in the key of its bells (estuary D, canyon E, storm B); a world's music goes on from where it was after a fall or a bell.

### `src/ui/index.js`: `createUI(rootEl, {story, on})`: see section 6.

### `src/game/` (integration; owned by the lead)

## 5. Stage format

One stage per file: `src/stages/<track>/<id>.js` default-exports the definition; helpers are in `<track>/kit.js`. `src/stages/order.js` holds the order of play,
and day numbers follow from it. Roosts are in `src/stages/roost/<id>.js`.

```js
{ id: 'slipway', time: 60, start: { pos: [0, 0.6, 0], yaw: 0 },       // pos = ball centre
  parts: [ ... ], feathers: [ ... ], goals: [ ... ], zones: [ ... ],
  route: [[x,y,z], ...],   // line through the middle of the intended way, goal last; used by solver, minimap and fly-by
  killY: -20 }             // optional; default = lowest geometry - 7
```

Common to all parts: `pos`, `rot: [pitchX, yawY, rollZ]` degrees, `mat`, `id`, `kind`, `grip` (rolling loss multiplier: sand 4, ice 0.15), `bounce` (kick speed), `conveyor: [vx,0,vz]`,
`crumble: {delay, respawn?}`, `button: 'id'`, `move`, `ghost: true` (drawn, not solid).
Group: `{ group: [parts], pos, rot, move, id }` moves as one body. No moving part inside a moving group.

| shape | fields | origin |
|---|---|---|
| `box` | `size: [x, y, z]` | centre of the **top** face |
| `track` | `points: [[x,y,z] or {p, w, bank}]`, `width`, `thick`, `walls: n or {l, r}`, `smooth` (default true), `closed` | points lie on the middle of the top surface |
| `pipe` | `points`, `radius`, `arc` (180 half-pipe, up to 358 tunnel), `thick` | points = lowest inside line |
| `disc` | `r`, `inner`, `h` | centre of the top |
| `lathe` | `profile: [[r, y], ...]` centre outwards, `thick` | axis |
| `field` | `size: [x, z]`, `fn(x, z) → y`, `seg: [nx, nz]`, `thick` | centre |
| `poly` | `outline: [[x, z]...]`, `holes`, `thick` | top plane |
| `post` | `r`, `r2`, `h` | centre of the base |
| `dome` | `r` | centre of the sphere |

`bank` > 0 raises the **left** edge when looking along the path, so a right-hand bend wants positive bank and a left-hand bend negative.
Motion (`move`, or an array composed in order): `slide {by, period, phase, dwell, ease, once}`, `spin {axis, period, phase, steps, dwell}`, `swing {axis, angle, period, phase}`, `path {pts, period, closed, phase, dwell}`; any with `when: 'buttonId'`.
Goals: `{pos, yaw, type: 'bell' | 'gale', skip, on: bodyId}`. The gate is 3 wide and 2.9 high; pos = middle of its foot on the floor. `gale` gates are hard to reach and skip `skip` extra days.
Zones: `{type: 'wind', pos, size, yaw, force: [x,y,z] (accel, stage axes; gravity is 32), pulse: {period, duty, phase}}`.
Feathers: `{at}`, `{bunch: pos}` (worth 10), `{line: [a, b], n}`, `{ring: {c, r, n}}`, all with optional `on: bodyId` (then in that body's space). Put them 0.7 above the floor.

**Numbers to design with.** Acceleration at full tilt 12.5 units/s², top speed on the flat about 20, tilt limit 23°. The ball climbs a slope steeper than 23° only on momentum.
A ball leaving a flat edge at 10 units/s falls 1 unit in 0.25 s (2.5 units travelled). Platform gaps: 0.2 to 0.3 for ferries that dock.

**Difficulty.** `node tools/rate.mjs ferry needle roosts` proves a stage beatable by search and lets simulated keyboard players try it: "practised" is the figure to tune by.
It falls evenly along each track: Beginner about 90% to 58%, Advanced 78% to 36%, Expert 55% to 18%, give or take 11 (`tools/stages.mjs`, `target`). Stages must be provable in at most 60% of their clock.
The clock is part of the difficulty: about three to four times the practised median on the coast, two and a half to three times inland, two to two and a half in the storm.

**Gale gates** must be earned: whoever plays (the practised player, or one who never brakes, at any pace), the best rate at the gate is at most half of the best rate at the bell of the same stage, a failed try costs a fall or most of the clock, and the search proves that it can be done.
Give the stage a `galeRoute` (same form as `route`, from the start to the gale gate). `rate.mjs` measures it.

**Roosts**: `{ id, bonus: true, time: 25..40, start, parts, feathers, goals: [] }`, 40 to 60 feathers in worth (a bunch is 10). Practised players should bring home 45-82%, new ones 15-55%, and the search at least 90%.
The easy third lies in the open; the rest asks for speed, nerve or timing, near an edge, so that greed is what ends the run. An optional `route` guides the search.

## 6. UI contract

`createUI(rootEl, {story, on})`: `on(action, payload)` is called for user intent. `ui.show(screen, data)`, `ui.hud(data)` each frame (must be cheap), `ui.toast(text)`, `ui.back()`, `ui.nav(dir|'ok'|'back')` for gamepad.

Screens and data:
* `film {volume}` the opening film, see below; `boot {progress 0..1, note}`; `title {film, late, news}` (any key; `film` offers the opening, `news` is a sentence above the buttons) ; `menu {hasContinue, summary, film, at}` ; `tracks {progress}` ; `practice {best, seen, finished, at}` (one track per tab; beside the list a photograph of whatever has the focus) ; `settings {values}` ; `pause {stage, practice}` ; `map {day, name}` (the camera draws back to show the whole course and can be turned round it; time stands still)
* `cutscene {line, by, skippable}` letterbox and one caption at a time, with `ui.voice({who, level, cue, cueLevel})` every frame; `intro {track, day, name, line, index, count, roost?}` during the fly-by; `ready`/`go` calls
* `hud {time, limit, speed, feathers, feathersTotal, lives, score, day, name, minimap}` ; `clear {id, time, timeBonus, featherBonus, speedBonus, score, best, isBest, skip}` ; `roost {id, name, got, total, all, extra, gained, best, isBest, practice, end, ahead}` (after a bonus stage); `fell {lives}` ; `timeout {lives}` ; `gameover {continues, day}` ; `trackclear {track, score, feathers, time}` ; `credits {}`
Actions: `start {track}`, `practice {id}`, `continue`, `pause`, `view` (next camera view), `map`, `resume`, `retry`, `leave` (a roost), `quit`, `setting {key, value}`, `skip`, `next`, `confirm`, `replayStory {id}`, `species {name}`, `watch` (the opening film), `film {at: 'start' | 'shown' | 'over', why}` (news from it).
Settings keys: `quality, master, music, sfx, tiltSense, cameraTilt, view, reducedMotion, showFps, species`.

**The opening film** (`src/ui/film.js`, files in `public/film/`: `opening.mp4` and, for phones and slow lines, `opening-small.mp4`) plays by itself once, while the game loads behind it, and from the title and the main menu whenever somebody asks.
* Once means once for everybody: on the first visit, and also for a player with an older save, even with a run in progress, who has not seen the film either. That is deliberate; `filmSeen()` looks only at `save.seen.film`.
* The picture is 2.39:1, as large as it fits with room for a caption in the black below. Only the wordmark is in the picture. The file begins with the studio's own intro, `LEAD` seconds (10) of Big Metal Gaming; all times in `src/story/film.js` count from the first shot after it. The captions are those of the scenes (`cutscene`), timed by `voicesOf()` in `src/story/film.js` at the time the video shows: `captionAt(t)`.
* One key, button or tap never ends it: the first shows Skip, the next can use it. Where the browser refuses sound it runs silent, and the first touch brings the sound and does nothing else.
* Film and `calmOpen` tell the same beginning. Whoever has watched the film to its end starts the first track without that scene, until the page is loaded again; whoever skipped the film gets it. It is always in the practice list.
* While it plays the world is not drawn and makes no sound. A file that is missing or damaged is given up for the other size, from the same place, and without another the game goes on.
* A slow line goes from the large file to the small one, never the other way round. With the last file it waits as long as anything still arrives, says so and keeps Skip in sight; after six seconds in which nothing arrives the film is over. On a host without range requests a film cannot be entered in the middle, so after its first six seconds the file is not changed any more: it would begin again.
* A film that breaks off after it has been shown stays on offer, and one sentence says so, above the buttons of the title or over the menu. One that never got going is not offered again until the next load. For 0.6 s after the film nothing can start it again, so that a key too many on Skip does no harm.
* It counts as seen (`save.seen.film`) after two seconds on the screen. `?stage=` and `?film=0` go without it, `?film=1` plays it again. `VITE_FILM=none` builds without it. Its volume is `master ^ 1.6`, the curve of the mixer, so 0.8 plays the file 3 dB down.

Look: an Admiralty tide table and a barometer, not a game menu kit. Thin rules, tabular figures, real typographic hierarchy, lots of quiet. Fonts are bundled through `@fontsource/*`.

## 7. Working method

* The dev server is already running at http://localhost:5173 (HMR off). Do not start or stop servers. Do not run `npm install` in parallel with others except where your brief says so.
* Look at your work: `node tools/shot.mjs dev/<page>.html --wait "window.READY" --shot shots/<you>-1.png`, then Read the png. It uses real GPU Chrome. Read the header of the tool for steps.
  Iterate against the picture several times; the first render is never good enough. Critique your own frame as a hostile art director would, then fix the worst thing.
* Test pages go in `dev/`, set `window.READY = true` when drawn, and expose helpers on `window` for `--eval`.
* Shader compile errors show up in the tool output. Zero console errors is part of done.
* No Python on this machine. Use node.
