// Optional HTTPS so phone browsers allow the microphone (secure context required).
// Uses TLS_CERT/TLS_KEY files if given (e.g. from mkcert or Tailscale), otherwise a persistent self-signed cert.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import os from 'node:os';
import selfsigned from 'selfsigned';

export function lanAddresses() {
  return Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);
}

export async function loadTls({ dataDir, certFile, keyFile }) {
  if (certFile && keyFile) return { cert: await readFile(certFile), key: await readFile(keyFile), source: 'files' };
  const dir = join(dataDir, 'tls');
  const cf = join(dir, 'cert.pem'); const kf = join(dir, 'key.pem'); const sf = join(dir, 'sans.json');
  const ips = lanAddresses();
  try {
    const sans = JSON.parse(await readFile(sf, 'utf8'));
    if (ips.every((ip) => sans.includes(ip))) return { cert: await readFile(cf), key: await readFile(kf), source: 'self-signed (saved)' };
  } catch { /* generate below */ }
  const names = [os.hostname(), 'localhost'];
  const pems = await selfsigned.generate([{ name: 'commonName', value: 'smart-lg-remote' }], {
    days: 3650, keySize: 2048, algorithm: 'sha256',
    extensions: [{ name: 'subjectAltName', altNames: [...names.map((value) => ({ type: 2, value })), ...ips.map((ip) => ({ type: 7, ip })), { type: 7, ip: '127.0.0.1' }] }],
  });
  await mkdir(dir, { recursive: true });
  await writeFile(cf, pems.cert); await writeFile(kf, pems.private, { mode: 0o600 }); await writeFile(sf, JSON.stringify(ips));
  return { cert: pems.cert, key: pems.private, source: 'self-signed (new)' };
}
