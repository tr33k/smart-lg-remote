// End-to-end smoke test against a mock webOS TV (no real TV needed).
import { WebSocketServer, WebSocket } from 'ws';
import https from 'node:https';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import http from 'node:http';

const calls = [];
let volume = 12;
const tvWss = new WebSocketServer({ port: 0 });
const pointerWss = new WebSocketServer({ port: 0 });
const pointerMsgs = [];
pointerWss.on('connection', (ws) => ws.on('message', (d) => pointerMsgs.push(d.toString())));
const tvPort = tvWss.address().port;
const pointerPort = pointerWss.address().port;

tvWss.on('connection', (ws) => {
  ws.on('message', (raw) => {
    const m = JSON.parse(raw);
    const reply = (payload, type = 'response') => ws.send(JSON.stringify({ type, id: m.id, payload }));
    if (m.type === 'register') {
      reply({ pairingType: 'PROMPT', returnValue: true }); // user prompt shown
      setTimeout(() => reply({ 'client-key': 'KEY123' }, 'registered'), 50);
      return;
    }
    calls.push([m.uri, m.payload]);
    switch (m.uri) {
      case 'ssap://audio/getVolume': return reply({ returnValue: true, volumeStatus: { volume, muteStatus: false } });
      case 'ssap://com.webos.applicationManager/getForegroundAppInfo': return reply({ returnValue: true, appId: 'netflix' });
      case 'ssap://audio/setVolume': volume = m.payload.volume; return reply({ returnValue: true });
      case 'ssap://com.webos.applicationManager/listLaunchPoints':
        return reply({ returnValue: true, launchPoints: [{ id: 'netflix', title: 'Netflix' }, { id: 'youtube.leanback.v4', title: 'YouTube' }] });
      case 'ssap://tv/getExternalInputList':
        return reply({ returnValue: true, devices: [{ id: 'HDMI_1', label: 'HDMI 1', connected: true }, { id: 'HDMI_2', label: 'HDMI 2', connected: false }] });
      case 'ssap://com.webos.service.networkinput/getPointerInputSocket':
        return reply({ returnValue: true, socketPath: `ws://127.0.0.1:${pointerPort}` });
      case 'ssap://settings/setSystemSettings': return reply({ returnValue: false, errorText: 'not supported' });
      default: return reply({ returnValue: true });
    }
  });
});

const PORT = 18080;
const dataDir = mkdtempSync(join(tmpdir(), 'slr-'));
const srv = spawn(process.execPath, ['src/index.js'], {
  env: { ...process.env, TV_HOST: '127.0.0.1', TV_PLAIN_PORT: String(tvPort), PORT: String(PORT), HTTPS_PORT: '18443', TOKEN: 's3cret', DATA_DIR: dataDir },
  stdio: ['ignore', 'inherit', 'inherit'],
});
const base = `http://127.0.0.1:${PORT}`;
const H = { 'content-type': 'application/json', authorization: 'Bearer s3cret' };
const post = (name, body = {}, headers = H) => fetch(`${base}/api/action/${name}`, { method: 'POST', headers, body: JSON.stringify(body) });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return; await sleep(100); } throw new Error('timeout'); };

let failed = false;
try {
  await until(async () => { try { return (await fetch(`${base}/healthz`)).ok; } catch { return false; } });
  await until(async () => (await (await fetch(`${base}/healthz`)).json()).tv === 'connected');
  console.log('ok  connected + paired');

  // HTTPS (self-signed) serves the same UI/API and the live socket, with ping/pong for latency
  const httpsGet = (path) => new Promise((resolve, reject) => https.get({ host: '127.0.0.1', port: 18443, path, rejectUnauthorized: false }, (r) => { let b = ''; r.on('data', (c) => (b += c)); r.on('end', () => resolve({ status: r.statusCode, body: b })); }).on('error', reject));
  await until(async () => { try { return (await httpsGet('/healthz')).status === 200; } catch { return false; } });
  assert.match((await httpsGet('/')).body, /Smart LG Remote/);
  const wsTls = new WebSocket('wss://127.0.0.1:18443/ws?token=s3cret', { rejectUnauthorized: false });
  const pong = await new Promise((resolve, reject) => { wsTls.on('open', () => wsTls.send(JSON.stringify({ t: 'ping', ts: 42 }))); wsTls.on('message', (d) => { const m = JSON.parse(d); if (m.type === 'pong') resolve(m); }); wsTls.on('error', reject); setTimeout(() => reject(new Error('no pong')), 4000); });
  assert.equal(pong.ts, 42); wsTls.close();
  console.log('ok  HTTPS + secure websocket + ping/pong');

  assert.equal((await fetch(`${base}/api/info`)).status, 401);
  assert.equal((await fetch(`${base}/`)).status, 200);
  console.log('ok  auth enforced, UI served');

  await until(async () => (await (await post('get_status')).json()).volume === 12);
  assert.equal((await (await post('get_status')).json()).app, 'netflix');
  console.log('ok  state subscriptions (volume, app)');

  assert.equal((await post('set_volume', { volume: 20 })).status, 200);
  assert.equal(volume, 20);
  assert.equal((await post('set_volume', { volume: 999 })).status, 400);
  console.log('ok  set_volume + validation');

  assert.equal((await (await post('list_apps')).json()).apps[1].title, 'YouTube');
  assert.equal((await (await post('list_inputs')).json()).inputs[0].id, 'HDMI_1');
  await post('launch_app', { id: 'netflix' });
  await post('switch_input', { id: 'HDMI_2' });
  assert.ok(calls.some(([u, p]) => u === 'ssap://system.launcher/launch' && p.id === 'netflix'));
  assert.ok(calls.some(([u, p]) => u === 'ssap://tv/switchInput' && p.inputId === 'HDMI_2'));
  console.log('ok  apps + inputs');

  assert.equal((await post('press_button', { button: 'HOME' })).status, 200);
  await until(() => pointerMsgs.some((m) => m.includes('type:button\nname:HOME')));
  console.log('ok  remote button via pointer socket');

  const bad = await post('set_picture_setting', { setting: 'brightness', value: 20 });
  assert.equal(bad.status, 502);
  assert.match((await bad.json()).error, /not supported/);
  console.log('ok  TV errors surface as 502');

  // voice remote works with no AI at all
  const say = async (text) => (await fetch(`${base}/api/assistant`, { method: 'POST', headers: H, body: JSON.stringify({ text }) })).json();
  const v1 = await say('volume 31');
  assert.equal(v1.reply, 'Volume 31.'); assert.equal(v1.local, true); assert.equal(volume, 31);
  const v2 = await say('go down three times and then ok');
  assert.equal(v2.actions.length, 2); assert.equal(v2.actions.every((a) => a.ok), true);
  await until(() => pointerMsgs.filter((m) => m.includes('name:DOWN')).length >= 3 && pointerMsgs.some((m) => m.includes('name:ENTER')));
  assert.match((await say('open YouTube')).reply, /Opening|YouTube/);
  const v3 = await say('tell me a joke');
  assert.match(v3.reply, /didn't catch that/); assert.equal(v3.actions.length, 0);
  console.log('ok  voice remote: local commands run instantly with no AI; unknown -> helpful hint');
  // the AI/LLM endpoints are gone (voice is rule-based and offline)
  assert.equal((await fetch(`${base}/api/llm`, { headers: H })).status, 404);
  assert.equal((await (await fetch(`${base}/api/info`, { headers: H })).json()).assistant, undefined);
  console.log('ok  no built-in AI endpoints');

  console.log('\nALL PASSED');
} catch (e) {
  failed = true;
  console.error('FAILED:', e);
} finally {
  srv.kill(); tvWss.close(); pointerWss.close();
  process.exit(failed ? 1 : 0);
}
