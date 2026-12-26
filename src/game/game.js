// The game: one state machine, one loop. Physics is in src/sim, pictures in src/render,
// words in src/story, screens in src/ui. This file decides what happens when.
import { Scene, PerspectiveCamera, Group, Vector3, Quaternion, Matrix4, MathUtils } from 'three';
import { compileStage, Sim, S, PLAY, GOAL, FELL, TIMEOUT, DT, TUNE, GATE } from '../sim/stage.js';
import { STAGES, TRACK_OF, stageById, resolveId } from '../stages/index.js';
import { TRACKS, DAYS, SCENES, STORY_ORDER } from '../story/story.js';
import * as story from '../story/story.js';
import { createPipeline, sunToScreen } from '../render/pipeline.js';
import { createMaterials } from '../render/materials/index.js';
import { createStageView, warmStage } from '../render/stage/index.js';
import { createBirdBall } from '../render/bird/index.js';
import { createWorld } from '../render/world/index.js';
import { createAudio } from '../audio/index.js';
import { createUI } from '../ui/index.js';
import { FILM } from '../ui/film.js';
import { loadSave, writeSave, filmSeen, rememberFilm } from './save.js';
import { between, isScene, isRoost, moodOf, migrate } from './journey.js';
import { Input } from './input.js';
import { ChaseCamera, flyby, VIEWS, VIEW_IDS } from './camera.js';
import { Director, titleShot } from './director.js';
import { diorama } from './diorama.js';
import { outline, groundPoints, wallPoints } from './minimap.js';
import { Survey } from './survey.js';

const TITLE_MOOD = 0.22, LIVES = 3, FEATHERS_PER_LIFE = 50;
// Requests that change the scene. While one is under way another would tear down what the first is still loading.
const MOVES = new Set(['start', 'practice', 'continue', 'quit', 'next', 'confirm', 'replayStory']);
/** The line under the picture for people who have not needed it before. */
const HINT = { slipway: 'lean', 'low-water': 'gently', 'swallow-holes': 'gently' };
const DOWN = new Vector3(0, -1, 0), ORIGIN = new Vector3();
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const readingTime = (s) => 1.6 + s.split(/\s+/).length * 0.27;

export class Game {
  constructor(canvas, uiRoot) {
    this.canvas = canvas; this.uiRoot = uiRoot;
    this.save = migrate(loadSave());
    this.scene = new Scene();
    this.camera = new PerspectiveCamera(58, 16 / 9, 0.12, 9000);
    this.scene.add(this.camera);
    this.tiltRoot = new Group();
    this.scene.add(this.tiltRoot);
    this.chase = new ChaseCamera(this.camera);
    this.director = new Director(this);
    this.state = 'boot'; this.t = 0; this.clock = 0; this.timeScale = 1; this.paused = false;
    this.veil = 1; this.veilTo = 1; this.veilRate = 3; this.fade = 0;
    this.wake = 0; this.wakeTo = 0; this.leanX = 0; this.leanZ = 0;
    this.blur = 0; this.focus = 5; this.run = null; this.token = 0;
    this.ball = new Vector3(); this.ballWorld = new Vector3(); this.vel = new Vector3(); this.up = new Vector3(0, 1, 0);
    this.gDir = new Vector3(); this.tiltQ = new Quaternion(); this.toStage = new Matrix4(); this.camLocal = new Vector3(); this.pinAt = new Vector3(); this.survey = null;
    this.filming = null; this.hasFilm = !!FILM; this.filmRan = false; this.filmWhole = false; this.filmOver = -1e9; this.news = null; // filming: the state the opening film was started from, while it plays; news: what there is to say about it afterwards, on the title or over the menu
    this.sunDir = new Vector3(); this.lift = 0; this.bot = null; this.freeBall = false;
    this.birdState = { q: new Quaternion(), vel: this.vel, up: this.up, grounded: true, air: 0, speed: 0, mode: 'idle', facing: 0, groundNormal: new Vector3(0, 1, 0) };
  }

  // ---------------------------------------------------------------- start-up

  get settings() { return this.save.settings; }
  /** Is this a roost: a bonus stage without a bell, where nothing can be lost? */
  get roost() { return !!this.stage?.def.bonus; }

  /** What cannot start must not stay hidden behind a film or a barometer: main.js has something to say. */
  boot() { return this.#boot().catch((e) => { this.filming = null; this.ui?.show('none'); throw e; }); }

  async #boot() {
    this.audio = createAudio();
    this.ui = createUI(this.uiRoot, { story, on: (a, p) => this.on(a, p ?? {}) });
    const note = (progress, text) => { this.loaded = { progress, note: text }; if (!this.filming) this.ui.show('boot', this.loaded); };
    const query = new URLSearchParams(location.search), direct = resolveId(query.get('stage')), ask = query.get('film'); // ?film=0 goes without the opening film, ?film=1 plays it again
    this.input = new Input(this.canvas, { onPause: () => this.pause(), onView: () => this.nextView(), onMap: () => this.openMap(), onAny: (e) => this.anyKey(e), onPad: (k) => { if (!this.anyKey({ type: 'gamepad', code: k })) this.ui.nav(k); } });
    this.ui.settings(this.settings);
    // The film is what a new visitor sees while everything else is being made. It gets a head start, and then the machine to itself as often as it needs.
    if (!direct && ask !== '0' && (ask === '1' || !filmSeen(this.save))) { this.playFilm(); this.#listen(); }
    note(0.04, 'Lighting the lamp');
    await (this.filming ? this.rolling : frame());
    this.pipeline = createPipeline(this.canvas, { quality: 'high' });
    this.quality = this.settings.quality === 'auto' ? guessQuality(this.pipeline.renderer) : this.settings.quality;
    this.pipeline.setQuality(this.quality);
    this.applySettings();
    this.resize();
    addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => { if (document.hidden && ['play', 'ready'].includes(this.state) && !this.bot) this.pause(true); });
    note(0.15, 'Cutting stone, planing oak');
    this.materials = createMaterials(this.pipeline.renderer, { quality: this.quality });
    // The title's coast is painted while the glass is blown.
    const coast = direct ? null : this.loadWorld('estuary', TITLE_MOOD); coast?.catch(() => {});
    if (coast) this.plan(diorama('estuary'), 'estuary');
    await this.materials.ready;
    note(0.4, 'Blowing glass');
    await frame();
    this.birdBall = createBirdBall({ renderer: this.pipeline.renderer, quality: this.quality, species: this.settings.species });
    await this.birdBall.ready;
    this.tiltRoot.add(this.birdBall.root);
    note(0.6, 'Waiting for the weather');
    await frame();
    this.last = performance.now();
    await coast;
    if (direct) {
      this.#loop();
      this.practice = true;
      await this.enterStage(direct);
    } else {
      await this.set('estuary', TITLE_MOOD);
      note(1, 'Ready');
      this.#loop();
      if (this.filming) this.enter('film'); else this.toTitle();
    }
    this.booted = true;
  }

  applySettings() {
    const s = this.settings;
    this.audio.setVolumes({ master: s.master, music: s.music, sfx: s.sfx });
    this.audio.setSpecies(s.species);
    this.input.sense = s.tiltSense;
    this.chase.setView(s.view);
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    if (!w || !h) return;
    this.pipeline.resize(w, h, devicePixelRatio || 1);
    this.camera.aspect = w / h;
    // Hold the width of view on tall phone screens.
    this.chase.baseFov = w / h < 1 ? 74 : 58;
    this.camera.updateProjectionMatrix();
  }

  // ---------------------------------------------------------------- loading

  async loadWorld(id, mood) {
    if (this.world?.id === id && this.worldQuality === this.quality) {
      if (Math.abs(this.world.mood - mood) > 0.02) await this.world.setMood(mood);
    } else {
      this.world?.dispose();
      this.world = null; this.worldQuality = this.quality;
      this.world = await createWorld(this.pipeline.renderer, this.scene, id, { quality: this.quality, mood });
      // Wet stone by the sea, dust inland, rime in the storm.
      this.materials.setWeather({ estuary: { wet: 0.4, dust: 0, frost: 0 }, canyon: { wet: 0, dust: 0.3, frost: 0 }, storm: { wet: 0.15, dust: 0, frost: 0.3 } }[id]);
    }
    this.audio.setWorld(id, mood);
    this.setWake(0); this.wake = 0;
  }

  /** Cuts the stones and compiles the materials of a stage while its world is still being made. */
  plan(def, worldId) { if (this.planned?.def.id === def.id) return; this.planned = compileStage(def); warmStage(this.materials, this.planned, { quality: this.quality, worldId }); }

  async loadStage(def) {
    this.view?.dispose();
    if (this.view) this.tiltRoot.remove(this.view.root);
    this.view = null;
    this.stage = this.planned?.def.id === def.id ? this.planned : compileStage(def); this.planned = null;
    await warmStage(this.materials, this.stage);
    this.sim = new Sim(this.stage, { events: true });
    const world = this.world.id;
    this.view = createStageView(this.stage, { materials: this.materials, quality: this.quality, worldId: world });
    await this.materials.ready;
    this.tiltRoot.add(this.view.root);
    this.map = null;
    this.restart();
  }

  /** Puts the ball back at the start without reloading. */
  restart() {
    this.sim.reset();
    this.view.reset?.();
    this.lift = 0; this.freeBall = false; this.leanX = this.leanZ = 0; this.stepCount = 0;
    this.birdState.mode = 'idle';
    this.birdState.facing = this.stage.start.yaw * Math.PI / 180;
    this.birdBall.mend();
    if (DAYS[this.stage.def.id]?.day >= DAYS.updraft.day) { this.birdBall.motion.splint = false; this.birdBall.rig.noSplint = true; } // she took it off that morning
    this.#pose();
  }

  /** Compile shaders and draw once behind the veil, so the first visible frame does not stutter. */
  async warm() {
    this.#pose();
    this.chase.snap(this.ballWorld, this.stage.start.yaw * Math.PI / 180);
    this.view.update(this.sim, 0, 0, this.camLocal);
    this.birdBall.update(1 / 60, this.birdState);
    this.world.update(1 / 60, this.clock, this.camera, this.ballWorld);
    await this.pipeline.prewarm(this.scene, this.camera);
    this.pipeline.render(this.scene, this.camera, 1 / 60);
    await frame();
  }

  async set(world, mood, more) {
    const def = { ...diorama(world), ...more }; this.plan(def, world);
    await this.loadWorld(world, mood);
    await this.loadStage(def);
    this.sim.free = true;
    await this.warm();
  }

  async curtain(down, rate = 3.5) {
    this.veilTo = down ? 1 : 0; this.veilRate = rate;
    while (Math.abs(this.veil - this.veilTo) > 0.01) await frame();
    this.veil = this.veilTo;
  }

  // ---------------------------------------------------------------- flow

  enter(state) { this.state = state; this.t = 0; this.timeScale = 1; this.input.active = state === 'play' || state === 'ready'; if (state !== 'scene') this.fade = 0; }

  toTitle(late = false) {
    this.enter('title'); this.run = null; this.practice = false;
    this.ui.show('title', { film: this.hasFilm, late, news: this.news }); this.news = null;
    this.audio.music('title');
    this.veilTo = 0; this.veilRate = 0.8;
  }

  /** The opening film: by itself once (on the first visit, or the first since there is a film), later when somebody asks. The world stands still behind it, undrawn and without a sound. */
  playFilm() {
    if (!this.hasFilm || this.moving || !['boot', 'title', 'menu'].includes(this.state)) return;
    if (performance.now() - this.filmOver < 600) return; // still pressing Skip
    this.filming = this.state;
    if (this.state !== 'boot') this.enter('film');
    this.audio.music('none'); this.audio.pause(true);
    this.rolling = new Promise((r) => { this.rolls = r; setTimeout(r, 1500); }); // resolves when it moves, or when it takes too long to wait for
    this.ui.show('film', { volume: this.settings.master });
  }

  /** News from the film. When it is over, it is back to where it was started from, or to whatever of the loading is still to come. */
  #film({ at, why }) {
    if (at === 'start' || at === 'over') this.rolls();
    if (at === 'shown') { this.filmRan = true; rememberFilm(this.save); }
    if (at !== 'over' || !this.filming) return;
    const from = this.filming; this.filming = null; this.filmOver = performance.now(); this.audio.pause(false);
    // A film that has run is there, and only the line has failed: it stays on offer. One that never began is not offered again, and a new visitor need not hear of it.
    if (why === 'ended') this.filmWhole = true;
    if (why === 'broken') { this.hasFilm = this.filmRan; this.news = this.filmRan ? 'The film got stuck, but “Watch the opening” plays it again' : from === 'boot' ? null : 'The film will not play here'; }
    if (!this.booted) this.ui.show('boot', this.loaded);
    else if (from === 'menu') { this.enter('menu'); this.audio.music('title'); this.ui.show('menu', { ...this.screenData('menu'), at: 'film' }); if (this.news) this.ui.toast(this.news); this.news = null; } else { this.veil = 1; this.toTitle(true); }
  }

  /** The pads have to be asked, and until the loop runs nobody does. */
  #listen() { if (this.booted) return; this.input.update(); requestAnimationFrame(() => this.#listen()); }

  async toMenu() {
    const my = ++this.token;
    this.practice = false;
    if (this.stage?.def.id !== 'set-estuary' || Math.abs(this.world.mood - TITLE_MOOD) > 0.02) {
      await this.curtain(true);
      this.enter('loading');
      this.ui.show('boot', { progress: 0.5, note: '', stage: true });
      await this.set('estuary', TITLE_MOOD);
      if (my !== this.token) return;
    }
    this.audio.music('title');
    this.enter('menu');
    this.ui.show('menu', this.screenData('menu'));
    this.veilTo = 0; this.veilRate = 1.6;
  }

  /** What the interface needs when it opens one of its own screens. */
  screenData(screen) {
    const r = this.save.run;
    switch (screen) {
      case 'menu': {
        const d = r && DAYS[STAGES[r.track][r.index].id];
        return { film: this.hasFilm, at: null, hasContinue: !!r, summary: r ? `${TRACKS[r.track].name}, day ${d.day}, ${r.lives} ${r.lives === 1 ? 'float' : 'floats'}` : null };
      }
      case 'tracks': return { progress: this.progress(), summary: this.screenData('menu').summary };
      case 'practice': return { best: this.save.best, seen: this.save.seen, at: this.practiced, finished: Object.fromEntries(Object.keys(TRACKS).map((t) => [t, !!this.save.tracks[t]?.done])) };
      case 'settings': return { values: { ...this.settings } };
      default: return undefined;
    }
  }

  async startTrack(track) {
    // Whoever has just watched the opening film to its end knows what calmOpen tells. On another visit, or after Skip, the track begins with it as ever.
    const told = track === 'beginner' && this.filmWhole;
    this.run = { track, index: 0, todo: told ? [] : [STORY_ORDER[track][0]], lives: LIVES, score: 0, feathers: 0, time: 0, times: {} };
    this.practice = false;
    this.persist();
    return this.goOn();
  }

  /** Whatever comes next in the run: the scenes and roosts on the way, then the day itself. */
  async goOn() {
    const r = this.run;
    while (r.todo.length && isScene(r.todo[0])) {
      await this.playScene(r.todo[0]);
      if (this.run !== r) return; // they have left
      r.todo.shift(); this.persist();
    }
    if (r.ended) { this.#finish(); return; }
    await this.enterStage(r.todo[0] ?? STAGES[r.track][r.index].id);
  }

  #copy() { const r = this.run; return { ...r, todo: [...r.todo], times: { ...r.times }, carried: [...(r.carried ?? [])] }; }
  persist() { if (this.run && !this.practice) this.save.run = this.#copy(); writeSave(this.save); }

  async enterStage(id) {
    const my = ++this.token, { track, index } = TRACK_OF[id], n = STAGES[track].length, d = DAYS[id], roost = isRoost(id), note = roost ? 'A roost' : `Day ${d.day}`;
    await this.curtain(true, 4);
    this.enter('loading');
    this.ui.show('boot', { progress: 0.3, note, stage: true });
    this.plan(stageById(id), TRACKS[track].world);
    await this.loadWorld(TRACKS[track].world, moodOf(id));
    if (my !== this.token) return;
    this.ui.show('boot', { progress: 0.75, note, stage: true });
    await frame();
    await this.loadStage(stageById(id));
    this.map = outline(this.stage);
    await this.warm();
    if (my !== this.token) return;
    this.stageId = id; this.chase.gate = null;
    this.enter('intro');
    this.introDur = Math.max(5.2, readingTime(d.line));
    this.ui.show('intro', { track, day: d.day, name: d.name, line: d.line, index, count: n, roost });
    this.audio.music(TRACKS[track].world);
    this.veilTo = 0; this.veilRate = 2.2;
    this.last = performance.now();
  }

  ready() {
    this.restart();
    this.chase.snap(this.ballWorld, this.stage.start.yaw * Math.PI / 180);
    this.enter('ready');
    this.ui.show('ready', { map: this.map, hint: this.roost ? (this.save.seen.roost ? null : 'roost') : HINT[this.stageId] ?? null });
    this.ui.hud(this.hudData());
    this.audio.event('ready');
  }

  hudData() {
    const s = this.sim.s, d = DAYS[this.stageId], h = this.hd ??= { minimap: { ball: [0, 0], yaw: 0, goals: null } };
    h.time = Math.max(0, this.stage.time - s[S.t]); h.limit = this.stage.time;
    h.speed = Math.hypot(s[S.vx], s[S.vy], s[S.vz]);
    h.feathers = this.stageFeathers ?? 0; h.feathersTotal = this.stage.feathers.reduce((a, f) => a + f.worth, 0);
    h.lives = this.practice ? null : this.run?.lives ?? LIVES; h.score = this.practice ? null : this.run?.score ?? 0;
    h.fps = this.settings.showFps ? this.pipeline.stats.fps : undefined;
    h.stick = this.input.drag ? this.input.stick : null;
    h.day = d.day; h.roost = this.roost; h.name = d.name; h.id = this.stageId;
    h.minimap.ball[0] = s[S.x]; h.minimap.ball[1] = s[S.z]; h.minimap.yaw = this.chase.yaw;
    h.minimap.goals ??= []; h.minimap.goals.length = 0;
    for (const g of this.stage.goals) {
      const M = this.sim.M[g.body.index], e = g.matrix.elements, B = g.body.moving;
      h.minimap.goals.push([B ? M[0] * e[12] + M[1] * e[13] + M[2] * e[14] + M[3] : e[12], B ? M[8] * e[12] + M[9] * e[13] + M[10] * e[14] + M[11] : e[14], g.type]);
    }
    return h;
  }

  goal(e) {
    const s = this.sim.s, left = Math.max(0, this.stage.time - s[S.t]), id = this.stageId;
    this.enter('goal');
    this.birdState.mode = 'goal';
    // Where the gate stands, for the camera to look round it.
    { const M = this.sim.M[e.goal.body.index], g = this.chase.gate = new Matrix4(); if (e.goal.body.moving) g.set(...M.slice(0, 12), 0, 0, 0, 1); g.multiply(e.goal.matrix).invert(); }
    this.wakeTo = 0.4;
    const time = s[S.t], speed = e.speed;
    const timeBonus = Math.round(left * 100) * (left > this.stage.time / 2 ? 2 : 1), featherBonus = (this.stageFeathers ?? 0) * 100;
    const speedBonus = Math.round(speed * 50);
    const skip = e.goal.skip ?? 0, skipBonus = skip * 5000, score = timeBonus + featherBonus + speedBonus + skipBonus;
    const old = this.save.best[id], isBest = !old || time < old.time;
    this.save.best[id] = { time: isBest ? time : old.time, score: Math.max(score, old?.score ?? 0) };
    this.save.cleared[id] = true;
    let extra = 0;
    if (this.run && !this.practice) { extra = this.#pocket(this.stageFeathers ?? 0, score); this.run.time += time; this.run.times[id] = time; }
    writeSave(this.save);
    this.clearData = { time, timeBonus, featherBonus, speedBonus, skipBonus, score: this.practice ? score : this.run?.score ?? score, best: old?.time ?? null, isBest, skip, extra, id, day: DAYS[id].day, name: DAYS[id].name, practice: !!this.practice };
    this.#lookAhead(skip);
    // The day is behind us whether or not anybody presses the button: a page closed on the result goes on from the next one.
    if (this.run && !this.practice) {
      const { track, index } = TRACK_OF[id], r = this.run;
      for (const s of STAGES[track].slice(index + 1, this.nextIndex)) (r.carried ??= []).push(s.id);
      if (this.nextIndex < STAGES[track].length) this.save.run = { ...this.#copy(), index: this.nextIndex, todo: between(track, index, this.nextIndex) };
      else {
        // The last bell of a track: only the ending and the logbook are left, and they too are still there after a reload.
        const old = this.save.tracks[track];
        this.save.tracks[track] = { score: Math.max(r.score, old?.score ?? 0), done: true, feathers: r.feathers, time: old?.time > 0 ? Math.min(old.time, r.time) : r.time };
        Object.assign(r, { ended: true, isBest: !old || r.score > old.score, todo: [STORY_ORDER[track][1]] });
        this.save.run = this.#copy();
      }
      writeSave(this.save);
    }
    if (extra > 0) this.ui.toast(extra === 1 ? 'Fifty feathers: one more float' : `${extra} more floats`);
    this.audio.music('clear');
  }

  /** Where the button on the result goes: this.after = the id of the next stage in practice, and what to call it. */
  #lookAhead(skip = 0) {
    const { track, index, roost } = TRACK_OF[this.stageId], C = this.clearData, to = this.nextIndex = index + 1 + skip;
    const nest = roost ? null : between(track, index, to).find(isRoost);
    this.after = nest ?? STAGES[track][to]?.id ?? null;
    C.end = !this.after; C.ahead = nest ? 'roost' : 'day'; C.last = !this.practice && C.end;
  }

  /** Feathers and points go into the run; returns how many floats they were worth. */
  #pocket(feathers, score, r = this.run) {
    const was = Math.floor(r.feathers / FEATHERS_PER_LIFE);
    r.feathers += feathers; r.score += score;
    const extra = Math.floor(r.feathers / FEATHERS_PER_LIFE) - was; r.lives += extra;
    return extra;
  }

  /**
   * The end of a roost. how: 'all' feathers taken, 'timeout', 'fall' or 'left'. What was gathered is kept whichever it was, and nothing is lost.
   * Taking every last feather earns one more float.
   */
  endRoost(how) {
    const id = this.stageId, got = this.stageFeathers ?? 0, total = this.stage.feathers.reduce((a, f) => a + f.worth, 0), all = got >= total, score = got * 100, old = this.save.best[id]?.feathers ?? 0;
    this.ui.hud(this.hudData()); // the last feather too
    this.enter('leave'); this.leaving = how;
    this.birdState.mode = how === 'fall' ? 'fall' : 'goal';
    this.#visited(got);
    if (all) this.save.cleared[id] = true;
    let extra = 0;
    const r = this.practice ? null : this.run;
    if (r) { if (r.todo[0] === id) r.todo.shift(); extra = this.#pocket(got, score) + (all ? 1 : 0); if (all) r.lives++; this.persist(); } else writeSave(this.save);
    this.clearData = { id, how, got, total, all, score: r?.score ?? score, gained: score, extra, best: old, isBest: got > old, day: DAYS[id].day, name: DAYS[id].name, practice: !!this.practice };
    this.#lookAhead();
    if (how !== 'fall') this.wakeTo = 0.4;
    this.audio.music('clear');
  }

  #visited(got) { const id = this.stageId; this.save.best[id] = { feathers: Math.max(this.save.best[id]?.feathers ?? 0, got) }; this.save.seen.roost = true; }

  async next() {
    if (this.state !== 'clear') return;
    const { track, index, roost } = TRACK_OF[this.stageId];
    if (this.practice) { if (this.after) await this.enterStage(this.practiced = this.after); else await this.toPractice(); return; }
    if (!roost && !this.run.ended) { this.run.index = this.nextIndex; this.run.todo = between(track, index, this.nextIndex); this.persist(); }
    await this.goOn();
  }

  /** The track is finished and its ending told: the logbook, and after the last one the credits. */
  #finish() {
    const r = this.run, { track } = r, list = STAGES[track];
    this.save.run = null; writeSave(this.save);
    this.enter('trackclear');
    this.ui.show('trackclear', { track, score: r.score, feathers: r.feathers, time: r.time, isBest: r.isBest, stages: list.map((x) => ({ id: x.id, time: r.times?.[x.id], carried: !!r.carried?.includes(x.id) })) });
    this.audio.music('trackclear');
    this.finished = track; this.run = null;
    this.veilTo = 0;
  }

  async toPractice() { await this.toMenu(); if (this.state === 'menu') this.ui.show('practice', this.screenData('practice')); }

  lose(kind) {
    if (this.roost) { this.endRoost(kind); return; }
    this.enter(kind);
    this.birdState.mode = 'fall';
    this.audio.music('fail');
    if (this.run && !this.practice) { this.run.lives--; this.ui.hud(this.hudData()); }
    this.lostLives = this.practice ? null : this.run?.lives ?? 0;
    // Saved as it will be after the fall, so that reloading the page in the middle of one gains nothing.
    if (this.run && !this.practice) { this.save.run = this.run.lives > 0 ? { ...this.run } : { ...this.run, lives: LIVES, score: 0 }; writeSave(this.save); }
  }

  afterLoss() {
    if (this.run && !this.practice && this.run.lives <= 0) {
      // Back at the start of the day, waiting to be asked.
      this.restart();
      this.chase.snap(this.ballWorld, this.stage.start.yaw * Math.PI / 180);
      this.enter('gameover');
      // There is always another float on the tideline, but the score starts again. Saved now, so that reloading the page gains nothing.
      this.run.lives = LIVES; this.run.score = 0; this.persist();
      this.ui.show('gameover', { day: DAYS[this.stageId].day });
      this.audio.music('gameover');
      return;
    }
    this.audio.music(this.world.id);
    this.ready();
  }

  async playScene(id) {
    const my = ++this.token, sc = SCENES[id];
    await this.curtain(true, 3);
    this.enter('loading');
    this.ui.show('boot', { progress: 0.5, note: '', stage: true });
    await this.set(sc.world, sc.mood, sc.geese && { geese: sc.geese });
    if (my !== this.token) return;
    this.enter('scene');
    this.audio.music('cutscene');
    this.fade = 1; this.veil = this.veilTo = 0;
    this.last = performance.now();
    await this.director.play(id, sc);
    if (my !== this.token) return;
    this.save.seen[id] = true; writeSave(this.save);
    this.veil = this.veilTo = 1; this.fade = 0; this.lens(58, 0, 5);
    this.wakeTo = this.wake = 0; this.world.wake?.(0);
    if (this.birdState.mode === 'fly') { this.birdState.mode = 'idle'; this.birdBall.mend(); }
  }

  pause(auto = false) {
    if (this.moving) return; // on the way out already
    if (this.survey) { if (!this.survey.closing) { if (!auto) this.resume(); return; } this.#endSurvey(); } // half way home from the overview: stop there and pause
    if (this.paused) { if (!auto) this.resume(); return; }
    if (!['play', 'ready', 'intro'].includes(this.state)) return;
    this.paused = true; this.input.active = false;
    this.audio.pause(true);
    // A phone may never come back from this. In a roost what is in hand is kept, so save as if they had left now.
    if (this.roost && this.run && this.state === 'play') { const r = this.#copy(), n = this.stageFeathers ?? 0; this.#pocket(n, n * 100, r); this.save.run = r; writeSave(this.save); }
    this.ui.show('pause', { stage: DAYS[this.stageId], practice: !!this.practice, roost: this.roost, lives: this.run?.lives });
  }

  /** Draws back until the whole course is in the picture. Time stands still, and the player can look at it from all sides. */
  openMap() {
    if (this.survey?.closing) this.survey.closing = false; // changed their mind on the way back
    else {
      if (this.moving || this.paused || !['play', 'ready'].includes(this.state)) return;
      const points = groundPoints(this.stage, this.sim), { pos, look } = this.chase, B = this.ball;
      points.push(B.x, B.y + 0.5, B.z);
      this.bells = this.stage.goals.map((g) => {
        const M = g.matrix.clone(); if (g.body.moving) M.premultiply(new Matrix4().set(...this.sim.M[g.body.index], 0, 0, 0, 1));
        return { at: new Vector3(0, GATE.height + 1.2, 0).applyMatrix4(M), words: g.type === 'gale' ? 'Gale gate' : 'Bell' };
      });
      for (const { at } of this.bells) points.push(at.x, at.y, at.z);
      this.survey = new Survey(this.camera, points, { pos, look, fov: this.camera.fov }, wallPoints(this.stage, this.sim));
      this.paused = true; this.input.active = false;
      this.audio.pause(true);
    }
    this.input.setOrbit(true);
    const { day, name } = DAYS[this.stageId];
    this.ui.show('map', { day, name, roost: this.roost });
  }

  #surveying(real) {
    const S = this.survey, { x, y } = this.input;
    const home = S.update(real, { x, y, ...this.input.takeSwing() }, this.settings.reducedMotion);
    this.#tilt(1 - S.level); // the lean goes out of the course as the camera draws back, and returns with it
    if (home) { this.#endSurvey(); return; }
    if (S.closing) return;
    const pin = (at, words, up) => { const p = this.pinAt.copy(at); p.y += up; p.project(this.camera); return { x: (p.x + 1) / 2, y: (1 - p.y) / 2, words }; };
    this.ui.pins(S.k > 0.6 ? [pin(this.ball, 'You', 0.7), ...this.bells.map((b) => pin(b.at, b.words, 0))] : []);
  }

  #endSurvey() {
    const { home } = this.survey; this.survey = null;
    this.camera.position.copy(this.chase.pos); this.camera.lookAt(this.chase.look); this.camera.fov = home.fov; this.camera.updateProjectionMatrix();
    this.#tilt(1);
    this.input.setOrbit(false);
    this.resume();
  }

  nextView() {
    if (this.paused || !['play', 'ready'].includes(this.state)) return;
    const view = VIEW_IDS[(VIEW_IDS.indexOf(this.settings.view) + 1) % VIEW_IDS.length];
    this.setting('view', view);
    this.ui.settings({ view }); this.ui.view(VIEWS[view].name);
  }

  resume() {
    if (!this.paused) return;
    if (this.survey) { this.survey.closing = true; this.input.setOrbit(false); return; } // the clock waits until the camera is home
    this.paused = false; this.input.active = this.state === 'play' || this.state === 'ready';
    this.audio.pause(false);
    this.last = performance.now();
    if (this.state === 'intro') { this.ready(); return; }
    if (this.state === 'ready') this.ui.show('ready', { map: this.map });
  }

  /** Keys and taps on the picture itself. Returns true when used up, so the interface does not act on it too. */
  anyKey(e) {
    this.audio.unlock();
    if (this.paused) return false;
    const early = this.t < 0.4; // still tapping from the screen before: used up, but not acted on
    if (this.state === 'intro' && e.type === 'pointerdown') { if (!early) this.ready(); return true; }
    if (this.state === 'scene' && e.type === 'keydown' && e.target?.closest?.('button')) return false; // Skip, reached with Tab
    if (this.state === 'scene' && (e.type === 'pointerdown' || ['Space', 'Enter', 'ArrowRight', 'ok'].includes(e.code))) { if (!early) this.director.advance(); return true; }
    return false;
  }

  /** Everything the interface can ask for. */
  on(action, p) {
    if (action === 'film') return this.#film(p);
    if (action !== 'sound') this.audio.unlock(); // a sound may be asked for by a mouse that only passes, which opens nothing
    if (!MOVES.has(action)) return this.#act(action, p);
    if (this.moving) return undefined;
    const job = this.#act(action, p);
    if (job?.then) { this.moving = true; const free = () => { this.moving = false; }; job.then(free, free); }
    return job;
  }

  #act(action, p) {
    switch (action) {
      case 'start': return this.startTrack(p.track);
      case 'practice': this.practice = true; this.run = null; this.practiced = p.id; return this.enterStage(p.id);
      case 'open': return this.screenData(p.screen);
      case 'pause': return this.pause();
      case 'view': return this.nextView();
      case 'map': return this.openMap();
      case 'continue': return this.onContinue();
      case 'resume': return this.resume();
      case 'retry': return this.retry();
      case 'leave': return this.leaveRoost();
      case 'quit': return this.quit();
      case 'skip': if (this.state === 'intro') return this.ready(); this.director.stop(); return undefined;
      case 'next': return this.confirm();
      case 'confirm': if (p.screen === 'title') { this.enter('menu'); return undefined; } return this.confirm();
      case 'replayStory': return this.replayStory(p.id);
      case 'watch': return this.playFilm();
      case 'species': return undefined; // arrives as a setting too
      case 'setting': return this.setting(p.key, p.value);
      case 'sound': return this.audio.ui(p.name);
      default: console.warn('Unknown action', action);
    }
    return undefined;
  }

  retry() {
    if (this.paused) {
      // Starting again costs a float in a run, and nothing in practice.
      this.paused = false; this.audio.pause(false);
      if (this.practice || !this.run || this.roost) return this.ready();
      this.run.lives--; this.persist();
      return this.afterLoss();
    }
    if (this.state === 'fall' || this.state === 'timeout') { this.t = Math.max(this.t, 1.5); return undefined; }
    if (this.state === 'clear' && this.practice) { this.audio.music(this.world.id); this.setWake(0); return this.ready(); }
    return undefined;
  }

  /** Enough feathers, or enough of it. */
  leaveRoost() {
    if (!this.roost || !this.paused) return;
    this.paused = false; this.audio.pause(false); this.ui.show('hud');
    this.endRoost('left');
  }

  async quit() {
    const practice = this.practice;
    if (this.roost && this.state === 'play') { const n = this.stageFeathers ?? 0; this.#visited(n); if (this.run) this.#pocket(n, n * 100); }
    this.paused = false; this.audio.pause(false);
    this.persist(); this.run = null; this.director.stop();
    return practice ? this.toPractice() : this.toMenu();
  }

  progress() {
    return Object.fromEntries(Object.keys(TRACKS).map((t) => [t, { cleared: STAGES[t].filter((s) => this.save.cleared[s.id]).length, count: STAGES[t].length, best: this.save.tracks[t]?.score ?? 0, done: !!this.save.tracks[t]?.done }]));
  }

  confirm() {
    if ((this.state === 'trackclear' || this.state === 'credits') && this.t < 1.2) return undefined; // a tap meant for the caption before
    if (this.state === 'clear') return this.next();
    if (this.state === 'trackclear') {
      if (this.finished === 'expert') { this.finished = null; this.enter('credits'); this.ui.show('credits', {}); this.audio.music('credits'); return undefined; }
      return this.toMenu();
    }
    if (this.state === 'credits') return this.toMenu();
    if (this.state === 'intro') return this.ready();
    return undefined;
  }

  onContinue() {
    if (this.state === 'gameover' && this.run) {
      this.audio.music(this.world.id);
      return this.ready();
    }
    const r = this.save.run;
    if (!r) return undefined;
    this.run = { ...r, todo: [...(r.todo ?? [])], times: { ...r.times }, carried: [...(r.carried ?? [])], lives: Math.max(1, r.lives) }; this.practice = false;
    return this.goOn();
  }

  async replayStory(id) { this.run = null; this.practiced = id; await this.playScene(id); await this.toPractice(); }

  setting(key, value) {
    this.settings[key] = value; writeSave(this.save); this.applySettings();
    if (key === 'species') this.birdBall.setSpecies(value);
    if (key === 'quality') {
      this.quality = value === 'auto' ? guessQuality(this.pipeline.renderer) : value;
      this.pipeline.setQuality(this.quality); this.materials.setQuality(this.quality); this.resize(); // world and stage follow at the next load
    }
  }

  // ---------------------------------------------------------------- what the director may touch

  lens(fov, blur, focus) { if (Math.abs(this.camera.fov - fov) > 1e-3) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); } this.blur = blur * 0.035; this.focus = focus; }
  lean(x, z) { this.leanX = x; this.leanZ = z; }
  setWake(k) { this.wakeTo = k; }
  /** said: {line, by, cue}, see src/story/speech.js. */
  caption(said, title) { this.ui.show('cutscene', { line: said.line, by: said.by, title: !!title, skippable: true }); }
  resetSet(kind) { if (kind !== 'fly') this.restart(); this.hold = null; if (kind === 'fly') this.birdState.mode = 'fly'; if (kind === 'title') this.birdBall.root.visible = false; else this.birdBall.root.visible = true; }
  ringBell() { const g = this.stage.goals[0]; this.view.onEvent({ type: 'goal', goal: g, x: 0, y: 1, z: g.def.pos[2], speed: 6 }); this.audio.event('greatbell'); }
  shatter() { this.birdBall.shatter(); this.audio.event('shatter'); this.birdState.mode = 'fly'; this.freeBall = true; }
  flight(k) {
    this.freeBall = true;
    const e = k * k * (3 - 2 * k), p = this.ball;
    const x = p.x, y = p.y, z = p.z;
    p.set(Math.sin(k * 5.2) * (4 + 10 * k), 0.9 + 16 * e, -46 * e - 2 * k);
    const dt = Math.max(1e-3, this.dt);
    this.vel.set((p.x - x) / dt, (p.y - y) / dt, (p.z - z) / dt).clampLength(0, 14);
  }

  // ---------------------------------------------------------------- loop

  #loop() {
    let smooth = 1 / 60;
    const tick = (now) => {
      requestAnimationFrame(tick);
      const raw = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
      this.last = now;
      if (this.hidden) return;
      // Frame times jitter by a few ms even when the screen does not: smooth them for even motion.
      smooth = Math.abs(raw - smooth) > 0.02 ? raw : damp(smooth, raw, 12, 1 / 60);
      this.frame(Math.min(smooth, 1 / 20));
    };
    requestAnimationFrame(tick);
  }

  frame(real) {
    this.input.update();
    const vk = Math.min(1, this.veilRate * real);
    this.veil += MathUtils.clamp(this.veilTo - this.veil, -vk, vk);
    const dt = this.paused ? 0 : real * this.timeScale;
    this.dt = dt; this.t += this.paused ? 0 : real; this.clock += dt;
    if (this.state === 'film') return;
    if (!this.world || !this.view || this.state === 'loading') { this.pipeline.params.fade = 1; if (this.world && this.view) this.pipeline.render(this.scene, this.camera, real); return; }
    this.#update(dt, real);
    if (this.survey) this.#surveying(real);
    this.#present(dt, real);
  }

  #update(dt, real) {
    const s = this.sim.s;
    switch (this.state) {
      case 'title': case 'menu': case 'trackclear': case 'credits': case 'gameover': this.#idleCamera(dt); break;
      case 'scene': this.#stepSim(dt, this.leanX, this.leanZ); this.#pose(); this.director.update(real); break;
      case 'intro':
        flyby(this.camera, this.stage, Math.min(1, this.t / this.introDur), this.chase.baseFov, this.chase.view);
        if (this.t > this.introDur + 0.2) this.ready();
        break;
      case 'ready':
        this.stageFeathers = 0;
        this.chase.follow(dt, this.ballWorld, this.vel, true, this.sim, this.toStage, true);
        if (this.t > 1.25) {
          this.enter('play');
          if (this.roost && this.run?.todo[0] === this.stageId) { this.run.todo.shift(); this.persist(); } // one visit each: reloading the page does not buy another
          this.birdState.mode = 'play'; this.ui.show('go', {}); this.audio.event('go');
        }
        break;
      case 'play': {
        if (dt <= 0) break;
        if (this.bot) this.#botSteps(dt);
        else {
          const y = this.chase.yaw, f = this.input.y, r = this.input.x;
          this.#stepSim(dt, -Math.sin(y) * f + Math.cos(y) * r, -Math.cos(y) * f - Math.sin(y) * r);
        }
        this.#events();
        this.#pose();
        this.chase.follow(dt, this.ballWorld, this.vel, this.sim.ground.on, this.sim, this.toStage, this.settings.reducedMotion);
        if (s[S.status] === FELL && this.state === 'play') this.lose('fall');
        else if (s[S.status] === TIMEOUT && this.state === 'play') { this.lose('timeout'); if (!this.roost) this.ui.show('timeout', { lives: this.lostLives }); }
        break;
      }
      case 'goal': case 'clear':
        if (this.roost && this.leaving === 'fall') { this.#stepSim(dt, 0, 0); this.sim.events.length = 0; this.#pose(); this.chase.circle(dt, this.ballWorld, 3); break; }
        this.#rise(dt);
        if (this.state === 'goal' && this.t > 2.1) { const t = this.t; this.state = 'clear'; this.t = t; this.ui.show('clear', this.clearData); }
        if (this.t > 2.4) this.wakeTo = 0.12;
        break;
      case 'leave': // out of a roost: over the edge and back to where it began, or picked up where it is
        if (this.leaving === 'fall') {
          this.#stepSim(dt, 0, 0); this.sim.events.length = 0; this.#pose();
          this.chase.watch(dt, this.ballWorld);
          if (this.t > 1.1) this.veilTo = 1, this.veilRate = 5;
          if (this.t > 1.35) { this.restart(); this.chase.snap(this.ballWorld, this.stage.start.yaw * Math.PI / 180); this.veilTo = 0; this.veilRate = 4; this.#told(); }
          break;
        }
        this.#rise(dt);
        if (this.t > 1.5) this.#told();
        break;
      case 'fall': case 'timeout':
        this.#stepSim(dt, 0, 0); this.sim.events.length = 0; this.#pose();
        this.chase.watch(dt, this.ballWorld);
        if (this.state === 'fall' && !this.told && this.t > 0.5) { this.told = true; this.ui.show('fell', { lives: this.lostLives }); }
        if (this.t > 1.5) this.veilTo = 1, this.veilRate = 5;
        if (this.t > 1.75) { this.told = false; this.veilTo = 0; this.veilRate = 4; this.afterLoss(); }
        break;
      default:
    }
    const spd = this.sim.ground.on ? this.sim.ground.speed : 0;
    this.audio.update(real, {
      speed: this.paused ? 0 : Math.hypot(s[S.vx], s[S.vy], s[S.vz]), rolling: ['play', 'goal', 'scene'].includes(this.state) ? spd : 0,
      grounded: this.sim.ground.on, mat: this.sim.ground.mat, air: s[S.air], pull: Math.hypot(s[S.tx], s[S.tz]), wake: this.wake,
      urgency: this.state === 'play' ? MathUtils.clamp(1 - (this.stage.time - s[S.t]) / 15, 0, 1) : 0, timeLeft: this.state === 'play' ? this.stage.time - s[S.t] : null,
    });
    if (this.state === 'play' || this.state === 'ready') this.ui.hud(this.hudData());
  }

  /** The wind that was just woken slows the ball, carries it if the road ends, and picks it up. */
  #rise(dt) {
    const s = this.sim.s;
    this.timeScale = this.settings.reducedMotion ? 1 : this.t < 0.35 ? 0.35 : MathUtils.lerp(0.35, 1, MathUtils.clamp((this.t - 0.35) / 0.5, 0, 1));
    this.#stepSim(dt, 0, 0); this.sim.events.length = 0;
    const k = Math.exp(-3 * dt); s[S.vx] *= k; s[S.vz] *= k; if (!this.sim.ground.on && s[S.vy] < 0) s[S.vy] *= Math.exp(-40 * dt);
    if (this.t > 0.9) this.lift += dt * Math.min(2.4, (this.t - 0.9) * 1.6);
    this.#pose();
    this.chase.circle(dt, this.ballWorld, Math.min(this.t, 6));
  }

  /** The reckoning of a roost. */
  #told() { const t = this.t; this.state = 'clear'; this.t = t; this.timeScale = 1; this.birdState.mode = this.leaving === 'fall' ? 'idle' : 'goal'; this.ui.show('roost', this.clearData); }

  #stepSim(dt, x, z) {
    if (dt <= 0 || this.freeBall) return;
    const n = Math.max(1, Math.round(dt / DT)), h = dt / n;
    for (let i = 0; i < n; i++) this.sim.step(x, z, h);
  }

  /** Plays back a recorded run with exact steps, for tests and the attract mode. */
  autoplay(run) { this.bot = run; this.acc = 0; this.stepCount = 0; }
  #botSteps(dt) {
    const per = Math.round(this.bot.hold / DT);
    this.acc += dt * (this.bot.speed ?? 1);
    while (this.acc >= DT) {
      this.acc -= DT;
      const i = this.stepCount++, a = this.bot.inputs[Math.min(this.bot.inputs.length - 1, Math.floor(i / per))];
      // Browsers and Node round differently in the last digit, and a knife-edge run magnifies that. Pull it back while it is tiny.
      const want = i % per === 0 ? this.bot.states?.[i / per] : null;
      if (want) { this.drift = Math.max(this.drift ?? 0, Math.hypot(want[S.x] - this.sim.s[S.x], want[S.y] - this.sim.s[S.y], want[S.z] - this.sim.s[S.z])); if (this.drift < 0.01) this.sim.load(want); }
      this.sim.step(a[0], a[1], DT);
    }
  }

  #events() {
    const E = this.sim.events;
    for (let i = 0; i < E.length && this.state === 'play'; i++) {
      const e = E[i];
      this.view.onEvent(e);
      let k = 1;
      if (e.type === 'impact') { k = Math.min(1, e.speed / 14); if (!this.settings.reducedMotion) this.chase.shake = Math.max(this.chase.shake, k * 1.2); this.input.rumble(k); }
      if (e.type === 'bumper') { this.chase.shake = Math.max(this.chase.shake, this.settings.reducedMotion ? 0 : 0.9); this.input.rumble(0.8, 140); }
      if (e.type === 'feather') { this.stageFeathers += e.worth; k = Math.min(1, e.worth / 10); }
      if (e.type === 'goal') { e.stage = this.stageId; e.gale = e.goal.type === 'gale'; }
      this.audio.event(e, k);
      if (e.type === 'goal') this.goal(e);
      else if (e.type === 'feather' && this.roost && this.stageFeathers >= (this.hd?.feathersTotal ?? Infinity)) this.endRoost('all');
    }
    E.length = 0;
  }

  /** Works out the lean and puts the ball and the course where they belong. */
  #pose() {
    const s = this.sim.s, m = Math.hypot(s[S.tx], s[S.tz]);
    if (!this.freeBall) { this.ball.set(s[S.x], s[S.y] + this.lift, s[S.z]); this.vel.set(s[S.vx], s[S.vy], s[S.vz]); }
    const a = m * TUNE.maxTilt;
    if (m > 1e-6) this.gDir.set(Math.sin(a) * s[S.tx] / m, -Math.cos(a), Math.sin(a) * s[S.tz] / m); else this.gDir.copy(DOWN);
    this.up.copy(this.gDir).negate();
    this.#tilt(1);
    this.ballWorld.copy(this.ball);
    this.birdBall.root.position.copy(this.ball);
  }

  /** Leans the picture of the course about the ball by k (0..1) of what the ball feels. */
  #tilt(k) {
    this.tiltQ.setFromUnitVectors(this.gDir, DOWN); k *= this.settings.cameraTilt;
    if (k < 1) this.tiltQ.slerp(IDENT, 1 - k);
    this.tiltRoot.quaternion.copy(this.tiltQ);
    this.tiltRoot.position.copy(this.ball).applyQuaternion(this.tiltQ).negate().add(this.ball);
    this.tiltRoot.updateMatrixWorld(true);
    this.toStage.copy(this.tiltRoot.matrixWorld).invert();
  }

  #idleCamera(dt) {
    if (this.stage.def.id.startsWith('set-')) titleShot(this, this.clock, this.camera.aspect < 1);
    else this.chase.circle(dt, this.ballWorld, 3);
  }

  #present(dt, real) {
    const st = this.birdState, s = this.sim.s, P = this.pipeline.params, G = this.world.grade ?? {};
    st.q.copy(this.sim.q); st.grounded = this.sim.ground.on || (s[S.air] < 0.06); st.air = s[S.air];
    st.speed = this.vel.length();
    if (this.sim.ground.on) st.groundNormal.set(this.sim.ground.nx, this.sim.ground.ny, this.sim.ground.nz); else st.groundNormal.copy(this.up);
    const flat = Math.hypot(this.vel.x, this.vel.z);
    if (flat > 0.5) st.facing = Math.atan2(-this.vel.x, -this.vel.z);
    this.wake = damp(this.wake, this.wakeTo, 1.6, real);
    this.world.wake?.(this.wake);
    this.camLocal.copy(this.camera.position).applyMatrix4(this.toStage);
    this.view.update(this.sim, s[S.t], dt, this.camLocal);
    this.birdBall.update(dt, st);
    this.camera.updateMatrixWorld();
    this.world.update(dt, this.clock, this.camera, this.ballWorld);
    const playing = !['title', 'menu', 'scene', 'trackclear', 'credits'].includes(this.state);
    P.exposure = G.exposure ?? 1; P.contrast = G.contrast ?? 1; P.saturation = G.saturation ?? 1; if (G.tint) P.tint = G.tint; if (G.bloom !== undefined) P.bloom = G.bloom; if (G.vignette !== undefined) P.vignette = G.vignette;
    P.aperture = playing ? 0 : this.blur; P.focus = this.focus;
    P.fade = Math.max(this.veil, this.fade);
    P.sunVisible = sunToScreen(this.sunDir.copy(this.world.sun.position).sub(this.world.sun.target.position).normalize(), this.camera, P.sunUv) * 0.35 * (1 - MathUtils.smoothstep(Math.max(Math.abs(P.sunUv[0] - 0.5), Math.abs(P.sunUv[1] - 0.5)), 0.5, 0.75)); // off the picture the shafts have nothing to start from
    this.pipeline.render(this.scene, this.camera, real);
  }
}

const IDENT = new Quaternion();
const frame = () => new Promise((r) => requestAnimationFrame(r));

function guessQuality(renderer) {
  const gl = renderer.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  if (/swiftshader|llvmpipe|basic render/i.test(name)) return 'low';
  if (matchMedia('(pointer: coarse)').matches) return /apple (gpu|m\d)|adreno.*(7[3-9]\d|8\d\d)/i.test(name) ? 'medium' : 'low';
  if (/rtx|radeon rx [6-9]\d{3}|apple m\d (pro|max|ultra)|arc.*[ab]\d{3}/i.test(name)) return 'high';
  if (/intel|uhd|iris|vega|mali|adreno/i.test(name)) return 'low';
  return 'medium';
}
