// Minimal EventEmitter so src/tv/webos.js runs unchanged in a WebView.
export class EventEmitter {
  #h = new Map();
  on(e, f) { (this.#h.get(e) ?? this.#h.set(e, []).get(e)).push(f); return this; }
  addListener(e, f) { return this.on(e, f); }
  once(e, f) { const w = (...a) => { this.off(e, w); f(...a); }; w.orig = f; return this.on(e, w); }
  off(e, f) { const l = this.#h.get(e); if (l) this.#h.set(e, l.filter((x) => x !== f && x.orig !== f)); return this; }
  removeListener(e, f) { return this.off(e, f); }
  removeAllListeners(e) { e === undefined ? this.#h.clear() : this.#h.delete(e); return this; }
  emit(e, ...a) {
    const l = this.#h.get(e);
    if (!l?.length) return false; // unlike Node, an unhandled 'error' must never crash the app
    for (const f of [...l]) f(...a);
    return true;
  }
}
export default EventEmitter;
