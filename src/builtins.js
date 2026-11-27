// The list of built-in creatures and features — the only place the assembly layer
// names concrete things (second refactor, 2026-09-26).
//
// Add a creature:      write src/pond/creatures/<kind>.js, then creatures.register one line here.
// Add a feature:       write src/features/<name>.js exporting create(ctx), then
//                      features.register one line here.
// Core files (app.js / renderer.js / collisions.js / population.js) need no changes.
//
// A feature declares what it needs and the assembly layer wires it up:
//   layers        contribute to the draw layers   interactions  own an input mode
//   update        per-frame simulation (before collisions)       setEnabled  on/off
import { createKoiCreature } from './pond/creatures/koi-fish.js';
import { createClock } from './features/clock.js';
import { createFeeding } from './features/feeding.js';
import { createCustomFish } from './features/custom-fish.js';
import { createOverlay } from './ui/overlay.js';
import { createWeather } from './features/weather.js';
import { createIdleDrift } from './features/idle-drift.js';
import { createDayCycle } from './features/day-cycle.js';

export function registerBuiltins({ creatures, features, context }) {
    // ── Creature: koi (the default kind; used when a fish type does not declare a creature) ──
    // The dependencies of the koi kind (school system/renderer in context) are provided
    // by the assembly layer, but "what it is" is decided by this list.
    const koiKind = createKoiCreature({
        config: context.config, viewport: context.viewport, time: context.time, kois: context.kois,
        foods: context.foods, mouse: context.mouse, spawnRipple: context.spawnRipple,
        schoolSystem: context.schoolSystem, drawFish: context.drawFish
    });
    creatures.register({ id: 'koi-fish', title: 'Koi', create: koiKind.create, exports: koiKind });

    // ── Feature: clock (the hud layer, sunk under the water) ──
    features.register({ id: 'clock', title: 'Clock', create: () => {
        const clock = createClock({ viewport: context.viewport, config: context.config });
        let on = true;
        return {
            // Draws only when both are on: the feature switch (setFeature) × the host
            // property / settings-panel value config.showClock. Like other features it
            // reads config every frame — reading it once at creation would require a
            // wallpaper restart after moving the panel slider.
            layers: { hud: g => { if (on && context.config.showClock !== false) clock.draw(g); } },
            setEnabled(next) { on = !!next; }        // Same as the first version: turning it off just stops drawing, it does not unload
        };
    } });

    // ── Feature: feeding (owns the feed input mode; config.enableFeeding toggles it) ──
    features.register({ id: 'feeding', title: 'Feeding', create: () => {
        const feeding = createFeeding({ config: context.config, foods: context.foods, Food: context.Food, spawnRipple: context.spawnRipple });
        return {
            interactions: { feed: feeding.feedAt },
            setEnabled(next) { context.config.enableFeeding = !!next; }
        };
    } });

    // ── Feature: custom fish (user-made fish; disabling removes both the fish and the listeners) ──
    features.register({ id: 'customFish', title: 'Custom Fish', create: () => {
        const make = () => createCustomFish({
            Koi: koiKind.Koi, koiType: context.types.get('koi'),
            kois: context.kois, config: context.config, viewport: context.viewport,
            spawnRipple: context.spawnRipple, repository: context.repository
        });
        let inst = make();
        return {
            loadCustomFishFromStore: (...a) => inst?.loadCustomFishFromStore(...a),
            syncCustomFish: (...a) => inst?.syncCustomFish(...a),
            setEnabled(on) {
                if (!on) { inst?.dispose(); inst = null; }
                else if (!inst) { inst = make(); inst.loadCustomFishFromStore(); }
            },
            dispose() { inst?.dispose(); inst = null; }
        };
    } });

    // ── Feature: weather (clear/overcast/rain; rain rings go on the weather layer,
    //    light and grade are read from environment by the renderer) ──
    features.register({ id: 'weather', title: 'Weather', create: () => createWeather({
        config: context.config, viewport: context.viewport, environment: context.environment
    }) });

    // ── Feature: idle events (leaves/petals; "things that happen on their own" while
    //    unattended, drawn on the weather layer) ──
    // It only uses the real engine's public channels: its own raindrop-style field for
    // ripples, the input router for startle, and invisible attractors in foods for gathering.
    features.register({ id: 'idleDrift', title: 'Leaves & Petals', create: () => createIdleDrift({
        config: context.config, viewport: context.viewport, foods: context.foods,
        input: context.input, mouse: context.mouse, kois: context.kois
    }) });

    // ── Feature: day phases (light follows real time; writes environment's day-phase
    //    channel + light direction, on by default, host property dayCycle can turn it off) ──
    features.register({ id: 'dayCycle', title: 'Light Follows Real Time', create: () => createDayCycle({
        config: context.config, environment: context.environment
    }) });

    // ── Feature: names and entry-point overlay (ui layer) ──
    features.register({ id: 'overlay', title: 'Overlay', create: () => {
        const overlay = createOverlay({ kois: context.kois, mouse: context.mouse });
        return { layers: { ui: g => overlay.draw(g) } };
    } });

    return { creatures, features };
}
