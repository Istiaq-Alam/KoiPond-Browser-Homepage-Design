import { createRainRipples } from '../render/ripples.js';
import { createIdleSprites } from '../render/idle-sprites.js';
import { mulberry32 } from '../shared/math.js';
import { THEME } from '../shared/legacy-assets.js';

/**
 * Idle events: leaves / petals (wired in 2026-09-26).
 *
 * It solves "things that happen on screen while nobody touches the wallpaper". Fish
 * boids become the same motion after a while, and a wallpaper is mostly seen out of
 * the corner of the eye — it needs occasional small events to supply the "this pond
 * is alive" layer.
 *
 * All values come from the signed-off version of
 * experiments/idle-events-mock/on-real-pond.html (reviewed and approved version by
 * version); only two engineering changes were made when wiring it in: an independent
 * random stream, and no setTimeout for timers.
 *
 * ── One causal chain (all through the real engine's public channels, never
 *    repositioning anything itself) ──
 *   fall → touch water → 1. real ripple (its own raindrop field, does not take
 *                          cursor-ripple capacity)
 *                       2. real startle (injects "mouse is here" once into the input
 *                          router so the "avoid cursor" branch really scatters)
 *                       3. gather after 0.9s (inserts an **invisible** attractor into
 *                          foods, borrowing the curious→gather behaviour)
 * Landing **does not feed**: it only makes ripples and fright, never food — otherwise
 * the user cannot tell "did the wind do this, or did I feed them".
 *
 * ── Four deliberate constraints (see the matching assertions in
 *    tools/test-modules.mjs) ──
 *   - **Never touches shared Math.random**: it uses its own mulberry32 stream
 *     (seed in theme.idleDrift). Consuming the shared stream once shifts the fish
 *     random sequence and fingerprint — a drift that is invisible in screenshots.
 *   - **Its own ripple pool + its own cap**: no amount of leaves can crowd out cursor
 *     ripples.
 *   - **Timers count down per frame, never setTimeout**: after dispose() no callback
 *     may still come in and change state.
 *   - **Missing assets do not degrade**: no procedural stand-ins, no fake items —
 *     missing assets mean the pack/path is wrong, and that error must be visible
 *     immediately (stop spawning + report the exact filenames in the console) instead
 *     of hiding the failure behind a few ellipses.
 *
 * ── Relationship with the host ──
 *   The switch is config.idleEvents (host property idleEvents, see the generic boolean
 *   branch in platform/properties.js). Turning it off stops new items, but the ones in
 *   flight **finish landing** (settleWhileDisabled) — no leftovers frozen in mid-air.
 */
export function createIdleDrift({ config, viewport, foods, input, mouse, kois }) {
    const P = THEME.idleDrift || {};
    const rng = mulberry32(P.seed || 0x51ed270b);
    const range = r => r[0] + rng() * (r[1] - r[0]);
    const pick = arr => arr[Math.floor(rng() * arr.length) % arr.length];

    /* Landing ripple: the same Ripple class as weather, with a profile derived from
     * water.ripple (one size smaller, a little fainter). The reason for a separate
     * pool is the same as weather — capacity caps must be independent. */
    const R = P.ripple || {};
    const profile = Object.freeze({
        ...THEME.water.ripple,
        ...(R.maxLive !== undefined ? { maxLive: R.maxLive } : {}),
        ...(R.speed ? { speed: R.speed } : {}),
        ...(R.life ? { life: R.life } : {}),
        ...(R.crestAlpha !== undefined ? { crestAlpha: R.crestAlpha } : {}),
        ...(R.ridgeFrac !== undefined ? { ridgeFrac: R.ridgeFrac } : {}),
        ...(R.arcFloor !== undefined ? { arcFloor: R.arcFloor } : {}),
        ...(R.arcJitter !== undefined ? { arcJitter: R.arcJitter } : {}),
        ...(R.troughAlpha !== undefined ? { troughAlpha: R.troughAlpha } : {})
    });
    const field = createRainRipples({ viewport, config, profile });

    // Display size is already baked offline (see tools/bake-idle-sprites.js and
    // src/render/idle-sprites.js), so it does not need to be requested here.
    const sprites = createIdleSprites({});
    sprites.load();

    const items = [];            // Leaves/petals in the air or in the water
    const holds = [];            // Startle: how much longer the injected mouse position is held
    const gathers = [];          // Gather: insert an attractor after a delay (instead of setTimeout)
    const timers = { leaf: 0, petal: 0 };
    let enabled = config.idleEvents !== false;
    let spawned = 0, landed = 0, startled = 0, gathered = 0;
    let sinceSpawn = 1e9;        // Time since the last item (for the global minimum gap)

    const kinds = ['leaf', 'petal'];

    /** Drop one item (public: used by tests and later features such as "gusts"; pass no x for random).
     *  With no assets it **does not drop** — returns null. Better nothing than a fake shape. */
    function drop(kind, x) {
        if (items.length >= (P.cap || 12)) return null;
        const petal = kind === 'petal';
        const arr = sprites.groups[kind] || [];
        if (!arr.length) return null;
        const F = P.fall || {};
        const it = {
            kind, petal,
            x: x !== undefined ? x : range([0.06, 0.94]) * viewport.width,
            y: -36,
            vy: range(F.vy || [34, 66]),
            t: rng() * 6,
            rot: rng() * Math.PI * 2,
            spin: range(F.spin || [-1.4, 1.4]),
            flip: rng() * Math.PI * 2,
            flipSpd: range(F.flip || [1.1, 2.3]),
            sway: range(F.sway || [0.7, 1.6]),
            sizeMul: range((P.sprite && P.sprite.sizeMul) || [1, 1]),
            spr: pick(arr),
            land: range(P.land || [0.3, 0.88]) * viewport.height,
            state: 'fall', sink: 0, sinkRate: range((P.sink && P.sink.rate) || [0.1, 0.18]),
            life: range(P.life || [9, 17]), swirl: rng() * 6.28, driftA: rng() * 6.28
        };
        items.push(it);
        spawned++;
        return it;
    }

    /** Touch water: ripple → startle → delayed gather (same chain and order as the experiment page) */
    function onLand(it) {
        landed++;
        const power = (R.power && R.power[it.kind]) || 0.36;
        field.spawn(it.x, it.y, power);

        const near = nearby(it.x, it.y, (P.startle && P.startle.radius) || 150);
        if (near > 0) {
            /* Inject "the mouse is here" once: the avoid-cursor branch in behavior
             * really scatters nearby fish. Inject once, never rewrite every frame —
             * when the user actually moves the mouse, the bridge-pushed position
             * naturally overrides it (which is exactly the idle-event scenario: these
             * events happen when nobody is interacting). */
            input.move(it.x, it.y);
            holds.push({ x: it.x, y: it.y, left: (P.startle && P.startle.hold) || 0.42 });
            startled += near;
        }
        const g = P.gather || {};
        const around = nearby(it.x, it.y, ((P.startle && P.startle.radius) || 150) * (g.radiusMul || 1.8));
        if (around > 0) gathers.push({ x: it.x, y: it.y, left: (g.delay || 0.9) });
    }

    function nearby(x, y, radius) {
        if (!Array.isArray(kois) || !radius) return 0;
        let n = 0;
        const r2 = radius * radius;
        for (let i = 0; i < kois.length; i++) {
            const dx = kois[i].x - x, dy = kois[i].y - y;
            if (dx * dx + dy * dy < r2) n++;
        }
        return n;
    }

    /** Gather: insert an **invisible** attractor into the real engine's foods — borrowing its "curious → swim over" behaviour */
    function bait(x, y, seconds) {
        const b = {
            x, y, life: seconds, sink: 0, sinkRate: 0, pop: 0,
            swirl: rng() * 6.28, dvx: 0, dvy: 0,
            /* life is decremented and cleaned up by simulation in one place (each frame:
             * `foods[i].update(dt); life<=0 → splice`).
             * NOTE: do **not** splice here yourself: that would shift indices during the
             * engine's reverse iteration and could delete a real pellet. */
            update(dt) { this.life -= dt; },
            draw() { /* Deliberately not drawn: it is only an attractor */ }
        };
        foods.push(b);
        gathered++;
        return b;
    }

    /* Assets incomplete → do not spawn, and report once (with exact filenames).
     * No procedural stand-in: an asset problem is itself "must fix" and should not be
     * hidden behind a fake shape. */
    let assetErrorReported = false;
    function assetsOk() {
        if (sprites.complete) return true;
        if (!assetErrorReported && sprites.ready) {
            assetErrorReported = true;
            console.error('[koi] idle-event assets missing, spawning stopped (this is an error, not a fallback):',
                          sprites.failedFiles.join(', '));
        }
        return false;
    }

    function stepItems(dt) {
        for (let i = items.length - 1; i >= 0; i--) {
            const it = items[i];
            it.t += dt;
            if (it.state === 'fall') {
                it.flip += it.flipSpd * dt;
                it.x += Math.sin(it.t * it.sway) * ((P.fall && P.fall.swayAmp) || 22) * dt;
                it.y += it.vy * dt;
                // The landing point may be beyond the current height (window shrank):
                // clamp it so it does not sink off-canvas.
                const land = Math.min(it.land, viewport.height * 0.94);
                if (it.y >= land) { it.state = 'float'; it.y = land; onLand(it); }
            } else {
                const S = P.sink || {};
                it.life -= dt;
                if (it.sink < 1) {
                    it.sink = Math.min(1, it.sink + dt * it.sinkRate);
                    it.swirl += dt * (S.swirl || 0.6);
                    it.x += (Math.cos(it.driftA) * (S.drift || 0.14) + Math.cos(it.swirl) * 0.06) * 60 * dt;
                    it.y += (Math.sin(it.driftA) * 0.09 + Math.sin(it.swirl * 0.8) * 0.05) * 60 * dt;
                }
                if (it.life <= 0) {
                    const out = P.fadeOut || 1.6;
                    it.sink = Math.min(1, it.sink + dt * 0.6);
                    if (it.life <= -out) { items.splice(i, 1); continue; }
                }
            }
        }
    }

    function drawItem(g, it) {
        const S = P.sink || {};
        const out = P.fadeOut || 1.6;
        const fade = it.life < out ? Math.max(0, it.life / out) : 1;
        const deep = it.state === 'fall' ? 0 : it.sink;
        g.save();
        g.translate(it.x, it.y);
        g.rotate(it.rot + it.t * 0.7);
        g.globalAlpha = fade * (1 - deep * (S.fade !== undefined ? S.fade : 0.55));
        // Flip: squash horizontally (a leaf turning in the air should not look like a sticker); squash a little
        // vertically too while sinking (side view becomes top view)
        g.scale(0.35 + 0.65 * Math.abs(Math.cos(it.flip)), 1 - deep * (S.squash !== undefined ? S.squash : 0.30));
        const k = it.sizeMul;
        g.drawImage(it.spr.c, -it.spr.w * k / 2, -it.spr.h * k / 2, it.spr.w * k, it.spr.h * k);
        g.restore();
    }

    function stepHolds(dt) {
        for (let i = holds.length - 1; i >= 0; i--) {
            const h = holds[i];
            h.left -= dt;
            if (h.left > 0) continue;
            holds.splice(i, 1);
            /* Only release the mouse state if "the injected position has not been moved":
             * setting mouse.active back to false has side effects, and when the user is
             * using the mouse themselves we must not decide that for them. */
            const moved = mouse && (mouse.x === null || Math.abs(mouse.x - h.x) > 2 || Math.abs(mouse.y - h.y) > 2);
            if (!moved) input.leave();
        }
    }

    function stepGathers(dt) {
        for (let i = gathers.length - 1; i >= 0; i--) {
            const g = gathers[i];
            g.left -= dt;
            if (g.left > 0) continue;
            gathers.splice(i, 1);
            bait(g.x, g.y, (P.gather && P.gather.seconds) || 8);
        }
    }

    return {
        /** When switched off, items in the air still land and items in the water still sink (no leftovers) */
        settleWhileDisabled: true,

        /** Manually drop one item (for tests and later "gust" features) */
        drop,

        update(dt) {
            /* Both switches must be on to spawn new items:
             *   enabled            = feature switch (setFeature('idleDrift', ...))
             *   config.idleEvents  = **host property** (the checkbox in the WE / Lively panel)
             * The host property is the single source of truth, so it must be read every
             * frame — reading it once at construction would require a wallpaper restart
             * after toggling it in the panel (this bug was caught by the property
             * assertion below). */
            const want = enabled && config.idleEvents !== false && assetsOk();
            sinceSpawn += dt;
            if (want) {
                /* The two timers accumulate independently, but nothing drops until the
                 * **global minimum gap** has passed — otherwise the two timers would
                 * collide and drop two items at the same instant (measured 0.2s
                 * minimum), which is not "occasional", it is mechanical.
                 * A blocked timer stops at 0 (not lost) and fires as soon as the gap
                 * allows. */
                const gapOk = sinceSpawn >= (P.minGap || 0);
                for (const kind of kinds) {
                    timers[kind] -= dt;
                    if (timers[kind] <= 0) {
                        if (gapOk) {
                            if (drop(kind)) sinceSpawn = 0;
                            const r = (P.rate && P.rate[kind]) || [3, 1.5];
                            timers[kind] = r[0] + rng() * r[1];
                        } else {
                            timers[kind] = 0;          // Hold until the minimum gap passes
                        }
                    }
                }
            }
            stepItems(dt);
            stepHolds(dt);
            stepGathers(dt);
            field.update(dt);
        },
        layers: {
            // In the layer table, weather means "foreground particles such as rain/leaves/petals" — no new layer was added
            weather: g => {
                field.draw(g);
                for (let i = 0; i < items.length; i++) drawItem(g, items[i]);
            }
        },
        setEnabled(on) { enabled = !!on; },
        dispose() {
            items.length = 0; holds.length = 0; gathers.length = 0;
            field.clear();
            sprites.dispose();
        },
        inspect: () => ({
            enabled, host: config.idleEvents !== false, cap: P.cap || 12,
            count: items.length, spawned, landed, startled, gathered, sinceSpawn,
            pending: { holds: holds.length, gathers: gathers.length },
            field, sprites
        })
    };
}
