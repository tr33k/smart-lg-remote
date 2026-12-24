<div align="center">

<img src="assets/icon-512.png" width="112" alt="Smart LG Remote icon">

# smart-lg-remote

**An ad-free, open-source Android remote for LG webOS TVs.**
It speaks the TV's own protocol over your Wi-Fi. No cloud, no ThinQ account, no PC, no telemetry.

[![CI](https://github.com/tr33k/smart-lg-remote/actions/workflows/ci.yml/badge.svg)](https://github.com/tr33k/smart-lg-remote/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Downloads](https://img.shields.io/github/downloads/tr33k/smart-lg-remote/total?label=downloads&color=brightgreen)](https://github.com/tr33k/smart-lg-remote/releases)
[![Release](https://img.shields.io/github/v/release/tr33k/smart-lg-remote?label=release)](https://github.com/tr33k/smart-lg-remote/releases/latest)
![Platform](https://img.shields.io/badge/platform-Android%208%2B-3ddc84)
![TV](https://img.shields.io/badge/LG-webOS%201--9-a50034)
![Voice](https://img.shields.io/badge/voice-offline%20%7C%200%20network%20calls-444)

</div>

```text
$ slr parse "go down three times and then ok"
[ { action: 'key', key: 'DOWN' } x3, { action: 'key', key: 'ENTER' } ]     # 0 ms, 0 bytes sent
```

## Screenshots

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/home-light.png" width="170" alt="Home: remote, apps and inputs"><br><sub>Home</sub></td>
    <td align="center"><img src="docs/screenshots/remote-light.png" width="170" alt="Remote control keys"><br><sub>Remote</sub></td>
    <td align="center"><img src="docs/screenshots/touchpad-light.png" width="170" alt="Touchpad"><br><sub>Touchpad</sub></td>
    <td align="center"><img src="docs/screenshots/home-dark.png" width="170" alt="Home in dark theme"><br><sub>Dark theme</sub></td>
    <td align="center"><img src="docs/screenshots/remote-dark.png" width="170" alt="Remote in dark theme"><br><sub>Dark remote</sub></td>
  </tr>
</table>

<sub>Captured from the release APK on an Android emulator connected to a real LG 32LM565B.</sub>

## Why

Vendor remotes are slow, cloud-gated and full of ads. This one is a thin client over **SSAP** (webOS's WebSocket control API):
it pairs once, then everything (keys, pointer, volume, apps, inputs, typing) goes straight from phone to TV on the LAN.

|  |  |
|---|---|
| **Tile remote** | D-pad, volume/channel rockers, mute, inputs, number and colour keys, media keys, live typing into the TV keyboard. The phone's volume buttons work too (Android) |
| **Touchpad** | Magic-Remote-style cursor: adjustable speed, tap to click, two-finger scroll or a scroll strip, swipe mode |
| **Home** | What's on the TV now (play, pause, close), a volume slider, apps with their real icons and names, search, an input switcher that highlights the one in use |
| **Offline voice** | Rule-based parser ("open stremio", "a bit louder", "back and then home"). Instant, no model, nothing leaves the phone |
| **Discovery** | Scans your subnet for webOS TVs, or add one by IP. The pairing key stays on the device |
| **UI** | Material 3, light and dark, edge to edge |

## Architecture

```text
 ┌───────────────────────── Android (Capacitor) ─────────────────────────┐
 │  public/  UI (vanilla ES modules, no framework)                       │
 │     │                                                                 │
 │  app/backend-local.js ── src/tv (SSAP client) ── src/voice (parser)   │
 │     │                                                                 │
 │  TrustSocketPlugin.java  OkHttp ws/wss, WoL, subnet scan, icon fetch  │
 └─────────┬─────────────────────────────────────────────────────────────┘
           │ ws://:3000   wss://:3001 (self-signed)   + pointer socket
           ▼
        LG webOS TV
```

One registry of **actions** (`src/tv/actions.js`) feeds the UI, the voice runner and the dev server, so a new action appears everywhere
without extra wiring. Deep dive: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Quick start

```bash
git clone https://github.com/tr33k/smart-lg-remote.git
cd smart-lg-remote
npm run setup            # npm ci + toolchain check
npm run dev              # UI + mock TV at http://localhost:8099 (no phone, no TV needed)
npm run android:debug    # build the APK
npm run android:install  # adb install -r
```

Needs Node 20+. Building the APK also needs JDK 17 and the Android SDK (platform 34, `ANDROID_HOME` set); `npm run doctor` tells you what is missing.
The APK lands in `android/app/build/outputs/apk/debug/smart-lg-remote-v<version>-debug.apk`.

First launch: pick your TV from the scan (or **Add a TV by IP**), then accept the prompt on the TV.
On the TV enable **LG Connect Apps** (Settings → Network) and, for power-on, **Turn on via Wi-Fi**.

## Commands

| Command | What it does |
|---|---|
| `npm run setup` | Install dependencies and run the toolchain check |
| `npm run doctor` | Verify Node, Java, Android SDK, adb |
| `npm run dev` | Bundle the app and serve it on :8099 against a mock TV |
| `npm run build` | Bundle the web app into `app/www` |
| `npm run lint` | Syntax-check every source file |
| `npm test` | Full suite: UI, voice, in-app backend, dev server, CLI (mock TV) |
| `npm run test:voice` | Parser, app matching, 1,900-phrase accuracy corpus |
| `npm run verify` | `lint` + `test` (what CI runs) |
| `npm run android:sync` | Bundle and `cap sync` |
| `npm run android:debug` | Build the debug APK |
| `npm run android:install` | Install the debug APK over adb |
| `npm run android:release` | Release APK and AAB (signing: [docs/ANDROID.md](docs/ANDROID.md)) |
| `npm run icons` | Regenerate every icon from `scripts/make-icons.mjs` |
| `npm run clean` | Remove generated output (`-- --deps` also removes `node_modules`) |
| `npm run slr -- help` | Developer CLI (voice dry-runs, diagnostics) |
| `npm run serve` | Optional PC server for the same UI (needs `TV_HOST`, see `.env.example`) |

## Repository layout

```text
smart-lg-remote/
├── android/        Capacitor project and native bridge (TrustSocketPlugin.java)
├── app/            Android glue: in-app backend, native.js, Node shims for the bundle
├── public/         The UI (HTML, CSS, ES modules)
├── src/
│   ├── tv/         SSAP client and the action registry
│   ├── voice/      Phrase to steps parser, app-name matching
│   └── server/     Dev-only HTTP/WS server
├── bin/            slr developer CLI
├── scripts/        build, doctor, android, clean, icons, mock-TV dev harness
├── test/           mock TV and suites
├── deploy/         Dockerfile and compose for the optional PC server
├── docs/           ARCHITECTURE.md, ANDROID.md
└── assets/         Source icon
```

## Voice commands

Understood with no AI: directions ("down three times"), OK/back/home/exit/menu, colour keys, volume ("volume 20", "it's too loud"), mute,
media keys, channels, HDMI/AV inputs, typing and search, screen and power, opening and closing apps by name, and chains
("go back and then open youtube", up to 6 steps). App names are fuzzy-matched against what is installed on *your* TV
(nicknames, misspellings, sound-alikes: "stream io" matches Stremio Origin). Phrases it cannot handle are kept on the phone so they can
become fixes; see [CONTRIBUTING.md](CONTRIBUTING.md).

## Status

Developed against an LG 32LM565B (webOS 4.1) and tested on a **Motorola Moto G62 5G** phone. webOS 1 to 9 share the protocol, so other models should work, but only that TV is tested.

| Verified (emulator against the real TV, or the Moto G62 5G where noted) | Not yet verified on hardware |
|---|---|
| Pairing, reconnect, saved TV | Subnet scan on a real phone's Wi-Fi |
| App list with real icons | Power on/off (Wake-on-LAN verified from a PC; in-app wake awaiting a phone test) |
| Volume, mute, keys, touchpad | Switching inputs and launching apps |
| Active-input highlight (against a mock TV) | Text landing in the TV keyboard |
| Back-gesture navigation, light and dark | |
| Voice commands with the microphone (Moto G62 5G) | |

Not supported: NetCast TVs (2011 to 2013) and non-LG TVs. YouTube's in-app search draws its own keyboard and cannot be typed into remotely.
Reports from other models are welcome: open an issue with your model and webOS version.

## Security

The app keeps the pairing key on the phone and skips TLS verification **only for private LAN addresses**, because the TV's certificate is self-signed.
Anyone on your Wi-Fi who can reach the TV could already pair with it; the app adds no exposure. Details and reporting: [SECURITY.md](SECURITY.md).

## Contributing

PRs welcome, especially voice-phrase fixes and reports from other TV models. Start with [CONTRIBUTING.md](CONTRIBUTING.md) and run `npm run verify` before pushing.

## License

[MIT](LICENSE). Not affiliated with or endorsed by LG Electronics; "LG" and "webOS" are trademarks of their owners.
UI structure inspired by [heroslender/lg-remote](https://github.com/heroslender/lg-remote).
