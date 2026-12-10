// Backend for the PC-server web UI: everything goes through the server's REST + WebSocket API.
// The Android app replaces this file with app/backend-local.js, which talks to the TV directly.
let token = localStorage.getItem('tvtoken') || '';
let ws, wsDelay = 500, stateCb = () => {}, latCb = () => {};
let last = { status: 'disconnected', volume: null, muted: null, app: null };
const lat = [];

const headers = () => ({ 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) });

async function api(path, body) {
  const res = await fetch(path, { method: body ? 'POST' : 'GET', headers: headers(), body: body ? JSON.stringify(body) : undefined });
  if (res.status === 401) {
    token = prompt('Access token') || '';
    localStorage.setItem('tvtoken', token);
    if (token) return api(path, body);
    throw new Error('unauthorized');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}

function connectWs() {
  const url = new URL('/ws', location.href); // same origin as the page
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  if (token) url.searchParams.set('token', token);
  ws = new WebSocket(url);
  ws.onopen = () => (wsDelay = 500);
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.type === 'state') { last = m; stateCb(m); }
    else if (m.type === 'pong') {
      lat.push(performance.now() - m.ts); if (lat.length > 5) lat.shift();
      latCb(Math.round(lat.reduce((a, b) => a + b, 0) / lat.length));
    }
  };
  ws.onclose = () => { last = { ...last, status: 'disconnected' }; stateCb(last); setTimeout(connectWs, (wsDelay = Math.min(wsDelay * 2, 8000))); };
}

export const backend = {
  kind: 'server',
  needsSetup: false,
  async init() {
    connectWs();
    setInterval(() => { if (ws?.readyState === 1) ws.send(JSON.stringify({ t: 'ping', ts: performance.now() })); }, 2000);
  },
  onState(cb) { stateCb = cb; cb(last); },
  onLatency(cb) { latCb = cb; },
  act: (name, args = {}) => api(`/api/action/${name}`, args),
  assistant: (text) => api('/api/assistant', { text }),
  pointer: (m) => ws?.readyState === 1 && ws.send(JSON.stringify(m)),
  info: () => api('/api/info'),
  icon: async (u) => `/api/icon?u=${encodeURIComponent(u)}${token ? `&token=${encodeURIComponent(token)}` : ''}`,
  forgetToken() { localStorage.removeItem('tvtoken'); token = ''; },
};
