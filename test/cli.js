// The CLI's offline commands (no TV, no server).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
const slr = (...a) => spawnSync(process.execPath, ['bin/slr.js', ...a], { encoding: 'utf8' });

assert.match(slr('help').stdout, /slr start/);
const p = slr('parse', 'go back to the home page and open stremio');
assert.equal(p.status, 0);
assert.match(p.stdout, /press_button \{"button":"HOME"\}/);
assert.match(p.stdout, /open_app \{"name":"stremio"/);
assert.equal(slr('parse', 'what is the weather').status, 2);
assert.match(slr('token').stdout.trim(), /^[0-9a-f]{48}$/);
assert.notEqual(slr('nonsense').status, 0);
console.log('cli: ALL PASSED');
