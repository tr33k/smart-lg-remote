// Touchpad tab. Cursor mode drives the TV's pointer (velocity acceleration, sub-pixel remainders, jitter filter, tap, two-finger scroll).
// Swipe mode turns slides into arrow keys and taps into OK, for TVs where the pointer is awkward.
import { $, haptic } from './dom.js';
import { backend } from './backend.js';
import { act, store } from './store.js';

let mode = localStorage.getItem('padmode') || 'cursor';

export function initTouchpad() {
  const pad = $('#pad');
  const send = (o) => backend.pointer(o);
  const dot = document.createElement('i'); dot.className = 'padfx dot'; pad.append(dot);
  const ptrs = new Map(); // pointerId -> {x, y, t}
  let moved = 0, t0 = 0, maxPtrs = 0, rx = 0, ry = 0, sx = 0, sy = 0, ax = 0, ay = 0;
  const accel = (v) => 0.45 + 1.15 * Math.min(v, 2.6) + 0.25 * Math.max(0, v - 2.6); // v in px/ms: slow = precise, flick = fast

  const setMode = (m) => {
    mode = m; localStorage.setItem('padmode', m);
    $('#mode-cursor').classList.toggle('on', m === 'cursor'); $('#mode-swipe').classList.toggle('on', m === 'swipe');
    $('#speedrow').hidden = m !== 'cursor';
    $('#scrollstrip').hidden = m !== 'cursor';
    $('#padhint').textContent = m === 'cursor' ? 'Slide to move the pointer\nTap to click\nTwo fingers to scroll' : 'Swipe to move the highlight\nTap for OK';
  };
  $('#mode-cursor').onclick = () => setMode('cursor');
  $('#mode-swipe').onclick = () => setMode('swipe');
  setMode(mode);

  const fx = (e, cls) => {
    const r = pad.getBoundingClientRect(); const s = document.createElement('i'); s.className = `padfx ${cls}`;
    s.style.left = `${e.clientX - r.left}px`; s.style.top = `${e.clientY - r.top}px`; pad.append(s); setTimeout(() => s.remove(), 450);
  };
  const place = (e) => { const r = pad.getBoundingClientRect(); dot.style.transform = `translate(${e.clientX - r.left}px,${e.clientY - r.top}px) translate(-50%,-50%)`; };
  const key = (button) => { haptic(6); act('press_button', { button }).catch(() => {}); };

  pad.addEventListener('pointerdown', (e) => {
    try { pad.setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
    e.preventDefault();
    if (!ptrs.size) { moved = 0; t0 = e.timeStamp; maxPtrs = 0; rx = ry = sx = sy = ax = ay = 0; }
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, t: e.timeStamp });
    maxPtrs = Math.max(maxPtrs, ptrs.size);
    pad.classList.add('touch'); dot.style.opacity = 1; place(e);
  });
  pad.addEventListener('pointermove', (e) => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    e.preventDefault(); place(e);
    const evs = e.getCoalescedEvents?.(); // can be empty or missing: fall back to the event itself
    for (const ev of (evs?.length ? evs : [e])) {
      const dx = ev.clientX - p.x, dy = ev.clientY - p.y, dt = Math.max(ev.timeStamp - p.t, 1);
      p.x = ev.clientX; p.y = ev.clientY; p.t = ev.timeStamp;
      moved += Math.abs(dx) + Math.abs(dy);
      if (!dx && !dy) continue;
      if (mode === 'swipe') {                       // every 44 px of travel is one arrow press
        ax += dx; ay += dy;
        if (Math.abs(ax) >= 44 && Math.abs(ax) > Math.abs(ay)) { key(ax > 0 ? 'RIGHT' : 'LEFT'); ax = ay = 0; }
        else if (Math.abs(ay) >= 44 && Math.abs(ay) >= Math.abs(ax)) { key(ay > 0 ? 'DOWN' : 'UP'); ax = ay = 0; }
        continue;
      }
      if (ptrs.size >= 2) {                         // two fingers: scroll (each finger contributes half)
        sx += dx / ptrs.size * 1.4; sy += dy / ptrs.size * 1.4;
        const ix = Math.trunc(sx), iy = Math.trunc(sy);
        if (ix || iy) { sx -= ix; sy -= iy; send({ t: 'scroll', dx: ix, dy: iy }); }
        continue;
      }
      if (moved < 3) continue;                      // ignore finger-settle jitter at the start
      const g = store.padSpeed * accel(Math.hypot(dx, dy) / dt);
      rx += dx * g; ry += dy * g;
      const ix = Math.trunc(rx), iy = Math.trunc(ry);
      if (ix || iy) { rx -= ix; ry -= iy; send({ t: 'move', dx: ix, dy: iy }); }
    }
  });
  const up = (e) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId);
    if (ptrs.size) return;
    pad.classList.remove('touch'); dot.style.opacity = 0;
    if (e.type === 'pointerup' && maxPtrs === 1 && moved < 8 && e.timeStamp - t0 < 280) {
      haptic(); fx(e, 'ripple');
      mode === 'swipe' ? act('press_button', { button: 'ENTER' }).catch(() => {}) : send({ t: 'click' });
    }
  };
  pad.addEventListener('pointerup', up); pad.addEventListener('pointercancel', up);
  pad.addEventListener('contextmenu', (e) => e.preventDefault());

  // scroll strip: one thumb scrolls, without needing the two-finger gesture
  const strip = $('#scrollstrip');
  let finger = null, rest = 0;
  strip.addEventListener('pointerdown', (e) => {
    e.preventDefault(); haptic();
    try { strip.setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
    finger = { id: e.pointerId, y: e.clientY }; rest = 0; strip.classList.add('touch');
  });
  strip.addEventListener('pointermove', (e) => {
    if (!finger || e.pointerId !== finger.id) return;
    rest += (e.clientY - finger.y) * 1.4; finger.y = e.clientY;
    const dy = Math.trunc(rest);
    if (dy) { rest -= dy; send({ t: 'scroll', dx: 0, dy }); }
  });
  const lift = () => { finger = null; strip.classList.remove('touch'); };
  strip.addEventListener('pointerup', lift); strip.addEventListener('pointercancel', lift);

  $('#padspeed').value = store.padSpeed; $('#padspeedval').textContent = store.padSpeed.toFixed(1);
  $('#padspeed').oninput = (e) => { store.padSpeed = Number(e.target.value); localStorage.setItem('padspeed2', store.padSpeed); $('#padspeedval').textContent = store.padSpeed.toFixed(1); };
}
