// Android build helper that works the same on Windows, macOS and Linux.
//   node scripts/android.mjs sync | debug | install | release | clean
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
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
const apk = join(root, 'android/app/build/outputs/apk/debug/app-debug.apk');

const cmd = process.argv[2];
switch (cmd) {
  case 'sync': sync(); break;
  case 'debug': sync(); gradle('assembleDebug'); console.log(`\nAPK: ${apk}`); break;
  case 'install':
    if (!existsSync(apk)) { sync(); gradle('assembleDebug'); }
    sh('adb', ['install', '-r', apk]);
    break;
  case 'release': sync(); gradle('assembleRelease', 'bundleRelease'); break;
  case 'clean': gradle('clean'); break;
  default:
    console.error('usage: node scripts/android.mjs <sync|debug|install|release|clean>');
    process.exit(2);
}
