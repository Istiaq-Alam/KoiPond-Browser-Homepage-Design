// Creature registry — "fish type (data)" and "creature (entity class)" are
// separate concerns (second refactor, 2026-09-26).
//
// The first version had exactly one entity: the `Koi` class. registerFishType()
// could only register parameters for **the same body** (segment spacing, size
// multiplier, speed, turning, collision radius, pattern), so the docs could only
// say "turtles/frogs need a new entity or controller and cannot be done with data
// alone" — i.e. "add a new creature" always meant editing app.js / fish.js.
//
// Now a fish type declares which **body and controller** it uses with
// `creature: '<kind>'` (default 'koi-fish'), so a new creature means writing its
// own kind file and registering one line in builtins; no core file changes.
//
// Instance contract (validated at spawn; see docs/extending.md):
//   update(dt)          advance every frame (required)
//   draw(ctx)           draw itself on the creatures layer, sorted by depth (required)
//   depth               0–1, larger is nearer (required)
//   translate(dx, dy)   move the whole body when pushed by a collision (required with collision)
//   collision           null | { shape:'capsule', half, r, end } | { shape:'circle', r }
//   dispose?()          release its own listeners/timers
export function createCreatureRegistry({ types }) {
    const kinds = new Map();

    function register({ id, create, title, exports = {} }) {
        if (!/^[a-z][a-z0-9-]*$/.test(String(id || ''))) throw new Error('Invalid creature kind id: ' + id);
        if (kinds.has(id)) throw new Error('Duplicate creature kind: ' + id);
        if (typeof create !== 'function') throw new Error('Creature kind needs a create(): ' + id);
        kinds.set(id, Object.freeze({ id, title: title || id, create, exports: Object.freeze({ ...exports }) }));
        return () => kinds.delete(id);
    }

    /** Spawn one creature for a fish type: the type supplies parameters, the kind supplies the body */
    function spawn(typeId, opts = {}) {
        const type = types.get(typeId);
        const kindId = type.creature || 'koi-fish';
        const kind = kinds.get(kindId);
        if (!kind) throw new Error(`Fish type "${typeId}" needs creature kind "${kindId}" — register it first`);
        const creature = kind.create(type, opts);
        if (!creature || typeof creature.update !== 'function' || typeof creature.draw !== 'function') {
            throw new Error(`Creature kind "${kindId}" must return an object with update(dt) and draw(ctx)`);
        }
        if (!Number.isFinite(creature.depth)) throw new Error(`Creature kind "${kindId}" must set a numeric depth`);
        if (creature.collision && typeof creature.translate !== 'function') {
            throw new Error(`Creature kind "${kindId}" declares collision but has no translate(dx, dy)`);
        }
        return creature;
    }

    return {
        register,
        spawn,
        has: id => kinds.has(id),
        /** Extra exports from a kind (e.g. koi exposes the Koi class so custom fish can extend it) */
        exports: id => kinds.get(id)?.exports || {},
        kindOf: typeId => types.get(typeId).creature || 'koi-fish',
        list: () => [...kinds.keys()]
    };
}
