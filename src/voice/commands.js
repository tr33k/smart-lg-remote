// Instant, offline voice-remote commands ("down three times", "volume 20", "take me back to the home page", "stremio").
// parseCommands() returns a list of steps, or null when a part is not understood.
import { z } from 'zod';

const ONES = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

function numberWords(t) {
  t = t.replace(/\bonce\b/g, '1 time').replace(/\btwice\b/g, '2 times').replace(/\bthrice\b/g, '3 times');
  t = t.replace(/\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[ -](one|two|three|four|five|six|seven|eight|nine))?\b/g,
    (_, a, b) => String(TENS[a] + (b ? ONES[b] : 0)));
  t = t.replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen)\b/g, (w) => String(ONES[w]));
  return t;
}

// Speech recognisers add politeness, hesitation and "I want you to ...". Strip it so the real command is left.
const LEAD_FILLER = /^(?:(?:(?:okay|ok|yeah|yes)(?![\s,]*(?:then|and|$))|so|um|uh|alright|all right|well|hmm|now|hey|hi|then)[\s,]+)+(?=\S)/;
const INTENT = /^(?:(?:i\s+(?:want|need|wanna|would like|d like|ll like)(?:\s+you)?(?:\s+to)?|i\s+wanna|lets|let us|go ahead and|try to|you should|how about|what about|can we|we should|i\s+think\s+(?:you\s+)?should)\s+)+(?=\S)/;

export function normalize(text) {
  let t = String(text || '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9+&\s,;-]/g, ' ');
  t = numberWords(t);
  t = t.replace(/\b(apple|live|sling|fire|android|google|pluto) tv\b/g, '$1tv'); // keep "tv" inside app names
  t = t.replace(/\bphotos? and videos?\b/g, 'photo&video');                       // an app name that contains "and"
  t = t.replace(/\b(please|kindly|could you|can you|would you|will you|just|for me|on the tv|on tv|the tv|my tv|tv|thanks|thank you|right now|now|again|lets|let us)\b/g, ' ');
  t = t.replace(/\bh d m i\b/g, 'hdmi').replace(/\bhdmi (?:to|too)\b/g, 'hdmi 2');
  t = t.replace(/\s+/g, ' ').trim();
  t = t.replace(LEAD_FILLER, '').replace(INTENT, '').replace(LEAD_FILLER, '');
  return t.replace(/\s+/g, ' ').replace(/^[\s,;-]+|[\s,;-]+$/g, '').trim();
}

const DIRS = { up: 'UP', down: 'DOWN', left: 'LEFT', right: 'RIGHT' };
const GO = '(?:(?:go|take me|bring me|get me|send me|return|navigate|head|come|jump|switch|move|bring up|pull up|show me|show|open up|open)\\s+)?';
const KEYWORDS = [
  [/^(?:ok|okay|select|enter|click|choose|confirm|press ok|press enter|tap|select it|click it|that one|this one|choose this|choose it|choose that|pick this|pick it|yes|yeah)$/, 'ENTER', 'OK'],
  // "home" must be tried before "back": "back to the home page" is a Home request
  [new RegExp(`^${GO}(?:back\\s+)?(?:to\\s+)?(?:the\\s+)?(?:home\\s?(?:page|screen|menu|view)?|main\\s?menu|start\\s?(?:screen|menu|page)|launcher|dashboard)$`), 'HOME', 'Home'],
  [/^(?:(?:go|step|navigate|take me|head|move)\s+)?back(?:\s+(?:1|one|a)\s+(?:step|screen|page|level))?(?:\s+button)?$|^(?:previous|prior)(?:\s+(?:screen|page|menu))?$|^return(?:\s+back)?$|^go (?:to )?(?:the )?previous(?: screen| page)?$/, 'BACK', 'Back'],
  [/^(?:exit|quit|close|leave|get out)(?:\s+(?:of\s+)?(?:the|this))?(?:\s+(?:app|application|window|screen|page|one))?$/, 'EXIT', 'Exit'],
  [/^(?:menu|settings|open menu|open settings|show menu|show settings|options)$/, 'MENU', 'Menu'],
  [/^(?:info|information|show info|more info)$/, 'INFO', 'Info'],
  [/^(?:press |hit |push )?(red|green|yellow|blue)(?: button| key)?$/, null, null],
];
const OBJ = '(?:\\s+(?:it|this|that|the\\s+(?:video|movie|show|song|music|playback|episode|stream)|playback|video|movie|music))?';
const MEDIA = [
  [new RegExp(`^(?:play|resume|continue|unpause|keep playing|start playing)${OBJ}$`), 'play', 'Playing'],
  [new RegExp(`^pause${OBJ}$`), 'pause', 'Paused'],
  [new RegExp(`^stop${OBJ}$`), 'stop', 'Stopped'],
  [new RegExp(`^(?:rewind|go back a bit|back a bit|skip back)${OBJ}$`), 'rewind', 'Rewinding'],
  [new RegExp(`^(?:fast forward|forward|skip|skip ahead|skip forward|go forward)${OBJ}$`), 'fastForward', 'Fast forwarding'],
];

// Words that mean "this is a question or chat, not an app name".
const NOT_APP = new Set(('what whats who whos why how when where which is are do does did can could would will tell give say explain hello hi hey thanks thank '
  + 'yes no maybe sure nothing test testing please sorry help stop wait cancel nevermind never mind okay ok dim brighten').split(' '));

const APP_VERB = '(?:open up|open|launch|start up|start|run|play|watch|show me|show|load|bring up|pull up|fire up|put on|switch to|go to|take me to|get me|jump to|navigate to|head to|go on)';

function step(action, args, say, extra = {}) { return { action, args, say, ...extra }; }

function amountWord(t) { return /\b(much|lot|way|loads|heaps)\b/.test(t) ? 15 : /\b(bit|little|slightly|tad|notch|touch)\b/.test(t) ? 3 : 5; }

function parseSegment(t, ctx) {
  let m;
  if (!t || t.length > 90) return null;

  // directions: "down", "down 3", "right 2 times", "go left twice"
  if ((m = t.match(/^(?:go |move |press |scroll |navigate |hit )?(up|down|left|right)(?: (\d{1,2}))?(?: times?)?$/))) {
    const n = Math.min(+m[2] || 1, 15);
    return [step('press_sequence', { buttons: Array(n).fill(DIRS[m[1]]), delay_ms: 300 }, `${m[1]}${n > 1 ? ` ${n}` : ''}`)];
  }

  // single keys
  for (const [re, key, say] of KEYWORDS) {
    const k = t.match(re);
    if (!k) continue;
    return [step('press_button', { button: key ?? k[1].toUpperCase() }, say ?? k[1])];
  }

  // media
  for (const [re, command, say] of MEDIA) if (re.test(t)) return [step('media_control', { command }, say)];

  // volume: absolute ("volume 20", "set the volume to 20 percent", "make it 20")
  if ((m = t.match(/^(?:set |make |put |change )?(?:the )?(?:volume|vol|sound|audio)(?: level)?(?: to| at)? (\d{1,3})(?: percent)?$/)) || (m = t.match(/^(\d{1,3}) volume$/))) {
    const v = Math.min(+m[1], 100);
    return [step('set_volume', { volume: v }, `Volume ${v}`)];
  }
  // volume: relative with a number ("volume up 5", "turn it up by 10")
  if ((m = t.match(/^(?:volume |vol |turn (?:it |the volume |the sound )?|sound )(up|down)(?: by)?(?: (\d{1,2}))?$/)) || (m = t.match(/^turn (up|down)(?: the)?(?: volume| sound)?(?: by (\d{1,2}))?$/))) {
    return [volumeDelta(m[1] === 'up' ? 1 : -1, +m[2] || 5, ctx)];
  }
  // volume: however people say it ("turn it down a bit", "its too loud", "i cant hear anything", "make it louder")
  if (t.length <= 50 && !/\d/.test(t)) {
    const talksVolume = /\b(volume|sound|audio|loud|louder|quiet|quieter|softer|hear)\b/.test(t)
      || /^(?:turn|bring|take|put|crank|bump|make|pump|push)\s+(?:it\s+|the\s+)?(?:up|down)(?:\s+(?:a\s+)?(?:bit|little|lot|notch|touch|tad|slightly|much|way\s+\w+))?$/.test(t)
      || /^(?:raise|lower|increase|decrease|reduce)(?:\s+(?:it|the\s+(?:volume|sound)))?\b/.test(t);
    if (talksVolume) {
      let dir = 0;
      if (/\bcant hear\b|\btoo (?:quiet|low|soft)\b|\bnot loud enough\b/.test(t)) dir = 1;
      else if (/\btoo loud\b|\bso loud\b|\bhurts\b/.test(t)) dir = -1;
      else if (/\b(up|louder|higher|raise|increase|crank|pump|bump)\b/.test(t)) dir = 1;
      else if (/\b(down|quieter|softer|lower|decrease|reduce)\b/.test(t)) dir = -1;
      if (dir) return [volumeDelta(dir, amountWord(t), ctx)];
    }
  }
  if (/^(?:mute|silence)(?: it| the sound| the audio| the volume)?$|^(?:shut up|be quiet)$/.test(t)) return [step('set_mute', { mute: true }, 'Muted')];
  if (/^unmute(?: it| the sound| the audio)?$|^(?:sound|audio) on$|^turn (?:the )?(?:sound|audio|volume) back on$/.test(t)) return [step('set_mute', { mute: false }, 'Unmuted')];

  // channels
  if ((m = t.match(/^(?:channel|ch) (up|down)$/)) || (m = t.match(/^(next|previous|last) channel$/))) {
    const up = m[1] === 'up' || m[1] === 'next';
    return [step('channel_step', { direction: up ? 'up' : 'down' }, up ? 'Channel up' : 'Channel down')];
  }
  if ((m = t.match(/^(?:channel|ch|go to channel|switch to channel|change to channel) (\d{1,4})$/))) {
    return [step('press_sequence', { buttons: [...m[1]].concat('ENTER'), delay_ms: 300 }, `Channel ${m[1]}`)];
  }

  // screen / power (screen first: "turn off the screen")
  if (/^(?:turn |switch )?(?:off )?(?:the )?(?:screen|display)(?: off)?$/.test(t) && /off/.test(t)) return [step('screen_off', {}, 'Screen off')];
  if (/^(?:turn |switch )?(?:on )?(?:the )?(?:screen|display)(?: on)?$/.test(t) && /\bon\b/.test(t)) return [step('screen_on', {}, 'Screen on')];
  if (/^(?:turn off|turn it off|switch off|switch it off|power off|power down|shut down|shutdown|shut it down|go to sleep|sleep|good night|goodnight)$/.test(t)) return [step('power_off', {}, 'Turning off')];
  if (/^(?:turn on|turn it on|switch on|switch it on|power on|wake up|wake)$/.test(t)) return [step('power_on', {}, 'Turning on')];

  // inputs
  if ((m = t.match(/^(?:(?:switch|go|change|set|open|take me|use|select|put|pick|choose|input|source|the|to|my)\s+)*(hdmi ?(\d)|av|component)(?: input| source)?$/))) {
    const id = m[2] ? `HDMI_${m[2]}` : m[1] === 'av' ? 'AV_1' : 'COMP_1';
    return [step('switch_input', { id }, `Switching to ${id.replace('_', ' ')}`)];
  }

  // typing into a focused text field
  if ((m = t.match(/^(?:type|write|enter text) (.+)$/))) return [step('send_text', { text: m[1].slice(0, 200), submit: false }, `Typing ${m[1].slice(0, 30)}`)];
  if ((m = t.match(/^search(?: for)? (.+)$/))) return [step('send_text', { text: m[1].slice(0, 200), submit: true }, `Searching ${m[1].slice(0, 30)}`)];
  if (/^(delete|backspace)$/.test(t)) return [step('delete_text', { count: 1 }, 'Deleted')];
  if (/^(clear|clear text|clear all)$/.test(t)) return [step('delete_text', { count: 50 }, 'Cleared')];

  // close an app: "close stremio origin", "quit youtube", "kill netflix"
  if ((m = t.match(/^(?:close|quit|exit|kill|stop|end|terminate|shut down|shut|force quit)(?: down)?(?: (?:the|my))? (.+?)(?: (?:app|application))?$/)) && !/^(?:it|this|that|one|screen|page|window)$/.test(m[1])) {
    return [step('close_app', { name: m[1] }, `Closing ${m[1]}`)];
  }

  // apps: "open stremio", "put on netflix", "take me to youtube", "play something on youtube"
  const av = new RegExp(`^${APP_VERB}(?:\\s+me)?(?:\\s+(?:the|my|to))?\\s+(.+?)(?:\\s+(?:app|application|channel))?$`);
  if ((m = t.match(av))) {
    const inApp = m[1].match(/^(.+?) (?:on|in|using|with|from) (.+)$/); // "play lofi beats on youtube" -> open YouTube
    if (inApp) {
      return [step('open_app', { name: inApp[2].replace(/^(?:the|my)\s+/, '') }, `Opening ${inApp[2]}`,
        { note: `I can’t search inside apps yet, so I opened it; pick “${inApp[1]}” there.` })];
    }
    return [step('open_app', { name: m[1] }, `Opening ${m[1]}`)];
  }

  // a bare app name: "stremio", "youtube", "amazon music" (anything that is not an app just gets "didn't catch that")
  const words = t.split(' ');
  if (words.length <= 3 && /^[a-z0-9& ]+$/.test(t) && !NOT_APP.has(words[0]) && t.length >= 2 && !/^\d+$/.test(t)) {
    return [step('open_app', { name: t, exact: true }, `Opening ${t}`, { soft: true })];
  }
  return null;
}

function volumeDelta(sign, amount, ctx) {
  const cur = ctx?.volume;
  if (typeof cur === 'number') {
    const v = Math.max(0, Math.min(100, cur + sign * amount));
    return step('set_volume', { volume: v }, `Volume ${v}`);
  }
  return step('volume_step', { direction: sign > 0 ? 'up' : 'down' }, sign > 0 ? 'Louder' : 'Quieter');
}

export function parseCommands(text, ctx = {}) {
  const t = normalize(text);
  if (!t) return null;
  const parts = t.split(/\s*(?:,|;|\band then\b|\bthen\b|\band\b)\s*/).filter(Boolean);
  const steps = [];
  for (const raw of parts) {
    const part = raw.replace(LEAD_FILLER, '').replace(INTENT, '').replace(LEAD_FILLER, '').trim();
    const s = parseSegment(part, ctx);
    if (!s) return null; // anything unknown: ask the user to rephrase
    steps.push(...s);
  }
  return steps.length && steps.length <= 6 ? steps : null;
}

// Run steps through the same validated actions the API uses.
export async function runSteps(steps, byName) {
  const done = []; const said = [];
  for (const s of steps) {
    const a = byName.get(s.action);
    const parsed = a && z.object(a.input).safeParse(s.args);
    if (!parsed?.success) { done.push({ name: s.action, input: s.args, ok: false }); said.push("Sorry, I couldn't do that."); break; }
    try {
      const r = await a.run(parsed.data);
      done.push({ name: s.action, input: s.args, ok: true });
      said.push(s.action === 'open_app' && r?.title ? `Opening ${r.title}` : s.action === 'close_app' && r?.title ? `Closed ${r.title}` : s.say);
      if (s.note) said.push(s.note);
    } catch (e) {
      done.push({ name: s.action, input: s.args, ok: false });
      if (s.soft) said.push(`Sorry, I didn’t catch “${s.args.name}”.`);
      else said.push(e.message.split('. Installed apps')[0]);
      break;
    }
  }
  const text = said.map((x) => x.replace(/[.\s]+$/, '')).join('. ');
  return { reply: text + '.', actions: done, local: true };
}
