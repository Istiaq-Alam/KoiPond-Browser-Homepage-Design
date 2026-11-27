/**
 * Frame loop.
 *
 * fpsLimit: Wallpaper Engine pushes the **user's frame-rate cap** to the
 * wallpaper through `applyGeneralProperties` and expects the wallpaper to
 * honour it itself ([official FPS Limiter](https://docs.wallpaperengine.io/en/web/performance/fps.html)).
 * Ignoring it means running at full monitor refresh rate — high power draw and
 * GPU load — and the claim "the host is running at 30fps" simply is not true.
 *
 * Two easy mistakes:
 *   1. **dt must be measured from the last real draw**, otherwise the simulation
 *      runs slow after a skipped frame (fish would move at half speed).
 *   2. On the first frame last = 0; using it to compute elapsed = 0 would skip
 *      every frame when a cap is set (the first frame must always draw).
 */
export function createLoop({ update, draw, paused = () => false, fpsLimit = () => 0 }) {
    let request = null, last = 0, running = false;
    function tick(now) {
        if (!running) return;
        if (!last) {                                   // First frame: draw immediately
            last = now;
            if (!paused()) { update(0); draw(); }
            request = requestAnimationFrame(tick);
            return;
        }
        const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
        const limit = Math.max(0, Number(fpsLimit()) || 0);
        if (limit > 0 && dt < 1 / limit) {             // Not time for the next frame yet: skip the
                                                       // draw but keep `last`, so the time accumulates
            request = requestAnimationFrame(tick);
            return;
        }
        last = now;                                    // Advance the baseline only after a real frame
        if (!paused()) { update(dt); draw(); }
        if (running) request = requestAnimationFrame(tick);
    }
    return {
        start() { if (running) return; running = true; last = 0; request = requestAnimationFrame(tick); },
        stop() { running = false; if (request !== null) cancelAnimationFrame(request); request = null; last = 0; }
    };
}
