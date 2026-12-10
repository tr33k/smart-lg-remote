// Builds app/www: the phone UI from public/ plus the in-app backend (TV link, actions, voice parser) bundled into one script.
// Used by the Android (Capacitor) shell.   Run: npm run build:app
import { build } from 'esbuild';
import { cpSync, rmSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'app', 'www');
const shim = (f) => join(root, 'app', 'shims', f);

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'js'), { recursive: true });
for (const f of ['index.html', 'style.css', 'icon.svg', 'manifest.webmanifest']) cpSync(join(root, 'public', f), join(out, f));

await build({
  entryPoints: [join(root, 'app/entry.js')],
  outfile: join(out, 'js/app.js'),
  bundle: true, format: 'esm', target: 'es2022', minify: !process.argv.includes('--dev'), sourcemap: process.argv.includes('--dev'),
  platform: 'browser',
  alias: { 'node:events': shim('events.js'), 'node:fs/promises': shim('fs-promises.js'), 'node:path': shim('path.js'), 'node:dgram': shim('dgram.js'), ws: shim('ws.js') },
  plugins: [{
    // the PC-server backend is swapped for the in-app one
    name: 'local-backend',
    setup(b) { b.onResolve({ filter: /^\.\/backend\.js$/ }, () => ({ path: join(root, 'app', 'backend-local.js') })); },
  }],
  define: { 'process.env.NODE_ENV': '"production"' },
  logLevel: 'info',
});

// the app is served from a different origin than the PC server: make the manifest portable
const mf = JSON.parse(readFileSync(join(out, 'manifest.webmanifest'), 'utf8'));
writeFileSync(join(out, 'manifest.webmanifest'), JSON.stringify(mf));
console.log(`app/www ready (${out})`);
