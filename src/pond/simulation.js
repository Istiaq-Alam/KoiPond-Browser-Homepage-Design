// Simulation order — schools → food → creature behaviour/movement → features → collisions.
// (Second refactor, 2026-09-26: order unchanged; only "entities must be koi" became
//  "entities must have update(dt)". A feature's per-frame simulation is injected via
//  extraUpdaters and runs before collisions — the same position as before, after
//  fish.update and before resolveFishCollisions.)
export function createSimulation({ kois, foods, schoolSystem, resolveFishCollisions, extraUpdate = () => {} }) {
    return { update(dt) {
        schoolSystem.updateSchools(dt);
        for (let i = foods.length - 1; i >= 0; i--) {
            foods[i].update(dt);
            if (foods[i].life <= 0) foods.splice(i, 1);
        }
        for (const entity of kois) entity.update(dt);
        extraUpdate(dt);
        resolveFishCollisions(dt);
    } };
}
