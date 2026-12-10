// Platform bridge. Android: the Capacitor plugin "TrustSocket" (self-signed TLS sockets, UDP wake-up, LAN scan, TV images).
// Plain browsers (dev harness, tests): no bridge, so the app uses the platform WebSocket.
import { Capacitor, registerPlugin } from '@capacitor/core';
export const isAndroid = Capacitor.isNativePlatform();
export const trustSocket = isAndroid ? registerPlugin('TrustSocket') : null;
export const bridge = trustSocket;
