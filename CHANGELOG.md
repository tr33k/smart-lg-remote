# Changelog

Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versions follow [SemVer](https://semver.org/).

## [Unreleased]
### Security
- The TV's address and model name are checked before they are saved on the phone.

## [0.2.0] - 2026-12-25
### Changed
- Easier to use, in the same Material look and with the same remote layout: every key and app has a name, the remote sits within thumb reach, and the OK key stands out.
- Home: the TV's name at the top switches TVs, the open app has its own card (play, pause, close), and the volume slider moves only when you slide it, so a stray tap never changes the volume.
- Apps: the first eight up front, "Show all" for the rest.
- Touchpad fills the screen. Turning the TV off asks in the app's own panel instead of a browser popup.
- The TV list shows each TV's model name.
### Added
- When the TV can't be reached, a card says why and offers Wake TV and Find TV.
- The phone's volume buttons change the TV volume while connected (can be turned off in Edit TV).
- A scroll strip beside the touchpad, and pull-down to close the pop-up panels.
### Fixed
- After switching TVs, the previous TV's apps and inputs no longer stay on screen.

## [0.1.7] - 2026-12-10
### Fixed
- SonarCloud reliability bugs: unhandled promises are now explicit, and form inputs have labels.
### Security
- Android app-data backup is off. CI, release and Docker installs skip package lifecycle scripts, the third-party release action is pinned to a commit, and the dev server rejects paths outside its folder.
### Docs
- README lists the tested phone (Motorola Moto G62 5G).

## [0.1.6] - 2026-12-10
### Fixed
- Voice: a command (spoken or typed) failed with "cannot set properties of null" because clearing the previous reply also removed the hint element. The hint now lives outside the reply area.
### Added
- A type-a-command box is back at the bottom of the Voice screen.

## [0.1.5] - 2026-12-10
### Changed
- Voice screen redesigned: one large, centred gradient mic orb with a live waveform and glow while listening, and the reply shown as plain text. The example chips and the text box are gone.
### Fixed
- Tapping the microphone showed "speechSynthesis" not detected on phones whose WebView has no speech synthesis. Spoken replies now fall back to the phone's own text-to-speech.

## [0.1.4] - 2026-12-10
### Added
- A small X on the open app's tile (top of the Apps card) closes that app on the TV.

## [0.1.3] - 2026-12-10
### Fixed
- After turning the TV off from the app, the app kept showing "connected" and asked "Turn the TV off?" again instead of waking it. Power-off now disconnects at once, and a heartbeat detects a TV that went away silently (remote control, sleep timer, Wi-Fi drop), so the power button wakes it.

## [0.1.2] - 2026-12-10
### Fixed
- Turning the TV on (Wake-on-LAN) did nothing on TVs that are connected over Wi-Fi: the app only used the wired adapter's MAC address. It now remembers both adapters and wakes both (ports 9 and 7). Existing installs relearn the addresses the next time they connect while the TV is on.
- An app you opened stayed pinned at the top of the Apps row after you closed it on the TV. The row now shows only the app that is open right now and clears when it closes.
- App icons that are white (or black) on a transparent background were invisible on a light (or dark) tile. Such icons now get a contrasting backdrop.
- Wide app logos (for example YouTube) were cropped at the sides. They are now shown whole.

## [0.1.1] - 2026-12-10
### Fixed
- Status and navigation bars now follow the light/dark theme when it is switched while the app is open.
- `npm run android:debug` no longer crashes after a successful build.

### Added
- Signed release builds: `npm run android:release` writes `dist/smart-lg-remote-v<version>-release.apk` and `.aab` with checksums; version is read from `package.json`.

## [0.1.0]
### Added
- Standalone Android app: direct SSAP control of LG webOS TVs, no PC or cloud.
- Tile remote, touchpad, apps with real icons, input switcher with active-input highlight, live volume and mute.
- Subnet scan, add by IP, saved TV, Wake-on-LAN.
- Offline rule-based voice commands with fuzzy app-name matching.
- Material 3 light and dark themes, Android back-gesture handling.
- Developer tooling: mock TV, `npm run dev`, `doctor`, `verify`, `android:*` commands, `slr` CLI.
