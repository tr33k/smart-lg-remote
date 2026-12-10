import assert from 'node:assert/strict';
import { matchApp } from '../src/voice/appmatch.js';

// the real app list from the user's TV
const apps = [
  ['com.instantbits.cast.webvideo', 'Web Video Caster'], ['com.webos.app.browser', 'Web Browser'], ['com.webos.app.photovideo', 'Photo & Video'],
  ['com.webos.app.music', 'Music'], ['com.webos.app.discovery', 'LG Content Store'], ['com.webos.app.homeconnect', 'Home Dashboard'],
  ['lgchannels.home', 'LG Channels'], ['com.palmdts.devmode', 'Developer Mode'], ['com.theadelab.amclient-lg', 'Amazon Music'],
  ['org.webosbrew.hbchannel', 'Homebrew Channel'], ['tv.stremioorigin.app', 'Stremio Origin'], ['youtube.leanback.v4', 'YouTube'],
].map(([id, title]) => ({ id, title }));
const id = (q) => matchApp(q, apps)?.id ?? null;

const cases = {
  // exact / alias
  'youtube': 'youtube.leanback.v4', 'yt': 'youtube.leanback.v4', 'you tube': 'youtube.leanback.v4', 'stremio': 'tv.stremioorigin.app',
  'browser': 'com.webos.app.browser', 'web browser': 'com.webos.app.browser', 'store': 'com.webos.app.discovery', 'homebrew': 'org.webosbrew.hbchannel',
  // speech-recognition mishearings
  'stream io': 'tv.stremioorigin.app', 'strimio': 'tv.stremioorigin.app', 'stremeo': 'tv.stremioorigin.app', 'streamio': 'tv.stremioorigin.app',
  'stremio origin': 'tv.stremioorigin.app', 'stremio app': 'tv.stremioorigin.app', 'tremio': 'tv.stremioorigin.app',
  'utube': 'youtube.leanback.v4', 'youtub': 'youtube.leanback.v4', 'you toob': 'youtube.leanback.v4',
  'web browse': 'com.webos.app.browser', 'brouser': 'com.webos.app.browser', 'amazon music': 'com.theadelab.amclient-lg',
  'lg channel': 'lgchannels.home', 'home brew': 'org.webosbrew.hbchannel', 'web video caster': 'com.instantbits.cast.webvideo',
  // only sound-alike matching can get these (spelling is too far off)
  'stream you': 'tv.stremioorigin.app', 'streamyo': 'tv.stremioorigin.app', 'stremmeeoh': 'tv.stremioorigin.app', 'yootoob': 'youtube.leanback.v4',
  'content store': 'com.webos.app.discovery', 'developer mode': 'com.palmdts.devmode', 'dev mode': 'com.palmdts.devmode',
};
const wrong = Object.entries(cases).filter(([q, want]) => id(q) !== want).map(([q, want]) => `"${q}" -> ${id(q)} (wanted ${want})`);
assert.deepEqual(wrong, [], wrong.join('\n'));

// things that are NOT apps must not match (a wrong app launching is worse than "didn't catch that")
for (const q of ['tell me a joke', 'weather', 'volume', 'banana', 'netflix', 'hdmi', 'down', 'xyz']) assert.equal(id(q), null, `"${q}" matched ${id(q)}`);
console.log(`appmatch: ALL PASSED (${Object.keys(cases).length} spoken forms + negatives)`);
