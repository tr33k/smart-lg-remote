// "Files" are localStorage entries: enough for the pairing key.
const key = (p) => `fs:${p}`;
export async function readFile(p) {
  const v = localStorage.getItem(key(p));
  if (v == null) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
  return v;
}
export async function writeFile(p, data) { localStorage.setItem(key(p), String(data)); }
export async function mkdir() { /* localStorage has no directories */ }
