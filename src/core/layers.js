// Draw-layer table — the **single** definition of draw order in the whole
// project (second refactor, 2026-09-26).
//
// Why this table exists: the first refactor split rendering into modules but
// kept the order hard-coded in renderer.draw():
//   pond floor → clock → food → fish (sorted by depth) → water surface →
//   caustics → far tint → ripples → UI
// So adding a new feature (rain, lotus, ambient audio visualisation…) **meant
// editing renderer.js**, and a change of order could affect every existing layer.
// Now the order lives here; features contribute to an existing layer and cannot
// insert themselves between layers.
//
// target: under = drawn on underCanvas (goes through water displacement /
// refraction), main = drawn on the main canvas.
//
// Warning: the **relative order** of layers is user-visible behaviour (it has
// been tuned version by version), so do not reorder it casually for a new
// feature. If a genuinely new layer is needed, pick a semantically sensible
// position in the table (and update docs/architecture.md).
export const LAYERS = Object.freeze([
    { id: 'floor',     target: 'under', desc: 'Pond floor and bottom texture' },
    { id: 'hud',       target: 'under', desc: 'Interface layer "under the water" (clock/subtitles)' },
    { id: 'food',      target: 'under', desc: 'Food pellets' },
    { id: 'creatures', target: 'under', desc: 'Fish and other creatures (sorted by depth)' },
    { id: 'surface',   target: 'main',  desc: 'Water displacement and refraction' },
    { id: 'light',     target: 'main',  desc: 'Caustics and light' },
    { id: 'farTint',   target: 'main',  desc: 'Far-field tint (darkens the distance)' },
    { id: 'weather',   target: 'main',  desc: 'Foreground particles: rain, leaves, petals' },
    { id: 'ripples',   target: 'main',  desc: 'Cursor ripples' },
    { id: 'ui',        target: 'main',  desc: 'Overlay UI (names, entry buttons)' }
]);

const LAYER_IDS = new Set(LAYERS.map(l => l.id));
const TARGETS = new Set(['under', 'main']);

export function createLayerSet() {
    const lists = new Map(LAYERS.map(l => [l.id, []]));
    function add(layerId, draw) {
        if (!lists.has(layerId)) throw new Error('Unknown draw layer: ' + layerId);
        if (typeof draw !== 'function') throw new Error('Layer draw must be a function');
        lists.get(layerId).push(draw);
        return () => {
            const list = lists.get(layerId);
            const i = list.indexOf(draw);
            if (i >= 0) list.splice(i, 1);
        };
    }
    return {
        add,
        /** Walk one layer in its fixed order (called by the renderer every frame) */
        draw(layerId, ctx) {
            const list = lists.get(layerId);
            if (!list) throw new Error('Unknown draw layer: ' + layerId);
            for (let i = 0; i < list.length; i++) list[i](ctx);
        },
        count: layerId => (lists.get(layerId) || []).length,
        layerIds: () => [...LAYER_IDS],
        /** Self-check: every layer is in the table and every target is valid */
        inspect: () => LAYERS.map(l => ({ ...l, contributors: lists.get(l.id).length }))
    };
}

export function isLayerId(id) { return LAYER_IDS.has(id); }
export function isLayerTarget(t) { return TARGETS.has(t); }
