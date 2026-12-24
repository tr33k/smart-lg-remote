// Apps card on Home: the TV's own icons in a grid with names, the first eight up front and the rest one tap away, with search.
import { $, $$, el, toast } from './dom.js';
import { backend } from './backend.js';
import { act, store } from './store.js';

const FIRST = 8; // two rows: the TV lists apps in the order of its own home launcher
let loading = false, showAll = false;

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

/** The app's icon from the TV, or its initial while that loads (or if there is none). */
export function appIcon(a) {
  const initial = () => el('div', { className: 'ico', textContent: (a.title[0] || '?').toUpperCase() });
  if (!a.icon) return initial();
  const img = el('img', { className: 'ico', loading: 'lazy', alt: '' });
  img.onerror = () => img.replaceWith(initial());
  img.onload = () => {
    const wide = Math.abs(img.naturalWidth / img.naturalHeight - 1) > 0.1; // not square: do not crop the logo
    if (wide) img.style.objectFit = 'contain';
    const bg = contrastBackdrop(img, wide);
    if (bg) img.style.background = bg;
  };
  void backend.icon(a.icon).then((src) => { if (src) img.src = src; else img.onerror(); });
  return img;
}

function tile(a) {
  const b = el('button', { type: 'button', title: a.title, ariaLabel: a.title }, appIcon(a), el('span', { className: 't', textContent: a.title }));
  b.dataset.app = a.id;
  b.onclick = () => { act('launch_app', { id: a.id }).then(() => toast(`Opening ${a.title}`)).catch(() => {}); };
  return b;
}

/** Rings the app that is open on the TV. */
export function markOpenApp() {
  const open = store.state.status === 'connected' ? store.state.app : null;
  for (const b of $$('#apps button')) b.classList.toggle('open', b.dataset.app === open);
}

export function renderApps() {
  const q = $('#filter').value.trim().toLowerCase();
  const matches = store.apps.filter((x) => !q || x.title.toLowerCase().includes(q));
  const shown = q || showAll ? matches : matches.slice(0, FIRST);
  $('#apps').replaceChildren(...shown.map(tile));
  const more = $('#appsmore');
  more.hidden = !!q || matches.length <= FIRST;
  more.textContent = showAll ? 'Show fewer' : `Show all ${matches.length} apps`;
  const note = $('#appsnote');
  note.hidden = shown.length > 0;
  note.textContent = q && store.apps.length ? 'No app by that name.' : store.state.status === 'connected' ? 'Loading apps…' : 'Connect to the TV to see its apps.';
  markOpenApp();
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
  $('#appsmore').onclick = () => { showAll = !showAll; renderApps(); };
}
