// Minimal SSAP (Simple Service Access Protocol) client for LG webOS TVs.
import { EventEmitter } from 'node:events';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import dgram from 'node:dgram';
import WebSocket from 'ws';

const PERMISSIONS = [
  'LAUNCH', 'LAUNCH_WEBAPP', 'APP_TO_APP', 'CLOSE', 'TEST_OPEN', 'TEST_PROTECTED',
  'CONTROL_AUDIO', 'CONTROL_DISPLAY', 'CONTROL_INPUT_JOYSTICK', 'CONTROL_INPUT_MEDIA_RECORDING',
  'CONTROL_INPUT_MEDIA_PLAYBACK', 'CONTROL_INPUT_TV', 'CONTROL_POWER', 'CONTROL_TV_SCREEN',
  'CONTROL_TV_STANDBY', 'CONTROL_BLUETOOTH', 'CONTROL_MOUSE_AND_KEYBOARD', 'CONTROL_INPUT_TEXT',
  'READ_APP_STATUS', 'READ_CURRENT_CHANNEL', 'READ_INPUT_DEVICE_LIST', 'READ_NETWORK_STATE',
  'READ_RUNNING_APPS', 'READ_TV_CHANNEL_LIST', 'READ_POWER_STATE', 'READ_COUNTRY_INFO',
  'READ_SETTINGS', 'READ_INSTALLED_APPS', 'WRITE_NOTIFICATION_TOAST', 'WRITE_SETTINGS',
  'UPDATE_FROM_REMOTE_APP', 'CHECK_BLUETOOTH_DEVICE',
];

export class WebOSTV extends EventEmitter {
  constructor({ host, mac, stateFile, plainPort }) {
    super();
    this.plainPort = plainPort; // testing/override: connect ws://host:plainPort only
    this.host = host;
    this.mac = mac;
    this.stateFile = stateFile;
    this.ws = null;
    this.pointerWs = null;
    this.pending = new Map(); // id -> {resolve, reject, timer, subscribe}
    this.seq = 0;
    this.clientKey = null;
    this.status = 'disconnected'; // disconnected | connecting | pairing | connected
    this.state = { volume: null, muted: null, app: null };
    this.stopped = false;
    this.retry = 0;
  }

  setStatus(s) {
    if (this.status === s) return;
    this.status = s;
    this.emit('status', s);
  }

  async start() {
    try {
      this.clientKey = JSON.parse(await readFile(this.stateFile, 'utf8')).clientKey ?? null;
    } catch { /* first run */ }
    void this.#loop();
  }

  stop() {
    this.stopped = true;
    this.ws?.close();
    this.pointerWs?.close();
  }

  async #loop() {
    while (!this.stopped) {
      try {
        this.setStatus('connecting');
        await this.#connectOnce();
        this.retry = 0;
      } catch (e) {
        this.emit('log', `connect failed: ${e.message}`);
      }
      this.setStatus('disconnected');
      this.state = { volume: null, muted: null, app: null };
      this.emit('state', this.state);
      const wait = Math.min(30000, 2000 * 2 ** Math.min(this.retry++, 4));
      await new Promise((r) => setTimeout(r, wait));
    }
  }

  async #open(url) {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url, { rejectUnauthorized: false, handshakeTimeout: 5000 });
      ws.once('open', () => resolve(ws));
      ws.once('error', reject);
    });
  }

  async #connectOnce() {
    let ws;
    if (this.plainPort) {
      ws = await this.#open(`ws://${this.host}:${this.plainPort}`);
    } else {
      try {
        ws = await this.#open(`wss://${this.host}:3001`);
      } catch {
        ws = await this.#open(`ws://${this.host}:3000`);
      }
    }
    this.ws = ws;
    ws.on('message', (d) => this.#onMessage(d));
    const closed = new Promise((r) => ws.once('close', r));
    ws.on('error', (e) => this.emit('log', `ws error: ${e.message}`));

    await this.#register();
    this.setStatus('connected');
    this.#startSubscriptions();
    // A TV that is switched off (or drops off Wi-Fi) often never closes the socket, so probe it: two missed replies in a row
    // and the connection is dropped, which flips the app to "offline" and lets the power button wake the TV.
    let missed = 0;
    const beat = setInterval(async () => {
      try { await this.request('ssap://audio/getVolume', {}, 3500); missed = 0; }
      catch { if (++missed >= 2) { this.emit('log', 'TV stopped answering'); try { ws.terminate ? ws.terminate() : ws.close(); } catch {} } }
    }, 4000);
    await closed;
    clearInterval(beat);
    for (const [, p] of this.pending) { clearTimeout(p.timer); p.reject(new Error('TV disconnected')); }
    this.pending.clear();
    this.pointerWs?.close();
    this.pointerWs = null;
  }

  #register() {
    return new Promise((resolve, reject) => {
      const id = `reg_${++this.seq}`;
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error('pairing timed out')); }, 90000);
      this.pending.set(id, {
        timer, reject,
        resolve: async (payload) => {
          clearTimeout(timer);
          if (payload['client-key'] && payload['client-key'] !== this.clientKey) {
            this.clientKey = payload['client-key'];
            await mkdir(dirname(this.stateFile), { recursive: true }).catch(() => {});
            await writeFile(this.stateFile, JSON.stringify({ clientKey: this.clientKey }), 'utf8').catch(() => {});
          }
          resolve();
        },
        register: true,
      });
      this.ws.send(JSON.stringify({
        type: 'register', id,
        payload: {
          forcePairing: false, pairingType: 'PROMPT',
          ...(this.clientKey ? { 'client-key': this.clientKey } : {}),
          manifest: {
            manifestVersion: 1, appVersion: '1.1',
            permissions: PERMISSIONS,
          },
        },
      }));
    });
  }

  #onMessage(data) {
    let msg;
    try { msg = JSON.parse(data.toString()); } catch { return; }
    const p = this.pending.get(msg.id);
    if (!p) return;
    if (msg.type === 'registered') { this.pending.delete(msg.id); p.resolve(msg.payload ?? {}); return; }
    if (msg.type === 'error') {
      clearTimeout(p.timer);
      this.pending.delete(msg.id);
      p.reject(new Error(msg.error || 'TV error'));
      return;
    }
    if (p.register) { // "response" with pairingType PROMPT: waiting for user to accept on TV
      this.setStatus('pairing');
      return;
    }
    if (msg.payload?.returnValue === false) {
      if (!p.subscribe) { clearTimeout(p.timer); this.pending.delete(msg.id); }
      p.reject?.(new Error(msg.payload.errorText || 'request failed'));
      return;
    }
    if (p.subscribe) { p.resolve(msg.payload); return; }
    clearTimeout(p.timer);
    this.pending.delete(msg.id);
    p.resolve(msg.payload ?? {});
  }

  // The TV is going to sleep: drop the connection now instead of waiting for the heartbeat to notice.
  dropConnection() { try { this.ws?.terminate ? this.ws.terminate() : this.ws?.close(); } catch {} }

  request(uri, payload = {}, timeout = 8000) {
    return new Promise((resolve, reject) => {
      if (this.status !== 'connected' || this.ws?.readyState !== WebSocket.OPEN) {
        return reject(new Error(`TV not connected (${this.status})`));
      }
      const id = `req_${++this.seq}`;
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error('request timed out')); }, timeout);
      this.pending.set(id, { resolve, reject, timer });
      this.ws.send(JSON.stringify({ type: 'request', id, uri, payload }));
    });
  }

  subscribe(uri, cb, payload = {}) {
    const id = `sub_${++this.seq}`;
    this.pending.set(id, { resolve: cb, reject: () => {}, subscribe: true, timer: null });
    this.ws.send(JSON.stringify({ type: 'subscribe', id, uri, payload }));
  }

  #startSubscriptions() {
    const upd = (patch) => { Object.assign(this.state, patch); this.emit('state', this.state); };
    const safe = (fn) => { try { fn(); } catch (e) { this.emit('log', e.message); } };
    safe(() => this.subscribe('ssap://audio/getVolume', (p) => {
      const v = p.volumeStatus ?? p;
      upd({ volume: v.volume ?? p.volume ?? this.state.volume, muted: v.muteStatus ?? p.muted ?? this.state.muted });
    }));
    safe(() => this.subscribe('ssap://com.webos.applicationManager/getForegroundAppInfo',
      (p) => upd({ app: p.appId ?? null })));
    void this.#probe();
  }

  // Read-only identification of the TV, so the UI/AI can adapt. Every query is optional (models differ).
  info = { model: null, webos: null, sdk: null, services: [], probed: false };
  async #probe() {
    const tryReq = async (uri, payload = {}) => { try { return await this.request(uri, payload, 6000); } catch { return null; } };
    const [sw, sys, svc, prop] = await Promise.all([
      tryReq('ssap://com.webos.service.update/getCurrentSWInformation'),
      tryReq('ssap://system/getSystemInfo'),
      tryReq('ssap://api/getServiceList'),
      tryReq('ssap://com.webos.service.tv.systemproperty/getSystemInfo', { keys: ['modelName', 'firmwareVersion', 'sdkVersion'] }),
    ]);
    this.info = {
      model: sw?.model_name || prop?.modelName || sys?.modelName || this.info.model,
      webos: (sw ? [sw.major_ver, sw.minor_ver].filter((x) => x != null).join('.') : '') || prop?.sdkVersion || null,
      firmware: prop?.firmwareVersion || null,
      sdk: sw?.product_name || null,
      services: (svc?.services || []).map((x) => x.name).sort(),
      probed: true,
    };
    this.emit('info', this.info);
  }

  // --- pointer / remote-button socket ---
  #pointer() {
    if (this.pointerWs?.readyState === WebSocket.OPEN) return Promise.resolve(this.pointerWs);
    if (this.pointerOpening) return this.pointerOpening; // one connection attempt shared by all callers
    this.pointerOpening = (async () => {
      try {
        const { socketPath } = await this.request('ssap://com.webos.service.networkinput/getPointerInputSocket');
        const ws = await this.#open(socketPath);
        ws.on('close', () => { if (this.pointerWs === ws) this.pointerWs = null; });
        ws.on('error', () => {});
        ws._socket?.setNoDelay?.(true);
        this.pointerWs = ws;
        return ws;
      } finally { this.pointerOpening = null; }
    })();
    return this.pointerOpening;
  }

  async sendPointer(fields) {
    const ws = await this.#pointer();
    ws.send(Object.entries(fields).map(([k, v]) => `${k}:${v}`).join('\n') + '\n\n');
  }

  button(name) { this.#motion = null; return this.sendPointer({ type: 'button', name }); }

  // Cursor/scroll motion is merged and paced (~20/s, and only while the TV link has drained), so a slow
  // Wi-Fi link to the TV can never build a backlog that delays button presses.
  #motion = null; #motionTimer = null;
  move(kind, dx, dy) {
    const m = (this.#motion ??= { kind, dx: 0, dy: 0 });
    if (m.kind !== kind) { this.#flushMotion(true); this.#motion = { kind, dx: 0, dy: 0 }; }
    this.#motion.dx += dx; this.#motion.dy += dy;
    this.#motionTimer ??= setTimeout(() => this.#flushMotion(), 35);
  }
  #flushMotion(now = false) {
    clearTimeout(this.#motionTimer); this.#motionTimer = null;
    const m = this.#motion; if (!m) return;
    if (!now && (this.pointerWs?.bufferedAmount ?? 0) > 512) { // previous packets still in flight: wait, keep merging
      this.#motionTimer = setTimeout(() => this.#flushMotion(), 30); return;
    }
    this.#motion = null;
    const c = (v) => Math.max(-300, Math.min(300, Math.round(v)));
    if (!m.dx && !m.dy) return;
    this.sendPointer({ type: m.kind, dx: c(m.dx), dy: c(m.dy), ...(m.kind === 'move' ? { down: 0 } : {}) }).catch(() => {});
  }

  // --- Wake-on-LAN ---
  wake() {
    if (!this.mac) throw new Error('TV_MAC is not configured');
    const mac = Buffer.from(this.mac.replace(/[^0-9a-f]/gi, ''), 'hex');
    if (mac.length !== 6) throw new Error('TV_MAC is invalid');
    const pkt = Buffer.concat([Buffer.alloc(6, 0xff), ...Array(16).fill(mac)]);
    const sock = dgram.createSocket('udp4');
    return new Promise((resolve, reject) => {
      sock.once('error', reject);
      sock.bind(() => {
        sock.setBroadcast(true);
        const targets = [process.env.WOL_BROADCAST || '255.255.255.255', this.host];
        let left = targets.length;
        for (const t of targets) {
          sock.send(pkt, 9, t, () => { if (--left === 0) { sock.close(); resolve(); } });
        }
      });
    });
  }
}
