// Apps card on Home: a scrolling row of the TV's own icons, with search and recently used apps.
import { $, el, toast } from './dom.js';
import { backend } from './backend.js';
import { act, store } from './store.js';

let loading = false;
const recentIds = () => { try { return JSON.parse(localStorage.getItem('recentapps') || '[]'); } catch { return []; } };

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
    act('launch_app', { id: a.id }).then(() => {
      toast(a.title);
      localStorage.setItem('recentapps', JSON.stringify([a.id, ...recentIds().filter((x) => x !== a.id)].slice(0, 8)));
    }).catch(() => {});
  };
  return b;
}

export function renderApps() {
  const q = $('#filter').value.trim().toLowerCase();
  const box = $('#apps'); box.textContent = '';
  for (const a of store.apps.filter((x) => !q || x.title.toLowerCase().includes(q))) box.append(tile(a));
  const rec = $('#recent'); rec.textContent = '';
  const recent = q ? [] : recentIds().map((id) => store.apps.find((x) => x.id === id)).filter(Boolean).slice(0, 6);
  rec.hidden = !recent.length;
  for (const a of recent) rec.append(tile(a));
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
