import { Game } from './game/game.js';

const canvas = document.getElementById('view'), ui = document.getElementById('ui');
const game = new Game(canvas, ui);
window.game = game; // handy in the console, and used by the test tools
game.boot().catch((e) => {
  console.error(e);
  const p = document.createElement('p');
  p.style.cssText = 'position:fixed;inset:auto 0 40%;margin:auto;max-width:34em;padding:0 1.5em;color:#dfe5e2;font:17px/1.5 Georgia,serif;text-align:center';
  p.textContent = 'The game could not start. It needs a browser with WebGL 2 and hardware graphics switched on. ' + (e?.message ?? '');
  document.body.append(p);
});
