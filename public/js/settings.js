// Device search/list, the Edit TV screen, inputs, picture controls, and the sheets that open from the remote.
import { $, $$, el, icon, toast } from './dom.js';
import { backend } from './backend.js';
import { act, store } from './store.js';
import { go, reset, openSheet, closeSheets, onEnter } from './nav.js';

// ---- inputs: the Home card (icons) and the Source sheet (list) ----
const inputIcon = (i) => (/hdmi/i.test(`${i.id} ${i.label}`) ? 'hdmi' : /av|scart|comp|video/i.test(`${i.id} ${i.label}`) ? 'av' : 'source');

// An input is highlighted only while it is the one on screen (the TV's foreground app), not when something is merely plugged in.
const isActive = (i) => !!i.appId && i.appId === store.state.app;

/** Re-applies the highlight when the TV changes input. */
export function markInputs() {
  for (const b of $$('#inputrow .inp')) b.classList.toggle('live', b.dataset.app === store.state.app && !!b.dataset.app);
}

export async function loadInputRow() {
  const row = $('#inputrow');
  let inputs; try { inputs = (await act('list_inputs')).inputs; } catch { return; }
  if (!inputs.length) return;
  row.textContent = '';
  for (const i of inputs) {
    const b = el('button', { className: isActive(i) ? 'inp live' : 'inp', onclick: () => act('switch_input', { id: i.id }).then(() => toast(i.label || i.id)).catch(() => {}) },
      icon(inputIcon(i)), el('span', { textContent: i.label || i.id }));
    b.dataset.app = i.appId || '';
    row.append(b);
  }
}

async function loadInputs() {
  const box = $('#inputs'); box.textContent = '';
  let inputs; try { inputs = (await act('list_inputs')).inputs; } catch { return; }
  for (const i of inputs) {
    box.append(el('button', { onclick: () => act('switch_input', { id: i.id }).then(() => { toast(i.label || i.id); closeSheets(); }).catch(() => {}) },
      el('span', { textContent: i.label || i.id }), el('small', { textContent: isActive(i) ? 'in use' : '' })));
  }
}

// ---- picture ----
async function loadPicture() {
  const box = $('#picture'); box.textContent = '';
  const head = box.previousElementSibling; head.hidden = box.hidden = true; // shown only when the TV reports picture settings
  // quiet on failure: many TVs do not expose picture settings
  let s; try { s = (await backend.act('get_picture_settings')).settings; } catch { return; }
  for (const key of ['backlight', 'brightness', 'contrast', 'color', 'sharpness']) {
    if (s?.[key] == null) continue;
    const v = el('span', { textContent: s[key] });
    const r = el('input', { type: 'range', min: 0, max: 100, value: s[key] });
    let t; r.oninput = () => { v.textContent = r.value; clearTimeout(t); t = setTimeout(() => act('set_picture_setting', { setting: key, value: +r.value }).catch(() => {}), 150); };
    box.append(el('div', { className: 'slider' }, el('label', {}, el('span', { textContent: key }), v), r));
  }
  head.hidden = box.hidden = !box.children.length;
}

// ---- TV info (Edit TV screen) ----
export async function loadInfo() {
  let i; try { i = await backend.info(); } catch { return null; }
  if (i.name) { for (const n of $$('.js-name')) n.textContent = i.name; document.title = i.name; }
  const t = i.info || {};
  const rows = [['Address', i.host], ['Model', t.model], ['webOS', t.webos], ['Firmware', t.firmware], ['Platform', t.sdk]].filter(([, v]) => v);
  const box = $('#tvinfo'); box.textContent = '';
  for (const [k, v] of rows) box.append(el('div', { className: 'srow' }, el('span', { className: 'k', textContent: k }), el('span', { className: 'val', textContent: String(v) })));
  box.hidden = !rows.length;
  box.previousElementSibling.hidden = !rows.length;
  if (backend.rename && document.activeElement !== $('#dispname')) $('#dispname').value = i.name || '';
  return i;
}

// ---- device search / list ----
let found = [], scanning = false;

export function refreshDevices() {
  const box = $('#found'); box.textContent = '';
  const cur = backend.getTv?.();
  const status = store.state.status;
  const row = (title, sub, off, onclick) => el('button', { className: off ? 'dev off' : 'dev', type: 'button', onclick },
    icon('tv'), el('div', {}, el('b', { textContent: title }), el('small', { textContent: sub })));
  if (cur?.host) {
    const sub = status === 'connected' ? 'Connected' : status === 'disconnected' ? 'Offline' : 'Connecting…';
    box.append(row(cur.name || 'LG TV', sub, status === 'disconnected', () => {
      if (status === 'disconnected') backend.connect({ host: cur.host, name: cur.name, plainPort: cur.plainPort });
      reset('home');
    }));
  }
  for (const h of found.filter((x) => x.host !== cur?.host)) {
    const likely = h.ports.includes(3001) && h.ports.includes(3000);
    box.append(row(h.host, likely ? 'Connect' : 'Possible TV', false, () => connectTo(h.host)));
  }
  $('#scr-devices').classList.toggle('empty', !box.children.length);
}

function connectTo(host, name) {
  try { backend.connect({ host, name }); } catch (err) { return toast(err.message, true); }
  found = []; $('#setupform').hidden = true;
  $('#tvhost').textContent = backend.getTv()?.host || '';
  reset('home'); void loadInfo();
}

async function runScan() {
  if (scanning || !backend.canScan) return;
  scanning = true; $('#ripple').classList.add('on'); $('#scan').hidden = true;
  try { found = await backend.scan(); }
  catch (err) { toast(err.message, true); }
  finally { scanning = false; $('#ripple').classList.remove('on'); $('#scan').hidden = false; refreshDevices(); }
}

function enterDevices() {
  $('#devclose').hidden = !backend.getTv?.()?.host;
  const manualOnly = !backend.canScan;
  $('#addmanual').hidden = manualOnly || !$('#setupform').hidden;
  if (manualOnly) $('#setupform').hidden = false;
  const cur = backend.getTv?.();
  if (cur) { $('#sethost').value = cur.host || ''; $('#setname').value = cur.name || ''; }
  refreshDevices();
  void runScan();
}

// ---- wiring ----
export function initSettings() {
  $('#scrim').onclick = closeSheets;
  for (const b of $$('[data-close]')) b.onclick = closeSheets;
  $('#open-keys').onclick = () => openSheet('sheet-keys');
  $('#open-source').onclick = () => openSheet('sheet-source', loadInputs);
  $('#open-kbd').onclick = () => openSheet('sheet-kbd', () => setTimeout(() => $('#text').focus(), 240));
  $('#tvbtn').onclick = () => go('settings');
  onEnter('settings', () => { void loadPicture(); void loadInfo(); });
  onEnter('devices', enterDevices);

  $('#toast').onsubmit = (e) => { e.preventDefault(); const m = $('#toasttext').value; if (m) act('show_toast', { message: m }).then(() => ($('#toasttext').value = '')).catch(() => {}); };

  if (backend.kind === 'server') {
    $('#serveronly').hidden = false; $('#localtv').hidden = true; $('#dispnamerow').hidden = true;
    $('[data-go=devices]').hidden = true;
    $('#logout').onclick = () => { backend.forgetToken(); toast('Token forgotten'); };
    backend.onLatency((ms) => { $('#latency').textContent = `${ms} ms`; $('#latency').title = 'Round trip phone ↔ PC. The PC → TV leg is not included.'; });
    return;
  }
  $('#tvhost').textContent = backend.getTv?.()?.host || '';
  $('#changetv').onclick = () => go('devices');
  $('#dispname').onchange = () => { backend.rename($('#dispname').value); void loadInfo(); };
  $('#scan').onclick = runScan;
  $('#addmanual').onclick = () => { $('#setupform').hidden = false; $('#addmanual').hidden = true; $('#sethost').focus(); };
  $('#setupform').onsubmit = (e) => { e.preventDefault(); connectTo($('#sethost').value, $('#setname').value); };
}
