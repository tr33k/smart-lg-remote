// App entry: make Capacitor's registerPlugin available to shared code (the Android bridge does not expose it globally),
// then start the UI. ES modules evaluate in import order, so the first import runs before anything else.
import './capacitor-init.js';
import '../public/js/app.js';
