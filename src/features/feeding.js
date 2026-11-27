export function createFeeding({ config, foods, Food, spawnRipple }) {
function feedAt(x, y) {
    if (config.enableFeeding) {
        // Scatter a small handful of pellets instead of one.
        // Each fish then locks onto a nearby pellet, so several fish come over
        // at once instead of only one getting a share.

        const N = 20;                                      // 20 pellets per click
        const MAX_FOOD = 240;                              // Cap, so rapid clicking cannot flood the pond
        const startIdx = foods.length;                     // Only the new batch gets a splash bounce
        for (let i = 0; i < N && foods.length < MAX_FOOD; i++) {
            let a = Math.random() * Math.PI * 2;
            let d = 8 + Math.pow(Math.random(), 0.60) * 48; // 8–56px, slightly denser at the centre
            const fx = x + Math.cos(a) * d;
            const fy = y + Math.sin(a) * d * 0.85;
            foods.push(new Food(fx, fy));
        }
        for (let i = startIdx; i < foods.length; i++) {
            foods[i].pop = 0.4 + Math.random() * 0.6;
        }
    }
    spawnRipple(x, y, 1.5 * config.rippleStrength);
}

return { feedAt };
}
