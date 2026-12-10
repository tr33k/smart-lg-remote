// Measures voice accuracy: thousands of generated phrasings -> parser -> real actions -> fake TV; compared with the
// TV calls a person would expect. Run `node test/corpus.js` (prints a per-category report; fails below the target).
import { parseCommands, runSteps } from '../src/voice/commands.js';
import { buildActions } from '../src/tv/actions.js';

// run instantly (press_sequence waits between keys)
globalThis.setTimeout = (fn, _ms, ...a) => { queueMicrotask(() => fn(...a)); return 0; };

const TARGET = Number(process.env.TARGET || 0.95);
const SHOW = Number(process.env.SHOW || 25);

// ---------- seeded randomness so the corpus is stable between runs ----------
let seed = Number(process.env.SEED || 7);
const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const shuffle = (a) => a.map((x) => [rnd(), x]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);

// ---------- the two TVs we test against ----------
const mk = (list) => list.map(([id, title, say]) => ({ id, title, say }));
const ENV = {
  A: mk([ // the real TV
    ['com.instantbits.cast.webvideo', 'Web Video Caster', ['web video caster', 'video caster']], ['com.webos.app.browser', 'Web Browser', ['web browser', 'browser', 'the internet']],
    ['com.webos.app.photovideo', 'Photo & Video', ['photos', 'photo and video', 'gallery']], ['com.webos.app.music', 'Music', ['music']],
    ['com.webos.app.discovery', 'LG Content Store', ['lg content store', 'content store', 'store', 'app store']], ['lgchannels.home', 'LG Channels', ['lg channels', 'channels']],
    ['com.theadelab.amclient-lg', 'Amazon Music', ['amazon music']], ['org.webosbrew.hbchannel', 'Homebrew Channel', ['homebrew channel', 'homebrew', 'home brew']],
    ['tv.stremioorigin.app', 'Stremio Origin', ['stremio origin', 'stremio', 'stream io', 'strimio', 'stremeo', 'stremeo origin']], ['youtube.leanback.v4', 'YouTube', ['youtube', 'you tube', 'yt', 'utube', 'youtub']],
    ['com.palmdts.devmode', 'Developer Mode', ['developer mode', 'dev mode']],
  ]),
  B: mk([ // a typical streaming-heavy TV
    ['netflix', 'Netflix', ['netflix', 'net flix', 'netflicks', 'nflx']], ['amazon', 'Prime Video', ['prime video', 'prime', 'amazon prime', 'amazon prime video', 'amazon video']],
    ['youtube.leanback.v4', 'YouTube', ['youtube', 'yt', 'you tube', 'utube']], ['com.disney.disneyplus-prod', 'Disney+ Hotstar', ['hotstar', 'disney plus', 'disney plus hotstar', 'disney hotstar', 'jio hotstar']],
    ['com.zee5.lg', 'ZEE5', ['zee5', 'zee 5', 'zee five', 'zee']], ['com.sonyliv.lg', 'SonyLIV', ['sony liv', 'sonyliv', 'sonylive']], ['com.jio.cinema', 'JioCinema', ['jio cinema', 'jiocinema', 'jio cinima']],
    ['spotify-beehive', 'Spotify', ['spotify', 'spotifi', 'spot if i']], ['com.webos.app.browser', 'Web Browser', ['web browser', 'browser', 'internet']], ['com.webos.app.music', 'Music', ['music']],
    ['lgchannels.home', 'LG Channels', ['lg channels']], ['com.webos.app.discovery', 'LG Content Store', ['content store', 'lg store', 'app store']],
  ]),
};

function fakeTv(apps) {
  const calls = [];
  const tv = {
    state: { volume: 20 }, calls,
    request: async (uri, payload) => {
      const tail = uri.split('/').slice(-1)[0];
      if (tail === 'listLaunchPoints') return { launchPoints: apps.map(({ id, title }) => ({ id, title })) };
      calls.push(Object.keys(payload || {}).length ? [tail, payload] : [tail]); return {};
    },
    button: async (b) => { calls.push(['button', b]); },
  };
  return { tv, byName: new Map(buildActions(tv).map((a) => [a.name, a])) };
}

// ---------- expected TV calls ----------
const B = (n) => ['button', n];
const dirs = (d, n) => Array(n).fill(B(d.toUpperCase()));
const setVol = (v) => ['setVolume', { volume: Math.max(0, Math.min(100, v)) }];

// ---------- phrase wrappers (what people add around a command) ----------
const PRE = ['', '', '', '', '', 'please ', 'okay ', 'hey ', 'can you ', 'could you please ', 'i want to ', 'i wanna ', 'lets ', 'um ', 'okay so ', 'yeah ', 'would you ', 'go ahead and '];
const POST = ['', '', '', '', '', ' please', ' now', ' for me', ' thanks', ' on the tv', ' please'];
const wrap = (s) => `${pick(PRE)}${s}${pick(POST)}`;
const cap = (s) => (rnd() < 0.3 ? s[0].toUpperCase() + s.slice(1) : s);
const punct = (s) => (rnd() < 0.25 ? s + pick(['.', '?', '!']) : s);
const say = (s) => punct(cap(wrap(s)));

const cases = [];
const add = (cat, texts, expect, env = 'A') => { for (const t of texts) cases.push({ cat, text: say(t), expect, env }); };

// ---- navigation ----
for (const d of ['up', 'down', 'left', 'right']) {
  for (let n = 1; n <= 6; n++) {
    const words = n === 1 ? ['', ' once', ' 1 time', ' one time'] : [` ${n} times`, ` ${['', '', 'two', 'three', 'four', 'five', 'six'][n]} times`, ` ${n}`, ...(n === 2 ? [' twice'] : n === 3 ? [' thrice'] : [])];
    for (const w of words) add('navigate', [`${d}${w}`, `go ${d}${w}`, `move ${d}${w}`, `press ${d}${w}`, `scroll ${d}${w}`].slice(0, 2 + Math.floor(rnd() * 3)), dirs(d, n).map((x) => x));
  }
}
add('keys', ['ok', 'okay', 'select', 'select it', 'enter', 'click', 'press ok', 'press enter', 'confirm', 'tap', 'choose this', 'this one', 'click it'], [B('ENTER')]);
add('keys', ['back', 'go back', 'go back one step', 'previous screen', 'take me back', 'step back', 'back button', 'previous', 'return', 'go to the previous screen', 'go back one page'], [B('BACK')]);
add('keys', ['home', 'go home', 'home screen', 'home page', 'homepage', 'go to home', 'go to the home screen', 'back to homepage', 'back to the home screen', 'take me home', 'take me to the home page', 'take me back to the home screen', 'bring up the home menu', 'open the home screen', 'show me the home page', 'main menu', 'go to the main menu', 'start screen', 'launcher', 'return to home'], [B('HOME')]);
add('keys', ['exit', 'quit', 'close', 'close this', 'close the app', 'exit the app', 'leave', 'get out', 'quit the app', 'exit this app', 'close it'], [B('EXIT')]);
add('keys', ['menu', 'settings', 'open menu', 'open settings', 'show menu', 'options', 'show settings'], [B('MENU')]);
add('keys', ['info', 'show info', 'information', 'more info'], [B('INFO')]);
for (const c of ['red', 'green', 'yellow', 'blue']) add('keys', [c, `${c} button`, `press ${c}`, `${c} key`], [B(c.toUpperCase())]);

// ---- volume ----
for (let v = 0; v <= 100; v += 5) {
  for (const t of [`volume ${v}`, `set volume to ${v}`, `set the volume to ${v}`, `volume to ${v}`, `volume level ${v}`, `change the volume to ${v}`, `make the volume ${v}`, `set volume at ${v}`, `volume ${v} percent`, `${v} volume`, `put the volume at ${v}`])
    if (rnd() < 0.4) add('volume-set', [t], [setVol(v)]);
}
for (const [t, d] of [
  ['volume up', 5], ['volume down', -5], ['turn it up', 5], ['turn it down', -5], ['turn up the volume', 5], ['turn down the volume', -5], ['louder', 5], ['quieter', -5], ['softer', -5],
  ['make it louder', 5], ['make it quieter', -5], ['a bit louder', 3], ['a little louder', 3], ['a little quieter', -3], ['turn it down a bit', -3], ['turn it up a little', 3], ['a lot louder', 15], ['much louder', 15], ['way quieter', -15],
  ['raise the volume', 5], ['lower the volume', -5], ['increase the volume', 5], ['decrease the volume', -5], ['reduce the volume', -5], ['volume up by 10', 10], ['volume down by 10', -10], ['turn it up by 15', 15], ['volume up 5', 5], ['volume down 20', -20],
  ['its too loud', -5], ['too loud', -5], ['i cant hear anything', 5], ['its too quiet', 5], ['i cant hear', 5], ['bring the volume down', -5], ['bring the volume up a little', 3], ['crank it up', 5], ['turn the sound down', -5], ['turn the sound up', 5], ['lower it', -5], ['raise it', 5],
]) add('volume-rel', [t, t], [setVol(20 + d)]);
add('mute', ['mute', 'mute it', 'silence', 'mute the sound', 'mute the volume', 'be quiet', 'shut up'], [['setMute', { mute: true }]]);
add('mute', ['unmute', 'unmute it', 'sound on', 'turn the sound back on', 'unmute the sound'], [['setMute', { mute: false }]]);

// ---- media ----
const MEDIA = { play: ['play', 'resume', 'continue', 'unpause', 'play it', 'play the video', 'resume the movie', 'keep playing', 'play the show', 'resume playback', 'start playing'],
  pause: ['pause', 'pause it', 'pause the video', 'pause the movie', 'pause the show', 'pause playback', 'pause the music'],
  stop: ['stop', 'stop it', 'stop the video', 'stop the movie', 'stop playback'],
  rewind: ['rewind', 'rewind it', 'rewind the video', 'skip back', 'go back a bit', 'back a bit'],
  fastForward: ['fast forward', 'forward', 'skip', 'skip ahead', 'skip forward', 'fast forward it', 'go forward'] };
for (const [c, ts] of Object.entries(MEDIA)) add('media', ts, [[c]]);

// ---- channels ----
add('channel', ['channel up', 'next channel', 'ch up', 'channel plus'].slice(0, 3), [['channelUp']]);
add('channel', ['channel down', 'previous channel', 'ch down', 'last channel'], [['channelDown']]);
for (const n of [1, 2, 3, 5, 7, 9, 12, 25, 33, 101, 245]) add('channel', [`channel ${n}`, `go to channel ${n}`, `switch to channel ${n}`, `change to channel ${n}`, `ch ${n}`], [...[...String(n)].map(B), B('ENTER')]);

// ---- power / screen / input ----
add('power', ['turn off', 'turn it off', 'turn the tv off', 'switch off', 'switch it off', 'power off', 'shut down', 'shutdown', 'go to sleep', 'good night', 'turn off the tv', 'switch off the tv', 'power down'], [['turnOff']]);
add('screen', ['turn off the screen', 'screen off', 'turn the screen off', 'switch off the screen', 'turn off the display', 'display off'], [['turnOffScreen', { standbyMode: 'active' }]]);
add('screen', ['turn on the screen', 'screen on', 'turn the screen on', 'switch on the screen', 'display on'], [['turnOnScreen', { standbyMode: 'active' }]]);
for (const n of [1, 2, 3, 4]) {
  const nm = ['', 'one', 'two', 'three', 'four'][n];
  add('input', [`hdmi ${n}`, `hdmi${n}`, `switch to hdmi ${n}`, `go to hdmi ${n}`, `change to hdmi ${n}`, `change input to hdmi ${n}`, `open hdmi ${n}`, `input hdmi ${n}`, `source hdmi ${n}`, `hdmi ${nm}`, `switch to hdmi ${nm}`, `take me to hdmi ${n}`, `h d m i ${n}`, `h d m i ${nm}`, `set the input to hdmi ${n}`, `use hdmi ${n}`, `switch input to hdmi ${n}`], [['switchInput', { inputId: `HDMI_${n}` }]]);
}
add('input', ['hdmi to', 'switch to hdmi too', 'go to hdmi to'], [['switchInput', { inputId: 'HDMI_2' }]]); // "two" misheard
add('input', ['switch to av', 'av input', 'go to av'], [['switchInput', { inputId: 'AV_1' }]]);

// ---- typing ----
for (const w of ['hello', 'hello world', 'lofi beats', 'stranger things', 'abc 123']) {
  add('typing', [`type ${w}`, `write ${w}`, `enter text ${w}`], [['insertText', { text: w, replace: 0 }]]);
  add('typing', [`search ${w}`, `search for ${w}`], [['insertText', { text: w, replace: 0 }], ['sendEnterKey']]);
}
add('typing', ['delete', 'backspace'], [['deleteCharacters', { count: 1 }]]);
add('typing', ['clear', 'clear text', 'clear all'], [['deleteCharacters', { count: 50 }]]);

// ---- apps ----
const OPEN = ['open', 'launch', 'start', 'run', 'go to', 'switch to', 'take me to', 'put on', 'bring up', 'fire up', 'watch', 'open up', 'load', 'pull up', 'jump to', 'get me', 'show me', 'head to'];
const CLOSE = ['close', 'quit', 'kill', 'exit', 'stop', 'shut down', 'terminate', 'force quit', 'end'];
for (const [envName, apps] of Object.entries(ENV)) {
  for (const a of apps) {
    for (const name of a.say) {
      const ex = [['launch', { id: a.id }]];
      for (let i = 0; i < 6; i++) {
        const v = pick(OPEN), art = pick(['', '', 'the ', 'my ']), app = pick(['', '', ' app']);
        add('app-open', [`${v} ${art}${name}${app}`], ex, envName);
      }
      add('app-open', [name], ex, envName); add('app-open', [name], ex, envName);
      for (let i = 0; i < 4; i++) {
        const v = pick(CLOSE), art = pick(['', '', 'the ', 'my ']), app = pick(['', '', ' app']);
        add('app-close', [`${v} ${art}${name}${app}`], [['close', { id: a.id }]], envName);
      }
    }
  }
}
// "play X on <app>" opens the app (can't search inside)
for (const [t, id] of [['play lofi beats on youtube', 'youtube.leanback.v4'], ['play some music on spotify', 'spotify-beehive'], ['watch stranger things on netflix', 'netflix'], ['play the new song on youtube', 'youtube.leanback.v4']]) {
  add('app-open', [t], [['launch', { id }]], 'B');
}

// ---- chains ----
const ATOMS = [['go back', [B('BACK')]], ['volume 30', [setVol(30)]], ['go home', [B('HOME')]], ['mute', [['setMute', { mute: true }]]], ['pause', [['pause']]], ['down 2 times', dirs('down', 2)], ['hdmi 2', [['switchInput', { inputId: 'HDMI_2' }]]], ['open youtube', [['launch', { id: 'youtube.leanback.v4' }]]], ['ok', [B('ENTER')]], ['channel up', [['channelUp']]], ['screen off', [['turnOffScreen', { standbyMode: 'active' }]]]];
for (let i = 0; i < 160; i++) {
  const n = 2 + Math.floor(rnd() * 2);
  const parts = Array.from({ length: n }, () => pick(ATOMS));
  const joiner = () => pick([' and ', ' then ', ' and then ', ', ', ' and ', ' then ']);
  let text = parts[0][0]; for (let k = 1; k < n; k++) text += joiner() + parts[k][0];
  add('chain', [text], parts.flatMap((p) => p[1]), 'B');
}

// ---- things that must do NOTHING (chat, questions, noise) ----
const NEG = ['what is the weather', 'whats the weather like today', 'tell me a joke', 'who are you', 'how are you', 'what time is it', 'thank you', 'thanks a lot', 'good morning', 'i love this show', 'that was funny',
  'never mind', 'cancel', 'who won the match', 'how are you doing today', 'what channel is this', 'is it raining', 'what is the capital of france', 'hello', 'hi there', 'can you hear me', 'testing testing', 'one two three',
  'banana', 'the quick brown fox', 'i am hungry', 'whats for dinner', 'call mom', 'set an alarm for seven', 'turn on the lights', 'turn off the lights', 'order a pizza', 'play something', 'i dont know', 'maybe later',
  'what is this movie about', 'who is the actor', 'how long is this', 'remind me tomorrow', 'open the door', 'lock the door', 'delete stremio origin', 'remove youtube', 'install netflix', 'uninstall youtube',
  'wow', 'nice', 'cool', 'yes please', 'no', 'umm', 'what', 'huh', 'stop talking', 'good night everyone', 'see you later', 'what does this button do', 'where is the remote', 'my phone is ringing', 'i like pizza'];
// "yes please", "stop talking", "good night everyone" are deliberately tricky: some are allowed to act (see ALLOWED below)
for (const t of NEG) for (let i = 0; i < 3; i++) cases.push({ cat: 'ignore', text: punct(cap(wrap(t))), expect: [], env: 'B' });

// ---------- run ----------
const results = {};
const fails = [];
const ALLOWED = new Map([['yes please', [B('ENTER')]], ['stop talking', [['stop']]], ['good night everyone', [['turnOff']]]]); // acceptable readings
for (const c of cases) {
  const { tv, byName } = fakeTv(ENV[c.env]);
  let calls = [];
  try {
    const steps = parseCommands(c.text, { volume: tv.state.volume });
    if (steps) await runSteps(steps, byName);
    calls = tv.calls;
  } catch (e) { calls = [['ERROR', String(e.message)]]; }
  let ok = JSON.stringify(calls) === JSON.stringify(c.expect);
  if (!ok && c.cat === 'ignore') { const base = [...ALLOWED.keys()].find((k) => c.text.toLowerCase().includes(k)); ok = !!base && JSON.stringify(calls) === JSON.stringify(ALLOWED.get(base)); }
  const r = (results[c.cat] ??= { ok: 0, n: 0 }); r.n++; if (ok) r.ok++; else fails.push({ ...c, got: calls });
}

const total = Object.values(results).reduce((a, r) => ({ ok: a.ok + r.ok, n: a.n + r.n }), { ok: 0, n: 0 });
console.log('category       accuracy   (correct/total)');
for (const [cat, r] of Object.entries(results)) console.log(`${cat.padEnd(14)} ${(100 * r.ok / r.n).toFixed(1).padStart(5)}%     (${r.ok}/${r.n})`);
console.log(`${'OVERALL'.padEnd(14)} ${(100 * total.ok / total.n).toFixed(1).padStart(5)}%     (${total.ok}/${total.n})`);
if (fails.length) {
  console.log(`\nfirst ${Math.min(SHOW, fails.length)} misses:`);
  const seen = new Set();
  for (const f of shuffle(fails)) { const k = f.cat + f.text.toLowerCase(); if (seen.has(k)) continue; seen.add(k); if (seen.size > SHOW) break; console.log(`  [${f.cat}/${f.env}] "${f.text}"\n      want ${JSON.stringify(f.expect)}\n      got  ${JSON.stringify(f.got)}`); }
}
const worst = Object.entries(results).filter(([, r]) => r.ok / r.n < TARGET - 0.05).map(([c]) => c);
if (total.ok / total.n < TARGET || worst.length) { console.error(`\nBELOW TARGET (${TARGET * 100}% overall, ${(TARGET - 0.05) * 100}% per category)${worst.length ? `; weak: ${worst.join(', ')}` : ''}`); process.exit(1); }
console.log(`\ncorpus: ALL PASSED (${total.n} phrases, ${(100 * total.ok / total.n).toFixed(1)}%)`);
