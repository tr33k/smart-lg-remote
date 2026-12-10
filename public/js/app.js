// Entry point: boots the backend, wires screens and state rendering.
import { $, $$, toast } from './dom.js';
import { backend } from './backend.js';
import { store } from './store.js';
import { initNav, onEnter, boot, current } from './nav.js';
import { initRemote } from './remote.js';
import { initTouchpad } from './touchpad.js';
import { initApps, loadApps, renderApps, appsNeedLoading } from './apps.js';
import { initVoice, openVoice } from './voice.js';
import { initSettings, loadInfo, loadInputRow, markInputs, refreshDevices } from './settings.js';

const SUB = {
  connected: 'Connected',
  connecting: 'Connecting…',
  pairing: 'Accept the prompt on the TV',
  disconnected: 'Offline · tap power to wake',
};
let inputsLoaded = false;

let shownApp = null; // the foreground app the Apps row was last drawn for
function render() {
  const s = store.state;
  for (const e of $$('.js-sub')) { e.dataset.s = s.status; e.textContent = SUB[s.status] || SUB.disconnected; if (s.note && s.status !== 'connected') e.textContent += ` · ${s.note}`; }
  for (const e of $$('.js-mute')) e.classList.toggle('on', !!s.muted);
  $('#volnum').textContent = s.volume ?? '–';
  const b = $('#banner');
  b.hidden = !['pairing', 'disconnected'].includes(s.status) || backend.needsSetup;
  b.textContent = s.status === 'pairing' ? 'Look at the TV and choose Yes to allow this remote.' : 'The TV is offline or unreachable. Check Wi-Fi, or use power to wake it.';
  if (s.status === 'connected' && appsNeedLoading()) void loadApps(true);
  if (s.status === 'connected' && !inputsLoaded) { inputsLoaded = true; void loadInputRow(); }
  if (s.status !== 'connected') inputsLoaded = false;
  markInputs();
  const openApp = s.status === 'connected' ? s.app : null;
  if (openApp !== shownApp) { shownApp = openApp; renderApps(); }
  if (current() === 'devices') refreshDevices();
}

window.addEventListener('error', (e) => toast(`Script error: ${e.message}`, true));
window.addEventListener('unhandledrejection', (e) => toast(`Error: ${e.reason?.message || e.reason}`, true));

initNav(); initRemote(); initTouchpad(); initApps(); initVoice(); initSettings();
onEnter('home', () => { if (store.state.status === 'connected') { void loadApps(true); void loadInputRow(); } }); // otherwise render() loads them once connected
onEnter('voice', openVoice);
backend.onState((s) => { const was = store.state.status; store.state = s; render(); if (s.status === 'connected' && was !== 'connected') void loadInfo(); });
await backend.init();
// Like lg-remote: every launch starts by searching for TVs; pick one to open its remote.
boot(backend.canScan || backend.needsSetup ? 'devices' : 'home');
void loadInfo().then((i) => { if (i && !i.info?.probed) setTimeout(loadInfo, 4000); });
render();
