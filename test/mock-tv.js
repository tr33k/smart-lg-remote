// Run a fake TV so you can try the UI without hardware:
//   node test/mock-tv.js   then   TV_HOST=127.0.0.1 TV_PLAIN_PORT=3000 TOKEN=dev npm start
import { WebSocketServer } from 'ws';
const wss = new WebSocketServer({ port: Number(process.env.MOCK_PORT || 3000) });
let volume = 18;
wss.on('connection', (ws) => ws.on('message', (raw) => {
  const m = JSON.parse(raw);
  const r = (payload, type = 'response') => ws.send(JSON.stringify({ type, id: m.id, payload }));
  if (m.type === 'register') return r({ 'client-key': 'mock' }, 'registered');
  if (m.uri === 'ssap://audio/getVolume') return r({ returnValue: true, volumeStatus: { volume, muteStatus: false } });
  if (m.uri === 'ssap://audio/setVolume') { volume = m.payload.volume; return r({ returnValue: true }); }
  if (m.uri?.endsWith('getForegroundAppInfo')) return r({ returnValue: true, appId: 'com.webos.app.home' });
  if (m.uri?.endsWith('listLaunchPoints')) return r({ returnValue: true, launchPoints: ['Netflix','YouTube','Disney+','Prime Video','Plex','Spotify'].map((t) => ({ id: t.toLowerCase(), title: t })) });
  if (m.uri?.endsWith('getExternalInputList')) return r({ returnValue: true, devices: [{ id: 'HDMI_1', label: 'HDMI 1', connected: true }, { id: 'HDMI_2', label: 'HDMI 2', connected: false }] });
  if (m.uri?.endsWith('getSystemSettings')) return r({ returnValue: true, settings: { backlight: 80, brightness: 50, contrast: 85, color: 50, sharpness: 10 } });
  r({ returnValue: true });
}));
console.log('mock TV on ws://127.0.0.1:3000');
