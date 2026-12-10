# Security policy

## Model
- The app talks to your TV on the local network only. It has no server, account, analytics or ads.
- The TV pairing key is stored on the phone, in the app's private storage.
- TLS certificate checks are skipped **only** for private LAN addresses (10/8, 172.16/12, 192.168/16, link-local), because webOS TVs use a self-signed certificate.
- Voice parsing is local and rule-based. No audio or text is sent anywhere by this app (Android's speech service, if you use the microphone, is the platform's own).
- The optional PC server (`npm run serve`) exposes TV control on your LAN. Always set `TOKEN`, and do not expose it to the internet.

## Reporting a vulnerability
Please do not open a public issue. Use GitHub's private reporting: **Security → Report a vulnerability** on
<https://github.com/tr33k/smart-lg-remote>. Include the version, what you did and what you expected. You will get a reply within a few days.
