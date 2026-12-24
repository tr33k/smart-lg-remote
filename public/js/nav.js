// Screen stack + bottom sheets, wired to the browser history so the Android back button does the right thing:
// it closes an open sheet first, then goes back one screen.
import { $, $$ } from './dom.js';

const stack = ['home'];
const enter = {};       // screen name -> function called whenever the screen is shown
let sheetOpen = false;
let skip = 0;           // popstate events caused by our own history.back() calls

const top = () => stack[stack.length - 1];

function render() {
  const name = top();
  for (const s of $$('.screen')) s.hidden = s.id !== `scr-${name}`;
  enter[name]?.();
}

export const onEnter = (name, fn) => { enter[name] = fn; };
export const current = top;

/** Open a screen on top of the current one. */
export function go(name) {
  if (top() === name) return;
  stack.push(name);
  history.pushState({ screen: name }, '');
  render();
}

/** Make `name` the only screen (after first-run setup, or when connecting to a TV). */
export function reset(name) {
  const extra = stack.length - 1;
  stack.length = 0; stack.push(name);
  if (extra > 0) { skip++; history.go(-extra); }
  render();
}

export function back() {
  if (sheetOpen) return closeSheets();
  if (stack.length > 1) history.back();
}

function hideSheets() {
  $('#scrim').hidden = true;
  for (const s of $$('.sheet')) s.hidden = true;
  document.activeElement?.blur?.();
}

export function openSheet(id, onOpen) {
  hideSheets();
  $('#scrim').hidden = false; $(`#${id}`).hidden = false;
  if (!sheetOpen) { sheetOpen = true; history.pushState({ sheet: 1 }, ''); }
  onOpen?.();
}

export function closeSheets() {
  hideSheets();
  if (sheetOpen) { sheetOpen = false; skip++; history.back(); }
}

window.addEventListener('popstate', () => {
  if (skip > 0) { skip--; return; }
  if (sheetOpen) { sheetOpen = false; hideSheets(); return; }
  if (stack.length > 1) { stack.pop(); render(); }
});

// Drag a sheet's title bar down to close it.
function initSheetDrag() {
  for (const sheet of $$('.sheet')) {
    const grip = sheet.querySelector('header');
    if (!grip) continue;
    let from = null;
    grip.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      from = e.clientY; sheet.style.transition = 'none';
      try { grip.setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
    });
    grip.addEventListener('pointermove', (e) => { if (from != null) sheet.style.transform = `translateY(${Math.max(0, e.clientY - from)}px)`; });
    const release = (e) => {
      if (from == null) return;
      const far = e.clientY - from > 80;
      from = null; sheet.style.transition = sheet.style.transform = '';
      if (far) closeSheets();
    };
    grip.addEventListener('pointerup', release); grip.addEventListener('pointercancel', release);
  }
}

/** Wires every [data-go] and [data-back] element in the page. */
export function initNav() {
  initSheetDrag();
  document.addEventListener('click', (e) => {
    const g = e.target.closest('[data-go]');
    if (g) return go(g.dataset.go);
    if (e.target.closest('[data-back]')) back();
  });
}

export const boot = (name) => { stack.length = 0; stack.push(name); render(); };

// Native Android back button (see MainActivity): handle it here, tell the app whether we did.
window.__tvBack = () => {
  if (sheetOpen) { closeSheets(); return true; }
  if (stack.length > 1) { history.back(); return true; }
  return false;
};
