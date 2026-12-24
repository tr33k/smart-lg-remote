// State shared between UI modules.
import { backend } from './backend.js';
import { toast } from './dom.js';

export const store = {
  state: { status: 'disconnected', volume: null, muted: null, app: null },
  apps: [],
  inputs: [],
  padSpeed: Number(localStorage.getItem('padspeed2')) || 1.2,
};

/** Run a TV action; failures show a toast and rethrow so callers can stop. */
export async function act(name, args = {}) {
  try { return await backend.act(name, args); }
  catch (e) { toast(e.message, true); throw e; }
}

export function appName(id) {
  if (!id) return '';
  const hit = store.apps.find((x) => x.id === id);
  if (hit) return hit.title;
  const skip = new Set(['com', 'webos', 'app', 'org', 'tv', 'net', 'v4', 'leanback']);
  const w = id.split('.').filter((x) => !skip.has(x));
  return (w[0] || id).replace(/^./, (c) => c.toUpperCase());
}
