// Composition root: only wires things together; no gameplay or creatures live here
// (second refactor, 2026-09-26).
//
// Wiring order (dependencies matter, do not reorder):
//   settings/view/entity arrays → registries (creatures/layers/input) → built-in
//   creatures and gameplay (builtins.js) → population (top up or trim to the fish
//   count) → simulation → host adapters (browser input/desktop bridge/properties)
//   → renderer (its own built-in layers) → frame loop.
//
// Public interface (what old hosts/tests use):
//   start/stop · registerFishType · spawnFish · registerInteraction · setInteraction
//   setFeature · dispose · inspect
import { createFishTypes } from './pond/types.js';
import { createSettings } from './core/settings.js';
import { createLoop } from './core/loop.js';
import { createLayerSet } from './core/layers.js';
import { createEnvironment } from './core/environment.js';
import { createDeviceProfile } from './core/device-profile.js';
import { createFeatureRegistry } from './core/feature-registry.js';
import { createCreatureRegistry } from './pond/creature-registry.js';
import { createPopulation } from './pond/population.js';
import { createSchools } from './pond/schools.js';
import { createCollisions } from './pond/collisions.js';
import { createFood } from './pond/food.js';
import { createSimulation } from './pond/simulation.js';
import { createFishRenderer } from './render/fish-renderer.js';
import { createRenderer } from './render/renderer.js';
import { createRipples } from './render/ripples.js';
import { createRepository } from './storage/repository.js';
import { createInputRouter } from './input/input-router.js';
import { attachBrowserInput } from './input/browser-input.js';
import { attachDesktopBridge } from './platform/desktop-bridge.js';
import { attachProperties } from './platform/properties.js';
import { createSettingsPanel } from './ui/settings-panel.js';
import { createGreeting } from './ui/greeting.js';
import { createSearchBar } from './ui/search-bar.js';
import { createShortcuts } from './ui/shortcuts.js';
import { createFirstRun } from './ui/first-run.js';
import { installExtensionSwitch } from './ui/extension-switch.js';
import { registerBuiltins } from './builtins.js';

// Install the master switch before the pond and its UI are assembled, so an
// extension that was turned off does not flash the pond first.
installExtensionSwitch();

export function createPondApp(canvas) {
    const config = createSettings();
    // Detect the device once, before anything is drawn: the renderer takes its
    // resolution bounds from this, and the loop its frame cap.
    const profile = createDeviceProfile();
    const types = createFishTypes();
    const viewport = { width: innerWidth, height: innerHeight };
    const time = { elapsed: 0 };
    const kois = [], foods = [];
    const mouse = { x: null, y: null, active: false };
    const repository = createRepository();
    const ripples = createRipples({ config, viewport });
    const { spawnRipple } = ripples;
    const schoolSystem = createSchools({ config, viewport });
    schoolSystem.buildSchools();
    for (let i = 0; i < 3600; i++) schoolSystem.updateSchools(1 / 60);
    const { drawFish } = createFishRenderer({ config });
    const { Food } = createFood({});

    // ---- Registries ----
    const creatures = createCreatureRegistry({ types });
    const layers = createLayerSet();
    // Environment state (weather): the state machine lives here, presets in theme.js,
    // and light/grade are read by the renderer every frame.
    const environment = createEnvironment({ config });
    const router = createInputRouter(mouse);
    // The assembly layer only prepares "capabilities" and names no concrete
    // creature/feature (builtins.js is the list).
    const context = { config, viewport, time, kois, foods, mouse, spawnRipple, repository, Food,
        types, creatures, layers, input: router, schoolSystem, drawFish, environment };
    const features = createFeatureRegistry({ context, layers, input: router });
    registerBuiltins({ creatures, features, context });

    // ---- Population: only instances with origin='stock' are managed by the fish-count setting ----
    const population = createPopulation({
        list: kois, registry: creatures, config,
        onAfterSync: () => features.get('customFish')?.syncCustomFish?.()
    });
    population.syncStock();
    features.get('customFish')?.loadCustomFishFromStore?.();

    const { resolveFishCollisions } = createCollisions({ kois, config });
    const simulation = createSimulation({ kois, foods, schoolSystem, resolveFishCollisions, extraUpdate: features.updater() });
    const cleanup = [
        attachBrowserInput(router, canvas),
        attachDesktopBridge(router),
        attachProperties(config, population.syncStock),
        // Gear + panel on screen: the only way to touch settings when there is no
        // WE/Lively and no standalone app (see src/ui/settings-panel.js).
        createSettingsPanel({ config }),
        // Greeting heading first: it creates the top-centre column the search bar
        // then joins, so the heading always sits above the bar.
        createGreeting({ config }),
        // A real DOM search bar above the canvas keeps text crisp and keyboard
        // support native; its engine choice is saved with the other settings.
        createSearchBar({ config }),
        // Directly under the bar: the same top-stack column owns the spacing.
        createShortcuts(),
        // Last, so the greeting it animates already exists: asks for a name once,
        // then retracts like a ripple and leaves the pond with a named greeting.
        createFirstRun({ config })
    ];
    const renderer = createRenderer({ canvas, viewport, config, time, kois, foods, ripples, layers, environment, profile });
    const loop = createLoop({
        paused: () => !!window.__koiPaused,
        // Frame cap pushed by the host (WE) wins (0 = unlimited); on hardware
        // the profile called weak, fall back to its cap instead of running flat
        // out at the monitor's refresh rate.
        fpsLimit: () => config.fps || profile.fpsCap,
        update(dt) {
            time.elapsed += dt;
            simulation.update(dt);
            ripples.update(dt);
        },
        draw: renderer.draw
    });
    return {
        start: loop.start, stop: loop.stop,
        registerFishType: types.register,
        registerCreatureKind: creatures.register,
        spawnFish(typeId = 'koi', opts) { return population.spawn(typeId, opts); },
        registerInteraction: router.register,
        setInteraction: router.setMode,
        registerFeature: features.register,
        setFeature: (name, enabled) => features.setEnabled(name, enabled),
        /**
         * Switch weather. config.weather is the **single source of truth** (the host
         * property writes it too), so this must write it back as well — otherwise the
         * weather feature's per-frame sync would overwrite a call that only changed the
         * environment state (config would still hold the old value).
         */
        setWeather: v => { const i = environment.setWeather(v); config.weather = i; return i; },
        dispose() {
            loop.stop(); renderer.dispose(); features.dispose();
            router.dispose(); cleanup.forEach(fn => fn());
        },
        inspect: () => ({
            config, viewport, time, kois, foods, ripples: ripples.ripples, profile,
            Koi: creatures.exports('koi-fish').Koi, router, schoolSystem, types,
            creatures, features, layers, population, environment,
            counts: population.counts()
        })
    };
}
export const app = createPondApp(document.getElementById('wallpaper-canvas'));
const params = new URLSearchParams(location.search);
if (params.has('debug')) window.__pondDebug = app;
// Preview/dev: index.html?weather=rain|clear — the host has no such parameter; the
// release build shows no UI (weather is controlled only by the host property
// config.weather). It is also the entry point for the "web demo" path.
// Warning: a wrong value (e.g. the old ?weather=overcast) must only warn; it must
// never take the page down — an exception at the top level means a blank screen.
if (params.has('weather')) {
    const v = params.get('weather');
    try { app.setWeather(v); } catch (e) { console.warn('[koi] unknown weather parameter, ignored:', v); }
}
app.start();
