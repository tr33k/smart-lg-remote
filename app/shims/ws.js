// Drop-in for the `ws` package. Android: a native socket that accepts the TV's self-signed certificate
// (WebView JavaScript cannot). Browsers (dev harness): the platform WebSocket.
import { EventEmitter } from 'node:events';

import { trustSocket as native } from '../native.js';
const sockets = new Map();
let listening = false;
function listen() {
  if (listening || !native) return; listening = true;
  native.addListener('socket', (m) => sockets.get(m.id)?.onNative(m));
}

export default class WebSocketShim extends EventEmitter {
  static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3;
  readyState = 0;
  bufferedAmount = 0;

  constructor(url, opts = {}) {
    super();
    this.url = url;
    const timeout = opts.handshakeTimeout || 8000;
    this.timer = setTimeout(() => { if (this.readyState === 0) this.#fail(new Error('connection timed out')); }, timeout);
    if (native) {
      listen();
      native.open({ url }).then(({ id }) => { this.id = id; sockets.set(id, this); if (this.readyState === 3) native.close({ id }); })
        .catch((e) => this.#fail(e));
    } else {
      try {
        const s = new WebSocket(url);
        this.sock = s;
        s.onopen = () => this.#opened();
        s.onmessage = (e) => this.emit('message', e.data);
        s.onerror = () => this.#fail(new Error('socket error'));
        s.onclose = () => this.#closed();
      } catch (e) { queueMicrotask(() => this.#fail(e)); }
    }
  }

  onNative(m) {
    if (m.type === 'open') this.#opened();
    else if (m.type === 'message') this.emit('message', m.data);
    else if (m.type === 'error') this.#fail(new Error(m.message || 'socket error'));
    else if (m.type === 'close') this.#closed();
  }

  #opened() { clearTimeout(this.timer); this.readyState = 1; this.emit('open'); }
  #fail(e) { clearTimeout(this.timer); if (this.emit('error', e) === false) { /* nobody listening */ } this.#closed(); }
  #closed() {
    if (this.readyState === 3) return;
    clearTimeout(this.timer); this.readyState = 3;
    if (this.id) sockets.delete(this.id);
    this.emit('close');
  }

  send(data) {
    if (this.readyState !== 1) throw new Error('socket is not open');
    if (this.sock) return this.sock.send(data);
    this.bufferedAmount += data.length;
    native.send({ id: this.id, data }).catch(() => {}).finally(() => { this.bufferedAmount = Math.max(0, this.bufferedAmount - data.length); });
  }

  close() {
    if (this.readyState >= 2) return;
    this.readyState = 2;
    if (this.sock) this.sock.close();
    else if (this.id) native.close({ id: this.id }).catch(() => {});
    setTimeout(() => this.#closed(), 50);
  }
}
