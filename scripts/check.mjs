// Syntax-checks every JavaScript source file (what `node --check` does, for the whole tree).
import { readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const root = resolve(import.meta.dirname, '..');
const skip = new Set(['node_modules', 'www', 'build', 'dist', 'data', 'assets']);
const files = [];
(function walk(d) {
  for (const n of readdirSync(d)) {
    if (skip.has(n) || n.startsWith('.')) continue;
    const p = join(d, n);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(m?js|cjs)$/.test(n)) files.push(p);
  }
})(root);
let bad = 0;
for (const f of files) {
  const r = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
  if (r.status !== 0) { bad++; console.error(r.stderr.split('\n').slice(0, 5).join('\n')); }
}
if (bad) { console.error(`${bad} file(s) have syntax errors`); process.exit(1); }
console.log(`check: ${files.length} files OK`);
