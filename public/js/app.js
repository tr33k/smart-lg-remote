// Entry point: boots the backend, wires screens and state rendering.
import { $, $$, toast } from './dom.js';
import { backend } from './backend.js';
import { act, appName, store } from './store.js';
import { initNav, onEnter, boot, current } from './nav.js';
import { initRemote } from './remote.js';
import { initTouchpad } from './touchpad.js';
import { initApps, loadApps, renderApps, markOpenApp, appIcon, appsNeedLoading } from './apps.js';
import { initVoice, openVoice } from './voice.js';
import { initVolume, renderVolume } from './volume.js';
import { initSettings, loadInfo, loadInputRow, markInputs, refreshDevices } from './settings.js';

const SUB = {
  connected: 'Connected',
  connecting: 'Connecting…',
  pairing: 'Accept on the TV',
  disconnected: 'Offline',
};
const IDLE = /^com\.webos\.app\.(home|screensaver)$/;           // nothing worth showing in "On the TV now"
const INPUT = /^com\.webos\.app\.(hdmi|externalinput|component)/; // inputs have their own card
const PLAIN = /socket|timed out|timeout|network|refused|unreachable|closed/i; // ordinary "can't connect" errors

let inputsLoaded = false;
let unreachable = false, grace = 0; // the "can't reach the TV" card waits a moment, so it never flashes on a normal start
let appsKey = '', nowKey = '', capturing = false;

function renderConnection(s) {
  const connected = s.status === 'connected';
  if (connected) { clearTimeout(grace); grace = 0; unreachable = false; }
  else if (s.note) unreachable = true;
  else if (!unreachable && !grace) grace = setTimeout(() => { grace = 0; unreachable = true; render(); }, 3500);
  const pairing = s.status === 'pairing';
  const card = $('#conn');
  card.hidden = backend.needsSetup || !(pairing || (unreachable && !connected));
  card.dataset.s = pairing ? 'pairing' : 'offline';
  $('#conntitle').textContent = pairing ? 'Allow this remote on your TV' : s.status === 'connecting' ? 'Looking for your TV…' : 'Can’t reach the TV';
  const why = s.note && !PLAIN.test(s.note) ? ` (${s.note})` : ''; // the TV's own reason helps; "socket error" does not
  $('#conntext').textContent = pairing ? 'Choose Yes in the message on the TV screen.' : `Check that it is on and on the same Wi-Fi.${why}`;
  $('#connactions').hidden = pairing;
}

// The app that is open on the TV right now, with its own controls. It goes away as soon as the app is closed.
function renderNow(s) {
  const id = s.status === 'connected' ? s.app : null;
  const show = !!id && !IDLE.test(id) && !INPUT.test(id);
  $('#now').hidden = !show;
  if (!show) { nowKey = ''; return; }
  const app = store.apps.find((a) => a.id === id);
  const live = id === 'com.webos.app.livetv';
  const title = app?.title || (live ? 'Live TV' : appName(id));
  $('#nowname').textContent = title;
  $('#nowclose').hidden = live;
  $('#nowmedia').hidden = live;
  const key = `${id}|${!!app}`;
  if (key !== nowKey) { nowKey = key; $('#nowico').replaceChildren(appIcon(app || { title })); }
}

function render() {
  const s = store.state;
  const on = s.status === 'connected';
  document.body.dataset.conn = on ? 'on' : 'off';
  for (const e of $$('.js-sub')) {
    e.dataset.s = s.status;
    e.textContent = s.status === 'disconnected' && e.closest('#scr-remote') ? 'Offline · tap power to wake' : SUB[s.status] || SUB.disconnected;
  }
  for (const e of $$('.js-mute')) e.classList.toggle('on', on && !!s.muted);
  for (const e of $$('.js-mutelabel')) e.textContent = on && s.muted ? 'Muted' : 'Mute';
  for (const e of $$('.js-pwrlabel')) e.textContent = on ? 'Power' : 'Wake';
  renderVolume(s);
  renderConnection(s);
  if (on && appsNeedLoading()) void loadApps(true).then(() => renderNow(store.state));
  if (on && !inputsLoaded) { inputsLoaded = true; void loadInputRow(); }
  if (!on) inputsLoaded = false;
  markInputs();
  const key = `${s.status}|${store.apps.length}`;
  if (key !== appsKey) { appsKey = key; renderApps(); } else markOpenApp();
  renderNow(s);
  // while connected, the phone's volume buttons control the TV (Android app only; can be turned off in Edit TV)
  const capture = on && localStorage.getItem('volkeys') !== '0';
  if (capture !== capturing) { capturing = capture; backend.captureVolumeKeys?.(capture); }
  if (current() === 'devices') refreshDevices();
}

async function refreshInfo() {
  const i = await loadInfo();
  if (i && !i.info?.probed) setTimeout(loadInfo, 4000); // the model and webOS version arrive a little after connecting
}

window.addEventListener('error', (e) => toast(`Script error: ${e.message}`, true));
window.addEventListener('unhandledrejection', (e) => toast(`Error: ${e.reason?.message || e.reason}`, true));

initNav(); initRemote(); initTouchpad(); initApps(); initVoice(); initVolume(); initSettings();
$('#nowclose').onclick = () => {
  const name = $('#nowname').textContent;
  act('close_app', { id: store.state.app }).then(() => toast(`Closed ${name}`)).catch(() => {});
};
onEnter('home', () => { if (store.state.status === 'connected') { void loadApps(true); void loadInputRow(); } }); // otherwise render() loads them once connected
onEnter('voice', openVoice);
backend.onState((s) => { const was = store.state.status; store.state = s; render(); if (s.status === 'connected' && was !== 'connected') void refreshInfo(); });
await backend.init();
// Like lg-remote: every launch starts by searching for TVs; pick one to open its remote.
boot(backend.canScan || backend.needsSetup ? 'devices' : 'home');
void refreshInfo();
render();
