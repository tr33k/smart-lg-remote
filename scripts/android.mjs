// Android build helper that works the same on Windows, macOS and Linux.
//   node scripts/android.mjs sync | debug | install | release | clean
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, copyFileSync, readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const win = process.platform === 'win32';
const sh = (cmd, args, cwd = root) => {
  const r = spawnSync(cmd, args, { cwd, stdio: 'inherit', shell: win });
  if (r.status !== 0) process.exit(r.status ?? 1);
};
const wrapper = join(root, 'android', win ? 'gradlew.bat' : 'gradlew');
const gradle = (...tasks) => sh(win ? `"${wrapper}"` : wrapper, [...tasks, '--console=plain'], join(root, 'android'));
const sync = () => { sh(process.execPath, ['scripts/build-app.mjs']); sh('npx', ['cap', 'sync', 'android']); };
const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
const outDir = (kind) => join(root, 'android/app/build/outputs', kind);
const debugApk = join(outDir('apk/debug'), `smart-lg-remote-v${version}-debug.apk`);

/** copy build outputs to dist/ with their final names and print checksums */
function collect() {
  const dist = join(root, 'dist'); mkdirSync(dist, { recursive: true });
  const files = [[outDir('apk/release'), '.apk'], [outDir('bundle/release'), '.aab']];
  for (const [dir, ext] of files) {
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir).filter((n) => n.endsWith(ext) && !n.includes('unsigned'))) {
      const name = ext === '.aab' ? `smart-lg-remote-v${version}-release.aab` : f;
      copyFileSync(join(dir, f), join(dist, name));
      const sum = createHash('sha256').update(readFileSync(join(dist, name))).digest('hex');
      console.log(`${join('dist', name)}
  sha256 ${sum}`);
    }
  }
}

const cmd = process.argv[2];
switch (cmd) {
  case 'sync': sync(); break;
  case 'debug': sync(); gradle('assembleDebug'); console.log(`\nAPK: ${debugApk}`); break;
  case 'install':
    if (!existsSync(debugApk)) { sync(); gradle('assembleDebug'); }
    sh('adb', ['install', '-r', debugApk]);
    break;
  case 'release': {
    const props = process.env.SLR_KEYSTORE_PROPERTIES || join(homedir(), '.smart-lg-remote', 'keystore.properties');
    if (!existsSync(props)) { console.error(`No signing key at ${props}. See docs/ANDROID.md (Release build).`); process.exit(1); }
    sync(); gradle('assembleRelease', 'bundleRelease'); collect(); break;
  }
  case 'clean': gradle('clean'); break;
  default:
    console.error('usage: node scripts/android.mjs <sync|debug|install|release|clean>');
    process.exit(2);
}
