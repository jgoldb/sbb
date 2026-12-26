# The opening film

A pre-rendered film (`public/film/`), shot inside the game itself: same worlds, same bird, same renderer, one frame at a time. It plays by itself once for everybody, players with an older save included, and from the title screen and the menu.
It introduces Tansy, Oda, the geese and the voice that tells the story, and says why a bird in a glass ball sets out. It is not a tour of the stages.

| file | what it is |
|---|---|
| `src/story/film.js` | the edit: every shot, its length, the words over it, the marks that picture and sound share. Read by the tools and by the player |
| `rig.js` | the film unit inside the page: world, camera, Tansy, shutter. Its header says how a shot module looks |
| `sets/*.js` | what several shots share: `oda.js` (Oda), `kitchen.js` (her kitchen) |
| `shots/<id>.js` | one module per shot |
| `shoot.mjs` | runs a shot: quick look, stills, or final take. Its header lists the options |
| `fit.mjs` | does every line fit its shot? |
| `score.mjs` | music (ElevenLabs) and the sound mix -> `shots/film/master/score.wav` |
| `cut.mjs` | fades, wordmark, edit, encode -> `public/film/`. Its header lists the options |
| `ident.mkv`, `ident.wav` in `shots/film/master/` | the ten seconds of Big Metal Gaming in front of the film. They were made for Wingborne (`tools/film/ident.*` in the project bird-sim2); `cut.mjs --ident ../bird-sim2` fetches them from its masters |
| `mix.js`, `score-plans.mjs` | the page that plays and records the sound for `score.mjs`; what was asked of ElevenLabs |
| `word.html` | the wordmark in the typeface of the game, on nothing; `cut.mjs` photographs it frame by frame and lays it over `title` |
| `check.mjs` | tries the finished film in the game as visitors meet it: first visit, skipping, refused sound, slow and broken lines, phones. Pictures go to `shots/film/check/` |

The dev server must be running (`npm run dev`) and ffmpeg on the PATH. Working files go to `shots/film/` and raw music to `masters/` (both ignored by git).

## Look

* 2.39:1, photographic, restrained: natural-history photography and museum light. One hero light, few hues, Tansy the most saturated thing in any frame. Read docs/DESIGN.md sections 1 and 2. Nothing cute, nothing glossy, no lens-flare tricks.
* Every shot is a composition first and a camera move second. One move per shot, slow, already under way at the cut and still running at the next. No move without a reason.
* Dark is allowed; murky is not. In every frame a stranger must know within a second what to look at.
* Continuity: Act I night and gale, black-blue with the warm lamp. Act II grey dawn, then lamplight and furnace. Act III pale, still, too still. Act IV clear morning light into the kitchen. Act V colour opens up: sunrise, red rock, the storm, and home to the calm sea for the title.
* Captions are not in the picture: the player shows them in the black bar below. Only the wordmark in `title` is burnt in, by cut.mjs.
* Oda is never seen plainly: a figure against light, a back, a sleeve, gloved hands. That is a decision, and it also hides what procedural people cannot bear.
* The film must not give away that the narrator is the wind, why the wind stopped, or who was in the boat. The boat light that goes out and the second coat are shown and never pointed at.
