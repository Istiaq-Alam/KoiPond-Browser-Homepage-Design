import { THEME, WaterGL } from '../shared/legacy-assets.js';
import { createBackground } from './background.js';
import { createWaterSurface } from './water-surface.js';
import { createCaustics } from './caustics.js';
import { LAYERS } from '../core/layers.js';

/**
 * Renderer = canvas setup + its own built-in layers + drawing in layer-table order.
 *
 * Second refactor, 2026-09-26: renderer.draw() used to hard-code nine steps (and
 * take drawClock / drawOverlay callbacks), which meant "the renderer knows about
 * features". Now features contribute to the layer table (layers.add) and the
 * renderer only reads the table — adding rain/lotus/ambient audio visualisation no
 * longer requires touching this file.
 * The built-in layers' content and order match the first version line for line
 * (floor → food → creatures → surface → light → far tint → ripples).
 */
export function createRenderer({ canvas, viewport, config, time, kois, foods, ripples, layers, environment, profile }) {
    const ctx = canvas.getContext('2d');
    const underCanvas = document.createElement('canvas');
    const uctx = underCanvas.getContext('2d');
    const margin = 56;
    let pondScene, farGradient;
    // ---- Adaptive resolution ----
    // The canvas is pure fill rate: every frame clears, draws an opaque pond
    // image, sixteen water strips, a full-screen caustic pass and a tint. At a
    // 2x device pixel ratio that is ~5M pixels per pass, which is what made
    // weaker machines stutter. There is no visual detail an extra pixel buys on
    // a decorative pond, so the backing store scales with measured frame pace
    // instead of always holding ratio 2.
    // Bounds come from the device profile (core/device-profile.js): a weak
    // device starts below full resolution and is allowed a lower floor.
    const dprCap = profile ? profile.dprCap : 2;
    const QUALITY_MIN = profile ? profile.minQuality : 0.55;
    let quality = profile ? profile.quality : 1;   // 1 = full capped device pixel ratio
    // The floor is also a user setting (settings panel → Quality Floor), because
    // "how blurry may it get before it gives up on smoothness" is taste: 0 means
    // "keep the device profile's own floor". Read live, so a change applies on
    // the next frame instead of needing a reload.
    function qualityFloor() {
        const v = Number(config.qualityFloor);
        return Number.isFinite(v) && v > 0 ? Math.min(1, Math.max(0.2, v)) : QUALITY_MIN;
    }
    let lastDrawAt = 0, lastTuneAt = 0, periodEma = 0;
    function applyCanvasSize() {
        const dpr = Math.min(dprCap, window.devicePixelRatio || 1);
        canvas.width = Math.max(1, Math.round(viewport.width * dpr * quality));
        canvas.height = Math.max(1, Math.round(viewport.height * dpr * quality));
        ctx.setTransform(dpr * quality, 0, 0, dpr * quality, 0, 0);
    }
    function tuneQuality(now) {
        // A raised floor must take effect immediately, not only when the tuner
        // gets around to creeping back up (which needs spare frame time).
        const floor = qualityFloor();
        if (quality < floor) { quality = floor; applyCanvasSize(); }
        // Frame period, not draw() duration: when the GPU is the bottleneck the
        // js-side draw returns quickly and only rAF pacing shows the stutter.
        if (lastDrawAt) periodEma = periodEma ? periodEma * 0.85 + (now - lastDrawAt) * 0.15 : now - lastDrawAt;
        lastDrawAt = now;
        if (now - lastTuneAt < 600) return;
        lastTuneAt = now;
        // A frame cap — pushed by the host (Wallpaper Engine) or by the device
        // profile — makes a long period intentional, so the target is that
        // cap's period when there is one. Same expression as app.js, or a
        // 30 fps device would be judged slow at 33 ms and downscale forever.
        const cap = config.fps || (profile && profile.fpsCap) || 0;
        const target = cap > 0 ? 1000 / cap : 1000 / 60;
        if (periodEma > target * 1.6 && quality > floor) {
            quality = Math.max(floor, quality * 0.8);
            applyCanvasSize();
        } else if (periodEma < target * 1.05 && quality < 1) {
            quality = Math.min(1, quality * 1.08);   // Creep back up, so a hitch does not stick
            applyCanvasSize();
        }
    }
    const drawOrder = [];
    const background = createBackground({ viewport, invalidate() {
        if (viewport.width && viewport.height) pondScene = background.buildPond(viewport.width + margin * 2, viewport.height);
    } });
    const surface = createWaterSurface({ ctx, underCanvas, viewport, time });
    const caustics = createCaustics({ config, viewport, time });
    function resize() {
        viewport.width = window.innerWidth;
        viewport.height = window.innerHeight;
        applyCanvasSize();
        underCanvas.width = viewport.width + margin * 2;
        underCanvas.height = viewport.height;
        pondScene = background.buildPond(underCanvas.width, viewport.height);
        farGradient = ctx.createLinearGradient(0, 0, 0, viewport.height * THEME.water.farSpan);
        farGradient.addColorStop(0, THEME.water.farTop);
        farGradient.addColorStop(0.55, THEME.water.farMid);
        farGradient.addColorStop(1, 'rgba(7,28,32,0)');
    }
    window.addEventListener('resize', resize);
    resize();

    // ---- Built-in layers (the renderer's own assets) ----
    const detach = [
        layers.add('floor', g => { if (pondScene) g.drawImage(pondScene, -margin, 0); }),
        // Food: reverse order to match the first version (most recently dropped is drawn first)
        layers.add('food', g => { for (let i = foods.length - 1; i >= 0; i--) foods[i].draw(g); }),
        layers.add('creatures', g => {
            for (let i = 0; i < kois.length; i++) drawOrder[i] = kois[i];
            drawOrder.length = kois.length;
            drawOrder.sort((a, b) => a.depth - b.depth);
            for (const fish of drawOrder) fish.draw(g);
        }),
        layers.add('surface', () => surface.draw()),
        // Light: the environment supplies a multiplier (overcast/rain dim it).
        // NOTE: the GPU caustics path only respects alpha, so weather must be
        // expressed through alpha; extraScale is only understood by the CPU branch.
        layers.add('light', g => {
            if (!config.enableCaustics) return;
            const k = environment ? environment.causticAlpha : 1;
            caustics.draw(g, THEME.light.layerAlpha * k, 1, 0);
        }),
        layers.add('farTint', g => {
            g.fillStyle = farGradient;
            g.fillRect(0, 0, viewport.width, viewport.height * THEME.water.farSpan);
            // Weather grade: dims and cools the whole frame. **multiply** is used
            // instead of a flat translucent overlay — a flat overlay washes the
            // picture grey and destroys contrast (measured only 5% brightness loss,
            // but it already looked muddy); multiply means "less light", so darks and
            // lights scale together and the fish and pond floor keep their structure.
            // Drawn **before** rain rings and ripples, so the rain's bright ridges are
            // not dimmed by the grade.
            // With clear, alpha=0 → this stroke does not exist (identical to today
            // frame for frame).
            const grade = environment ? environment.grade : null;
            if (grade && grade.alpha > 0.001) {
                g.save();
                g.globalCompositeOperation = 'multiply';
                g.globalAlpha = grade.alpha;
                g.fillStyle = grade.color;
                g.fillRect(0, 0, viewport.width, viewport.height);
                g.restore();
            }
        }),
        layers.add('ripples', g => ripples.draw(g))
    ];

    return {
        draw() {
            const { width, height } = viewport;
            tuneQuality(performance.now());
            // The floor layer covers the whole canvas with an opaque image, so
            // clearing first is a wasted full-screen pass — only the frames
            // before that image exists need it.
            if (!pondScene) ctx.clearRect(0, 0, width, height);
            ctx.lineCap = ctx.lineJoin = 'round';
            uctx.setTransform(1, 0, 0, 1, margin, 0);
            uctx.clearRect(-margin, 0, underCanvas.width, underCanvas.height);
            uctx.lineCap = uctx.lineJoin = 'round';
            for (const layer of LAYERS) layers.draw(layer.id, layer.target === 'under' ? uctx : ctx);
        },
        dispose() {
            window.removeEventListener('resize', resize);
            detach.forEach(fn => fn());
            background.dispose(); caustics.dispose(); WaterGL.dispose();
            underCanvas.width = underCanvas.height = 1; pondScene = null; drawOrder.length = 0;
        }
    };
}
