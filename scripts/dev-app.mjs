// Try the in-app (standalone) mode in any browser, with no TV and no PC server:
//   npm run build:app && node scripts/dev-app.mjs
// then open http://localhost:8099/?mock  (the page points itself at the mock TV).
// GET /_calls returns everything the mock TV received, which the tests use.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, extname, resolve, sep } from 'node:path';
import { WebSocketServer } from 'ws';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'app', 'www');
const TV_PORT = Number(process.env.MOCK_TV_PORT || 13999), PTR_PORT = TV_PORT - 1, WEB_PORT = Number(process.env.MOCK_WEB_PORT || 8099);
const calls = [];
let volume = 18, muted = false, app = 'com.webos.app.hdmi1';
const fgSubs = new Set(); // like the real TV, foreground-app subscribers get a push when the app changes
const setApp = (a) => { app = a; for (const [ws, id] of fgSubs) { try { ws.send(JSON.stringify({ type: 'response', id, payload: { returnValue: true, appId: app } })); } catch { fgSubs.delete([ws, id]); } } };

const pointer = new WebSocketServer({ port: PTR_PORT });
pointer.on('connection', (ws) => ws.on('message', (d) => calls.push(['pointer', d.toString().replace(/\n+/g, ' ').trim()])));

const volSubs = new Map(); // and volume subscribers get a push when it changes
const volumeNow = () => ({ returnValue: true, volumeStatus: { volume, muteStatus: muted } });
const pushVolume = () => { for (const [ws, id] of volSubs) { try { ws.send(JSON.stringify({ type: 'response', id, payload: volumeNow() })); } catch { volSubs.delete(ws); } } };

const tv = new WebSocketServer({ port: TV_PORT });
tv.on('connection', (ws) => ws.on('message', (raw) => {
  const m = JSON.parse(raw);
  const reply = (payload, type = 'response') => ws.send(JSON.stringify({ type, id: m.id, payload }));
  if (m.type === 'register') return reply({ 'client-key': 'MOCKKEY' }, 'registered');
  if (m.type === 'request') calls.push([m.uri.replace('ssap://', ''), m.payload]);
  const changed = () => { reply({ returnValue: true }); pushVolume(); };
  switch (m.uri) {
    case 'ssap://audio/getVolume': if (m.type === 'subscribe') volSubs.set(ws, m.id); return reply(volumeNow());
    case 'ssap://audio/setVolume': volume = m.payload.volume; return changed();
    case 'ssap://audio/volumeUp': volume = Math.min(100, volume + 1); return changed();
    case 'ssap://audio/volumeDown': volume = Math.max(0, volume - 1); return changed();
    case 'ssap://audio/setMute': muted = m.payload.mute; return changed();
    case 'ssap://com.webos.applicationManager/getForegroundAppInfo': fgSubs.add([ws, m.id]); return reply({ returnValue: true, appId: app });
    case 'ssap://system.launcher/launch': setApp(m.payload.id); return reply({ returnValue: true });
    case 'ssap://system.launcher/close': if (app === m.payload.id) setApp('com.webos.app.hdmi1'); return reply({ returnValue: true });
    case 'ssap://com.webos.applicationManager/listLaunchPoints':
      return reply({ returnValue: true, launchPoints: [['netflix', 'Netflix'], ['youtube.leanback.v4', 'YouTube'], ['tv.stremioorigin.app', 'Stremio Origin'], ['com.webos.app.browser', 'Web Browser'], ['spotify-beehive', 'Spotify'], ['amazon', 'Prime Video'], ['com.disney.disneyplus-prod', 'Disney+'], ['com.webos.app.livetv', 'Live TV'], ['com.webos.app.photovideo', 'Photo & Video'], ['com.webos.app.music', 'Music'], ['com.webos.app.discovery', 'LG Content Store']].map(([id, title]) => ({ id, title, largeIcon: `http://localhost:${WEB_PORT}/resources/${id}/icon.svg` })) });
    case 'ssap://tv/getExternalInputList': return reply({ returnValue: true, devices: [{ id: 'AV_1', label: 'AV', appId: 'com.webos.app.externalinput.av1', connected: true }, { id: 'HDMI_1', label: 'HDMI 1', appId: 'com.webos.app.hdmi1', connected: true }, { id: 'HDMI_2', label: 'HDMI 2', appId: 'com.webos.app.hdmi2', connected: false }] });
    case 'ssap://tv/switchInput': setApp({ AV_1: 'com.webos.app.externalinput.av1', HDMI_1: 'com.webos.app.hdmi1', HDMI_2: 'com.webos.app.hdmi2' }[m.payload.inputId] || app); return reply({ returnValue: true });
    case 'ssap://com.webos.service.networkinput/getPointerInputSocket': return reply({ returnValue: true, socketPath: `ws://127.0.0.1:${PTR_PORT}` });
    case 'ssap://com.webos.service.update/getCurrentSWInformation': return reply({ returnValue: true, model_name: 'MOCK32', product_name: 'webOS TV', major_ver: '04', minor_ver: '10' });
    case 'ssap://com.webos.service.connectionmanager/getinfo': return reply({ returnValue: true, wifiInfo: { macAddress: 'aa:bb:cc:dd:ee:ff' } });
    default: return reply({ returnValue: true });
  }
}));

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/_calls') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ calls, volume, muted, app })); }
  const ic = url.pathname.match(/^\/resources\/([^/]+)\/icon\.svg$/);
  if (ic) { // stand-in app icons, like the TV's /resources/... images
    // like the TV's own system apps: a glyph on a transparent background (white for some, black for others)
    const glyph = { 'com.webos.app.browser': '#fff', 'spotify-beehive': '#111' }[ic[1]];
    if (glyph) { res.writeHead(200, { 'content-type': 'image/svg+xml' }); return res.end(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="30" fill="none" stroke="${glyph}" stroke-width="8"/><path d="M20 50h60M50 20v60" stroke="${glyph}" stroke-width="6"/></svg>`); }
    const hue = [...ic[1]].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="hsl(${hue} 60% 38%)"/><text x="50" y="66" font-size="52" font-family="sans-serif" font-weight="700" fill="#fff" text-anchor="middle">${ic[1][0].toUpperCase()}</text></svg>`;
    res.writeHead(200, { 'content-type': 'image/svg+xml' }); return res.end(svg);
  }
  if (url.pathname === '/_reset') { calls.length = 0; res.writeHead(204); return res.end(); }
  try {
    const p = url.pathname === '/' ? '/index.html' : url.pathname;
    const file = resolve(root, '.' + p);
    if (file !== root && !file.startsWith(root + sep)) { res.writeHead(403); return res.end('forbidden'); }
    const data = await readFile(file);
    // ?mock pre-configures the app for the mock TV (a real install asks the user for the TV's address)
    if (p === '/index.html' && url.searchParams.has('mock')) {
      const seed = `<script>localStorage.setItem('tv:settings', JSON.stringify({host:'127.0.0.1',name:'Mock TV',plainPort:${TV_PORT}}))</script>`;
      res.writeHead(200, { 'content-type': 'text/html' }); return res.end(data.toString().replace('<head>', `<head>${seed}`));
    }
    res.writeHead(200, { 'content-type': types[extname(p)] || 'application/octet-stream' }); res.end(data);
  } catch { res.writeHead(404); res.end('not found'); }
}).listen(WEB_PORT, () => console.log(`app: http://localhost:${WEB_PORT}/?mock   mock TV: ws://127.0.0.1:${TV_PORT}`));
