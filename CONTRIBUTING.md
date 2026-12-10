# Contributing

Thanks for helping. The project is small on purpose: ES modules, a handful of runtime dependencies, and a single esbuild step for the Android bundle.

## Setup
```
npm run setup
npm run verify     # lint + every suite, no TV needed (mock TV)
npm run dev        # UI against a mock TV at http://localhost:8099
npm run slr -- help # the CLI
```
Node 20 or newer.

## Where things live
See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). In short: `src/tv` talks to the TV, `src/voice` turns sentences into
actions, `src/server` is the dev server, `public` is the UI, `app` and `android` package it as the app.

## Common changes
- **A new TV action** (it appears in the app, the dev API and `/api/info` automatically): add an entry to
  `src/tv/actions.js`, then, if it should be speakable, a rule in `src/voice/commands.js`.
- **A phrase the voice remote gets wrong:** run `npm run slr -- misses` to see what real use logged, reproduce it with
  `npm run slr -- parse "<phrase>"`, add it to `test/commands.js` (or the generator in `test/corpus.js`), then fix the rule.
  `npm run test:voice` must stay above the corpus thresholds.
- **An app nickname** ("yt", "hotstar"): add a group to `GROUPS` in `src/voice/appmatch.js` and a case to `test/appmatch.js`.

## Rules of thumb
- No AI or network calls in the voice path. It must stay instant and offline.
- Anything on the dev server that can reach the TV needs the token; keep new routes behind `authed`.
- Do not claim a feature works on hardware you have not tried. Say what you tested.
