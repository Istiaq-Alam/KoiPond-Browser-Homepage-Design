/* Rebuilds src/app.js (and everything it imports) into src/app.bundle.js.
   Needed because index.html can no longer load src/app.js as type="module":
   under file:// (Wallpaper Engine, double-clicking index.html, Lively, or any app
   that serves the HTML without a server) Chromium blocks ES modules for CORS
   reasons and the page stays blank.

   Usage:
     npm install esbuild --no-save   (once, if not already installed)
     node tools/bundle.js
   Run it whenever anything inside src/ is edited. */
const path = require('path');
const esbuild = require('esbuild');

esbuild.buildSync({
	entryPoints: [path.join(__dirname, '..', 'src', 'app.js')],
	bundle: true,
	format: 'iife',
	target: 'es2018',
	outfile: path.join(__dirname, '..', 'src', 'app.bundle.js'),
	logLevel: 'info'
});
