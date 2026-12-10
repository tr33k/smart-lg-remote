// HTTP routes: health, JSON API, and the static phone UI.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, extname, normalize } from 'node:path';
import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { parseIconUrl, fetchIcon } from './icons.js';
import { parseCommands, runSteps } from '../voice/commands.js';
import { logMiss } from '../voice/misses.js';
import { log } from '../log.js';

const PUBLIC_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'public');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.png': 'image/png',
};
const HINT = "I didn't catch that.";

const json = (res, code, body) => {
  res.writeHead(code, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
};

const readBody = (req) => new Promise((resolve, reject) => {
  let n = 0; const chunks = [];
  req.on('data', (c) => { n += c.length; if (n > 1e6) { reject(new Error('body too large')); req.destroy(); } else chunks.push(c); });
  req.on('end', () => {
    try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}); }
    catch { reject(new Error('invalid JSON')); }
  });
});

/** Bearer-token check shared by HTTP and WebSocket upgrades. No token configured means open (the server warns at startup). */
export function makeAuth(token) {
  const safeEq = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
  return (req, url) => {
    if (!token) return true;
    const h = req.headers.authorization || '';
    return safeEq(h.startsWith('Bearer ') ? h.slice(7) : url.searchParams.get('token') || '', token);
  };
}

export function createHandler({ cfg, tv, actions, authed }) {
  const byName = new Map(actions.map((a) => [a.name, a]));

  async function assistant(req, res) {
    const body = await readBody(req);
    const text = String(body.text || '').trim().slice(0, 500);
    if (!text) return json(res, 400, { error: 'empty request' });
    const steps = parseCommands(text, { volume: tv.state.volume });
    if (!steps) { logMiss(cfg.dataDir, text, 'not-understood'); return json(res, 200, { reply: HINT, actions: [], local: true }); }
    const out = await runSteps(steps, byName);
    if (out.actions.some((a) => !a.ok)) logMiss(cfg.dataDir, text, 'failed', out.reply);
    return json(res, 200, out);
  }

  async function runAction(name, req, res) {
    const a = byName.get(name);
    if (!a) return json(res, 404, { error: 'unknown action' });
    const parsed = z.object(a.input).safeParse(await readBody(req));
    if (!parsed.success) return json(res, 400, { error: parsed.error.issues.map((i) => i.message).join('; ') });
    try { return json(res, 200, await a.run(parsed.data)); }
    catch (e) { return json(res, 502, { error: e.message }); }
  }

  async function api(req, res, url) {
    if (!authed(req, url)) return json(res, 401, { error: 'unauthorized' });
    const { pathname } = url;
    if (pathname === '/api/info' && req.method === 'GET') {
      return json(res, 200, {
        name: cfg.name, status: tv.status, state: tv.state, info: tv.info,
        actions: actions.map((a) => ({ name: a.name, description: a.description })),
      });
    }
    if (pathname === '/api/icon' && req.method === 'GET') {
      const u = parseIconUrl(url.searchParams.get('u'), cfg.host);
      if (!u) return json(res, 400, { error: 'not a TV icon' });
      const hit = await fetchIcon(u);
      if (!hit) return json(res, 404, { error: 'icon unavailable' });
      res.writeHead(200, { 'content-type': hit.type, 'cache-control': 'private, max-age=86400' });
      return res.end(hit.body);
    }
    if (pathname === '/api/assistant' && req.method === 'POST') return assistant(req, res);
    const m = pathname.match(/^\/api\/action\/([a-z_]+)$/);
    if (m && req.method === 'POST') return runAction(m[1], req, res);
    return json(res, 404, { error: 'not found' });
  }

  async function staticFile(res, url) {
    let p = normalize(url.pathname).replace(/^(\.\.[/\\])+/, '');
    if (p === '/' || p === '\\') p = '/index.html';
    const file = join(PUBLIC_DIR, p);
    if (!file.startsWith(PUBLIC_DIR)) return json(res, 403, { error: 'forbidden' });
    const data = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(data);
  }

  return async (req, res) => {
    const url = new URL(req.url, 'http://x');
    try {
      if (url.pathname === '/healthz') return json(res, 200, { ok: true, tv: tv.status });
      if (url.pathname.startsWith('/api/')) return await api(req, res, url);
      return await staticFile(res, url);
    } catch (e) {
      if (e.code === 'ENOENT' || e.code === 'EISDIR') return json(res, 404, { error: 'not found' });
      log('http error', e.message);
      if (!res.headersSent) json(res, 500, { error: e.message });
    }
  };
}
