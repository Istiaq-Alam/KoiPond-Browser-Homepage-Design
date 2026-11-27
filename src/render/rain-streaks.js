/**
 * Rain streaks (2026-09-26): **rain that is falling**, not a film pasted on the
 * screen.
 *
 * Why it exists: with only surface raindrop rings, the top-down view showed "the
 * water being pelted" but not "it is raining" — in the user's words: "I can only
 * see ripples, no rain streaks, it feels wrong". So rain needs two legs: streaks
 * in the air plus rings where they land.
 *
 * Three deliberate choices (otherwise it is just a dirty overlay):
 *   1. **Impact point and ring are the same event**: a streak calls
 *      onImpact(x, y) when it reaches its own water depth, and the feature spawns
 *      a ring right there. A visible "drop → ring" cause and effect reads truer
 *      than two unrelated random systems.
 *   2. Streaks are **parallel** to each other and slightly slanted from vertical
 *      (one gust of wind), short (10–26px) and fast (600–900px/s); a random angle
 *      per streak looks like scratches, not rain.
 *   3. **Pooling + a hard cap**: a fixed number of objects is preallocated and
 *      recycled, with zero per-frame allocation (a wallpaper runs for hours, so GC
 *      jitter would be visible).
 *
 * Blending uses screen (additive light): rain streaks are "water catching light in
 * the air"; plain alpha white lines look like paint.
 */
export function createRainStreaks({ viewport, streak = {}, rng = Math.random }) {
    const cap = Math.max(1, streak.maxLive || 140);
    const lenR = streak.len || [10, 26];
    const speedR = streak.speed || [620, 900];
    const width = streak.width || 1.25;
    const slopeR = streak.slope || [-0.26, -0.26];     // dx/dy (negative = drifting left)
    const alphaR = streak.alpha || [0.10, 0.30];

    const pool = new Array(cap);
    const pick = (r) => r[0] + rng() * (r[1] - r[0]);
    for (let i = 0; i < cap; i++) pool[i] = { x: 0, y: 0, len: 0, vy: 0, slope: 0, a: 0, target: 0, live: false };

    let created = 0, impacts = 0;

    /** Drop in again from above the screen. far = parallax: far drops are smaller/slower/fainter, near ones bigger/faster/brighter */
    function respawn(s, anywhere) {
        const far = rng();
        s.len = pick(lenR) * (0.55 + 0.75 * far);
        s.vy = pick(speedR) * (0.55 + 0.75 * far);
        s.slope = pick(slopeR);
        s.a = pick(alphaR) * (0.45 + 0.9 * far);
        s.x = rng() * viewport.width * 1.25 - viewport.width * 0.125;
        // Each streak has its own "water depth": farther ones disappear earlier
        // (creating depth), so they do not all hit the same line.
        s.target = viewport.height * (0.05 + 0.95 * rng());
        s.y = anywhere ? rng() * s.target : -s.len - rng() * viewport.height * 0.3;
        s.live = true;
        created++;
    }

    return {
        get count() { return pool.reduce((n, s) => n + (s.live ? 1 : 0), 0); },
        get cap() { return cap; },
        get created() { return created; },
        get impacts() { return impacts; },

        /** Bring the count up to target (spawn missing ones; extra ones are left to land on their own) */
        fill(target) {
            let live = this.count;
            for (let i = 0; i < cap && live < target; i++) {
                if (!pool[i].live) { respawn(pool[i], true); live++; }
            }
        },

        /**
         * @param dt seconds
         * @param target how many should be on screen now (0 = clear weather / feature
         *        off, so they retire as they land instead of looping forever)
         * @param onImpact callback when a streak hits the water (spawns a ring there)
         */
        update(dt, target = cap, onImpact) {
            for (let i = 0; i < cap; i++) {
                const s = pool[i];
                if (!s.live) continue;
                s.y += s.vy * dt;
                s.x += s.vy * s.slope * dt;
                if (s.y >= s.target) {
                    if (onImpact) { onImpact(s.x, s.target); impacts++; }
                    // Retire when above the target count (rain stopped / switched to
                    // clear); otherwise return to the sky and keep falling.
                    if (this.count > target) s.live = false; else respawn(s, false);
                }
                if (s.x < -viewport.width * 0.25) s.x += viewport.width * 1.5;   // Drifts one way only; wrap when off-screen
            }
        },

        draw(g) {
            const wasOp = g.globalCompositeOperation, wasA = g.globalAlpha;
            g.globalCompositeOperation = 'screen';
            g.lineCap = 'round';
            g.lineWidth = width;
            g.strokeStyle = 'rgba(228,245,249,1)';
            for (let i = 0; i < cap; i++) {
                const s = pool[i];
                if (!s.live) continue;
                g.globalAlpha = s.a;
                g.beginPath();
                g.moveTo(s.x, s.y);
                g.lineTo(s.x - s.slope * s.len * 1.0, s.y - s.len);
                g.stroke();
            }
            g.globalAlpha = wasA;
            g.globalCompositeOperation = wasOp;
        },

        clear() { for (let i = 0; i < cap; i++) pool[i].live = false; },
        inspect: () => ({ cap, created, impacts, count: pool.reduce((n, s) => n + (s.live ? 1 : 0), 0) })
    };
}
