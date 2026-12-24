// Volume: the slider on Home, the number shown on the Remote, the overlay that confirms a change on other screens,
// and the phone's own volume buttons (the Android app forwards them while connected).
import { $, $$, haptic } from './dom.js';
import { act, store } from './store.js';
import { current } from './nav.js';

let drag = null;                  // the slide in progress: { id, x, from, value, moved }
let hold = null;                  // after a slide, show the chosen level until the TV reports it (or a moment passes)
let seen = null;                  // [volume, muted] of the previous state, to notice changes
let queued = null, sending = 0;   // at most one set_volume every 120 ms while sliding; the last position always goes out
let hudTimer = 0, lastKey = 0;

const clamp = (v) => Math.max(0, Math.min(100, Math.round(v)));
const known = (s) => (s.status === 'connected' && Number.isFinite(s.volume) && s.volume >= 0 ? s.volume : null);

function paint(v) {
  for (const e of $$('.js-vol')) e.textContent = v ?? '–';
  const slider = $('#volslider');
  slider.style.setProperty('--p', `${v ?? 0}%`);
  if (v == null) slider.removeAttribute('aria-valuenow'); else slider.setAttribute('aria-valuenow', v);
}

function send(v) {
  queued = v;
  if (sending) return;
  const flush = () => {
    if (queued == null) { sending = 0; return; }
    const volume = queued; queued = null;
    act('set_volume', { volume }).catch(() => {});
    sending = setTimeout(flush, 120);
  };
  flush();
}

function showHud(v, muted) {
  const hud = $('#hud');
  hud.classList.toggle('muted', muted);
  hud.style.setProperty('--p', `${v}%`);
  hud.querySelector('b').textContent = muted ? 'Muted' : v;
  hud.hidden = false;
  clearTimeout(hudTimer); hudTimer = setTimeout(() => (hud.hidden = true), 1400);
}

/** Called for every new TV state. */
export function renderVolume(s) {
  const v = known(s), muted = !!s.muted;
  if (hold && (v === hold.value || v == null)) hold = null;
  if (!drag?.moved) paint(hold ? hold.value : v);
  if (v != null && seen && (seen[0] !== v || seen[1] !== muted) && !drag && !hold && current() !== 'home') showHud(v, muted);
  seen = v == null ? null : [v, muted];
}

// Sliding changes the level relative to where it is; a plain tap does nothing, so the TV never jumps to a loud level by accident.
function initSlider() {
  const slider = $('#volslider');
  slider.addEventListener('pointerdown', (e) => {
    const from = hold?.value ?? known(store.state);
    if (from != null) drag = { id: e.pointerId, x: e.clientX, from, value: from, moved: false };
  });
  slider.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    if (!drag.moved) {
      if (Math.abs(dx) < 8) return;
      drag.moved = true; slider.classList.add('drag');
      try { slider.setPointerCapture(drag.id); } catch { /* synthetic events */ }
    }
    const v = clamp(drag.from + (dx / slider.clientWidth) * 100);
    if (v === drag.value) return;
    if (Math.floor(v / 5) !== Math.floor(drag.value / 5)) haptic(4);
    drag.value = v; paint(v); send(v);
  });
  const end = () => {
    if (!drag) return;
    const { moved, value } = drag;
    drag = null; slider.classList.remove('drag');
    if (!moved) return;
    const mine = (hold = { value });
    setTimeout(() => { if (hold === mine) { hold = null; paint(known(store.state)); } }, 1500);
  };
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
  slider.addEventListener('keydown', (e) => {
    const direction = { ArrowRight: 'up', ArrowUp: 'up', ArrowLeft: 'down', ArrowDown: 'down' }[e.key];
    if (direction) { e.preventDefault(); act('volume_step', { direction }).catch(() => {}); }
  });
}

export function initVolume() {
  initSlider();
  // Android: the phone's volume buttons (see MainActivity). Holding one repeats quickly, so pace the requests.
  globalThis.__tvVolume = (direction) => {
    const now = Date.now();
    if (now - lastKey < 100 || (direction !== 'up' && direction !== 'down')) return;
    lastKey = now;
    act('volume_step', { direction }).catch(() => {});
  };
}
