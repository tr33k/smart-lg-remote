// Spoken sentence -> parser -> real actions -> (fake) TV requests, using the user's real installed-app list.
import assert from 'node:assert/strict';
import { parseCommands, runSteps } from '../src/voice/commands.js';
import { buildActions } from '../src/tv/actions.js';

const launchPoints = [
  ['com.instantbits.cast.webvideo', 'Web Video Caster'], ['com.webos.app.browser', 'Web Browser'], ['com.webos.app.photovideo', 'Photo & Video'],
  ['com.webos.app.music', 'Music'], ['com.webos.app.discovery', 'LG Content Store'], ['lgchannels.home', 'LG Channels'],
  ['com.theadelab.amclient-lg', 'Amazon Music'], ['org.webosbrew.hbchannel', 'Homebrew Channel'], ['tv.stremioorigin.app', 'Stremio Origin'], ['youtube.leanback.v4', 'YouTube'],
].map(([id, title]) => ({ id, title, icon: null }));

const sent = [];
const tv = {
  state: { volume: 20 },
  request: async (uri, payload) => { sent.push([uri.split('/').slice(-1)[0], payload]); return uri.includes('listLaunchPoints') ? { launchPoints } : {}; },
  button: async (b) => { sent.push(['button', b]); },
};
const byName = new Map(buildActions(tv).map((a) => [a.name, a]));
const say = async (text) => { sent.length = 0; const steps = parseCommands(text, { volume: tv.state.volume }); assert.ok(steps, `"${text}" not understood`); const r = await runSteps(steps, byName); return { r, calls: sent.filter(([u]) => u !== 'listLaunchPoints') }; };

// the phrases that failed for the user, plus mishearings
for (const [text, appId, title] of [
  ['open stremio', 'tv.stremioorigin.app', 'Stremio Origin'], ['stremio', 'tv.stremioorigin.app', 'Stremio Origin'], ['launch stream io', 'tv.stremioorigin.app', 'Stremio Origin'],
  ['can you please open the strimio app', 'tv.stremioorigin.app', 'Stremio Origin'], ['put on youtube', 'youtube.leanback.v4', 'YouTube'], ['yt', 'youtube.leanback.v4', 'YouTube'],
  ['take me to the web browser', 'com.webos.app.browser', 'Web Browser'], ['photos and videos', 'com.webos.app.photovideo', 'Photo & Video'],
]) {
  const { r, calls } = await say(text);
  assert.deepEqual(calls, [['launch', { id: appId }]], text);
  assert.equal(r.reply, `Opening ${title}.`, text);
}
for (const t of ['back to homepage', 'take me back to the home page']) assert.deepEqual((await say(t)).calls, [['button', 'HOME']], t);
assert.deepEqual((await say('go back')).calls, [['button', 'BACK']]);

// an unknown name does NOT launch anything and answers politely
const miss = await say('banana');
assert.deepEqual(miss.calls, []);
assert.match(miss.r.reply, /didn.t catch .banana./);
// a real app plus an unknown one: stops before doing anything surprising
const two = await say('open netflix');
assert.deepEqual(two.calls, []); assert.match(two.r.reply, /netflix. is not installed/i);
// "play X on youtube" opens YouTube and says it can't search
const pl = await say('play lofi beats on youtube');
assert.deepEqual(pl.calls, [['launch', { id: 'youtube.leanback.v4' }]]); assert.match(pl.r.reply, /Opening YouTube\..*lofi beats/);
// closing: by name, resolves to the right app id and calls the TV's close
for (const [text, id, title] of [['close stremio origin', 'tv.stremioorigin.app', 'Stremio Origin'], ['quit youtube', 'youtube.leanback.v4', 'YouTube'], ['kill stremio', 'tv.stremioorigin.app', 'Stremio Origin']]) {
  const { r, calls } = await say(text);
  assert.deepEqual(calls, [['close', { id }]], text); assert.equal(r.reply, `Closed ${title}.`, text);
}
// unknown app to close -> nothing is sent
const noClose = await say('close banana');
assert.deepEqual(noClose.calls, []); assert.match(noClose.r.reply, /banana. is not installed/);
// an unknown verb + an app name must NOT open the app
for (const t of ['delete stremio origin', 'remove youtube', 'banana youtube']) {
  const x = await say(t); assert.deepEqual(x.calls, [], `"${t}" should not launch anything, got ${JSON.stringify(x.calls)}`);
}
console.log('voice-e2e: ALL PASSED');
