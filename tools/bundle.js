/* Recompila src/app.js (y todo lo que importa) en src/app.bundle.js.
   Necesario porque index.html ya no puede cargar src/app.js como
   type="module": bajo file:// (Wallpaper Engine, doble clic, Lively, o
   cualquier app que sirva el HTML sin servidor) Chromium bloquea los
   modulos ES por CORS y la pagina se queda en blanco.

   Uso:
     npm install esbuild --no-save   (una vez, si no esta ya instalado)
     node tools/bundle.js
   Se ejecuta cada vez que se edite algo dentro de src/. */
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
