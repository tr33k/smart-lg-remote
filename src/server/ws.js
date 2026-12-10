// WebSocket for the UI: live state out, low-latency touchpad events in.
import { WebSocketServer } from 'ws';

export function attachWebSocket({ tv, authed }) {
  const wss = new WebSocketServer({ noServer: true, perMessageDeflate: false });
  const snapshot = () => JSON.stringify({ type: 'state', status: tv.status, ...tv.state });
  const broadcast = () => { const s = snapshot(); for (const c of wss.clients) if (c.readyState === 1) c.send(s); };
  tv.on('status', broadcast);
  tv.on('state', broadcast);

  wss.on('connection', (ws) => {
    ws.send(snapshot());
    ws.on('message', (d) => {
      let m; try { m = JSON.parse(d.toString()); } catch { return; }
      if (m.t === 'ping') { ws.send(JSON.stringify({ type: 'pong', ts: m.ts })); return; }
      const n = (v) => Math.max(-200, Math.min(200, Math.round(Number(v) || 0)));
      if (tv.status !== 'connected') return;
      if (m.t === 'move') tv.move('move', n(m.dx), n(m.dy));
      else if (m.t === 'click') tv.sendPointer({ type: 'click' }).catch(() => {});
      else if (m.t === 'scroll') tv.move('scroll', n(m.dx), n(m.dy));
    });
  });

  /** Pass to `server.on('upgrade', ...)` of every http(s) server. */
  return (req, socket, head) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname !== '/ws' || !authed(req, url)) { socket.destroy(); return; }
    socket.setNoDelay(true); // tiny pointer packets: don't let Nagle batch them
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws));
  };
}
