// The in-app backend (what the Android app runs): bundled exactly like the apps, then driven against a mock TV.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';

const root = resolve(import.meta.dirname, '..');
const shim = (f) => join(root, 'app', 'shims', f);
const dir = mkdtempSync(join(tmpdir(), 'slr-app-'));

// --- mock TV (plain ws) + pointer socket ---
const calls = [];
let volume = 18;
const pointer = new WebSocketServer({ port: 0 });
pointer.on('connection', (ws) => ws.on('message', (d) => calls.push(['pointer', d.toString().replace(/\n+/g, ' ').trim()])));
const tv = new WebSocketServer({ port: 0 });
tv.on('connection', (ws) => ws.on('message', (raw) => {
  const m = JSON.parse(raw);
  const reply = (payload, type = 'response') => ws.send(JSON.stringify({ type, id: m.id, payload }));
  if (m.type === 'register') return reply({ 'client-key': 'KEY' }, 'registered');
  if (m.type === 'request' || m.type === 'subscribe') calls.push([m.uri.replace('ssap://', ''), m.payload]);
  switch (m.uri) {
    case 'ssap://audio/getVolume': return reply({ returnValue: true, volumeStatus: { volume, muteStatus: false } });
    case 'ssap://audio/setVolume': volume = m.payload.volume; return reply({ returnValue: true });
    case 'ssap://com.webos.applicationManager/getForegroundAppInfo': return reply({ returnValue: true, appId: 'com.webos.app.home' });
    case 'ssap://com.webos.applicationManager/listLaunchPoints':
      return reply({ returnValue: true, launchPoints: [['netflix', 'Netflix'], ['tv.stremioorigin.app', 'Stremio Origin'], ['youtube.leanback.v4', 'YouTube']].map(([id, title]) => ({ id, title })) });
    case 'ssap://com.webos.service.networkinput/getPointerInputSocket': return reply({ returnValue: true, socketPath: `ws://127.0.0.1:${pointer.address().port}` });
    case 'ssap://com.webos.service.connectionmanager/getinfo': return reply({ returnValue: true, wifiInfo: { macAddress: 'aa:bb:cc:dd:ee:ff' }, wiredInfo: { macAddress: '11:22:33:44:55:66' } });
    default: return reply({ returnValue: true });
  }
}));

// --- bundle the backend like scripts/build-app.mjs does, and load it with browser-ish globals ---
const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
globalThis.WebSocket = WebSocket; // the shim falls back to the platform WebSocket
const out = join(dir, 'backend.mjs');
await build({
  entryPoints: [join(root, 'app', 'backend-local.js')], outfile: out, bundle: true, format: 'esm', platform: 'browser', logLevel: 'silent',
  alias: { 'node:events': shim('events.js'), 'node:fs/promises': shim('fs-promises.js'), 'node:path': shim('path.js'), 'node:dgram': shim('dgram.js'), ws: shim('ws.js') },
});
const { backend } = await import(pathToFileURL(out).href);

const until = async (cond, what, ms = 8000) => { const t = Date.now(); while (!cond()) { if (Date.now() - t > ms) throw new Error(`timed out: ${what}`); await new Promise((r) => setTimeout(r, 25)); } };
let state = {};
backend.onState((s) => { state = s; });

assert.equal(backend.needsSetup, true, 'first run asks for a TV');
assert.equal(backend.canScan, false, 'no native bridge in this environment');
assert.throws(() => backend.connect({ host: 'not a host!' }), /IP address/);

backend.connect({ host: '127.0.0.1', name: 'Test TV', plainPort: tv.address().port });
assert.equal(backend.needsSetup, false);
await until(() => state.status === 'connected', 'connect + pair');
await until(() => state.volume === 18, 'volume subscription');
assert.match(store.get('fs:pairing-127.0.0.1'), /KEY/, 'pairing key is stored for next launch');
await until(() => backend.getTv().mac === 'aa:bb:cc:dd:ee:ff', 'MAC learned for Wake-on-LAN');
assert.deepEqual(backend.getTv().macs, ['aa:bb:cc:dd:ee:ff', '11:22:33:44:55:66'], 'both adapters are kept: only the active one wakes the TV');

// actions, validation, voice
await backend.act('set_volume', { volume: 33 }); assert.equal(volume, 33);
await assert.rejects(() => backend.act('set_volume', { volume: 999 }));
await assert.rejects(() => backend.act('no_such_action', {}), /unknown action/);
calls.length = 0;
const r = await backend.assistant('can you please open the strimio app and then volume 40');
assert.equal(r.reply, 'Opening Stremio Origin. Volume 40.');
assert.deepEqual(calls.filter(([u]) => /launch$|setVolume/.test(u)).map(([u, p]) => [u, p]), [['system.launcher/launch', { id: 'tv.stremioorigin.app' }], ['audio/setVolume', { volume: 40 }]]);
const miss = await backend.assistant('tell me a joke');
assert.match(miss.reply, /didn.t catch/); assert.deepEqual(miss.actions, []);
assert.match(store.get('tv:misses'), /tell me a joke/, 'unhandled phrases are kept for improvement');

// buttons go through the pointer socket
calls.length = 0;
await backend.act('press_button', { button: 'up' });
await until(() => calls.some(([k, v]) => k === 'pointer' && /name:UP/.test(v)), 'pointer button');

const info = await backend.info();
assert.equal(info.name, 'Test TV'); assert.equal(info.host, '127.0.0.1'); assert.ok(info.actions.length >= 26);

backend.forget();
assert.equal(backend.needsSetup, true);
rmSync(dir, { recursive: true, force: true });
console.log('app-local: ALL PASSED');
setTimeout(() => process.exit(0), 50);
