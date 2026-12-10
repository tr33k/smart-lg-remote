// Guards against a missing element crashing the UI at load (which silently kills the live socket and the touchpad).
import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';

const pub = new URL('../public/', import.meta.url);
const html = readFileSync(new URL('index.html', pub), 'utf8');
const files = readdirSync(new URL('js/', pub)).filter((f) => f.endsWith('.js'));
const have = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));

const used = new Set();
const created = new Set();
for (const f of files) {
  const js = readFileSync(new URL(`js/${f}`, pub), 'utf8');
  for (const m of js.matchAll(/\$\('#([\w-]+)'\)/g)) used.add(m[1]);
  for (const m of js.matchAll(/\.id\s*=\s*'([\w-]+)'/g)) created.add(m[1]);
  for (const m of js.matchAll(/\$\(`#([\w-]+)`\)/g)) used.add(m[1]);
}
for (const m of html.matchAll(/open-(\w+)/g)) used.add(`open-${m[1]}`);
const generated = new Set();
const missing = [...used].filter((id) => !have.has(id) && !created.has(id) && !generated.has(id));
assert.deepEqual(missing, [], `the UI scripts use ids that index.html does not have: ${missing.join(', ')}`);

// every sheet and screen the UI opens exists
for (const id of ['sheet-keys', 'sheet-source', 'sheet-kbd', 'scr-devices', 'scr-home', 'scr-remote', 'scr-pad', 'scr-voice', 'scr-settings']) assert.ok(have.has(id), `missing ${id}`);
// every [data-go] target is a screen
for (const m of html.matchAll(/data-go="(w+)"/g)) assert.ok(have.has(`scr-${m[1]}`), `data-go to missing screen ${m[1]}`);
// every page script the HTML pulls in exists
for (const m of html.matchAll(/<script src="([^"]+)"/g)) readFileSync(new URL(m[1], pub));
// every relative import resolves
for (const f of files) {
  const js = readFileSync(new URL(`js/${f}`, pub), 'utf8');
  for (const m of js.matchAll(/from '(\.\/[^']+)'/g)) assert.ok(files.includes(m[1].slice(2)), `${f} imports missing ${m[1]}`);
}
console.log(`ui: ALL PASSED (${used.size} element ids, ${files.length} modules checked)`);

// typing diff: what the TV keyboard must receive for each edit
const { diffEdit } = await import('../public/js/typing.js');
const cases = [['', 'a', 0, 'a'], ['a', 'ab', 0, 'b'], ['abc', 'ab', 1, ''], ['hello', 'help', 2, 'p'], ['', 'hello', 0, 'hello'], ['abc', '', 3, ''], ['teh', 'the', 2, 'he'], ['a😀', 'a', 1, '']];
for (const [p, n, del, add] of cases) assert.deepEqual(diffEdit(p, n), { del, add }, `${p} -> ${n}`);
console.log('ui: typing diff ok');
