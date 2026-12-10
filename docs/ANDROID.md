# Android app

The phone UI in `public/` ships as a Capacitor app. Everything that used to live on a PC runs inside the app: the TV link (`src/tv`),
the actions and the offline voice parser.

```
UI (public/js)  ──►  backend  ──►  TV
                       │
   dev server / browser:  public/js/backend.js     REST + WebSocket to the Node dev server
   Android app:           app/backend-local.js     WebOSTV + actions + voice, in the app
```

`scripts/build-app.mjs` bundles `public/js/app.js` with esbuild and swaps `backend.js` for `app/backend-local.js`.
Node-only imports used by `src/tv/webos.js` are replaced by small shims in `app/shims/` (`events`, `fs/promises`, `path`, `dgram`, `ws`),
so the TV code is shared unchanged with the dev server.

## What a WebView cannot do: the native bridge

`android/app/src/main/java/io/github/tr33k/smartlgremote/TrustSocketPlugin.java` (OkHttp) provides:

| Need | Plugin method |
|---|---|
| WebSocket to the TV's self-signed `wss://:3001` (certificate checks skipped **only for private LAN addresses**) | `open`, `send`, `close` |
| Wake-on-LAN (UDP broadcast) | `wake` |
| Find TVs on the network (probe ports 3000/3001 on the phone's /24) | `localIp`, `scan` |
| App icons served by the TV | `fetchImage` |

Speech to text uses the system recogniser through `@capacitor-community/speech-recognition`. JavaScript reaches the bridge through `app/native.js`.
In a plain browser there is no bridge and the app falls back to the platform WebSocket, which is how `npm run dev:app` and `test/app-local.js` run the same code against a mock TV.

## Build

Requirements: JDK 17, Android SDK platform 34 + build-tools 34 (`ANDROID_HOME`), Node 20+.

```
npm ci
npm run android:debug
# android/app/build/outputs/apk/debug/smart-lg-remote-v<version>-debug.apk
```

Package `io.github.tr33k.smartlgremote`, minSdk 26, portrait, dark system bars, adaptive icon (vector), cleartext traffic allowed (older TVs only offer `ws://:3000`).
`android/local.properties` (your SDK path) is created by you and is git-ignored.

## Release build

`npm run android:release` builds a signed, installable `smart-lg-remote-v<version>-release.apk` and an `.aab`, and copies both to `dist/`
with their SHA-256 checksums. The version comes from `package.json` (`1.2.3` becomes versionCode `10203`).

Signing needs your own key, which must stay private and backed up. Create it once, outside the repository:

```
keytool -genkeypair -keystore ~/.smart-lg-remote/release.jks -storetype PKCS12 -alias slr -keyalg RSA -keysize 4096 -validity 10000
```

then create `~/.smart-lg-remote/keystore.properties` (or point `SLR_KEYSTORE_PROPERTIES` at one):

```
storeFile=/home/you/.smart-lg-remote/release.jks
storePassword=...
keyAlias=slr
keyPassword=...
```

Losing the key means existing installs cannot be updated by a new build. For the Play Store use Play App Signing and upload the `.aab`.
Play also requires a privacy policy; the app collects nothing and sends nothing off the local network.

## Not verified

- The APK builds and its manifest is valid, and the in-app backend is tested against a mock TV. It has **not been run on a phone**:
  the TLS socket, scan, Wake-on-LAN, speech and haptics paths need a real device and TV.
- The MAC address used for Wake-on-LAN is read from the TV after the first connection; not every model reports it.
- Scan finds hosts with ports 3000 and 3001 open, which is a strong hint of an LG TV but not proof.
