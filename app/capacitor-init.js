import { Capacitor, registerPlugin } from '@capacitor/core';
if (Capacitor.isNativePlatform() && typeof globalThis.Capacitor.registerPlugin !== 'function') globalThis.Capacitor.registerPlugin = registerPlugin;
