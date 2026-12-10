// Dev/PC server: connects to the TV and serves the UI + JSON API (the Android app does not need it).
import http from 'node:http';
import https from 'node:https';
import { join } from 'node:path';
import { loadConfig } from './config.js';
import { log } from './log.js';
import { WebOSTV } from './tv/webos.js';
import { buildActions } from './tv/actions.js';
import { createHandler, makeAuth } from './server/http.js';
import { attachWebSocket } from './server/ws.js';
import { loadTls, lanAddresses } from './server/tls.js';

export async function main(cfg = loadConfig()) {
  if (!cfg.host) {
    console.error("TV_HOST is required (the TV's IP address). See README.md.");
    process.exit(1);
  }
  const tv = new WebOSTV({ host: cfg.host, mac: cfg.mac, plainPort: cfg.plainPort, stateFile: join(cfg.dataDir, 'state.json') });
  tv.on('log', log);
  tv.on('status', (s) => log('status:', s));
  const actions = buildActions(tv);

  const authed = makeAuth(cfg.token);
  const handler = createHandler({ cfg, tv, actions, authed });
  const onUpgrade = attachWebSocket({ tv, authed });

  await tv.start();
  const srv = http.createServer(handler);
  srv.on('upgrade', onUpgrade);
  srv.listen(cfg.port, () => log(`UI + API on http://:${cfg.port}${cfg.token ? ' (token required)' : ' (NO TOKEN SET)'}`));

  if (cfg.httpsPort) {
    try {
      const t = await loadTls({ dataDir: cfg.dataDir, certFile: cfg.tlsCert, keyFile: cfg.tlsKey });
      const secure = https.createServer({ cert: t.cert, key: t.key }, handler);
      secure.on('upgrade', onUpgrade);
      secure.listen(cfg.httpsPort, () => {
        log(`HTTPS (${t.source}) on :${cfg.httpsPort} - use this for the phone microphone:`);
        for (const ip of lanAddresses()) log(`  https://${ip}:${cfg.httpsPort}`);
      });
    } catch (e) { log(`HTTPS disabled: ${e.message}`); }
  }
}

// run when executed directly (`node src/index.js`), not when imported by the CLI or tests
import { fileURLToPath } from 'node:url';
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main();
