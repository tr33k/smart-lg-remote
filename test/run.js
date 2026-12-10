// Runs every test file in order and stops at the first failure: `npm test`.
import { spawnSync } from 'node:child_process';
const files = ['ui', 'commands', 'appmatch', 'voice-e2e', 'corpus', 'cli', 'app-local', 'smoke'];
for (const f of files) {
  const r = spawnSync(process.execPath, [`test/${f}.js`], { stdio: 'inherit' });
  if (r.status !== 0) { console.error(`\nFAILED: test/${f}.js`); process.exit(r.status || 1); }
}
console.log('\nALL PASSED');
