/**
 * Assets for idle events (4 leaves + 4 petals) — loads the already pre-processed
 * PNGs.
 *
 * This used to load the 256px .webp and run getImageData() at run time to crop
 * the bounding box and normalise alpha (see tools/bake-idle-sprites.js, which now
 * does exactly that work once, offline). Why the change:
 *
 *   Under file:// (Wallpaper Engine, double-clicking index.html, Lively, or any
 *   host that serves the HTML without a server) Chromium marks the canvas as
 *   "tainted" as soon as an image loaded from file:// is drawn and then read with
 *   getImageData — it throws SecurityError. Under a normal http server this never
 *   happened, so it was invisible in the development browser, but on any real
 *   wallpaper host it disabled the whole feature (idle-drift.js treats it as
 *   "assets missing" and stops generating leaves/petals, with an error in the
 *   console).
 *
 *   The fix is not to try reading pixels on the host (still tainted): it is to not
 *   need to read them there. tools/bake-idle-sprites.js does the crop + rescale +
 *   alpha normalisation once, in Node (with sharp), and leaves the result ready as
 *   PNGs in assets/idle/*.baked.png. This version only does new Image() +
 *   drawImage: no getImageData, no tainting, identical behaviour on file:// and
 *   http(s)://.
 */

/* They already come cropped and at their final display size (see
 * tools/bake-idle-sprites.js), so no bbox or rescaling is needed here. */
export const IDLE_ASSET_FILES = {
	leaf: ['assets/idle/leaf-1.baked.png', 'assets/idle/leaf-2.baked.png',
	       'assets/idle/leaf-3.baked.png', 'assets/idle/leaf-4.baked.png'],
	petal: ['assets/idle/petal-1.baked.png', 'assets/idle/petal-2.baked.png',
	        'assets/idle/petal-3.baked.png', 'assets/idle/petal-4.baked.png']
};

/**
 * @param opts.base asset prefix (default empty = relative to the page root; a host
 *        bundle still uses relative paths)
 */
export function createIdleSprites({ base = '' } = {}) {
	const groups = { leaf: [], petal: [] };
	let expected = 0, loaded = 0;
	const failedFiles = [];          // Which files are missing: errors should name them

	function prep(url) {
		return new Promise(resolve => {
			const im = new Image();
			im.onerror = () => { failedFiles.push(url); resolve(null); };
			im.onload = () => {
				const c = document.createElement('canvas');
				c.width = im.naturalWidth; c.height = im.naturalHeight;
				c.getContext('2d').drawImage(im, 0, 0);
				loaded++;
				resolve({ c, w: c.width, h: c.height, src: url });
			};
			im.src = base + url;
		});
	}

	/** Load asynchronously; groups are empty until done — the feature waits for complete before spawning (no fake props) */
	function load() {
		const jobs = [];
		for (const kind of Object.keys(IDLE_ASSET_FILES)) {
			for (const url of IDLE_ASSET_FILES[kind]) {
				expected++;
				jobs.push(prep(url).then(s => { if (s) groups[kind].push(s); }));
			}
		}
		return Promise.all(jobs);
	}

	return {
		groups,
		load,
		get ready() { return expected > 0 && loaded + failedFiles.length >= expected; },
		get failed() { return failedFiles.length; },
		failedFiles,
		/** Every asset is ready and none is missing — the feature uses this to decide whether to spawn */
		get complete() { return expected > 0 && loaded === expected && failedFiles.length === 0; },
		inspect: () => ({ expected, loaded, failed: failedFiles.length, failedFiles: [...failedFiles],
		                  leaf: groups.leaf.length, petal: groups.petal.length,
		                  sizes: groups.leaf.concat(groups.petal).map(s => s.w + 'x' + s.h) }),
		dispose() { groups.leaf.length = 0; groups.petal.length = 0; }
	};
}
