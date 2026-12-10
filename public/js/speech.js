// Speech to text. Android app: the system recogniser (WebView has none). Browsers: Web Speech API (needs https).
const cap = globalThis.Capacitor;
const native = cap?.isNativePlatform?.() ? cap.registerPlugin('SpeechRecognition') : null;
const SR = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
let rec = null;

export const speechSupport = () => {
  if (native) return { ok: true };
  if (!SR) return { ok: false, why: 'Speech recognition isn’t available here. Type a command instead.' };
  if (!globalThis.isSecureContext) return { ok: false, why: 'The microphone needs the https:// address.' };
  return { ok: true };
};

/** Listen once. Resolves with the final text ('' if nothing was heard). onInterim(text) is called while speaking (browsers only). */
export async function listen(onInterim = () => {}) {
  if (native) {
    const perm = await native.requestPermissions().catch(() => ({ speechRecognition: 'denied' }));
    if (perm.speechRecognition !== 'granted') throw new Error('Microphone permission denied');
    const r = await native.start({ language: navigator.language || 'en-US', maxResults: 3, partialResults: false, popup: false });
    return (r?.matches?.[0] || '').trim();
  }
  return new Promise((resolve, reject) => {
    rec = new SR(); rec.lang = navigator.language; rec.interimResults = true; rec.maxAlternatives = 1; rec.continuous = false;
    let finalText = '';
    rec.onresult = (e) => {
      let interim = '';
      for (const r of e.results) (r.isFinal ? (finalText += r[0].transcript) : (interim += r[0].transcript));
      onInterim(interim || finalText);
    };
    rec.onerror = (e) => { if (e.error !== 'no-speech' && e.error !== 'aborted') reject(new Error(`Mic: ${e.error}`)); };
    rec.onend = () => resolve(finalText.trim());
    rec.start();
  });
}

export function stopListening() { if (native) native.stop().catch(() => {}); else rec?.stop(); }
export const speak = (text) => {
  if (!globalThis.speechSynthesis) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text); u.lang = navigator.language; speechSynthesis.speak(u);
};
