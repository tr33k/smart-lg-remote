// Voice tab: microphone (system recogniser) or typed commands, run by the offline parser.
import { $, $$, el, toast } from './dom.js';
import { backend } from './backend.js';
import { listen, stopListening, speechSupport, speak, stopSpeaking } from './speech.js';

let listening = false, ready = false;

const screen = () => $('#scr-voice');
const setState = (st) => { screen().classList.toggle('live', st === 'live'); screen().classList.toggle('busy', st === 'busy'); };

function bubble(cls, text) {
  $('#hello')?.remove(); $('#chips').hidden = true;
  const d = el('div', { className: `msg ${cls}`, textContent: text });
  $('#chat').append(d); $('#chat').scrollTop = 1e9; return d;
}

async function ask(text) {
  text = text.trim(); if (!text) return;
  bubble('me', text); $('#mic').classList.add('busy'); setState('busy'); $('#interim').textContent = 'Thinking…';
  const wait = bubble('ai wait', '…');
  try {
    const r = await backend.assistant(text);
    wait.remove(); bubble('ai', r.reply);
    if ($('#speak').checked) speak(r.reply);
  } catch (e) { wait.remove(); bubble('ai err', e.message); }
  finally { $('#mic').classList.remove('busy'); setState(listening ? 'live' : ''); if (!listening) $('#interim').textContent = ''; }
}

export function openVoice() {
  if (ready) return; ready = true;
  const s = speechSupport();
  $('#voicehint').textContent = s.ok ? 'Tap the microphone and speak.' : s.why;
}

export function initVoice() {
  $('#mic').onclick = async () => {
    const s = speechSupport();
    if (!s.ok) return toast(s.why, true);
    if (listening) { stopListening(); return; }
    stopSpeaking();
    listening = true; $('#mic').classList.add('live'); setState('live'); $('#interim').textContent = 'Listening…';
    try { const text = await listen((t) => { $('#interim').textContent = t; }); if (text) ask(text); }
    catch (e) { toast(e.message, true); }
    finally { listening = false; $('#mic').classList.remove('live'); if (!$('#mic').classList.contains('busy')) { setState(''); $('#interim').textContent = ''; } }
  };
  for (const c of $$('#chips button')) c.onclick = () => ask(c.textContent);
  $('#say').onsubmit = (e) => { e.preventDefault(); const t = $('#saytext').value; $('#saytext').value = ''; ask(t); };
}
