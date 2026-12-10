import assert from 'node:assert/strict';
import { parseCommands, normalize, runSteps } from '../src/voice/commands.js';

const P = (t, ctx) => parseCommands(t, ctx)?.map((s) => [s.action, s.args]) ?? null;
const one = (t, action, args, ctx) => assert.deepEqual(P(t, ctx), [[action, args]], `"${t}"`);
const btn = (t, button) => one(t, 'press_button', { button });
const dirs = (n, d) => ({ buttons: Array(n).fill(d), delay_ms: 300 });

// directions
one('down', 'press_sequence', dirs(1, 'DOWN'));
one('Go down 3 times', 'press_sequence', dirs(3, 'DOWN'));
one('right twice', 'press_sequence', dirs(2, 'RIGHT'));
one('move left three times please', 'press_sequence', dirs(3, 'LEFT'));
one('scroll down 40', 'press_sequence', dirs(15, 'DOWN')); // capped
// keys
for (const [t, b] of [['ok', 'ENTER'], ['Select', 'ENTER'], ['go back', 'BACK'], ['back', 'BACK'], ['go home', 'HOME'], ['home screen', 'HOME'], ['exit', 'EXIT'], ['menu', 'MENU'], ['red', 'RED'], ['press ok', 'ENTER']]) btn(t, b);
// media
one('pause', 'media_control', { command: 'pause' }); one('play', 'media_control', { command: 'play' });
one('fast forward', 'media_control', { command: 'fastForward' }); one('rewind', 'media_control', { command: 'rewind' });
// volume
one('volume 20', 'set_volume', { volume: 20 }); one('set the volume to twenty five', 'set_volume', { volume: 25 });
one('volume to 150', 'set_volume', { volume: 100 });
one('volume up', 'set_volume', { volume: 25 }, { volume: 20 });
one('volume down 10', 'set_volume', { volume: 10 }, { volume: 20 });
one('turn it up', 'set_volume', { volume: 25 }, { volume: 20 });
one('turn up the volume', 'set_volume', { volume: 25 }, { volume: 20 });
one('a bit louder', 'set_volume', { volume: 23 }, { volume: 20 });
one('much quieter', 'set_volume', { volume: 5 }, { volume: 20 });
one('quieter', 'set_volume', { volume: 0 }, { volume: 3 }); // clamped
one('louder', 'volume_step', { direction: 'up' }); // volume unknown -> step
one('mute', 'set_mute', { mute: true }); one('unmute', 'set_mute', { mute: false });
// channels, power, screen
one('channel up', 'channel_step', { direction: 'up' }); one('previous channel', 'channel_step', { direction: 'down' });
one('channel 12', 'press_sequence', { buttons: ['1', '2', 'ENTER'], delay_ms: 300 });
one('turn off the TV', 'power_off', {}); one('please turn off', 'power_off', {}); one('turn on', 'power_on', {});
one('turn off the screen', 'screen_off', {}); one('screen on', 'screen_on', {});
// inputs
one('switch to HDMI 2', 'switch_input', { id: 'HDMI_2' }); one('hdmi1', 'switch_input', { id: 'HDMI_1' }); one('open hdmi 2', 'switch_input', { id: 'HDMI_2' });
one('go to AV', 'switch_input', { id: 'AV_1' });
// apps
one('open YouTube', 'open_app', { name: 'youtube' }); one('launch the browser', 'open_app', { name: 'browser' });
one('open stremio app', 'open_app', { name: 'stremio' }); one('please open Apple TV', 'open_app', { name: 'appletv' });
one('go to the store', 'open_app', { name: 'store' });
// typing
one('type hello world', 'send_text', { text: 'hello world', submit: false });
one('search for lofi beats', 'send_text', { text: 'lofi beats', submit: true });
one('delete', 'delete_text', { count: 1 });
// multiple commands
assert.deepEqual(P('volume 15 and open youtube'), [['set_volume', { volume: 15 }], ['open_app', { name: 'youtube' }]]);
assert.deepEqual(P('go down twice, then ok'), [['press_sequence', dirs(2, 'DOWN')], ['press_button', { button: 'ENTER' }]]);
assert.equal(parseCommands('home and back and exit and menu and info and red and blue')?.length ?? 0, 0); // >6 steps refused
// not understood -> null (questions / chat never become commands)
for (const t of ['', 'what is the weather', 'whats the weather like', 'tell me a joke', 'open youtube and tell me a joke', 'who won the match', 'how are you doing today']) assert.equal(parseCommands(t), null, `"${t}"`);
assert.equal(normalize('Hey, can you PLEASE turn it up?'), 'turn it up');

// ---- natural phrasing ----
const home = [['press_button', { button: 'HOME' }]];
for (const t of ['back to homepage', 'go back to the home page', 'take me back to the home screen', 'take me home', 'i want to go to the home screen', 'can you please go to home', 'go to the main menu', 'home page', 'okay home', 'bring up the home menu']) assert.deepEqual(P(t), home, `"${t}"`);
const back = [['press_button', { button: 'BACK' }]];
for (const t of ['back', 'go back', 'go back one step', 'previous screen', 'take me back', 'okay go back', 'return']) assert.deepEqual(P(t), back, `"${t}"`);
for (const t of ['close the app', 'exit this app', 'get out of this']) assert.deepEqual(P(t), [['press_button', { button: 'EXIT' }]], `"${t}"`);
const app = (name) => [['open_app', { name }]];
const noExact = (r) => r?.map(([a, args]) => [a, Object.fromEntries(Object.entries(args).filter(([k]) => k !== 'exact'))]); // bare names add exact:true
for (const [t, n] of [['stremio', 'stremio'], ['open stremio', 'stremio'], ['can you open stremio please', 'stremio'], ['i want to open stremio', 'stremio'], ['launch stream io', 'stream io'],
  ['put on netflix', 'netflix'], ['take me to youtube', 'youtube'], ['go to the browser', 'browser'], ['watch youtube', 'youtube'], ['youtube', 'youtube'],
  ['okay open the web browser', 'web browser'], ['start the amazon music app', 'amazon music'], ['photos and videos', 'photo&video'], ['bring up the store', 'store']]) assert.deepEqual(noExact(P(t)), app(n), `"${t}"`);
// "play X on <app>" opens the app and says it cannot search inside
assert.deepEqual(P('play lofi beats on youtube'), app('youtube'));
assert.match(parseCommands('play lofi beats on youtube')[0].note, /lofi beats/);
// volume, said like a person
const vol = (t, v, from = 20) => assert.deepEqual(P(t, { volume: from }), [['set_volume', { volume: v }]], `"${t}"`);
vol('turn it down a bit', 17); vol('turn the volume down', 15); vol('make it a lot louder', 35); vol('its too loud', 15); vol('i cant hear anything', 25); vol('bring the volume up a little', 23);
vol('set the volume to 30 percent', 30, 5); vol('could you raise the volume', 25);
// chains with filler
assert.deepEqual(P('go back and then open stremio'), [['press_button', { button: 'BACK' }], ['open_app', { name: 'stremio' }]]);
assert.deepEqual(P('okay so go home and open youtube'), [...home, ...app('youtube')]);
// unknown single words become a "soft" app request: they run as an app open and fail politely at runtime
assert.equal(parseCommands('banana')[0].soft, true);
assert.equal(parseCommands('turn it up')[0].soft, undefined);

// closing apps by name (never confused with opening, never with the Exit key)
assert.deepEqual(P('close stremio origin'), [['close_app', { name: 'stremio origin' }]]);
assert.deepEqual(P('can you quit youtube please'), [['close_app', { name: 'youtube' }]]);
assert.deepEqual(P('kill the stremio app'), [['close_app', { name: 'stremio' }]]);
assert.deepEqual(P('stop youtube'), [['close_app', { name: 'youtube' }]]);
for (const t of ['close the app', 'close this', 'exit', 'quit']) assert.deepEqual(P(t), [['press_button', { button: 'EXIT' }]], t);
assert.deepEqual(P('stop'), [['media_control', { command: 'stop' }]]);
assert.deepEqual(P('stop the movie'), [['media_control', { command: 'stop' }]]);
// the catch-all only opens when the WHOLE phrase is an app name
assert.deepEqual(P('stremio'), [['open_app', { name: 'stremio', exact: true }]]);

// runSteps: uses validated actions, short spoken reply, stops at first failure
const log = [];
const byName = new Map([
  ['set_volume', { input: (await import('zod')).z.object({ volume: (await import('zod')).z.number().int().min(0).max(100) }).shape, run: async (a) => { log.push(['set_volume', a]); return {}; } }],
  ['open_app', { input: { name: (await import('zod')).z.string() }, run: async ({ name }) => { if (name === 'netflix') throw new Error('"netflix" is not installed on this TV. Installed apps: A, B'); log.push(['open_app', name]); return { title: 'YouTube' }; } }],
]);
let r = await runSteps(parseCommands('volume 30 and open youtube'), byName);
assert.equal(r.reply, 'Volume 30. Opening YouTube.'); assert.deepEqual(r.actions.map((a) => a.ok), [true, true]);
r = await runSteps(parseCommands('open netflix and volume 10'), byName);
assert.equal(r.reply, '"netflix" is not installed on this TV.'); assert.deepEqual(r.actions.map((a) => a.ok), [false]); // stopped after failure
assert.equal(log.length, 2);
console.log('commands: ALL PASSED');
