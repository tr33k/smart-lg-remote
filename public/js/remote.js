// Remote tab: tile buttons with press-and-hold repeat, power, and live typing into the TV keyboard.
import { $, $$, haptic, toast } from './dom.js';
import { backend } from './backend.js';
import { act, store } from './store.js';
import { openSheet, closeSheets } from './nav.js';
import { diffEdit } from './typing.js';

/** Repeats `fire` while the element is held: immediately, then after 380 ms every 160 ms. One request in flight at a time. */
export function holdRepeat(elem, fire, onDown, onUp) {
  let delay, rep, busy = false;
  const run = async () => {
    if (busy) return; busy = true;
    try { await fire(); } catch { stop(); }
    busy = false;
  };
  const stop = () => { clearTimeout(delay); clearInterval(rep); onUp?.(); };
  elem.addEventListener('pointerdown', (e) => { e.preventDefault(); haptic(); onDown?.(); void run(); delay = setTimeout(() => (rep = setInterval(run, 160)), 380); });
  for (const t of ['pointerup', 'pointercancel', 'pointerleave']) elem.addEventListener(t, stop);
  elem.addEventListener('contextmenu', (e) => e.preventDefault());
}

function initButtons() {
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || b.hasAttribute('data-hold')) return;
    if (b.dataset.key) { haptic(); act('press_button', { button: b.dataset.key }).catch(() => {}); }
    else if (b.dataset.act === 'set_mute') { haptic(); act('set_mute', { mute: !store.state.muted }).catch(() => {}); }
    else if (b.dataset.act) { haptic(); act(b.dataset.act, b.dataset.arg ? JSON.parse(b.dataset.arg) : {}).catch(() => {}); }
  });
  for (const b of $$('[data-hold]')) {
    holdRepeat(b, () => (b.dataset.key ? act('press_button', { button: b.dataset.key }) : act(b.dataset.act, JSON.parse(b.dataset.arg || '{}'))));
  }
  for (const p of $$('.js-power')) p.onclick = async () => {
    try {
      if (store.state.status === 'connected') { // ask in the app's own sheet: this turns the TV off
        $('#confirmtitle').textContent = `Turn off ${$('.js-name').textContent}?`;
        openSheet('sheet-confirm');
      } else { await act('power_on'); toast('Wake signal sent'); }
    } catch { /* toast already shown */ }
  };
  $('#confirmoff').onclick = () => { closeSheets(); act('power_off').catch(() => {}); };
}

// Every keystroke goes straight to the TV; Enter submits it (or acts as OK if nothing was typed).
function initTyping() {
  const input = $('#text');
  let prev = '';
  let queue = Promise.resolve(); // keeps keystrokes in order over a slow link
  const send = (name, args) => (queue = queue.then(() => act(name, args)).catch(() => {}));
  input.addEventListener('input', () => {
    const { del, add } = diffEdit(prev, input.value);
    prev = input.value;
    if (del) void send('delete_text', { count: del });
    if (add) void send('send_text', { text: add, submit: false });
  });
  input.addEventListener('keydown', (e) => { if (e.key === 'Backspace' && !input.value) void send('delete_text', { count: 1 }); });
  $('#type').onsubmit = (e) => {
    e.preventDefault();
    void (prev ? send('submit_text', {}) : send('press_button', { button: 'ENTER' }));
    input.value = prev = '';
  };
  $('#del').onclick = () => {
    if (input.value) { input.value = input.value.slice(0, -1); input.dispatchEvent(new Event('input')); }
    else void send('delete_text', { count: 1 });
    input.focus();
  };
}

export function initRemote() { initButtons(); initTyping(); }
