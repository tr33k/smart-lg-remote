// App icons live on the TV (self-signed https, slow link): fetch once, cache, serve to the browser.
import http from 'node:http';
import https from 'node:https';

const cache = new Map();

/** Returns the validated TV icon URL, or null when the request is not a TV icon (prevents using this as an open proxy). */
export function parseIconUrl(raw, tvHost) {
  let u; try { u = new URL(raw || ''); } catch { return null; }
  if (u.hostname !== tvHost || !['3000', '3001'].includes(u.port)) return null;
  if (!/^\/resources\/[\w./-]{1,200}\.(png|jpg|jpeg|svg|webp)$/i.test(u.pathname) || u.pathname.includes('..')) return null;
  return u;
}

export async function fetchIcon(u) {
  let hit = cache.get(u.href);
  if (hit) return hit;
  hit = await new Promise((resolve) => {
    const mod = u.protocol === 'https:' ? https : http;
    const rq = mod.get(u, { rejectUnauthorized: false, timeout: 8000 }, (r) => {
      if (r.statusCode !== 200) { r.resume(); return resolve(null); }
      const chunks = []; let n = 0;
      r.on('data', (c) => { n += c.length; if (n > 500_000) rq.destroy(); else chunks.push(c); });
      r.on('end', () => resolve({ type: r.headers['content-type'] || 'image/png', body: Buffer.concat(chunks) }));
      r.on('error', () => resolve(null));
    });
    rq.on('timeout', () => rq.destroy());
    rq.on('error', () => resolve(null));
  });
  if (hit) { if (cache.size > 300) cache.clear(); cache.set(u.href, hit); }
  return hit;
}
