#!/usr/bin/env node
// slr: command line for Smart LG Remote.  Run `slr help` (or `npm run slr -- help`).
import { randomBytes } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import net from 'node:net';
import { loadConfig } from '../src/config.js';
import { parseCommands } from '../src/voice/commands.js';

const cfg = loadConfig();
const base = (process.env.TVC_URL || `http://localhost:${cfg.port}`).replace(/\/$/, '');

const HELP = `slr - control an LG webOS TV

Server
  slr start                 start the dev server (UI + API)            needs TV_HOST
  slr doctor                check the TV and the running server
  slr token                 print a new random TOKEN

Talk to a running server (uses TVC_URL, default ${base}, and TOKEN)
  slr say "<phrase>"        run a spoken-style command: slr say "open youtube and volume 20"
  slr press <KEY> [n]       press a remote key n times: slr press DOWN 3
  slr tools                 list the actions                      

Voice development (offline, no TV needed)
  slr parse "<phrase>"      show what the voice parser would do
  slr misses                show phrases the parser could not handle

Environment: see .env.example`;

const out = (v) => console.log(typeof v === 'string' ? v : JSON.stringify(v, null, 2));
const fail = (m) => { console.error(m); process.exit(1); };

async function call(path, body) {
  const headers = { 'content-type': 'application/json', ...(cfg.token ? { authorization: `Bearer ${cfg.token}` } : {}) };
  let r;
  try { r = await fetch(base + path, body === undefined ? { headers } : { method: 'POST', headers, body: JSON.stringify(body) }); }
  catch { fail(`Cannot reach ${base}. Is the server running? (slr start)`); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) fail(`${r.status}: ${data.error || 'request failed'}`);
  return data;
}

const probe = (host, port) => new Promise((resolve) => {
  const s = net.connect({ host, port, timeout: 2500 });
  s.on('connect', () => { s.destroy(); resolve(true); });
  s.on('timeout', () => { s.destroy(); resolve(false); });
  s.on('error', () => resolve(false));
});

const commands = {
  async start() { const { main } = await import('../src/index.js'); await main(cfg); },

  async doctor() {
    const ok = (b, t) => console.log(`${b ? 'ok  ' : 'FAIL'} ${t}`);
    ok(!!cfg.host, `TV_HOST ${cfg.host ? `= ${cfg.host}` : 'is not set'}`);
    if (cfg.host) {
      ok(await probe(cfg.host, 3001), 'TV reachable on 3001 (secure control port)');
      ok(await probe(cfg.host, 3000), 'TV reachable on 3000 (plain control port)');
    }
    ok(!!cfg.token, cfg.token ? 'TOKEN is set' : 'TOKEN is empty (anyone on your network can control the TV)');
    try {
      const h = await (await fetch(`${base}/healthz`)).json();
      ok(true, `server at ${base} is up, TV status: ${h.tv}`);
    } catch { ok(false, `server at ${base} is not running (slr start)`); }
  },

  token() { out(randomBytes(24).toString('hex')); },

  async say(...words) {
    const text = words.join(' ').trim();
    if (!text) fail('usage: slr say "<phrase>"');
    const r = await call('/api/assistant', { text });
    out(r.reply);
  },

  async press(key, n = '1') {
    if (!key) fail('usage: slr press <KEY> [times]');
    const times = Math.max(1, Math.min(Number(n) || 1, 20));
    for (let i = 0; i < times; i++) await call('/api/action/press_button', { button: key.toUpperCase() });
    out(`pressed ${key.toUpperCase()} x${times}`);
  },

  async tools() { for (const a of (await call('/api/info')).actions) console.log(`${a.name.padEnd(18)} ${a.description.split('.')[0]}`); },

  parse(...words) {
    const text = words.join(' ').trim();
    if (!text) fail('usage: slr parse "<phrase>"');
    const steps = parseCommands(text, {});
    if (!steps) { console.log('not understood'); process.exitCode = 2; return; }
    for (const s of steps) console.log(`${s.action} ${JSON.stringify(s.args)}${s.soft ? '  (soft: only runs if it is a real app)' : ''}`);
  },

  misses() {
    const f = join(cfg.dataDir, 'missed-voice.jsonl');
    if (!existsSync(f)) return console.log('no misses logged yet');
    for (const line of readFileSync(f, 'utf8').split('\n').filter(Boolean)) { const m = JSON.parse(line); console.log(`${m.t.slice(0, 16)}  [${m.kind}]  ${m.text}`); }
  },

  help() { console.log(HELP); },
};

const [name = 'help', ...args] = process.argv.slice(2);
const run = commands[name === '--help' || name === '-h' ? 'help' : name];
if (!run) fail(`unknown command "${name}"\n\n${HELP}`);
await run(...args);
