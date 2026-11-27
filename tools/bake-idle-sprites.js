/* Pre-processes assets/idle/*.webp (256px sources, see the README next to those
 * files) into assets/idle/*.baked.png: crop to the visible bounding box
 * (alpha > 8), rescale to the final display size, and normalise the alpha curve
 * (20 -> 0, 150 -> 255) for sprites with a semi-transparent body (petal-3).
 *
 * Why this is baked offline instead of in the browser (as
 * src/render/idle-sprites.js used to do): under file:// (Wallpaper Engine,
 * opening index.html directly, Lively, or any host that serves the HTML without a
 * server) Chromium marks the canvas as "tainted" as soon as an image loaded from
 * file:// is drawn and then read with getImageData — it throws SecurityError, and
 * src/features/idle-drift.js interpreted that as "assets missing" and stopped
 * generating leaves/petals (with an error in the console). Doing this work here,
 * once, means the runtime only needs new Image() + drawImage: no getImageData,
 * no tainting.
 *
 * Usage (after changing any assets/idle/*.webp):
 *   npm install sharp --no-save   (once, if not already installed)
 *   node tools/bake-idle-sprites.js
 */
const path = require('path');
const sharp = require('sharp');

const ALPHA_LO = 20, ALPHA_HI = 150;
const VISIBLE_ALPHA = 8;

const SPRITES = {
	leaf: { long: 30, names: ['leaf-1', 'leaf-2', 'leaf-3', 'leaf-4'] },
	petal: { long: 26, names: ['petal-1', 'petal-2', 'petal-3', 'petal-4'] }
};

const DIR = path.join(__dirname, '..', 'assets', 'idle');

async function bakeOne(name, targetLong) {
	const srcPath = path.join(DIR, name + '.webp');

	// 1. Tight bounding box: an alpha scan over the original.
	const { data, info } = await sharp(srcPath).ensureAlpha().raw()
		.toBuffer({ resolveWithObject: true });
	const w0 = info.width, h0 = info.height, ch = info.channels;
	let x0 = w0, y0 = h0, x1 = -1, y1 = -1;
	for (let yy = 0; yy < h0; yy++) {
		const row = yy * w0;
		for (let xx = 0; xx < w0; xx++) {
			if (data[(row + xx) * ch + 3] > VISIBLE_ALPHA) {
				if (xx < x0) x0 = xx;
				if (xx > x1) x1 = xx;
				if (yy < y0) y0 = yy;
				if (yy > y1) y1 = yy;
			}
		}
	}
	if (x1 < 0) { console.error('[bake-idle-sprites] fully transparent:', name); return; }
	const cw = x1 - x0 + 1, chh = y1 - y0 + 1;
	const k = targetLong / Math.max(cw, chh);
	const outW = Math.max(1, Math.round(cw * k)), outH = Math.max(1, Math.round(chh * k));

	// 2. Crop + rescale to the final display size.
	const { data: sd, info: si } = await sharp(srcPath).ensureAlpha()
		.extract({ left: x0, top: y0, width: cw, height: chh })
		.resize(outW, outH, { fit: 'fill', kernel: 'lanczos3' })
		.raw().toBuffer({ resolveWithObject: true });

	// 3. Alpha normalisation (petal-3 has a semi-transparent body).
	const sch = si.channels;
	for (let i = 3; i < sd.length; i += sch) {
		const a = sd[i];
		if (a <= ALPHA_LO) sd[i] = 0;
		else if (a >= ALPHA_HI) sd[i] = 255;
		else sd[i] = Math.round((a - ALPHA_LO) / (ALPHA_HI - ALPHA_LO) * 255);
	}

	const outPath = path.join(DIR, name + '.baked.png');
	await sharp(sd, { raw: { width: si.width, height: si.height, channels: sch } })
		.png({ compressionLevel: 9 }).toFile(outPath);
	console.log('[bake-idle-sprites]', name, '->', path.basename(outPath), outW + 'x' + outH);
}

(async () => {
	for (const kind of Object.keys(SPRITES)) {
		const { long, names } = SPRITES[kind];
		for (const name of names) await bakeOne(name, long);
	}
})();
