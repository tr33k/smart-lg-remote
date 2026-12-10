// `npm run clean`: removes generated output. `--deps` also removes node_modules.
import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const targets = ['app/www', 'android/app/build', 'android/build', 'android/.gradle', '.devdata'];
if (process.argv.includes('--deps')) targets.push('node_modules');
for (const t of targets) { rmSync(join(root, t), { recursive: true, force: true }); console.log('removed', t); }
