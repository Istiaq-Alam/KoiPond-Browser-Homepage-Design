// Population management — which fish are controlled by the fish-count setting
// and which are left alone (second refactor, 2026-09-26).
//
// The first version's syncKois() inferred "this is a stock koi" from `!f.custom`, so:
//   1. Any new creature added through spawnFish() was treated as stock and culled
//      when the count changed (it silently disappeared).
//   2. Stock fish were always koi — there was no way to say "start with a few other
//      creatures in the pond too".
// Now an explicit `origin` on the instance separates them:
//   'stock'   managed by config.fishCount (spawn more if short, cull if over)
//   'spawned' added manually; the population system leaves them alone
//   'custom'  user-made fish (managed by features/custom-fish.js itself)
export function createPopulation({ list, registry, config, stockTypeId = 'koi', onAfterSync = () => {} }) {
    function spawnStock() {
        const creature = registry.spawn(stockTypeId, { origin: 'stock' });
        creature.origin = 'stock';
        return creature;
    }
    function syncStock() {
        const stock = list.filter(e => e.origin === 'stock');
        while (stock.length < config.fishCount) stock.push(spawnStock());
        stock.length = Math.min(stock.length, config.fishCount);
        const others = list.filter(e => e.origin !== 'stock');
        list.splice(0, list.length, ...stock, ...others);
        onAfterSync();
    }
    /** Manual spawn (not affected by the fish-count setting; origin defaults to 'spawned') */
    function spawn(typeId, opts = {}) {
        const creature = registry.spawn(typeId, { origin: opts.origin || 'spawned', ...opts });
        list.push(creature);
        return creature;
    }
    function countBy(origin) { return list.filter(e => e.origin === origin).length; }
    return { syncStock, spawn, countBy, counts: () => ({ stock: countBy('stock'), spawned: countBy('spawned'), custom: countBy('custom'), total: list.length }) };
}
