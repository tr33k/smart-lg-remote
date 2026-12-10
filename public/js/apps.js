// Apps card on Home: a scrolling row of the TV's own icons, with search. The app that is open on the TV right now is pinned first
// and drops out as soon as it is closed (the TV reports the foreground app).
import { $, el, toast } from './dom.js';
import { backend } from './backend.js';
import { act, store } from './store.js';

let loading = false;

function tile(a) {
  const initial = () => el('div', { className: 'ico', textContent: (a.title[0] || '?').toUpperCase() });
  let ico = initial();
  if (a.icon) {
    const img = el('img', { className: 'ico', loading: 'lazy', alt: '' });
    img.onerror = () => img.replaceWith(initial());
    backend.icon(a.icon).then((src) => { if (src) img.src = src; else img.onerror(); });
    ico = img;
  }
  const b = el('button', { title: a.title, ariaLabel: a.title }, ico, el('span', { className: 't', textContent: a.title }));
  b.onclick = () => {
    act('launch_app', { id: a.id }).then(() => toast(a.title)).catch(() => {});
  };
  return b;
}

export function renderApps() {
  const q = $('#filter').value.trim().toLowerCase();
  const box = $('#apps'); box.textContent = '';
  for (const a of store.apps.filter((x) => !q || x.title.toLowerCase().includes(q))) box.append(tile(a));
  const rec = $('#recent'); rec.textContent = '';
  const open = q || store.state.status !== 'connected' ? null : store.apps.find((x) => x.id === store.state.app);
  rec.hidden = !open;
  if (open) rec.append(tile(open));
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
