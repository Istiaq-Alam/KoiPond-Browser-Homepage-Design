/**
 * Device profile: one place that decides "how strong is this machine".
 *
 * Why: the pond is pure fill rate (a full-screen canvas redrawn every frame, a
 * full-screen caustic composite, three glass panels that re-blur their
 * backdrop each frame). On a desktop GPU that is nothing; on a 2 GB tablet or
 * an old laptop it is the difference between a pond and a slideshow. Rather
 * than shipping one compromise, the page starts at a cost the device can
 * carry.
 *
 * Rules of the road:
 *   · Every signal is optional. Firefox has no `deviceMemory`, Safari has
 *     neither `deviceMemory` nor `connection`; unknown means "assume capable",
 *     so a missing API never makes the page look worse.
 *   · This is only a starting guess. `render/renderer.js` keeps measuring real
 *     frame pace and moves within these bounds, so a wrong guess self-corrects.
 *   · Nothing here changes what the pond *is* — fish count, weather and effects
 *     stay the user's choice. It changes resolution and, on weak hardware, how
 *     many frames per second the page asks for.
 */
export function createDeviceProfile(win = window) {
    const nav = win.navigator || {};
    const connection = nav.connection || {};
    const dpr = win.devicePixelRatio || 1;

    // `deviceMemory` is Chromium-only and deliberately coarse/capped at 8.
    const memory = Number(nav.deviceMemory) || 0;
    const cores = Number(nav.hardwareConcurrency) || 0;
    const saveData = !!connection.saveData;
    const slowNetwork = /^(slow-)?2g$/.test(String(connection.effectiveType || ''));
    const coarse = !!(win.matchMedia && win.matchMedia('(pointer: coarse)').matches);
    // A small window is usually a small device; a very dense panel multiplies
    // the pixels behind every blur and every caustic pass.
    const compact = Math.min(win.innerWidth || 1920, win.innerHeight || 1080) < 720;

    let score = 3;
    if (memory && memory <= 2) score -= 2;
    else if (memory && memory <= 4) score -= 1;
    if (cores && cores <= 2) score -= 2;
    else if (cores && cores <= 4) score -= 1;
    if (saveData || slowNetwork) score -= 2;
    if (dpr >= 2.5) score -= 1;
    if (coarse) score -= 1;
    if (compact) score -= 1;

    const tier = score >= 3 ? 'high' : score >= 1 ? 'mid' : 'low';

    // dprCap: pixels per CSS pixel the canvas may use at most. quality: the
    // starting fraction of that, which the renderer then adapts.
    const tiers = {
        high: { dprCap: 2, quality: 1, minQuality: 0.60, fpsCap: 0 },
        mid: { dprCap: 1.75, quality: 1, minQuality: 0.50, fpsCap: 0 },
        // A pond is ambient, so it does not need every refresh. 30 is chosen
        // deliberately: the loop drops whole frames, so a cap between 30 and 60
        // on a 60 Hz panel would still land on 30 — better to say so. 0 means
        // "run at the monitor's rate".
        low: { dprCap: 1.25, quality: 0.80, minQuality: 0.50, fpsCap: 30 }
    };

    return {
        tier,
        score,
        signals: { memory, cores, dpr, saveData, slowNetwork, coarse, compact },
        ...tiers[tier]
    };
}
