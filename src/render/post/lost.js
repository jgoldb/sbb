// What the player sees when the browser takes the graphics context away (driver reset, laptop switching cards, too many tabs).
// Everything baked on the GPU at load is gone then, so the page has to load again. Runs are saved after every stage.
const KEY = 'sbb-context-lost';
const recent = () => { try { const t = +sessionStorage.getItem(KEY) || 0; sessionStorage.setItem(KEY, Date.now()); return Date.now() - t < 60e3; } catch { return true; } };
let box = null;

export function showLost() {
  if (box || typeof document === 'undefined') return;
  box = document.createElement('div'); box.setAttribute('role', 'alertdialog'); box.setAttribute('aria-label', 'The picture was lost');
  box.style.cssText = 'position:fixed;inset:0;z-index:99999;display:grid;place-content:center;justify-items:center;gap:1.1rem;padding:2rem;text-align:center;background:#0c0e10;color:#e9e4d8;font:400 1.15rem/1.5 "Newsreader Variable",Georgia,serif';
  const h = document.createElement('p'), p = document.createElement('p'), b = document.createElement('button');
  h.textContent = 'The picture was lost'; h.style.cssText = 'margin:0;font:600 2rem/1.2 "Besley Variable",Georgia,serif';
  p.textContent = 'The browser stopped the graphics. Your run is saved up to the last stage.'; p.style.cssText = 'margin:0;max-width:30rem';
  b.textContent = 'Load again'; b.style.cssText = 'font:inherit;color:#0c0e10;background:#e9e4d8;border:0;border-radius:2px;padding:.6rem 1.6rem;cursor:pointer';
  b.onclick = () => location.reload();
  box.append(h, p, b); document.body.append(box); b.focus();
}
/** The browser gave the context back: load again by itself, unless that already happened a moment ago. */
export function comeBack() { if (!recent()) location.reload(); }
