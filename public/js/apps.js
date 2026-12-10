// Apps card on Home: a scrolling row of the TV's own icons, with search. The app that is open on the TV right now is pinned first
// and drops out as soon as it is closed (the TV reports the foreground app).
import { $, el, toast } from './dom.js';
import { backend } from './backend.js';
import { act, store } from './store.js';

let loading = false;

// Some system apps ship white-on-transparent icons that vanish on a light tile (or dark-on-transparent ones on a dark tile).
// Measure the icon once and give it a backdrop that contrasts with it.
function contrastBackdrop(img, wide) {
  try {
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, 32, 32);
    const d = g.getImageData(0, 0, 32, 32).data;
    let clear = 0, lum = 0, solid = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 200) clear++;
      if (d[i + 3] > 40) { lum += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255; solid++; }
    }
    // wide logos are shown whole (object-fit: contain), so fill the bars with the logo's own background colour
    if (wide && d[3] > 200) return `rgb(${d[0]} ${d[1]} ${d[2]})`;
    if (clear / 1024 < 0.15 || !solid) return null; // opaque icons already carry their own background
    return lum / solid > 0.6 ? '#3a3e46' : '#eceef4';
  } catch { return null; }
}

function tile(a, closable = false) {
  const initial = () => el('div', { className: 'ico', textContent: (a.title[0] || '?').toUpperCase() });
  let ico = initial();
  if (a.icon) {
    const img = el('img', { className: 'ico', loading: 'lazy', alt: '' });
    img.onerror = () => img.replaceWith(initial());
    img.onload = () => {
      const wide = Math.abs(img.naturalWidth / img.naturalHeight - 1) > 0.1; // not square: do not crop the logo
      if (wide) img.style.objectFit = 'contain';
      const bg = contrastBackdrop(img, wide);
      if (bg) { img.style.background = bg; b.style.background = bg; }
    };
    void backend.icon(a.icon).then((src) => { if (src) img.src = src; else img.onerror(); });
    ico = img;
  }
  const b = el('button', { title: a.title, ariaLabel: a.title }, ico, el('span', { className: 't', textContent: a.title }));
  b.onclick = () => {
    act('launch_app', { id: a.id }).then(() => toast(a.title)).catch(() => {});
  };
  if (closable) { // the app that is open on the TV: a small X in its corner closes it
    const x = el('span', { className: 'x', role: 'button', title: `Close ${a.title}`, ariaLabel: `Close ${a.title}` });
    x.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" fill="none"/></svg>';
    x.onclick = (e) => { e.stopPropagation(); act('close_app', { id: a.id }).then(() => toast(`Closed ${a.title}`)).catch(() => {}); };
    b.append(x);
  }
  return b;
}

export function renderApps() {
  const q = $('#filter').value.trim().toLowerCase();
  const box = $('#apps'); box.textContent = '';
  for (const a of store.apps.filter((x) => !q || x.title.toLowerCase().includes(q))) box.append(tile(a));
  const rec = $('#recent'); rec.textContent = '';
  const open = q || store.state.status !== 'connected' ? null : store.apps.find((x) => x.id === store.state.app);
  rec.hidden = !open;
  if (open) rec.append(tile(open, true));
}

export async function loadApps(quiet = false) {
  if (!store.apps.length && !loading) {
    loading = true;
    try { store.apps = (await backend.act('list_apps', {})).apps; }
    catch (e) { if (!quiet) toast(e.message, true); return; }
    finally { loading = false; }
  }
  renderApps();
}

export const appsNeedLoading = () => !store.apps.length && !loading;
export function initApps() {
  $('#filter').oninput = renderApps;
  $('#searchtoggle').onclick = () => {
    const box = $('#filterbox');
    box.hidden = !box.hidden;
    if (box.hidden) { $('#filter').value = ''; renderApps(); } else $('#filter').focus();
  };
}
