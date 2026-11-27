import { createRainRipples } from '../render/ripples.js';
import { createRainStreaks } from '../render/rain-streaks.js';
import { THEME } from '../shared/legacy-assets.js';

/**
 * Weather feature (2026-09-26): clear / overcast / rain.
 *
 * It does exactly three things:
 *   1. Every frame it syncs config.weather (the host property's numeric index)
 *      into environment (state + smooth transition).
 *   2. While raining it spawns raindrop rings at a per-second rate and draws them
 *      on the **weather layer** (after farTint, before cursor ripples).
 *   3. When disabled via setFeature('weather', ...) it stops spawning and lets the
 *      rain finish falling naturally (no hard clear).
 *
 * Light and colour grading are not here — render/renderer.js reads environment
 * every frame and applies them (it is the module that owns the canvas).
 *
 * Three rules that avoid conflicts (see the matching assertions in
 * tools/test-modules.mjs):
 *   - Clear = today's look frame for frame. With weather off this path is
 *     effectively disconnected: no rain rings, caustic alpha ×1, grade alpha 0.
 *   - Rain rings use **their own array and their own cap**, so even heavy rain
 *     cannot crowd out cursor ripples, and they take the Canvas path only.
 *   - Drop positions come from environment's **independent random stream** and
 *     never touch the shared Math.random (which would change the fish sequence).
 */
export function createWeather({ config, viewport, environment }) {
    // Ring profile is derived from the cursor-ripple parameters (same water,
    // just smaller, fainter, and without the dark trough band).
    const T = THEME.water.ripple;
    const rain = (THEME.weather && THEME.weather.rain && THEME.weather.rain.rain) || {};
    const profile = Object.freeze({
        ...T,
        ...(rain.life ? { life: rain.life } : {}),
        ...(rain.speed ? { speed: rain.speed } : {}),
        ...(rain.crestAlpha !== undefined ? { crestAlpha: rain.crestAlpha } : {}),
        ...(rain.troughAlpha !== undefined ? { troughAlpha: rain.troughAlpha } : {}),
        ...(rain.maxLive ? { maxLive: rain.maxLive } : {})
    });
    const field = createRainRipples({ viewport, config, profile });
    // Streaks: the rain in the air. Their **impact point** is the source of the
    // surface rings — seeing the "drop → ring" cause and effect is what stops it
    // looking like two pasted layers. Randomness still comes from environment's
    // fixed-seed stream (reproducible drop distribution), never Math.random.
    const streaks = createRainStreaks({ viewport, streak: rain.streak || {}, rng: environment.rng });
    let enabled = true;
    let spawned = 0;                     // Diagnostics: total surface rings spawned

    /** A streak hits the water → spawn a ring right there (radius/life from the drop profile) */
    function onImpact(x, y) {
        const p = rain.power || [0.10, 0.25];
        field.spawn(x, y, environment.range(p[0], p[1]));
        spawned++;
    }

    return {
        /** Host properties (wallpaperPropertyListener / livelyPropertyListener) only write config;
         *  the sync happens here every frame. */
        /** When disabled, rain still has to finish (see settleWhileDisabled in core/feature-registry.js) */
        settleWhileDisabled: true,

        update(dt) {
            // Enabled: the host property is the single source of truth (it writes
            // config.weather, read here each frame).
            // Disabled: the target is fixed at clear — the sky eases back to
            // neutral, streaks fall out and retire, no leftovers.
            const want = enabled ? (Number(config.weather) || 0) : 0;
            if (want !== environment.targetIndex) environment.setWeather(want);
            environment.update(dt);
            // The number of streaks on screen comes from the environment
            // (clear = 0, so they retire as they land); when the feature is off
            // no new rings are spawned either.
            const wantStreaks = enabled ? environment.rainSpawnCount() : 0;
            streaks.fill(wantStreaks);
            streaks.update(dt, wantStreaks, enabled ? onImpact : null);
            field.update(dt);
        },
        layers: {
            // Rings first (water surface), then streaks (air) — both on the
            // weather layer, with the layer table untouched.
            weather: g => { field.draw(g); streaks.draw(g); }
        },
        setEnabled(on) {
            enabled = !!on;
            // Off = back to clear (not "freeze the current sky"); on = return to
            // whichever setting the host has chosen.
            environment.setWeather(enabled ? (Number(config.weather) || 0) : 0);
        },
        dispose() { field.clear(); streaks.clear(); },
        inspect: () => ({ field, streaks, spawned, enabled, profile })
    };
}
