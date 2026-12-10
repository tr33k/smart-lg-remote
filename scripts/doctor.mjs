// `npm run doctor`: checks the toolchain needed to develop and build the app.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { encoding: 'utf8', shell: process.platform === 'win32' });
  return r.status === 0 ? (r.stdout + r.stderr).trim().split(/\r?\n/)[0] : null;
};
const rows = [];
const add = (name, ok, detail, required = true) => rows.push({ name, ok, detail, required });

const node = Number(process.versions.node.split('.')[0]);
add('node >= 20', node >= 20, `v${process.versions.node}`);
add('npm', !!run('npm', ['-v']), run('npm', ['-v']) ?? 'not found');
const java = run('java', ['-version']);
add('java 17+', !!java && /"(1[7-9]|[2-9]\d)\./.test(java), java ?? 'not found (needed only to build the APK)', false);
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
add('ANDROID_HOME', !!sdk && existsSync(sdk), sdk ?? 'not set (needed only to build the APK)', false);
const adb = run('adb', ['version']);
add('adb', !!adb, adb ?? 'not on PATH (needed only to install over USB)', false);
add('node_modules', existsSync(join(process.cwd(), 'node_modules')), 'run `npm ci`');

let bad = 0;
for (const r of rows) {
  const mark = r.ok ? 'ok  ' : r.required ? 'FAIL' : 'warn';
  if (!r.ok && r.required) bad++;
  console.log(`${mark}  ${r.name.padEnd(14)} ${r.detail}`);
}
console.log(bad ? '\nFix the FAIL lines above.' : '\nReady: `npm run dev` to hack on the UI, `npm run android:debug` to build the APK.');
process.exit(bad ? 1 : 0);
