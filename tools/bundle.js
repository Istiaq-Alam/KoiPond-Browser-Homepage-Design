/* Rebuilds src/app.js (and everything it imports) into src/app.bundle.js, and
   the toolbar popup entry into src/popup.bundle.js.
   Needed because index.html cannot load src/app.js as type="module": under
   file:// (Wallpaper Engine, double-clicking index.html, Lively, or any app that
   serves the HTML without a server) Chromium blocks ES modules for CORS reasons
   and the page stays blank. The extension popup uses the same customizer module,
   so it needs its own IIFE too.

   Usage:
     npm install esbuild --no-save   (once, if not already installed)
     node tools/bundle.js
   Run it whenever anything inside src/ is edited. */
const path = require('path');
const esbuild = require('esbuild');

const targets = [
	['app.js', 'app.bundle.js'],
	['popup.js', 'popup.bundle.js']
];

for (const [entry, output] of targets) {
	esbuild.buildSync({
		entryPoints: [path.join(__dirname, '..', 'src', entry)],
		bundle: true,
		format: 'iife',
		target: 'es2018',
		outfile: path.join(__dirname, '..', 'src', output),
		logLevel: 'info'
	});
}
