// Feature registry — makes "add a feature" mean one new file plus one line in
// builtins (second refactor, 2026-09-26).
//
// In the first version of app.js, features were hard-coded if/else branches:
//   setFeature(name){ if(name==='clock')… else if(name==='feeding')… else throw }
// Each feature also had to inject callbacks into the renderer
// (drawClock/drawOverlay), register its own input actions, and be named one by
// one in dispose() — adding a feature touched four places (app/renderer/
// teardown/docs).
//
// Now a feature declares what it needs and the assembly layer wires it up:
//
//   features.register({ id: 'rain', create(ctx) { return {
//       setEnabled(on) {},            // optional: on/off switch (state is tracked regardless)
//       update(dt) {},                // optional: per-frame simulation (before collisions)
//       layers: { weather: draw },    // optional: contribute to a layer (ids in core/layers.js)
//       interactions: { dig: fn },    // optional: own an input mode (managed by input-router)
//       dispose() {}                  // optional: release listeners/timers
//   };}});
//
// Deliberate constraints:
//   - Disabling a feature does **not** unregister its layers or input mode
//     (same semantics as the first version: setFeature('feeding', false) only
//     stops feedAt from dropping food; use the unregister function returned by
//     register() to remove it completely).
//   - Layers and input modes are attached once, in create(). If a feature needs
//     to toggle dynamically, check its own flag inside draw()/callbacks.
export function createFeatureRegistry({ context, layers, input }) {
    const features = new Map();

    function register({ id, create, enabled = true, title }) {
        if (!/^[a-zA-Z][\w-]*$/.test(String(id || ''))) throw new Error('Invalid feature id: ' + id);
        if (features.has(id)) throw new Error('Duplicate feature: ' + id);
        if (typeof create !== 'function') throw new Error('Feature needs a create(ctx): ' + id);
        const instance = create(context) || {};
        const detach = [];
        if (instance.layers) {
            for (const [layerId, draw] of Object.entries(instance.layers)) detach.push(layers.add(layerId, draw));
        }
        if (instance.interactions) {
            for (const [name, handler] of Object.entries(instance.interactions)) detach.push(input.register(name, handler));
        }
        const entry = { id, title: title || id, instance, enabled: enabled !== false, detach };
        features.set(id, entry);
        if (typeof instance.setEnabled === 'function') instance.setEnabled(entry.enabled);
        return () => unregister(id);
    }

    function unregister(id) {
        const entry = features.get(id);
        if (!entry) return false;
        entry.detach.forEach(fn => fn());
        entry.instance.dispose?.();
        features.delete(id);
        return true;
    }

    function setEnabled(id, on) {
        const entry = features.get(id);
        if (!entry) throw new Error('Unknown feature: ' + id);
        entry.enabled = !!on;
        entry.instance.setEnabled?.(entry.enabled);
    }
    function get(id) { return features.get(id)?.instance; }
    function isEnabled(id) { const e = features.get(id); if (!e) return false; return e.enabled; }

    /**
     * Per-frame simulation: returns **one** function that filters for
     * "enabled and implements update" at run time (registration order is
     * execution order). A snapshot array is avoided on purpose — taking one
     * would ignore later setEnabled calls.
     */
    function updater() {
        return dt => {
            for (const e of features.values()) {
                // Enabled features run normally; a disabled feature that declares
                // settleWhileDisabled also keeps running to finish its transition —
                // otherwise "turn off rain" would freeze raindrops in mid-air
                // (they still need to fall out / blend back to neutral colours).
                const active = e.enabled || e.instance.settleWhileDisabled === true;
                if (active && typeof e.instance.update === 'function') e.instance.update(dt);
            }
        };
    }

    function dispose() { [...features.keys()].forEach(unregister); }

    return {
        register, unregister, setEnabled, get, isEnabled, updater, dispose,
        has: id => features.has(id),
        list: () => [...features.keys()],
        inspect: () => [...features.values()].map(e => ({ id: e.id, enabled: e.enabled }))
    };
}
