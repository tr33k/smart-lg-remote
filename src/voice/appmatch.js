// Match a spoken app name ("yt", "prime", "hotstar") to one of the TV's installed apps.
const norm = (s) => String(s || '').toLowerCase().replace(/&/g, 'and').replace(/\+/g, 'plus').replace(/[^a-z0-9]/g, '');

// Each group: spoken variants -> keywords that must appear in the installed app's title.
const GROUPS = [
  { say: ['yt', 'youtube', 'you tube', 'utube'], title: ['youtube'] },
  { say: ['netflix', 'nflx'], title: ['netflix'] },
  { say: ['prime', 'prime video', 'amazon prime', 'amazon video', 'amazon', 'primevideo'], title: ['primevideo', 'amazonprime'] },
  { say: ['disney', 'disney plus', 'disney+'], title: ['disneyplus', 'disney'] },
  { say: ['hotstar', 'jio hotstar', 'jiohotstar', 'star'], title: ['hotstar', 'jiohotstar'] },
  { say: ['jio cinema', 'jiocinema'], title: ['jiocinema'] },
  { say: ['sony liv', 'sonyliv'], title: ['sonyliv'] },
  { say: ['zee5', 'zee 5', 'zee'], title: ['zee5'] },
  { say: ['spotify'], title: ['spotify'] },
  { say: ['music', 'amazon music'], title: ['amazonmusic', 'music'] },
  { say: ['hulu'], title: ['hulu'] },
  { say: ['hbo', 'max', 'hbo max'], title: ['hbomax', 'max', 'hbo'] },
  { say: ['apple tv', 'appletv', 'apple'], title: ['appletv'] },
  { say: ['plex'], title: ['plex'] },
  { say: ['twitch'], title: ['twitch'] },
  { say: ['browser', 'web browser', 'internet', 'chrome'], title: ['webbrowser'] },
  { say: ['photos', 'videos', 'gallery', 'photo and video'], title: ['photoandvideo'] },
  { say: ['store', 'content store', 'app store', 'lg store'], title: ['contentstore'] },
  { say: ['homebrew', 'homebrew channel'], title: ['homebrewchannel'] },
  { say: ['live tv', 'channels', 'lg channels'], title: ['lgchannels'] },
  { say: ['cast', 'web video caster', 'caster'], title: ['webvideocaster'] },
  { say: ['stremio'], title: ['stremio'] },
];

// --- loose matching for speech-recognition mistakes ("stream io", "strimio", "net flicks") ---
const STOP = new Set(['the', 'a', 'an', 'app', 'application', 'my', 'please', 'on', 'tv', 'to', 'of', 'and', 'channel']);

// Plain edit distance (insert / delete / replace / swap).
function lev(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length; if (!m || !n) return Math.max(m, n);
  let prev2 = null, prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], prev2[j - 2] + 1);
    }
    prev2 = prev; prev = cur;
  }
  return prev[n];
}
const sim = (a, b) => 1 - lev(a, b) / Math.max(a.length, b.length);

// Rough "how it sounds" key: stremio ~ stream io ~ strimio -> "strm"; netflix ~ net flicks -> "ntfls".
function sound(w) {
  let t = String(w).toLowerCase().replace(/[^a-z]/g, '');
  if (!t) return '';
  t = t.replace(/ph/g, 'f').replace(/ck/g, 'k').replace(/kn/g, 'n').replace(/wr/g, 'r').replace(/qu/g, 'kw')
    .replace(/c(?=[eiy])/g, 's').replace(/c/g, 'k').replace(/q/g, 'k').replace(/x/g, 'ks').replace(/z/g, 's').replace(/dg/g, 'j');
  const first = t[0];
  t = first + t.slice(1).replace(/[aeiouyhw]/g, '');
  return t.replace(/(.)\1+/g, '$1');
}

// The words a user could use for an app: the whole title, each word of it, and the app id's name.
function nameForms(app) {
  const title = String(app.title || '');
  const full = norm(title);
  const words = title.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !STOP.has(w));
  const idName = norm(String(app.id || '').split('.').filter((x) => !['com', 'webos', 'app', 'org', 'tv', 'net', 'io', 'palm', 'lge', 'v4', 'leanback'].includes(x)).join(''));
  return { full, words, idName };
}

function fuzzyScore(q, forms) {
  let best = 0;
  const targets = [forms.full, ...forms.words, forms.idName].filter((x) => x && x.length >= 3);
  for (const t of targets) {
    if (t === q) best = Math.max(best, 66);
    const sq = sound(q), st = sound(t);
    if (q.length >= 4 && sq.length >= 3 && sq === st) best = Math.max(best, 68);
    if (q.length >= 4) {
      const sm = sim(q, t);
      if (sm >= 0.8) best = Math.max(best, 55 + (sm - 0.8) * 60);          // 55..67
      else if (sm >= 0.7 && q.length >= 5 && Math.abs(q.length - t.length) <= 2) best = Math.max(best, 52);
    }
    // joined words ("stream io" -> "streamio") against a title word's sound
    if (q.length >= 5 && sound(q) === st && st.length >= 3) best = Math.max(best, 66);
  }
  return best;
}

function exactish(q, apps, items, keywordSets) {
  let best = null;
  const consider = (item, score) => { if (!best || score > best.score) best = { app: item.app, score }; };
  const keywords = keywordSets;
  for (const it of items) {
    if (it.t === q) consider(it, 100);
    if (keywords.some((k) => it.t === k)) consider(it, 95);
    if (keywords.some((k) => it.t.includes(k))) consider(it, 80);
    if (it.t.startsWith(q)) consider(it, 70);
    if (q.length >= 3 && it.t.includes(q)) consider(it, 60);
    if (it.t.length >= 4 && q.includes(it.t)) consider(it, 50);
  }
  return best;
}

// strict mode: take the normal match, but only if every meaningful word the person said belongs to that app
function covers(app, rawQuery) {
  const toks = rawQuery.toLowerCase().replace(/&/g, ' and ').replace(/\+/g, ' plus ').split(/[^a-z0-9]+/).filter((w) => w && !STOP.has(w));
  const title = norm(app.title);
  const words = new Set(String(app.title).toLowerCase().replace(/&/g, ' and ').replace(/\+/g, ' plus ').split(/[^a-z0-9]+/).filter(Boolean).map(norm));
  for (const g of GROUPS) if (g.title.some((k) => title.includes(norm(k)))) for (const sy of g.say) for (const w of sy.toLowerCase().split(/[^a-z0-9]+/)) if (w) words.add(norm(w));
  const forms = nameForms(app);
  if (toks.length > 0 && fuzzyScore(norm(toks.join('')), forms) >= 55) return true; // whole phrase is a close spelling ("net flix", "spot if i")
  return toks.length > 0 && toks.every((w) => {
    const n = norm(w);
    if (words.has(n)) return true;
    if (n.length >= 3 && [...words].some((x) => x.startsWith(n))) return true;     // "dev" -> developer
    return fuzzyScore(n, forms) >= 70;                                              // "strimio" -> stremio
  });
}

export function matchApp(query, apps, { exact = false } = {}) {
  if (exact) { const hit = matchApp(query, apps); return hit && covers(hit, String(query)) ? hit : null; }
  const raw = String(query || '').toLowerCase().replace(/&/g, ' and ').replace(/\+/g, ' plus ');
  const q = norm(raw);
  if (!q) return null;
  const items = apps.map((a) => ({ app: a, t: norm(a.title), forms: nameForms(a) }));

  // candidate spellings: the whole thing, then each meaningful word, then neighbouring word pairs ("stream" + "io")
  const toks = raw.split(/[^a-z0-9]+/).filter((w) => w && !STOP.has(w));
  const cands = [{ q, pen: 0 }];
  for (const w of toks) if (norm(w) !== q && norm(w).length >= 3) cands.push({ q: norm(w), pen: 6 });
  for (let i = 0; i + 1 < toks.length; i++) cands.push({ q: norm(toks[i] + toks[i + 1]), pen: 3 });

  let best = null;
  for (const c of cands) {
    const keywords = GROUPS.filter((g) => g.say.some((s) => norm(s) === c.q)).flatMap((g) => g.title);
    const ex = exactish(c.q, apps, items, keywords);
    if (ex && ex.score - c.pen > (best?.score ?? 0)) best = { app: ex.app, score: ex.score - c.pen };
    for (const it of items) {
      const f = fuzzyScore(c.q, it.forms) - c.pen;
      if (f > (best?.score ?? 0)) best = { app: it.app, score: f };
    }
  }
  return best && best.score >= 50 ? best.app : null;
}
